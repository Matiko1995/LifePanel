/**
 * 打卡 / 待办（借鉴 BetterLifeApp 的「每日习惯 + 一次性待办 + 连续天数」）。
 *
 * 设计要点（对应《设计规范》§4.4）：
 *  - 每条任务（习惯或待办）都挂在六维之一上，完成 → 给对应维度加「进度」(EXP)；
 *  - 进度受上限约束：每日 12 / 每周 55；VIT 是兜底，单日 6 / 周 24；
 *    INT 与阅读记录共用同一份额度（阅读的 exp 也计入 INT 的当日/当周已用）；
 *  - 完成记录是 append-only 的 taskLog；取消打卡/删除任务后按时间顺序重新结算
 *    每条记录的「实际入账」(recomputeCredits)，所以取消不会留下幽灵进度；
 *  - EFF/SOC/FIN/PSY 没有传感器可读，用「近 7 天完成次数」做一个低置信度估算，
 *    只用于面板展示，不参与健康 / 阅读的计算。
 *
 * 纯函数、零 I/O、零 React，可 node --test 直接跑。
 */
const { applyProgress } = require('./scoring');
const { interpolate } = require('./formulas');
const { DIMENSIONS } = require('./dimensions');
const { addDays, startOfWeek } = require('./dates');

const TASK_DIMENSIONS = DIMENSIONS.map((d) => d.key);

/** 强度 → 完成一次的进度（参考《设计规范》§4.4.1 动作表：+2 ~ +6） */
const EFFORTS = [
  { key: 'light', label: '轻', exp: 2, note: '5 分钟以内' },
  { key: 'normal', label: '标准', exp: 4, note: '10–30 分钟' },
  { key: 'deep', label: '深', exp: 6, note: '30 分钟以上 / 需要专注' },
];
const DEFAULT_EFFORT = 'normal';

/** 进度上限：设计规范 §4.4.2；VIT 用手动兜底的口径（单日 6） */
const CAPS = {
  default: { daily: 12, weekly: 55 },
  VIT: { daily: 6, weekly: 24 },
};

/** 近 7 天完成次数 → 状态估算（0 次 = 中性 50） */
const STATE_ANCHORS = [
  [0, 50],
  [1, 56],
  [3, 66],
  [5, 74],
  [8, 84],
  [12, 93],
  [16, 100],
];
const STATE_WINDOW_DAYS = 7;
const ESTIMATE_CONFIDENCE = 0.35;

const HABIT = 'habit';
const TODO = 'todo';

function capsFor(dim) {
  return CAPS[dim] || CAPS.default;
}

function clone(state) {
  return JSON.parse(JSON.stringify(state));
}

function taskList(state) {
  return Array.isArray(state && state.tasks) ? state.tasks : [];
}

function logList(state) {
  return Array.isArray(state && state.taskLog) ? state.taskLog : [];
}

function findTask(state, id) {
  return taskList(state).find((t) => t.id === id) || null;
}

function effortByKey(key) {
  return EFFORTS.find((e) => e.key === key) || null;
}

function expOfEffort(key) {
  const e = effortByKey(key);
  return e ? e.exp : null;
}

function isDimension(key) {
  return TASK_DIMENSIONS.indexOf(key) >= 0;
}

/**
 * 新建一条任务。
 * @param {object} input { title, kind:'habit'|'todo', dimension, effort?, exp?, dueDate? }
 * @returns {{state:object, task:object|null, reason?:string}}
 */
function addTask(prev, input, now) {
  const o = input || {};
  const title = String(o.title == null ? '' : o.title).trim();
  if (!title) return { state: prev, task: null, reason: 'empty_title' };
  const kind = o.kind === TODO ? TODO : HABIT;
  if (!isDimension(o.dimension)) return { state: prev, task: null, reason: 'bad_dimension' };

  let exp = Number(o.exp);
  if (!Number.isFinite(exp) || exp <= 0) exp = expOfEffort(o.effort || DEFAULT_EFFORT) || 4;
  exp = Math.max(1, Math.min(12, Math.round(exp)));

  const at = Number.isFinite(now) ? now : Date.now();
  const task = {
    id: o.id || 'tk-' + at.toString(36) + '-' + Math.random().toString(36).slice(2, 6),
    title: title.slice(0, 60),
    kind,
    dimension: o.dimension,
    exp,
    effort: o.effort || DEFAULT_EFFORT,
    dueDate: kind === TODO && typeof o.dueDate === 'string' && o.dueDate ? o.dueDate : null,
    createdAt: at,
  };

  const state = clone(prev);
  state.tasks = taskList(state).concat([task]);
  if (!Array.isArray(state.taskLog)) state.taskLog = [];
  return { state, task };
}

function taskExpOf(task) {
  return Math.max(0, Number(task && task.exp) || 0);
}

