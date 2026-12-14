/**
 * 数值配置（全部是"产品参数"，不是医学结论）。
 * 与《设计规范》§4.3 / §4.4 / §4.4.4 对应。
 */

/** 分段线性插值：anchors = [[x, y], ...]，x 递增 */
function interpolate(anchors, x) {
  if (!anchors || anchors.length === 0) return 50;
  if (x <= anchors[0][0]) return anchors[0][1];
  const last = anchors[anchors.length - 1];
  if (x >= last[0]) return last[1];
  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    if (x >= a[0] && x <= b[0]) {
      const t = (x - a[0]) / (b[0] - a[0] || 1);
      return a[1] + t * (b[1] - a[1]);
    }
  }
  return last[1];
}

/**
 * 体征指标定义。
 * direction: higher_better / lower_better / optimal（看是否贴近基线）
 * unit 只用于展示。
 */
const VITAL_METRICS = {
  rhr: {
    name: '静息心率',
    unit: 'bpm',
    weight: 0.25,
    direction: 'lower_better',
    // U 型：过低（心动过缓）同样不给满分
    anchors: [
      [40, 70],
      [45, 88],
      [50, 96],
      [52, 100],
      [58, 86],
      [65, 72],
      [75, 55],
      [85, 35],
      [100, 10],
    ],
    guard: { below: 45, above: 100, action: 'exclude' },
  },
  hrv: {
    name: 'HRV',
    unit: 'ms',
    weight: 0.2,
    direction: 'higher_better',
    relative: true, // 只能用相对基线的变化，绝对值跨人不可比
    anchors: [
      [-0.2, 30],
      [-0.1, 55],
      [0, 75],
      [0.05, 88],
      [0.15, 100],
      [0.25, 100],
    ],
  },
  sleep: {
    name: '睡眠',
    unit: 'h',
    weight: 0.2,
    direction: 'optimal',
    anchors: [
      [5, 20],
      [6, 45],
      [7, 80],
      [7.5, 92],
      [8, 100],
      [9, 90],
      [10, 70],
    ],
  },
  sleepReg: {
    name: '入睡规律',
    unit: 'min',
    weight: 0.1,
    direction: 'lower_better',
    anchors: [
      [30, 100],
      [45, 85],
      [60, 65],
      [90, 40],
      [120, 20],
    ],
  },
  spo2: {
    name: '血氧',
    unit: '%',
    weight: 0.1,
    direction: 'higher_better',
    anchors: [
      [90, 10],
      [93, 40],
      [95, 65],
      [97, 88],
      [98, 100],
    ],
    guard: { below: 90, action: 'exclude' },
  },
  steps: {
    name: '活动',
    unit: '步',
    weight: 0.15,
    direction: 'higher_better',
    anchors: [
      [2000, 20],
      [4000, 40],
      [6000, 65],
      [8000, 88],
      [9000, 100],
      [12000, 100],
    ],
  },
};

/** 生理峰值：State = 100 的锚点（按年龄段） */
const PEAKS = {
  '20-29': { rhr: 52, sleepH: 8.0, spo2: 98, steps: 9000, hrvRel: 0.15 },
  '30-39': { rhr: 53, sleepH: 8.0, spo2: 98, steps: 9000, hrvRel: 0.12 },
  '40-49': { rhr: 55, sleepH: 7.8, spo2: 98, steps: 8500, hrvRel: 0.1 },
  '50-59': { rhr: 57, sleepH: 7.5, spo2: 97, steps: 8000, hrvRel: 0.08 },
  '60+': { rhr: 59, sleepH: 7.5, spo2: 97, steps: 7500, hrvRel: 0.08 },
};

const VIT_PROGRESS = {
  minValidDays: 4,            // 本周至少 4 天有数据
  minStepRatioToBaseline: 0.6,// 日均步数不得低于基线 60%（防躺平）
  maintainThreshold: -0.02,   // 周趋势 ≥ -2% 视为维持
  maintainPoints: 12,         // 维持分
  improvePerPercent: 2,       // 每改善 1% 再加 2
  improveCap: 12,             // 改善部分封顶
  weeklyCap: 24,              // 周封顶
  metricClamp: 0.3,           // 单指标趋势截断 ±30%
};

const INT_CONFIG = {
  /**
   * 加权模式：
   *  - 'content'（MVP 默认）：按三条线的实际内容体量加权，等价于"全书进度"。
   *    这样"33 个主题当书单骨架"的心智最简单：你在读一本 35 小时的书。
   *  - 'fixed'：用 lineWeights（投资 0.4 / 技术 0.3 / 通识 0.3），偏科会被明显惩罚。
   *    这是《设计规范》§4.3 的原始设计，留给 v2 的"自定义三条线权重"。
   */
  weightMode: 'content',
  /**
   * 收益曲线。线性会让前 3 小时的努力在 35 小时的书里几乎看不见
   * （读完 1 个主题只涨 3.2 分），所以用 sqrt 压缩前期：
   * 1 个主题 → 约 26 分，读一半 → 约 71 分，读完 → 100 分。单调、可解释。
   */
  curve: 'sqrt',
  lineWeights: { invest: 0.4, code: 0.3, general: 0.3 },
  readWeight: 0.6,            // 阅读进度占主题分的 60%
  masteryWeight: 0.4,         // 自评掌握占 40%
  minutesPerExp: 5,           // 30 分钟 → 6 EXP
  dailyExpCap: 12,
  weeklyExpCap: 55,
};

const BASELINE = {
  targetDays: 7,              // 校准期
  recomputeEveryDays: 90,     // 慢速重估
  oldWeight: 0.7,             // 新基线 = 0.7 旧 + 0.3 新
  newWeight: 0.3,
};

/** 数据不足时用的中性值：既不让新用户看到全 0，也不让"不填=满分" */
const NEUTRAL_STATE = 50;

module.exports = {
  interpolate,
  VITAL_METRICS,
  PEAKS,
  VIT_PROGRESS,
  INT_CONFIG,
  BASELINE,
  NEUTRAL_STATE,
};
