/**
 * 派生视图数据（纯函数，不依赖 React）。
 */
const { DIMENSIONS } = require('../domain/dimensions');
const { characterLevel, levelLabel, balance, tierLabel, tierIndex } = require('../domain/scoring');
const { dimensionStates, vitalRows } = require('../domain/actions');
const tasks = require('../domain/tasks');
const { intSummary, intState } = require('../domain/intEngine');
const { settleWeek } = require('../domain/vitEngine');
const { todayStr, startOfWeek, addDays, daysBetween } = require('../domain/dates');
const { VIT_PROGRESS, BASELINE } = require('../domain/formulas');
const { round1 } = require('../domain/util');

const TOL = { rhr: 2, hrv: 0.03, sleep: 0.25, spo2: 1 };

function fmt(n, digits) {
  if (n == null || Number.isNaN(n)) return '--';
  const d = digits == null ? 0 : digits;
  return n.toFixed(d);
}

/** 体征条：4 格，显示"相对基线"的变化 */
function buildVitalsStrip(vit, baseline) {
  const base = baseline && baseline.values ? baseline.values : null;
  const m = vit && vit.metrics ? vit.metrics : {};

  const cell = (key, rawValue, baseValue, unit, digits, direction, label) => {
    if (rawValue == null) {
      return { key, label, value: '--', unit, delta: '', verdict: '', tone: 'none' };
    }
    const v = round1(rawValue);
    let delta = '';
    let tone = 'flat';
    let verdict = '—';

    if (baseValue != null && baseValue !== 0) {
      let diff;
      if (key === 'hrv') {
        diff = (rawValue - baseValue) / baseValue; // 相对
      } else {
        diff = rawValue - baseValue;
      }
      const tol = TOL[key] != null ? TOL[key] : 0;
      const better = direction === 'lower' ? -diff : diff;
      if (Math.abs(diff) <= (key === 'hrv' ? tol : tol)) {
        verdict = '平';
        tone = 'flat';
        delta = '—';
      } else if (better > 0) {
        verdict = '好';
        tone = 'good';
        delta = (diff < 0 ? '↓' : '↑') + fmt(Math.abs(key === 'hrv' ? diff * 100 : diff), key === 'hrv' ? 0 : (key === 'sleep' ? 1 : 0)) + (key === 'hrv' ? '%' : '');
      } else {
        verdict = '退';
        tone = 'bad';
        delta = (diff < 0 ? '↓' : '↑') + fmt(Math.abs(key === 'hrv' ? diff * 100 : diff), key === 'hrv' ? 0 : (key === 'sleep' ? 1 : 0)) + (key === 'hrv' ? '%' : '');
      }
    }
    return { key, label, value: fmt(v, digits), unit, delta, verdict, tone };
  };

  return [
    cell('rhr', m.rhr && m.rhr.value, base && base.rhr, 'bpm', 0, 'lower', '心率'),
    cell('spo2', m.spo2 && m.spo2.value, base && base.spo2, '%', 0, 'higher', '血氧'),
    cell('sleep', m.sleep && m.sleep.value, base && base.sleepMin != null ? base.sleepMin / 60 : null, 'h', 1, 'higher', '睡眠'),
    cell('hrv', m.hrv && m.hrv.value, base && base.hrv, 'ms', 0, 'higher', 'HRV'),
  ];
}

function latestWeekResult(state) {
  const weeks = Object.keys(state.vitalWeeks || {}).sort();
  if (weeks.length === 0) return null;
  const w = weeks[weeks.length - 1];
  return Object.assign({ week: w }, state.vitalWeeks[w]);
}

