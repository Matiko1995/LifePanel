const test = require('node:test');
const assert = require('node:assert');
const tasks = require('../src/domain/tasks');
const actions = require('../src/domain/actions');
const selectors = require('../src/store/selectors');
const { addDays, startOfWeek } = require('../src/domain/dates');

const TODAY = '2026-12-14'; // 周一

function fresh() {
  return actions.emptyState();
}

function add(state, over) {
  return tasks.addTask(
    state,
    Object.assign(
      { title: '散步 30 分钟', kind: 'todo', dimension: 'PSY', effort: 'normal', id: 'task-' + Math.random().toString(36).slice(2) },
      over
    ),
    1000
  ).state;
}

function toggleAll(state, ids, today, now) {
  let s = state;
  const out = [];
  for (let i = 0; i < ids.length; i++) {
    const r = tasks.toggleTask(s, ids[i], today, now);
    s = r.state;
    out.push(r);
  }
  return { state: s, results: out };
}

test('新建任务：默认每日习惯 / 标准强度 +4 / 校验空标题与维度', () => {
  const r = tasks.addTask(fresh(), { title: '  喝水  ', kind: 'habit', dimension: 'VIT' }, 1000);
  assert.ok(r.task);
  assert.strictEqual(r.task.title, '喝水');
  assert.strictEqual(r.task.kind, 'habit');
  assert.strictEqual(r.task.exp, 4);
  assert.strictEqual(r.state.tasks.length, 1);

  assert.strictEqual(tasks.addTask(fresh(), { title: '  ', dimension: 'VIT' }).reason, 'empty_title');
  assert.strictEqual(tasks.addTask(fresh(), { title: 'x', dimension: 'NOPE' }).reason, 'bad_dimension');
});

test('习惯打卡：完成一次 +4，再点一次取消，进度归零', () => {
  let s = add(fresh(), { title: '读书', kind: 'habit', dimension: 'EFF', effort: 'normal' });
  const id = s.tasks[0].id;
  assert.strictEqual(s.tasks[0].exp, 4);

  let r = tasks.toggleTask(s, id, TODAY, 1000);
  assert.strictEqual(r.done, true);
  assert.strictEqual(r.exp, 4);
  assert.strictEqual(r.state.taskLog.length, 1);
  assert.strictEqual(tasks.creditOf(r.state, 'EFF'), 4);

  r = tasks.toggleTask(r.state, id, TODAY, 2000);
  assert.strictEqual(r.done, false);
  assert.strictEqual(r.state.taskLog.length, 0);
  assert.strictEqual(tasks.creditOf(r.state, 'EFF'), 0);
});

test('习惯按天：同一天只能打一次，换一天可以再打', () => {
  let s = add(fresh(), { title: '冥想', kind: 'habit', dimension: 'PSY' });
  const id = s.tasks[0].id;
  let r = tasks.toggleTask(s, id, TODAY, 1000);
  r = tasks.toggleTask(r.state, id, TODAY, 2000); // 同一天再点 = 取消
  assert.strictEqual(r.state.taskLog.length, 0);
  r = tasks.toggleTask(r.state, id, addDays(TODAY, 1), 3000);
  assert.strictEqual(r.done, true);
  assert.strictEqual(r.state.taskLog.length, 1);
  assert.strictEqual(r.state.taskLog[0].date, addDays(TODAY, 1));
});

test('待办：完成一次后不能再重复完成；点一次取消', () => {
  let s = add(fresh(), { title: '约体检', kind: 'todo', dimension: 'SOC' });
  const id = s.tasks[0].id;
  let r = tasks.toggleTask(s, id, TODAY, 1000);
  assert.strictEqual(r.done, true);
  assert.strictEqual(tasks.isTodoDone(r.state, id), true);
  r = tasks.toggleTask(r.state, id, addDays(TODAY, 1), 2000);
  assert.strictEqual(r.done, false);
  assert.strictEqual(r.state.taskLog.length, 0);
});

test('每日上限 12：第 4 个 +4 的任务不再入账，并给出 daily 原因', () => {
  let s = fresh();
  const ids = [];
  for (let i = 0; i < 4; i++) {
    s = add(s, { title: '专注 ' + i, kind: 'habit', dimension: 'EFF', exp: 4, id: 'h' + i });
    ids.push('h' + i);
  }
  const out = toggleAll(s, ids, TODAY, 1000);
  const credited = out.results.map((r) => r.exp);
  assert.deepStrictEqual(credited, [4, 4, 4, 0]);
  assert.strictEqual(out.results[3].cappedReason, 'daily');
  assert.strictEqual(tasks.creditOf(out.state, 'EFF'), 12);
});