/** 一个维度的已用进度（当日 / 当周），含阅读记录占用的 INT 额度 */
function usageMaps(state) {
  const dayUsed = {};
  const weekUsed = {};
  const add = (dim, date, exp) => {
    if (!date || !exp) return;
    const week = startOfWeek(date);
    if (!dayUsed[dim]) dayUsed[dim] = {};
    if (!weekUsed[dim]) weekUsed[dim] = {};
    dayUsed[dim][date] = (dayUsed[dim][date] || 0) + exp;
    weekUsed[dim][week] = (weekUsed[dim][week] || 0) + exp;
  };

  // 阅读的进度有自己的一套结算（applyReading），但它占的是 INT 的同一份额度
  for (const r of state && Array.isArray(state.readingLog) ? state.readingLog : []) {
    if (r && typeof r.date === 'string') add('INT', r.date, Number(r.exp) || 0);
  }
  for (const l of logList(state)) {
    if (l && l.dimension && (l.exp || 0) > 0) add(l.dimension, l.date, l.exp);
  }
  return { dayUsed, weekUsed };
}

function sortedAsc(logs) {
  // 只按时间排；同一毫秒的按原来的写入顺序（Array.sort 稳定）。
  // 不能拿随机 id 当 tie-break：同一次连点几条任务时，谁先入账会变得随机。
  return logs.slice().sort((a, b) => (a.at || 0) - (b.at || 0));
}

/**
 * 重新结算每条任务记录的「实际入账」。
 * 取消打卡 / 删除任务后，后面那条记录可能从被限额压成 0 变成能入账 —— 所以每次都按时间顺序重算。
 */
function recomputeCredits(state) {
  const { dayUsed, weekUsed } = usageMaps(state);
  const pending = sortedAsc(logList(state));

  // 先把 taskLog 自己的占用清掉，再一条条按顺序重新分配
  for (const l of pending) {
    if (!l || !l.dimension) continue;
    if (dayUsed[l.dimension] && dayUsed[l.dimension][l.date] != null) {
      dayUsed[l.dimension][l.date] = Math.max(0, dayUsed[l.dimension][l.date] - (Number(l.exp) || 0));
    }
    const week = l.date ? startOfWeek(l.date) : null;
    if (week && weekUsed[l.dimension] && weekUsed[l.dimension][week] != null) {
      weekUsed[l.dimension][week] = Math.max(0, weekUsed[l.dimension][week] - (Number(l.exp) || 0));
    }
  }

  return pending.map((l) => {
    if (!l || !isDimension(l.dimension)) return Object.assign({}, l, { exp: 0 });
    const caps = capsFor(l.dimension);
    const date = l.date;
    const week = startOfWeek(date);
    const dUsed = (dayUsed[l.dimension] && dayUsed[l.dimension][date]) || 0;
    const wUsed = (weekUsed[l.dimension] && weekUsed[l.dimension][week]) || 0;
    const base = Math.max(0, Number(l.baseExp) || 0);
    const credited = Math.max(0, Math.min(base, caps.daily - dUsed, caps.weekly - wUsed));

    if (!dayUsed[l.dimension]) dayUsed[l.dimension] = {};
    if (!weekUsed[l.dimension]) weekUsed[l.dimension] = {};
    dayUsed[l.dimension][date] = dUsed + credited;
    weekUsed[l.dimension][week] = wUsed + credited;

    return Object.assign({}, l, { exp: credited });
  });
}

/**
 * 打卡 / 取消打卡（习惯按天，待办一次性）。返回本次实际入账的进度与上限原因。
 * @param {string} today 'YYYY-MM-DD'
 */
function toggleTask(prev, taskId, today, now) {
  const base = prev;
  const task = findTask(base, taskId);
  if (!task) return { state: prev, changed: false, reason: 'not_found' };

  const logs = logList(base);
  const at = Number.isFinite(now) ? now : Date.now();
  const isHabit = task.kind === HABIT;
  const existing = isHabit
    ? logs.find((l) => l.taskId === task.id && l.date === today)
    : logs.find((l) => l.taskId === task.id);

  const state = clone(prev);
  let nextLogs;
  if (existing) {
    nextLogs = logs.filter((l) => l !== existing);
  } else {
    nextLogs = logs.concat([
      {
        id: 'lg-' + at.toString(36) + '-' + Math.random().toString(36).slice(2, 6),
        taskId: task.id,
        kind: task.kind,
        dimension: task.dimension,
        date: today,
        at,
        baseExp: taskExpOf(task),
        exp: taskExpOf(task),
      },
    ]);
  }
  state.taskLog = nextLogs;

  // 记录被取消时不需要原因
  let cappedReason = null;
  if (!existing) {
    const caps = capsFor(task.dimension);
    const { dayUsed, weekUsed } = usageMaps(base);
    const week = startOfWeek(today);
    const dUsed = (dayUsed[task.dimension] && dayUsed[task.dimension][today]) || 0;
    const wUsed = (weekUsed[task.dimension] && weekUsed[task.dimension][week]) || 0;
    if (caps.daily - dUsed <= 0) cappedReason = 'daily';
    else if (caps.weekly - wUsed <= 0) cappedReason = 'weekly';
  }

  state.taskLog = recomputeCredits(state);

  let credited = 0;
  if (!existing) {
    const mine = state.taskLog.find((l) => l.taskId === task.id && l.date === today && l.at === at);
    credited = mine ? mine.exp || 0 : 0;
  }

  return {
    state,
    changed: true,
    done: !existing,
    exp: credited,
    cappedReason,
    task,
  };
}

