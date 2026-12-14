const {
  interpolate,
  VITAL_METRICS,
  PEAKS,
  VIT_PROGRESS,
  BASELINE,
  NEUTRAL_STATE,
} = require('./formulas');
const { clamp, median, stdev, round1 } = require('./util');
const { addDays, daysBetween } = require('./dates');

/**
 * 体能结算。输入是「按日聚合的体征行」，不是打卡记录。
 *
 * daily 行结构：
 * {
 *   date: '2026-11-20',
 *   rhr: 63,              // 静息心率 bpm
 *   hrv: 46,              // HRV ms（iOS=SDNN / Android=rMSSD，口径不同，基线要按设备分开存）
 *   spo2: 97,             // 夜间血氧 %
 *   sleepMin: 456,        // 净睡眠分钟
 *   sleepOnsetMin: 1410,  // 入睡时刻，定义为「距 18:00 的分钟数」0–720，避免跨零点回绕
 *   steps: 8200
 * }
 */

const AGE_BANDS = ['20-29', '30-39', '40-49', '50-59', '60+'];

function ageBand(birthYear, now) {
  if (!birthYear) return '30-39';
  const age = new Date(now || Date.now()).getFullYear() - birthYear;
  if (age < 30) return '20-29';
  if (age < 40) return '30-39';
  if (age < 50) return '40-49';
  if (age < 60) return '50-59';
  return '60+';
}

function peaksFor(band) {
  return PEAKS[band] || PEAKS['30-39'];
}

/** 一夜的入睡时刻（分钟），从 date 反推：18:00 之后算当天 */
function onsetFromTime(date, hh, mm) {
  const base = hh >= 18 ? 0 : 24; // 18:00 之后为当天，之前为次日
  return (hh + base - 18) * 60 + mm;
}

/* ============ 基线 ============ */

/**
 * 建立基线：至少 7 天数据，逐指标取中位数。
 * 返回 { ok, values, sampleDays, reason }
 */
function buildBaseline(daily, opts) {
  const cfg = Object.assign({}, BASELINE, opts || {});
  const rows = (daily || []).filter((d) => d && d.date);
  const days = new Set(rows.map((r) => r.date));

  if (days.size < cfg.targetDays) {
    return {
      ok: false,
      values: null,
      sampleDays: days.size,
      targetDays: cfg.targetDays,
      reason: 'calibrating',
    };
  }

  const sorted = rows.slice().sort((a, b) => (a.date < b.date ? -1 : 1));
  const firstN = sorted.slice(0, cfg.targetDays);

  const values = {
    rhr: median(firstN.map((r) => r.rhr)),
    hrv: median(firstN.map((r) => r.hrv)),
    spo2: median(firstN.map((r) => r.spo2)),
    sleepMin: median(firstN.map((r) => r.sleepMin)),
    sleepOnsetMin: median(firstN.map((r) => r.sleepOnsetMin)),
    steps: median(firstN.map((r) => r.steps)),
  };

  return {
    ok: true,
    values,
    sampleDays: days.size,
    targetDays: cfg.targetDays,
    from: firstN[0].date,
    to: firstN[firstN.length - 1].date,
    reason: 'ready',
  };
}

/**
 * 90 天慢速重估：新基线 = 0.7 × 旧 + 0.3 × 新。
 * 直接换成最新值会让"一次重感冒"变成基线下降，之后痊愈被算成巨大进步。
 */
function nextBaseline(prev, recentDaily, opts) {
  const cfg = Object.assign({}, BASELINE, opts || {});
  if (!prev || !prev.values) return buildBaseline(recentDaily, opts);
  const fresh = buildBaseline(recentDaily, opts);
  if (!fresh.ok) return prev;

  const values = {};
  for (const k of Object.keys(prev.values)) {
    const oldV = prev.values[k];
    const newV = fresh.values[k];
    values[k] = typeof oldV === 'number' && typeof newV === 'number'
      ? oldV * cfg.oldWeight + newV * cfg.newWeight
      : newV != null ? newV : oldV;
  }
  return {
    ok: true,
    values,
    sampleDays: fresh.sampleDays,
    from: fresh.from,
    to: fresh.to,
    version: (prev.version || 1) + 1,
    reason: 'smoothed',
  };
}

