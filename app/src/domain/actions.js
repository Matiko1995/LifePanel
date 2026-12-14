/**
 * 纯状态迁移：不碰 I/O，便于 node --test 直接验证。
 * 所有函数返回新 state，不修改入参。
 */
const { applyProgress, tierIndex } = require('./scoring');
const {
  mergeReading,
  expForReading,
  intState,
} = require('./intEngine');
const { buildBaseline, settleWeek, vitalsState } = require('./vitEngine');
const tasks = require('./tasks');
const { INT_CONFIG, NEUTRAL_STATE } = require('./formulas');
const { themeById } = require('./themes');
const { todayStr, startOfWeek, addDays } = require('./dates');
const { round1 } = require('./util');

function emptyState() {
  return {
    version: 1,
    createdAt: Date.now(),
    profile: { birthYear: null, ageBand: '30-39' },
    // 学识
    readings: {},
    intProgress: { tier: 0, progress: 0 },
    readingLog: [],
    // 体能
    vitals: {},
    baseline: null,
    calibration: { startedOn: null, status: 'idle' },
    vitProgress: { tier: 0, progress: 0 },
    vitalWeeks: {},
    // 数据来源设备（Android 的「连接设备管理」用；iOS 不显示）
    devices: { list: [] },
    // 打卡 / 待办：任务定义 + 完成记录（append-only，进度由记录重算出来）
    tasks: [],
    taskLog: [],
    // 元信息
    sync: {
      provider: 'none',
      authorized: false,
      lastSyncAt: null,
      lastSyncDays: null,
      lastError: null,
    },
    settings: { useMockHealth: false, hardcore: false, autoSync: false, syncDays: 21 },
  };
}

function clone(state) {
  return JSON.parse(JSON.stringify(state));
}

function weekUsedExp(state, weekStart) {
  const end = addDays(weekStart, 6);
  const read = (state.readingLog || [])
    .filter((l) => l.date >= weekStart && l.date <= end)
    .reduce((s, l) => s + (l.exp || 0), 0);
  // 学识同一份额度：INT 的打卡/待办入账也要算进来
  return read + tasks.expBetween(state, 'INT', weekStart, end);
}

function dayUsedExp(state, date) {
  const read = (state.readingLog || [])
    .filter((l) => l.date === date)
    .reduce((s, l) => s + (l.exp || 0), 0);
  return read + tasks.expBetween(state, 'INT', date, date);
}

/**
 * 记录一次阅读。
 * @returns {{state, exp, credited, capped, reason}}
 */
function applyReading(prev, { themeId, minutes, rating, now }) {
  const theme = themeById(themeId);
  if (!theme) return { state: prev, exp: 0, credited: 0, reason: 'unknown_theme' };

  const state = clone(prev);
  const day = todayStr(now);
  const week = startOfWeek(day);

  const already = state.readings[themeId] ? state.readings[themeId].minutes || 0 : 0;
  const credited = Math.max(0, Math.min(minutes || 0, theme.minutes - already));

  const usedDay = dayUsedExp(state, day);
  let exp = expForReading(credited, usedDay);

  // 周上限 55
  const usedWeek = weekUsedExp(state, week);
  const roomWeek = Math.max(0, INT_CONFIG.weeklyExpCap - usedWeek);
  const capped = exp > roomWeek;
  exp = round1(Math.min(exp, roomWeek));

  state.readings = mergeReading(state.readings, themeId, { minutes: credited, rating }, Date.now());
  state.intProgress = applyProgress(state.intProgress, exp);
  state.readingLog.push({
    date: day,
    themeId,
    minutes: credited,
    rating: rating != null ? rating : null,
    exp,
  });
  state.readingLog = state.readingLog.slice(-2000);

  return {
    state,
    exp,
    credited,
    reason: exp === 0 ? (capped ? 'weekly_cap' : usedDay >= INT_CONFIG.dailyExpCap ? 'daily_cap' : 'no_change') : 'ok',
  };
}

/** 写入某一天的体征行（同一天覆盖） */
function applyVitalDay(prev, dayRow) {
  if (!dayRow || !dayRow.date) return prev;
  const state = clone(prev);
  state.vitals[dayRow.date] = Object.assign({}, state.vitals[dayRow.date], dayRow);
  if (state.calibration.status === 'idle') {
    state.calibration = { startedOn: dayRow.date, status: 'calibrating' };
  }
  return state;
}

