const test = require('node:test');
const assert = require('node:assert');
const actions = require('../src/domain/actions');
const { addDays, startOfWeek } = require('../src/domain/dates');
const { THEMES } = require('../src/domain/themes');

const BASE = { rhr: 60, hrv: 40, spo2: 97, sleepMin: 450, sleepOnsetMin: 300, steps: 8000 };

function seedVitals(state, fromDate, days) {
  let s = state;
  for (let i = 0; i < days; i++) {
    const date = addDays(fromDate, i);
    s = actions.applyVitalDay(s, Object.assign({ date }, BASE));
  }
  return s;
}

test('记录一次阅读：写入明细、加 EXP、推进进度', () => {
  const st = actions.emptyState();
  const theme = THEMES[0];
  const r = actions.applyReading(st, { themeId: theme.id, minutes: 30, rating: 4, now: new Date('2026-11-20T10:00:00') });
  assert.strictEqual(r.exp, 6); // 30 分钟 / 5
  assert.strictEqual(r.state.readings[theme.id].minutes, 30);
  assert.strictEqual(r.state.readings[theme.id].rating, 4);
  assert.strictEqual(r.state.intProgress.progress, 6);
  assert.strictEqual(r.state.readingLog.length, 1);
});

test('同一天读太多次：触发当日上限 12，第 3 次不再加分', () => {
  const theme = THEMES[0];
  let st = actions.emptyState();
  const day = new Date('2026-11-20T09:00:00');
  const r1 = actions.applyReading(st, { themeId: theme.id, minutes: 60, rating: 5, now: day });
  const r2 = actions.applyReading(r1.state, { themeId: THEMES[1].id, minutes: 60, rating: 5, now: day });
  assert.strictEqual(r1.exp, 12);
  assert.strictEqual(r2.exp, 0);
  assert.strictEqual(r2.reason, 'daily_cap');
});

test('阅读分钟数不会超过该主题的总量', () => {
  const theme = THEMES[0];
  let st = actions.emptyState();
  const r = actions.applyReading(st, { themeId: theme.id, minutes: 99999, rating: 5, now: new Date('2026-11-20T09:00:00') });
  assert.strictEqual(r.state.readings[theme.id].minutes, theme.minutes);
  assert.strictEqual(r.credited, theme.minutes);
});

test('基线：攒够 7 天自动建立，并把校准状态置为 ready', () => {
  let st = actions.emptyState();
  st = seedVitals(st, '2026-11-01', 7);
  const r = actions.ensureBaseline(st);
  assert.strictEqual(r.created, true);
  assert.strictEqual(r.state.calibration.status, 'ready');
  assert.strictEqual(r.state.baseline.values.rhr, 60);
  assert.strictEqual(r.state.baseline.sampleDays, 7);
});

test('基线：只有 6 天时不建立', () => {
  let st = actions.emptyState();
  st = seedVitals(st, '2026-11-01', 6);
  const r = actions.ensureBaseline(st);
  assert.strictEqual(r.created, false);
  assert.strictEqual(r.state.baseline, null);
});

test('周结算：两个完整周各 +12，进度累计 24', () => {
  const today = '2026-11-23'; // 周一
  let st = actions.emptyState();
  st = seedVitals(st, addDays(startOfWeek(today), -14), 14);
  const r = actions.settleAllPendingWeeks(st, today);
  assert.strictEqual(r.settledWeeks.length, 2);
  assert.strictEqual(r.state.vitProgress.progress, 24);
  assert.strictEqual(r.state.vitProgress.tier, 0);
});

test('周结算幂等：再跑一次不重复加分', () => {
  const today = '2026-11-23';
  let st = actions.emptyState();
  st = seedVitals(st, addDays(startOfWeek(today), -14), 14);
  const r1 = actions.settleAllPendingWeeks(st, today);
  const before = r1.state.vitProgress.progress;
  const r2 = actions.settleAllPendingWeeks(r1.state, today);
  assert.strictEqual(r2.settledWeeks.length, 0);
  assert.strictEqual(r2.state.vitProgress.progress, before);
});

test('当前这一周不会被提前结算', () => {
  const today = '2026-11-25'; // 周三
  let st = actions.emptyState();
  st = seedVitals(st, '2026-11-16', 10); // 含本周一~周三
  const r = actions.settleAllPendingWeeks(st, today);
  const thisWeek = startOfWeek(today);
  assert.strictEqual(r.state.vitalWeeks[thisWeek], undefined, '本周不应被结算');
});

test('没有基线就不结算，也不会崩', () => {
  let st = actions.emptyState();
  st = seedVitals(st, '2026-11-20', 3);
  const r = actions.settleAllPendingWeeks(st, '2026-11-23');
  assert.strictEqual(r.settledWeeks.length, 0);
  assert.strictEqual(r.state.vitProgress.progress, 0);
});

test('六维状态：未接入的四维不做假分，标 inactive', () => {
  const st = actions.emptyState();
  const dims = actions.dimensionStates(st, '2026-11-23');
  assert.strictEqual(dims.VIT.state, 50); // 无数据 → 中性
  assert.strictEqual(dims.INT.state, 50);
  assert.strictEqual(dims.EFF.inactive, true);
  assert.strictEqual(dims.SOC.inactive, true);
  assert.strictEqual(dims.FIN.inactive, true);
  assert.strictEqual(dims.PSY.inactive, true);
});
