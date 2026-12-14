/**
 * 时间文案：面板、"我的"、设备列表共用一份，免得每处各写一个 ago()。
 */

function ago(ts, now) {
  if (!ts) return '从未';
  const n = Number.isFinite(now) ? now : Date.now();
  const diff = n - ts;
  if (diff < 0) return '刚刚';
  const m = Math.round(diff / 60000);
  if (m < 1) return '刚刚';
  if (m < 60) return m + ' 分钟前';
  const h = Math.round(m / 60);
  if (h < 24) return h + ' 小时前';
  const d = Math.round(h / 24);
  if (d < 30) return d + ' 天前';
  return new Date(ts).toLocaleDateString();
}

function stamp(ts) {
  if (!ts) return '从未';
  return new Date(ts).toLocaleString();
}

module.exports = { ago, stamp };
