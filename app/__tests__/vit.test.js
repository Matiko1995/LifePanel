const test = require('node:test');
const assert = require('node:assert');
const vit = require('../src/domain/vitEngine');
const { VIT_PROGRESS } = require('../src/domain/formulas');

/** 造一批等值体征行 */
function days(n, base, overrides) {
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push(
      Object.assign(
        {
          date: '2026-11-' + String(10 + i).padStart(2, '0'),
          rhr: base.rhr,
          hrv: base.hrv,
          spo2: base.spo2,
          sleepMin: base.sleepMin,
          sleepOnsetMin: base.sleepOnsetMin,
          steps: base.steps,
        },
        overrides || {}
      )
    );
  }
  return out;
}

const BASE = { rhr: 60, hrv: 40, spo2: 97, sleepMin: 450, sleepOnsetMin: 300, steps: 8000 };

test('基线：不足 7 天不建立，只能算校准中', () => {
  const b = vit.buildBaseline(days(6, BASE));
  assert.strictEqual(b.ok, false);
  assert.strictEqual(b.reason, 'calibrating');
  assert.strictEqual(b.sampleDays, 6);
});

test('基线：满 7 天建立，且用中位数——一个极端值带不偏', () => {
  const rows = days(7, BASE);
  rows[3].rhr = 200; // 异常值
  const b = vit.buildBaseline(rows);
  assert.strictEqual(b.ok, true);
  assert.strictEqual(b.sampleDays, 7);
  assert.strictEqual(b.values.rhr, 60, '中位数应仍是 60，实际 ' + b.values.rhr);
  assert.strictEqual(b.values.hrv, 40);
  assert.strictEqual(b.values.steps, 8000);
});

test('基线重估：0.7 旧 + 0.3 新，慢速滑动', () => {
  const prev = { ok: true, values: { rhr: 60, hrv: 40, spo2: 97, sleepMin: 450, sleepOnsetMin: 300, steps: 8000 }, version: 1 };
  const recent = days(7, Object.assign({}, BASE, { rhr: 70 }));
  const nb = vit.nextBaseline(prev, recent);
  assert.strictEqual(nb.version, 2);
  assert.strictEqual(Math.round(nb.values.rhr * 10) / 10, 63); // 60*0.7 + 70*0.3
});

test('无数据时状态 = 中性 50，置信度 0', () => {
  const s = vit.vitalsState([], null, '2026-11-20');
  assert.strictEqual(s.state, 50);
  assert.strictEqual(s.confidence, 0);
});

test('血氧低于 90 的读数被剔除，不参与计分也不显示为危险', () => {
  const rows = days(14, Object.assign({}, BASE, { spo2: 88 }));
  const b = vit.buildBaseline(days(7, BASE));
  const s = vit.vitalsState(rows, b, '2026-11-23');
  assert.strictEqual(s.metrics.spo2.score, null, '血氧应被 guard 剔除');
  assert.ok(s.state > 0 && s.state <= 100);
  assert.ok(s.confidence < 1, '剔除一项后置信度应下降，实际 ' + s.confidence);
});

test('周结算：完全维持 → +12', () => {
  const b = vit.buildBaseline(days(7, BASE));
  const r = vit.settleWeek(days(7, BASE), b);
  assert.strictEqual(r.reason, 'maintain');
  assert.strictEqual(r.progress, 12);
  assert.strictEqual(r.weightedTrend, 0);
});

test('周结算：静息心率改善 10% → 12 + 2×2.5 = 17', () => {
  const b = vit.buildBaseline(days(7, BASE));
  const week = days(7, Object.assign({}, BASE, { rhr: 54 })); // 60→54 即向好 10%
  const r = vit.settleWeek(week, b);
  assert.strictEqual(r.reason, 'improved');
  // 只有 rhr 变化：权重 0.25 / 参与周结算的总权重 0.90 = 2.78%
  // （sleepReg 的 0.10 不进周结算，见 vitEngine 注释）
  // 进度 = 12 + 2 × 2.78 = 17.6
  assert.strictEqual(r.progress, 17.6);
});

test('周结算：全面改善 20% → 封顶 24，不会一键升级', () => {
  const b = vit.buildBaseline(days(7, BASE));
  const week = days(
    7,
    Object.assign({}, BASE, {
      rhr: 48,
      hrv: 48,
      spo2: 100,
      sleepMin: 540,
      steps: 9600,
    })
  );
  const r = vit.settleWeek(week, b);
  assert.strictEqual(r.progress, VIT_PROGRESS.weeklyCap);
});

test('周结算：变差 → +0，且不倒扣', () => {
  const b = vit.buildBaseline(days(7, BASE));
  const week = days(7, Object.assign({}, BASE, { rhr: 66 }));
  const r = vit.settleWeek(week, b);
  assert.strictEqual(r.reason, 'declined');
  assert.strictEqual(r.progress, 0);
});

test('周结算：本周只有 3 天数据 → 数据缺口，不给分（不看数据 ≠ 维持）', () => {
  const b = vit.buildBaseline(days(7, BASE));
  const r = vit.settleWeek(days(3, BASE), b);
  assert.strictEqual(r.reason, 'data_gap');
  assert.strictEqual(r.progress, 0);
});

test('周结算：整天不动（步数不到基线 60%）→ 即使指标没退也不给维持分', () => {
  const b = vit.buildBaseline(days(7, BASE));
  const week = days(7, Object.assign({}, BASE, { steps: 4000 })); // 50%
  const r = vit.settleWeek(week, b);
  assert.strictEqual(r.reason, 'declined');
  assert.strictEqual(r.progress, 0);
});

test('周结算：没有基线 → 不结算，也不给分', () => {
  const r = vit.settleWeek(days(7, BASE), null);
  assert.strictEqual(r.reason, 'no_baseline');
  assert.strictEqual(r.progress, 0);
});

test('睡前时刻换算：23:30 不应回绕', () => {
  assert.strictEqual(vit.onsetFromTime('2026-11-20', 23, 30), 330);
  assert.strictEqual(vit.onsetFromTime('2026-11-20', 0, 30), 390);
  assert.strictEqual(vit.onsetFromTime('2026-11-20', 18, 0), 0);
});

test('年龄段分段', () => {
  const now = new Date('2026-06-01');
  assert.strictEqual(vit.ageBand(2000, now), '20-29');
  assert.strictEqual(vit.ageBand(1990, now), '30-39');
  assert.strictEqual(vit.ageBand(1980, now), '40-49');
  assert.strictEqual(vit.ageBand(1965, now), '60+');
});