/** 体征行数组（升序） */
function vitalRows(state) {
  return Object.keys(state.vitals || {})
    .sort()
    .map((d) => Object.assign({ date: d }, state.vitals[d]));
}

/** 若够 7 天且还没有基线 → 建立基线 */
function ensureBaseline(prev) {
  if (prev.baseline && prev.baseline.values) return { state: prev, created: false };
  const built = buildBaseline(vitalRows(prev));
  if (!built.ok) return { state: prev, created: false, sampleDays: built.sampleDays, targetDays: built.targetDays };

  const state = clone(prev);
  state.baseline = {
    values: built.values,
    from: built.from,
    to: built.to,
    sampleDays: built.sampleDays,
    version: 1,
    createdAt: Date.now(),
  };
  state.calibration = { startedOn: built.from, status: 'ready' };
  return { state, created: true };
}

/** 本周是否已结算 */
function isWeekSettled(state, weekStart) {
  return !!(state.vitalWeeks && state.vitalWeeks[weekStart]);
}

/**
 * 结算某一周（幂等）。
 * 只结算"已经过完的周"——当前周要等下周一才结算。
 */
function settleVitalWeek(prev, weekStart, now) {
  if (isWeekSettled(prev, weekStart)) return { state: prev, settled: false, reason: 'already' };
  if (!prev.baseline) return { state: prev, settled: false, reason: 'no_baseline' };

  const rows = vitalRows(prev).filter((r) => r.date >= weekStart && r.date <= addDays(weekStart, 6));
  const result = settleWeek(rows, prev.baseline);

  const state = clone(prev);
  state.vitalWeeks[weekStart] = {
    progress: result.progress,
    reason: result.reason,
    weightedTrend: result.weightedTrend,
    validDays: result.validDays,
    settledAt: Date.now(),
  };
  if (result.progress > 0) {
    state.vitProgress = applyProgress(state.vitProgress, result.progress);
  }
  return { state, settled: true, result };
}

/** 找出所有"已过完但未结算"的周，按时间顺序结算 */
function settleAllPendingWeeks(prev, today) {
  const currentWeek = startOfWeek(today);
  const state0 = prev.baseline ? prev : ensureBaseline(prev).state;
  if (!state0.baseline) return { state: state0, settledWeeks: [] };

  const rows = vitalRows(state0);
  if (rows.length === 0) return { state: state0, settledWeeks: [] };

  // 从第一行数据所在周开始
  let week = startOfWeek(rows[0].date);
  let state = state0;
  const done = [];
  let guard = 0;
  while (week < currentWeek && guard < 260) {
    guard += 1;
    const r = settleVitalWeek(state, week);
    if (r.settled) {
      state = r.state;
      done.push({ week, result: r.result });
    }
    week = addDays(week, 7);
  }
  return { state, settledWeeks: done };
}

/**
 * 六维状态快照。
 * VIT / INT 由体征与阅读算出；EFF / SOC / FIN / PSY 没有传感器可读，
 * 有打卡/待办记录时给出「近 7 天完成次数」的低置信度估算，没记录就还是中性 50 + inactive。
 */
function dimensionStates(state, today) {
  const t = today || todayStr();
  const vit = vitalsState(vitalRows(state), state.baseline, t);
  const int = intState(state.readings);
  const out = {
    VIT: { state: vit.state, confidence: vit.confidence, detail: vit },
    INT: { state: int.state, confidence: int.confidence, detail: int },
  };
  for (const key of ['EFF', 'SOC', 'FIN', 'PSY']) {
    if (tasks.taskActive(state, key)) {
      out[key] = {
        state: tasks.taskStateOf(state, key, t),
        confidence: tasks.ESTIMATE_CONFIDENCE,
        detail: {
          kind: 'task',
          count7: tasks.countInWindow(state, key, t),
          credit: tasks.creditOf(state, key),
        },
      };
    } else {
      out[key] = { state: NEUTRAL_STATE, confidence: 0, detail: null, inactive: true };
    }
  }
  return out;
}

module.exports = {
  emptyState,
  clone,
  applyReading,
  applyVitalDay,
  vitalRows,
  ensureBaseline,
  settleVitalWeek,
  settleAllPendingWeeks,
  dimensionStates,
  isWeekSettled,
  dayUsedExp,
  weekUsedExp,
  tierIndex,
};