/** 是否该重估（距上次满 90 天） */
function shouldRebaseline(baseline, today) {
  if (!baseline || !baseline.to) return false;
  return daysBetween(baseline.to, today) >= BASELINE.recomputeEveryDays;
}

/* ============ 状态 State（峰值坐标） ============ */

function pickWindow(daily, today, windowDays) {
  const from = addDays(today, -(windowDays - 1));
  return (daily || []).filter((d) => d && d.date >= from && d.date <= today);
}

/** 单指标 → 0–100 分（含 guard 剔除） */
function scoreMetric(code, value, baseline, today) {
  const def = VITAL_METRICS[code];
  if (!def) return null;
  if (value == null || Number.isNaN(value)) return null;

  const g = def.guard;
  if (g) {
    if (g.below != null && value < g.below) return null;
    if (g.above != null && value > g.above) return null;
  }
  if (def.relative) {
    const base = baseline && baseline.values ? baseline.values[code] : null;
    if (!base || base === 0) return null;
    return round1(interpolate(def.anchors, value / base - 1));
  }
  return round1(interpolate(def.anchors, value));
}

/**
 * State：近 28 天窗口 → 每指标分数 → 加权。
 * 缺数据不按 0 算，而是把权重剔除、剩余归一，同时降低 confidence。
 */
function vitalsState(daily, baseline, today, windowDays) {
  const win = pickWindow(daily, today, windowDays || 28);
  if (win.length === 0) {
    return {
      state: NEUTRAL_STATE,
      confidence: 0,
      metrics: {},
      raw: {},
      days: 0,
      calibrated: !!(baseline && baseline.values),
      note: 'no_data',
    };
  }

  const hourly = (v) => (v == null ? null : v);

  // 逐指标代表值（用中位数，抗单日异常）
  const raw = {
    rhr: median(win.map((d) => d.rhr)),
    hrv: median(win.map((d) => d.hrv)),
    spo2: median(win.map((d) => d.spo2)),
    sleep: median(win.map((d) => (d.sleepMin != null ? d.sleepMin / 60 : null))),
    sleepReg: stdev(win.map((d) => d.sleepOnsetMin)),
    steps: median(win.slice(-7).map((d) => d.steps)),
  };
  if (win.length < 3) raw.sleepReg = null; // 样本太少标准差无意义

  let sum = 0;
  let wSum = 0;
  let wAll = 0;
  const metrics = {};

  for (const code of Object.keys(VITAL_METRICS)) {
    const def = VITAL_METRICS[code];
    const v = hourly(raw[code]);
    const score = scoreMetric(code, v, baseline, today);
    wAll += def.weight;
    if (score == null) {
      metrics[code] = { value: v, score: null, weight: def.weight };
      continue;
    }
    sum += score * def.weight;
    wSum += def.weight;
    metrics[code] = { value: v, score, weight: def.weight };
  }

  const calibrated = !!(baseline && baseline.values);
  return {
    state: wSum > 0 ? round1(clamp(sum / wSum, 0, 100)) : NEUTRAL_STATE,
    confidence: wAll > 0 ? round1((wSum / wAll) * (calibrated ? 1 : 0.8)) : 0,
    metrics,
    raw,
    days: win.length,
    calibrated,
    note: 'ok',
  };
}

/* ============ 周结算（维持即进步） ============ */

