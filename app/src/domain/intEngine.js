const { THEMES, LINES, themesOfLine } = require('./themes');
const { INT_CONFIG, NEUTRAL_STATE } = require('./formulas');
const { clamp, round1 } = require('./util');

/**
 * 学识结算。
 *
 * readings 结构：{ [themeId]: { minutes, rating, updatedAt } }
 *   minutes 已读分钟数
 *   rating  自评掌握度 1–5
 *
 * 为什么要自评：只统计时长会失真（跳着翻也算读完）。
 * 所以主题分 = 阅读进度 60% + 自评掌握 40%。
 * 只读不评的主题最高只能拿 60 分 —— 这是故意的。
 */

const RATING_MIN = 1;
const RATING_MAX = 5;

function themeProgress(theme, reading) {
  if (!reading) return 0;
  return clamp((reading.minutes || 0) / theme.minutes, 0, 1);
}

function themeScore(theme, reading, cfg) {
  if (!reading) return 0;
  const c = cfg || INT_CONFIG;
  const p = themeProgress(theme, reading);
  const rating = reading.rating;
  const m = rating ? clamp((rating - RATING_MIN) / (RATING_MAX - RATING_MIN), 0, 1) : 0;
  return 100 * (c.readWeight * p + c.masteryWeight * m);
}

/** 单条线（投资 / 技术 / 通识）的聚合，按主题体量加权 */
function lineStats(lineKey, readings, cfg) {
  const c = cfg || INT_CONFIG;
  const list = themesOfLine(lineKey);
  let num = 0;
  let den = 0;
  let readMin = 0;
  let totalMin = 0;
  let rated = 0;
  let finished = 0;
  let touch = 0;

  for (const t of list) {
    const r = readings ? readings[t.id] : null;
    totalMin += t.minutes;
    den += t.minutes;
    num += themeScore(t, r, c) * t.minutes;
    if (r) {
      readMin += Math.min(r.minutes || 0, t.minutes);
      touch += 1;
      if (r.rating) rated += 1;
      if ((r.minutes || 0) >= t.minutes) finished += 1;
    }
  }

  return {
    key: lineKey,
    score: den ? num / den : 0,
    readMin,
    totalMin,
    ratedThemes: rated,
    finishedThemes: finished,
    touchedThemes: touch,
    themeCount: list.length,
  };
}

/** INT 综合状态：三条线按权重合成 */
function intState(readings, cfg) {
  const c = cfg || INT_CONFIG;
  const lines = {};
  let num = 0;
  let den = 0;

  for (const line of LINES) {
    const st = lineStats(line.key, readings, c);
    lines[line.key] = st;
    const w =
      c.weightMode === 'content'
        ? st.totalMin
        : c.lineWeights[line.key] != null
        ? c.lineWeights[line.key]
        : 0;
    num += st.score * w;
    den += w;
  }

  const touched = readings && Object.keys(readings).length > 0;
  const raw = den ? num / den : 0;
  const curved = c.curve === 'sqrt' ? 100 * Math.sqrt(Math.max(0, raw) / 100) : raw;
  return {
    state: touched ? round1(clamp(curved, 0, 100)) : NEUTRAL_STATE,
    lines,
    confidence: touched ? 1 : 0,
    totalReadMin: Object.values(lines).reduce((s, l) => s + l.readMin, 0),
    themesTouched: Object.keys(readings || {}).length,
    rawScore: round1(clamp(raw, 0, 100)),
  };
}

/**
 * 一次打卡能拿多少 EXP。
 * 规则：每 5 分钟 1 点（30 分钟 = 6），当日封顶 12。
 */
function expForReading(minutes, usedToday, cfg) {
  const c = cfg || INT_CONFIG;
  const raw = Math.max(0, minutes || 0) / c.minutesPerExp;
  const room = Math.max(0, c.dailyExpCap - (usedToday || 0));
  return round1(Math.min(raw, room));
}

/** 记录一次阅读后合并 reading（分钟累加、自评覆盖） */
function mergeReading(readings, themeId, { minutes, rating }, now) {
  const prev = (readings && readings[themeId]) || null;
  const theme = THEMES.find((t) => t.id === themeId);
  const cap = theme ? theme.minutes : 100000;
  const nextMinutes = Math.min((prev ? prev.minutes || 0 : 0) + Math.max(0, minutes || 0), cap);
  return Object.assign({}, readings, {
    [themeId]: {
      minutes: nextMinutes,
      rating: rating != null ? clamp(rating, RATING_MIN, RATING_MAX) : prev ? prev.rating : null,
      updatedAt: now || Date.now(),
    },
  });
}

/** 进度快照，给面板卡片用 */
function intSummary(readings) {
  const s = intState(readings);
  let readMin = 0;
  let totalMin = 0;
  let finished = 0;
  for (const line of LINES) {
    const l = s.lines[line.key];
    readMin += l.readMin;
    totalMin += l.totalMin;
    finished += l.finishedThemes;
  }
  return {
    state: s.state,
    percent: totalMin ? Math.round((readMin / totalMin) * 1000) / 10 : 0,
    readMin,
    totalMin,
    finished,
    themeCount: THEMES.length,
  };
}

module.exports = {
  RATING_MIN,
  RATING_MAX,
  themeProgress,
  themeScore,
  lineStats,
  intState,
  expForReading,
  mergeReading,
  intSummary,
};
