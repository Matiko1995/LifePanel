const { TIER_UP_COST, tierName } = require('./dimensions');
const { clamp, stdev } = require('./util');

/** {tier, progress} → 连续阶指数，用于比较 */
function tierIndex(t) {
  return (t ? t.tier : 0) * TIER_UP_COST + (t ? t.progress : 0);
}

/**
 * 累加进度并处理转阶。
 * 溢出最多带 20 进下一段（《设计规范》§4.5.2）。
 */
function applyProgress(state, addExp) {
  const cur = state || { tier: 0, progress: 0 };
  const overflowCap = 20;
  let tier = cur.tier || 0;
  let progress = (cur.progress || 0) + Math.max(0, addExp || 0);

  while (progress >= TIER_UP_COST) {
    progress -= TIER_UP_COST;
    tier += 1;
  }
  // 日常累加不封顶溢出（进度本身就是连续值）；
  // "溢出最多带 20" 只适用于一次性奖励，见 addBonus。
  return { tier, progress: clamp(progress, 0, TIER_UP_COST) };
}

/** 一次性奖励（如转阶奖励）：溢出最多带 20 */
function addBonus(state, amount) {
  const cur = state || { tier: 0, progress: 0 };
  let tier = cur.tier || 0;
  let progress = (cur.progress || 0) + Math.max(0, amount || 0);
  if (progress >= TIER_UP_COST) {
    tier += 1;
    progress = Math.min(20, progress - TIER_UP_COST);
  }
  return { tier, progress };
}

/**
 * 角色等级 = 短板口径：最弱两维的阶指数平均。
 * 只统计"已接入"的维度——未接入不是"弱"，是"没有"，不该拖累等级。
 */
function characterLevel(tierStates, activeKeys) {
  const keys = activeKeys && activeKeys.length ? activeKeys : Object.keys(tierStates || {});
  const idx = keys
    .map((k) => tierIndex(tierStates[k]))
    .sort((a, b) => a - b);
  if (idx.length === 0) return 0;
  const take = idx.length >= 2 ? (idx[0] + idx[1]) / 2 : idx[0];
  return Math.floor(take / TIER_UP_COST);
}

function levelLabel(level) {
  return !level || level <= 0 ? '未觉醒' : 'Lv.' + level;
}

/** 均衡度 = 100 − 2.5 × 六维状态标准差（离散度，不是加总） */
function balance(states, activeKeys) {
  const keys = activeKeys && activeKeys.length ? activeKeys : Object.keys(states || {});
  const vals = keys.map((k) => states[k]).filter((v) => typeof v === 'number');
  if (vals.length < 2) return 100;
  return Math.round(clamp(100 - 2.5 * stdev(vals), 0, 100));
}

/** 段位展示名：T1「有常」+ 进度 */
function tierLabel(dimKey, t) {
  const tier = t ? t.tier : 0;
  return tierName(dimKey, tier);
}

module.exports = {
  tierIndex,
  applyProgress,
  addBonus,
  characterLevel,
  levelLabel,
  balance,
  tierLabel,
};