/** 删除任务：连同它的完成记录一起清掉（进度会自动重算） */
function removeTask(prev, taskId) {
  const task = findTask(prev, taskId);
  if (!task) return { state: prev, changed: false };
  const state = clone(prev);
  state.tasks = taskList(state).filter((t) => t.id !== taskId);
  state.taskLog = recomputeCredits(
    Object.assign({}, state, { taskLog: logList(state).filter((l) => l.taskId !== taskId) })
  );
  return { state, changed: true, task };
}

function isHabitDoneOn(state, taskId, date) {
  return logList(state).some((l) => l.taskId === taskId && l.date === date);
}

function isTodoDone(state, taskId) {
  return logList(state).some((l) => l.taskId === taskId);
}

/** 连续打卡天数：今天没打就从昨天数起；不要求今天一定完成（避免一早就显示"断签"） */
function streakOf(state, taskId, today) {
  const dates = {};
  for (const l of logList(state)) if (l.taskId === taskId && l.date) dates[l.date] = true;
  let cursor = dates[today] ? today : addDays(today, -1);
  let count = 0;
  let guard = 0;
  while (dates[cursor] && guard < 3650) {
    count += 1;
    guard += 1;
    cursor = addDays(cursor, -1);
  }
  return count;
}

/** 某维度全部任务累计入账的进度（用于并入该维的 tier/progress） */
function creditOf(state, dim) {
  return logList(state).reduce((s, l) => s + (l.dimension === dim ? Number(l.exp) || 0 : 0), 0);
}

/** INT 维度在 [from, to] 日期区间内的任务入账（阅读的额度要把它算进去） */
function expBetween(state, dim, from, to) {
  return logList(state).reduce((s, l) => {
    if (l.dimension !== dim) return s;
    if (from && l.date < from) return s;
    if (to && l.date > to) return s;
    return s + (Number(l.exp) || 0);
  }, 0);
}

function combineProgress(base, extraExp) {
  return applyProgress(base || { tier: 0, progress: 0 }, Math.max(0, Number(extraExp) || 0));
}

/** 这个维度有没有任何打卡/待办记录（用来决定面板上是否「已接入」） */
function taskActive(state, dim) {
  return logList(state).some((l) => l.dimension === dim);
}

/** 近 7 天完成次数（任务数，不含被上限压成 0 的记录） */
function countInWindow(state, dim, today, days) {
  const n = days || STATE_WINDOW_DAYS;
  const from = addDays(today, -(n - 1));
  return logList(state).filter((l) => l.dimension === dim && l.date >= from && l.date <= today).length;
}

/** EFF/SOC/FIN/PSY 的状态估算：近 7 天完成次数 → 0–100（置信度低，仅作参考） */
function taskStateOf(state, dim, today) {
  return Math.round(interpolate(STATE_ANCHORS, countInWindow(state, dim, today)));
}

/** 今日页顶部 / 面板要用的汇总 */
function summary(state, today) {
  const all = taskList(state);
  const habits = all.filter((t) => t.kind === HABIT);
  const todos = all.filter((t) => t.kind === TODO);
  const logs = logList(state);
  const todayLogs = logs.filter((l) => l.date === today);
  const doneHabits = habits.filter((t) => isHabitDoneOn(state, t.id, today)).length;
  const openTodos = todos.filter((t) => !isTodoDone(state, t.id)).length;
  return {
    habits: habits.length,
    doneHabits,
    todos: todos.length,
    openTodos,
    doneTodosToday: todayLogs.filter((l) => l.kind === TODO).length,
    doneToday: todayLogs.length,
    expToday: todayLogs.reduce((s, l) => s + (Number(l.exp) || 0), 0),
  };
}

/** 今日的完成态（给列表用，避免 UI 自己算） */
function decorate(state, task, today) {
  const done = task.kind === HABIT ? isHabitDoneOn(state, task.id, today) : isTodoDone(state, task.id);
  const streak = task.kind === HABIT ? streakOf(state, task.id, today) : 0;
  return Object.assign({}, task, { done, streak });
}

module.exports = {
  TASK_DIMENSIONS,
  EFFORTS,
  DEFAULT_EFFORT,
  CAPS,
  STATE_ANCHORS,
  ESTIMATE_CONFIDENCE,
  HABIT,
  TODO,
  addTask,
  toggleTask,
  removeTask,
  recomputeCredits,
  isHabitDoneOn,
  isTodoDone,
  streakOf,
  creditOf,
  expBetween,
  combineProgress,
  taskActive,
  taskStateOf,
  countInWindow,
  summary,
  decorate,
  capsFor,
  findTask,
  taskList,
  logList,
  expOfEffort,
};