test('取消一条后重算：被上限压掉的记录会把额度还回来', () => {
  let s = fresh();
  s = add(s, { title: 'A', kind: 'habit', dimension: 'FIN', exp: 8, id: 'a' });
  s = add(s, { title: 'B', kind: 'habit', dimension: 'FIN', exp: 4, id: 'b' });
  s = add(s, { title: 'C', kind: 'habit', dimension: 'FIN', exp: 4, id: 'c' });
  let out = toggleAll(s, ['a', 'b', 'c'], TODAY, 1000);
  assert.deepStrictEqual(out.results.map((r) => r.exp), [8, 4, 0]);
  // 取消 A：B、C 重新入账 → 4 + 4 = 8
  const undo = tasks.toggleTask(out.state, 'a', TODAY, 2000);
  assert.strictEqual(tasks.creditOf(undo.state, 'FIN'), 8);
  assert.strictEqual(undo.state.taskLog.length, 2);
});

test('每周上限 55：同一周累计到 55 后停止；跨周重新计', () => {
  let state = fresh();
  state = add(state, { title: 'A', kind: 'habit', dimension: 'EFF', exp: 6, id: 'a' });
  state = add(state, { title: 'B', kind: 'habit', dimension: 'EFF', exp: 6, id: 'b' });
  let total = 0;
  const weekStart = startOfWeek(TODAY); // 周一
  for (let d = 0; d < 5; d++) {
    for (const id of ['a', 'b']) {
      const r = tasks.toggleTask(state, id, addDays(weekStart, d), 1000 + d * 10 + (id === 'a' ? 0 : 1));
      state = r.state;
      total += r.exp;
    }
  }
  assert.strictEqual(total, 55, '5 天 ×12 但周上限 55');
  assert.strictEqual(tasks.creditOf(state, 'EFF'), 55);
  // 下周一重新计
  const next = tasks.toggleTask(state, 'a', addDays(weekStart, 7), 9000);
  assert.strictEqual(next.exp, 6);
});

test('INT 与阅读共用同一份额度：当天阅读已占 10，任务只能再入 2', () => {
  let s = add(fresh(), { title: '读书 30 分钟', kind: 'todo', dimension: 'INT', exp: 4, id: 'i1' });
  s.readingLog = [{ date: TODAY, themeId: 't05', minutes: 50, exp: 10 }];
  const r = tasks.toggleTask(s, 'i1', TODAY, 1000);
  assert.strictEqual(r.exp, 2);
  assert.strictEqual(actions.dayUsedExp(r.state, TODAY), 12);
  assert.strictEqual(tasks.creditOf(r.state, 'INT'), 2);
});

test('VIT 用手动兜底口径：单日上限 6、周上限 24', () => {
  let s = fresh();
  s = add(s, { title: '拉伸', kind: 'habit', dimension: 'VIT', exp: 4, id: 'v1' });
  s = add(s, { title: '散步', kind: 'habit', dimension: 'VIT', exp: 4, id: 'v2' });
  const out = toggleAll(s, ['v1', 'v2'], TODAY, 1000);
  assert.deepStrictEqual(out.results.map((r) => r.exp), [4, 2]);
  assert.strictEqual(tasks.creditOf(out.state, 'VIT'), 6);
});

test('连续天数：今天已打卡数到今天；今天没打从昨天数，不算断签', () => {
  let s = add(fresh(), { title: '早睡', kind: 'habit', dimension: 'VIT' });
  const id = s.tasks[0].id;
  s = tasks.toggleTask(s, id, addDays(TODAY, -2), 1000).state;
  s = tasks.toggleTask(s, id, addDays(TODAY, -1), 1100).state;
  assert.strictEqual(tasks.streakOf(s, id, TODAY), 2, '今天没打也数到昨天');
  s = tasks.toggleTask(s, id, TODAY, 1200).state;
  assert.strictEqual(tasks.streakOf(s, id, TODAY), 3);
});

