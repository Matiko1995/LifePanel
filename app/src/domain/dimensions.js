/**
 * 六维定义。顺序即雷达图从 12 点方向顺时针的顺序。
 * 与《设计规范》§4.2 一致：VIT → EFF → SOC → FIN → PSY → INT
 *
 * MVP 只启用 VIT（体能，自动同步）与 INT（学识，手动打卡）；
 * 其余四维在界面上显示为「待接入」，不做假分数。
 */
const DIMENSIONS = [
  { key: 'VIT', name: '体能', color: '#FF6752', icon: 'heart' },
  { key: 'EFF', name: '效率', color: '#17D3D8', icon: 'bolt' },
  { key: 'SOC', name: '社交', color: '#FFC247', icon: 'users' },
  { key: 'FIN', name: '财务', color: '#2FD07B', icon: 'chart' },
  { key: 'PSY', name: '心理', color: '#A96BFF', icon: 'ripple' },
  { key: 'INT', name: '学识', color: '#4C8DFF', icon: 'book' },
];

/** MVP 已接入的维度 */
const ACTIVE_DIMENSIONS = ['VIT', 'INT'];

/** 段位称号（T0–T4），与《设计规范》§4.5.1 一致 */
const TIER_NAMES = {
  VIT: ['初动者', '有常', '蓄势', '坚韧', '常青'],
  INT: ['初学者', '行家', '博学者', '洞见者', '通儒'],
  EFF: ['行动者', '专注者', '深度工者', '心流', '无我'],
  SOC: ['熟人', '相识', '知交', '人脉节点', '引力'],
  FIN: ['记账人', '储蓄者', '投资者', '自由人', '复利'],
  PSY: ['观察者', '觉察者', '定心者', '泰山', '澄明'],
};

const TIER_UP_COST = 100; // 每段 100 进度
const TIER_MAX = 4;       // T4 之后不再新增称号，只加罗马数字

function dimByKey(key) {
  return DIMENSIONS.find((d) => d.key === key) || null;
}

function tierName(dimKey, tier) {
  const names = TIER_NAMES[dimKey] || [];
  if (tier < names.length) return names[tier];
  const last = names[names.length - 1] || dimKey;
  const roman = ['', ' II', ' III', ' IV', ' V', ' VI'][tier - names.length + 1] || '';
  return last + roman;
}

module.exports = {
  DIMENSIONS,
  ACTIVE_DIMENSIONS,
  TIER_NAMES,
  TIER_UP_COST,
  TIER_MAX,
  dimByKey,
  tierName,
};
