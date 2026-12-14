/**
 * 日期工具。所有"哪一天"都以本地日期字符串 'YYYY-MM-DD' 为准，
 * 不用 UTC，避免跨时区/跨零点把记录算到隔壁。
 */

function pad2(n) {
  return String(n).padStart(2, '0');
}

/** Date → 'YYYY-MM-DD'（本地时间） */
function toLocalDate(d) {
  const dt = d instanceof Date ? d : new Date(d);
  return dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate());
}

/** 'YYYY-MM-DD' → 本地零点 Date */
function fromLocalDate(s) {
  const [y, m, d] = String(s).split('-').map(Number);
  return new Date(y, m - 1, d, 0, 0, 0, 0);
}

function addDays(s, n) {
  const d = fromLocalDate(s);
  d.setDate(d.getDate() + n);
  return toLocalDate(d);
}

/** 周一为一周起点 */
function startOfWeek(s) {
  const d = fromLocalDate(s);
  const dow = (d.getDay() + 6) % 7; // 周一=0
  d.setDate(d.getDate() - dow);
  return toLocalDate(d);
}

function daysBetween(a, b) {
  const ms = fromLocalDate(b) - fromLocalDate(a);
  return Math.round(ms / 86400000);
}

/** 最近 n 天（含今天），升序 */
function lastNDates(today, n) {
  const out = [];
  for (let i = n - 1; i >= 0; i--) out.push(addDays(today, -i));
  return out;
}

/** 某日期是否落在 [start, end] 闭区间 */
function inRange(s, start, end) {
  return s >= start && s <= end;
}

function todayStr(now) {
  return toLocalDate(now || new Date());
}

module.exports = {
  toLocalDate,
  fromLocalDate,
  addDays,
  startOfWeek,
  daysBetween,
  lastNDates,
  inRange,
  todayStr,
};