test('EFF/SOC/FIN/PSY：没记录时待接入（中性 50），完成一次后接入并按次数估状态', () => {
  let s = fresh();
  let v = selectors.derive(s, TODAY);
  assert.strictEqual(v.cards.find((c) => c.key === 'EFF').inactive, true);
  assert.strictEqual(v.states.EFF, 50);

  s = add(s, { title: '专注', kind: 'habit', dimension: 'EFF', exp: 4, id: 'e1' });
  v = selectors.derive(s, TODAY);
  assert.strictEqual(v.cards.find((c) => c.key === 'EFF').inactive, true, '还没完成不算接入');

  s = tasks.toggleTask(s, 'e1', TODAY, 1000).state;
  v = selectors.derive(s, TODAY);
  const card = v.cards.find((c) => c.key === 'EFF');
  assert.strictEqual(card.inactive, false);
  assert.strictEqual(v.states.EFF, 56, '近 7 天 1 次 → 56');
  assert.strictEqual(card.progress, 4);
  assert.ok(card.tierName, '有段位名');
  assert.strictEqual(card.confidence, tasks.ESTIMATE_CONFIDENCE);
});

test('近 7 天窗口以外的记录不再计入状态估算，但进度保留', () => {
  let s = add(fresh(), { title: '记账', kind: 'habit', dimension: 'FIN', exp: 4, id: 'f1' });
  s = tasks.toggleTask(s, 'f1', addDays(TODAY, -10), 1000).state;
  const v = selectors.derive(s, TODAY);
  assert.strictEqual(v.cards.find((c) => c.key === 'FIN').inactive, false, '历史记录让维度保持接入');
  assert.strictEqual(v.states.FIN, 50, '窗口内 0 次 → 中性 50');
  assert.strictEqual(tasks.creditOf(s, 'FIN'), 4, '进度不受窗口影响');
});

test('INT 进度：阅读进度与打卡进度叠加', () => {
  let s = fresh();
  s.intProgress = { tier: 0, progress: 10 };
  s = add(s, { title: '读书', kind: 'todo', dimension: 'INT', exp: 4, id: 'i2' });
  s = tasks.toggleTask(s, 'i2', TODAY, 1000).state;
  const v = selectors.derive(s, TODAY);
  assert.strictEqual(v.tiers.INT.progress, 14);
});

test('删除任务：任务与记录一起清掉，进度重算', () => {
  let s = add(fresh(), { title: '记账', kind: 'habit', dimension: 'FIN', exp: 4, id: 'f1' });
  s = tasks.toggleTask(s, 'f1', TODAY, 1000).state;
  assert.strictEqual(tasks.creditOf(s, 'FIN'), 4);
  const r = tasks.removeTask(s, 'f1');
  assert.strictEqual(r.changed, true);
  assert.strictEqual(r.state.tasks.length, 0);
  assert.strictEqual(r.state.taskLog.length, 0);
  assert.strictEqual(tasks.creditOf(r.state, 'FIN'), 0);
  assert.strictEqual(selectors.derive(r.state, TODAY).cards.find((c) => c.key === 'FIN').inactive, true);
});

test('summary：今日完成数与入账进度', () => {
  let s = add(fresh(), { title: 'A', kind: 'habit', dimension: 'EFF', exp: 4, id: 'a' });
  s = add(s, { title: 'B', kind: 'todo', dimension: 'EFF', exp: 4, id: 'b' });
  s = add(s, { title: 'C', kind: 'todo', dimension: 'EFF', exp: 4, id: 'c' });
  s = tasks.toggleTask(s, 'a', TODAY, 1000).state;
  s = tasks.toggleTask(s, 'b', TODAY, 1100).state;
  const sum = tasks.summary(s, TODAY);
  assert.strictEqual(sum.habits, 1);
  assert.strictEqual(sum.doneHabits, 1);
  assert.strictEqual(sum.todos, 2);
  assert.strictEqual(sum.openTodos, 1);
  assert.strictEqual(sum.doneToday, 2);
  assert.strictEqual(sum.expToday, 8);
});

test('toggleTask 不修改传入的 state（纯函数）', () => {
  let s = add(fresh(), { title: 'A', kind: 'habit', dimension: 'EFF', exp: 4, id: 'a' });
  const snapshot = JSON.stringify(s);
  tasks.toggleTask(s, 'a', TODAY, 1000);
  tasks.removeTask(s, 'a');
  assert.strictEqual(JSON.stringify(s), snapshot);
});

test('未知任务 id：不抛异常，changed=false', () => {
  const s = fresh();
  const r = tasks.toggleTask(s, 'nope', TODAY, 1000);
  assert.strictEqual(r.changed, false);
  assert.strictEqual(r.state, s);
});