function derive(state, today) {
  const t = today || todayStr();
  const dims = dimensionStates(state, t);

  // 打卡/待办累计入账 → 并进对应维度的 tier/progress（VIT/INT 叠加在原有进度上）
  const tierStates = {};
  for (const d of DIMENSIONS) {
    const base =
      d.key === 'VIT'
        ? state.vitProgress || { tier: 0, progress: 0 }
        : d.key === 'INT'
        ? state.intProgress || { tier: 0, progress: 0 }
        : { tier: 0, progress: 0 };
    tierStates[d.key] = tasks.combineProgress(base, tasks.creditOf(state, d.key));
  }

  const states = {};
  const activeKeys = [];
  for (const d of DIMENSIONS) {
    states[d.key] = dims[d.key] ? dims[d.key].state : 50;
    if (dims[d.key] && !dims[d.key].inactive) activeKeys.push(d.key);
  }

  const lv = characterLevel(tierStates, activeKeys);
  const intSum = intSummary(state.readings);
  const intDetail = intState(state.readings);

  const cards = DIMENSIONS.map((d) => {
    const inactive = !activeKeys.includes(d.key);
    const ts = tierStates[d.key] || { tier: 0, progress: 0 };
    return {
      key: d.key,
      name: d.name,
      color: d.color,
      icon: d.icon,
      state: states[d.key],
      tierName: inactive ? '' : tierLabel(d.key, ts),
      tier: ts.tier,
      progress: Math.round(ts.progress),
      inactive,
      confidence: dims[d.key] ? dims[d.key].confidence : 0,
      action: d.key === 'VIT' ? 'sync' : d.key === 'INT' ? 'log' : 'todo',
    };
  });

  const vit = dims.VIT.detail;
  const openWeek = startOfWeek(t);
  const lastWeek = addDays(openWeek, -7);
  const previewWeek = state.baseline
    ? settleWeek(
        vitalRows(state).filter((r) => r.date >= openWeek && r.date <= addDays(openWeek, 6)),
        state.baseline
      )
    : null;

  return {
    today: t,
    level: lv,
    levelText: levelLabel(lv),
    balance: balance(states, activeKeys),
    cards,
    radar: DIMENSIONS.map((d) => ({
      key: d.key,
      name: d.name,
      value: states[d.key],
      color: d.color,
      inactive: !activeKeys.includes(d.key),
    })),
    states,
    tiers: tierStates,
    activeKeys,
    todayTasks: tasks.summary(state, t),
    vital: {
      state: dims.VIT.state,
      confidence: dims.VIT.confidence,
      strip: buildVitalsStrip(vit, state.baseline),
      days: vit ? vit.days : 0,
      calibrated: !!(state.baseline && state.baseline.values),
      baseline: state.baseline,
      calibrationDays: Object.keys(state.vitals || {}).length,
      calibrationTarget: BASELINE.targetDays,
      previewWeek,
      lastWeekResult: latestWeekResult(state),
    },
    intel: {
      state: dims.INT.state,
      confidence: dims.INT.confidence,
      summary: intSum,
      lines: intDetail.lines,
      themesTouched: intDetail.themesTouched,
    },
    sync: state.sync,
  };
}

/** 体能详情页要用的"本周 vs 基线"明细 */
function vitWeekRows(state, today) {
  const t = today || todayStr();
  const base = state.baseline && state.baseline.values ? state.baseline.values : null;
  const strip = buildVitalsStrip(
    require('../domain/vitEngine').vitalsState(vitalRows(state), state.baseline, t),
    state.baseline
  );
  return {
    base,
    rows: strip.map((c) => ({
      key: c.key,
      name: c.label,
      baseText:
        c.key === 'sleep'
          ? base && base.sleepMin != null
            ? fmt(base.sleepMin / 60, 1) + 'h'
            : '--'
          : base && base[c.key] != null
          ? base[c.key] + (c.key === 'rhr' ? 'bpm' : c.key === 'hrv' ? 'ms' : '%')
          : '--',
      nowText: c.value === '--' ? '--' : c.value + c.unit,
      delta: c.delta,
      verdict: c.verdict,
      tone: c.tone,
    })),
  };
}

module.exports = { derive, vitWeekRows, buildVitalsStrip, latestWeekResult, fmt };
