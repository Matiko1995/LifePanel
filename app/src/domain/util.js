function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/** 中位数：抗离群，用作基线/周代表值 */
function median(nums) {
  const a = (nums || []).filter((n) => typeof n === 'number' && !Number.isNaN(n)).sort((x, y) => x - y);
  if (a.length === 0) return null;
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

function mean(nums) {
  const a = (nums || []).filter((n) => typeof n === 'number' && !Number.isNaN(n));
  if (a.length === 0) return null;
  return a.reduce((s, n) => s + n, 0) / a.length;
}

function stdev(nums) {
  const a = (nums || []).filter((n) => typeof n === 'number' && !Number.isNaN(n));
  if (a.length < 2) return 0;
  const m = a.reduce((s, n) => s + n, 0) / a.length;
  const v = a.reduce((s, n) => s + (n - m) * (n - m), 0) / a.length;
  return Math.sqrt(v);
}

function round1(v) {
  return Math.round(v * 10) / 10;
}

module.exports = { clamp, median, mean, stdev, round1 };