function metricTrend(code, weekValue, baseValue) {
  const def = VITAL_METRICS[code];
  if (weekValue == null || baseValue == null || baseValue === 0) return null;

  if (code === 'sleep') {
    // 睡眠看"是否贴近基线"，往上多一点算小改善，往下立刻算退步
    const dHours = weekValue - baseValue;
    if (Math.abs(dHours) <= 0.25) return 0;
    return dHours >= 0 ? Math.min(dHours * 0.15, 0.05) : dHours * 0.3;
  }

  let t = (weekValue - baseValue) / baseValue;
  if (def.direction === 'lower_better') t = -t;
  return t;
}

/**
 * 结算一周。
 * @param {Array} weekDaily 该周的每日体征行（7 天）
 * @param {Object} baseline { values }
 * @returns {{progress:number, reason:string, weightedTrend:number|null, trends:Object, validDays:number}}
 */
function settleWeek(weekDaily, baseline, opts) {
  const cfg = Object.assign({}, VIT_PROGRESS, opts || {});
  const rows = (weekDaily || []).filter((d) => d && d.date);
  const validDays = rows.length;

  if (validDays < cfg.minValidDays) {
    return { progress: 0, reason: 'data_gap', weightedTrend: null, trends: {}, validDays };
  }
  const base = baseline && baseline.values ? baseline.values : null;
  if (!base) {
    return { progress: 0, reason: 'no_baseline', weightedTrend: null, trends: {}, validDays };
  }

  const weekRaw = {
    rhr: median(rows.map((d) => d.rhr)),
    hrv: median(rows.map((d) => d.hrv)),
    spo2: median(rows.map((d) => d.spo2)),
    sleep: median(rows.map((d) => (d.sleepMin != null ? d.sleepMin / 60 : null))),
    steps: median(rows.map((d) => d.steps)),
  };

  // 注意：sleepReg（入睡时刻标准差）不进周结算。
  // 它是"绝对离散度"，没有"相对基线变化"的含义，硬套相对趋势会算错；
  // 它只参与 State（峰值坐标）的构成。
  const trends = {};
  let num = 0;
  let den = 0;
  for (const code of ['rhr', 'hrv', 'spo2', 'sleep', 'steps']) {
    const def = VITAL_METRICS[code];
    const baseValue = code === 'sleep' ? (base.sleepMin != null ? base.sleepMin / 60 : null) : base[code];
    const t = metricTrend(code, weekRaw[code], baseValue);
    if (t == null) continue;
    const clamped = clamp(t, -cfg.metricClamp, cfg.metricClamp);
    trends[code] = round1(clamped * 100) / 100;
    num += def.weight * clamped;
    den += def.weight;
  }

  if (den === 0) {
    return { progress: 0, reason: 'no_baseline', weightedTrend: null, trends, validDays };
  }

  const weighted = num / den;

  // 防躺平：步数掉到基线的 60% 以下，这周不算"维持"
  const stepsBase = base.steps || 0;
  const stepsOk = stepsBase <= 0 || (weekRaw.steps || 0) >= stepsBase * cfg.minStepRatioToBaseline;

  if (weighted < cfg.maintainThreshold || !stepsOk) {
    return {
      progress: 0,
      reason: 'declined',
      weightedTrend: round1(weighted * 100) / 100,
      trends,
      validDays,
    };
  }

  let progress = cfg.maintainPoints;
  if (weighted > 0) {
    progress += cfg.improvePerPercent * Math.min(weighted * 100, cfg.improveCap / cfg.improvePerPercent);
  }
  progress = Math.min(progress, cfg.weeklyCap);

  return {
    progress: round1(progress),
    reason: weighted > 0 ? 'improved' : 'maintain',
    weightedTrend: round1(weighted * 100) / 100,
    trends,
    validDays,
  };
}

module.exports = {
  AGE_BANDS,
  ageBand,
  peaksFor,
  onsetFromTime,
  buildBaseline,
  nextBaseline,
  shouldRebaseline,
  scoreMetric,
  vitalsState,
  metricTrend,
  settleWeek,
};
