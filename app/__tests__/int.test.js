const test = require('node:test');
const assert = require('node:assert');
const int = require('../src/domain/intEngine');
const { INT_CONFIG } = require('../src/domain/formulas');
const { THEMES, LINES, TOTAL_MINUTES } = require('../src/domain/themes');

test('书单骨架：34 个章节，覆盖三条线', () => {
  assert.strictEqual(THEMES.length, 34);
  assert.deepStrictEqual(
    THEMES.map((t) => t.no),
    Array.from({ length: 34 }, (_, i) => i + 1)
  );
  const counts = {};
  for (const l of LINES) counts[l.key] = THEMES.filter((t) => t.line === l.key).length;
  assert.strictEqual(counts.invest, 6);
  assert.strictEqual(counts.code, 4);
  assert.strictEqual(counts.general, 24);
  assert.strictEqual(counts.invest + counts.code + counts.general, 34);
  assert.ok(TOTAL_MINUTES > 2000, '全书估算时长应在 2000 分钟以上，实际 ' + TOTAL_MINUTES);
});

test('主题分：只读不评，最高只能拿 60', () => {
  const theme = THEMES[0];
  const read = { minutes: theme.minutes, rating: null };
  assert.strictEqual(int.themeScore(theme, read, INT_CONFIG), 60);
});

test('主题分：读完 + 自评 5 分 = 100', () => {
  const theme = THEMES[0];
  const read = { minutes: theme.minutes, rating: 5 };
  assert.strictEqual(int.themeScore(theme, read, INT_CONFIG), 100);
});

test('主题分：读一半 + 自评 3 分 = 30 + 20 = 50', () => {
  const theme = THEMES[0];
  const read = { minutes: theme.minutes / 2, rating: 3 };
  assert.strictEqual(int.themeScore(theme, read, INT_CONFIG), 50);
});

test('阅读时长超过主题总量时封顶到 100', () => {
  const theme = THEMES[0];
  const read = { minutes: theme.minutes * 3, rating: 5 };
  assert.strictEqual(int.themeScore(theme, read, INT_CONFIG), 100);
});

test('完全没有记录 → 中性 50 分、置信度 0（不能显示 0 分，也不能假装会）', () => {
  const s = int.intState({});
  assert.strictEqual(s.state, 50);
  assert.strictEqual(s.confidence, 0);
});

test('只读通识线 → 投资与编程线为 0，综合被拉低（偏科要看得见）', () => {
  const t = THEMES.find((x) => x.line === 'general');
  const s = int.intState({ [t.id]: { minutes: t.minutes, rating: 5 } });
  assert.ok(s.lines.invest.score === 0);
  assert.ok(s.lines.code.score === 0);
  assert.ok(s.lines.general.score > 0);
  // 0.3 权重 × 高分
  assert.ok(s.state > 20 && s.state < 35, '实际 ' + s.state);
});

test('三条线都读到满分 → 综合接近 100', () => {
  const readings = {};
  for (const t of THEMES) readings[t.id] = { minutes: t.minutes, rating: 5 };
  const s = int.intState(readings);
  assert.ok(s.state > 99, '实际 ' + s.state);
});

test('打卡 EXP：30 分钟 = 6，当日封顶 12', () => {
  assert.strictEqual(int.expForReading(30, 0), 6);
  assert.strictEqual(int.expForReading(30, 9), 3);
  assert.strictEqual(int.expForReading(30, 12), 0);
  assert.strictEqual(int.expForReading(600, 0), 12);
});

test('合并阅读记录：分钟累加且不超过主题总量，自评可后补', () => {
  const t = THEMES[0];
  let r = int.mergeReading({}, t.id, { minutes: 20, rating: null }, 1);
  assert.strictEqual(r[t.id].minutes, 20);
  r = int.mergeReading(r, t.id, { minutes: 30, rating: 4 }, 2);
  assert.strictEqual(r[t.id].minutes, 50);
  assert.strictEqual(r[t.id].rating, 4);
  r = int.mergeReading(r, t.id, { minutes: 99999, rating: 4 }, 3);
  assert.strictEqual(r[t.id].minutes, t.minutes);
});

test('进度快照的百分比 = 已读 / 全书总量', () => {
  const t = THEMES[0];
  const s = int.intSummary({ [t.id]: { minutes: t.minutes, rating: 5 } });
  assert.strictEqual(s.readMin, t.minutes);
  assert.strictEqual(s.totalMin, TOTAL_MINUTES);
  assert.ok(Math.abs(s.percent - (t.minutes / TOTAL_MINUTES) * 100) < 0.05);
});
