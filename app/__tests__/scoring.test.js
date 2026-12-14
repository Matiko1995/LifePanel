const test = require('node:test');
const assert = require('node:assert');
const scoring = require('../src/domain/scoring');
const { tierName, DIMENSIONS } = require('../src/domain/dimensions');

test('进度累加到 100 自动转阶', () => {
  let s = { tier: 0, progress: 95 };
  s = scoring.applyProgress(s, 10);
  assert.strictEqual(s.tier, 1);
  assert.strictEqual(s.progress, 5);
});

test('一次加 250 直接跨两阶', () => {
  const s = scoring.applyProgress({ tier: 0, progress: 0 }, 250);
  assert.strictEqual(s.tier, 2);
  assert.strictEqual(s.progress, 50);
});

test('一次性奖励的溢出最多带 20', () => {
  const s = scoring.addBonus({ tier: 0, progress: 90 }, 50);
  assert.strictEqual(s.tier, 1);
  assert.strictEqual(s.progress, 20);
});

test('角色等级只算已接入的维度（未接入不是"弱"）', () => {
  const tiers = {
    VIT: { tier: 1, progress: 50 }, // 150
    INT: { tier: 1, progress: 70 }, // 170
    EFF: { tier: 0, progress: 0 },
    SOC: { tier: 0, progress: 0 },
    FIN: { tier: 0, progress: 0 },
    PSY: { tier: 0, progress: 0 },
  };
  // 只用 VIT/INT：最弱两个 150 与 170 平均 160 → Lv.1
  assert.strictEqual(scoring.characterLevel(tiers, ['VIT', 'INT']), 1);
  // 算上全部六维就会被四个 0 拖成 Lv.0
  assert.strictEqual(scoring.characterLevel(tiers, null), 0);
});

test('等级标签：0 级显示「未觉醒」而不是 Lv.0', () => {
  assert.strictEqual(scoring.levelLabel(0), '未觉醒');
  assert.strictEqual(scoring.levelLabel(3), 'Lv.3');
});

test('均衡度是离散度，不是加总', () => {
  const even = scoring.balance({ VIT: 60, INT: 60 }, ['VIT', 'INT']);
  const skewed = scoring.balance({ VIT: 90, INT: 30 }, ['VIT', 'INT']);
  assert.strictEqual(even, 100);
  assert.ok(skewed < even);
});

test('称号表：T1 体能是「有常」，不出现运动项目', () => {
  assert.strictEqual(tierName('VIT', 1), '有常');
  assert.strictEqual(tierName('VIT', 2), '蓄势');
  assert.strictEqual(tierName('INT', 1), '行家');
  const all = DIMENSIONS.map((d) => [0, 1, 2, 3, 4].map((t) => tierName(d.key, t))).flat().join('');
  ['跑者', '铁人', '山行者'].forEach((word) => {
    assert.ok(!all.includes(word), '称号里不应出现运动项目词：' + word);
  });
});

test('六维顺序与设计规范一致', () => {
  assert.deepStrictEqual(
    DIMENSIONS.map((d) => d.key),
    ['VIT', 'EFF', 'SOC', 'FIN', 'PSY', 'INT']
  );
});
