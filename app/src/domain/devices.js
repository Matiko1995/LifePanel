/**
 * 「设备」的纯模型：Android 侧用来做"连接设备管理"，iOS 侧不显示（HealthKit 直接同步）。
 *
 * 为什么设备要单独建模，而不是塞进 settings：
 *   技术方案 §4.4b 的换设备判定要求每条体征都知道"来自哪台设备、哪种设备"——
 *   iOS 的 HRV 是 SDNN，Android 是 rMSSD，绝对值差一倍是正常的，跨设备沿用旧基线
 *   会把"换了表"误算成"身体变好"。所以设备得是一等公民：可连接、断开、移除，
 *   每次同步回写 lastSyncAt，UI 才说得清"这个数字是哪台表给的"。
 *
 * 约束：不 require('react-native')、不读写存储、不读时钟（now 由调用方注入），
 *      因此可以 node --test 直接跑。
 */

const TYPES = {
  watch: '手表',
  band: '手环',
  phone: '手机',
};

const SOURCES = {
  googlefit: 'Google Fit',
  healthkit: 'HealthKit',
  manual: '手动录入',
};

const ALL_READS = ['steps', 'sleep', 'rhr', 'hrv', 'spo2'];

const METRIC_LABELS = {
  steps: '步数',
  sleep: '睡眠',
  rhr: '静息心率',
  hrv: 'HRV',
  spo2: '血氧',
};

/**
 * 支持添加的设备型号。
 * 这里刻意不叫"扫描结果"：Android 没有类似 BLE 配对的通用入口，
 * 手环的数据是被各家 App 写进 Google Fit 的，我们能做的是"按型号登记数据来源"，
 * 所以文案统一写"通过 Google Fit 读取"，不假装在搜蓝牙。
 */
const CATALOG = [
  { key: 'mi-band', name: '小米手环', type: 'band', reads: ALL_READS, note: '通过 Google Fit 读取' },
  { key: 'mi-watch', name: '小米手表', type: 'watch', reads: ALL_READS, note: '通过 Google Fit 读取' },
  { key: 'huawei-band', name: '华为手环', type: 'band', reads: ALL_READS, note: '通过 Google Fit 读取' },
  { key: 'huawei-watch', name: '华为手表', type: 'watch', reads: ALL_READS, note: '通过 Google Fit 读取' },
  { key: 'garmin', name: 'Garmin', type: 'watch', reads: ALL_READS, note: '通过 Google Fit 读取' },
  { key: 'amazfit', name: 'Amazfit', type: 'watch', reads: ALL_READS, note: '通过 Google Fit 读取' },
  { key: 'phone', name: '只用手机计步', type: 'phone', reads: ['steps'], note: '手机自动记步数，没有心率和睡眠' },
];

const STATUS_META = {
  connected: { key: 'connected', label: '已连接', tone: 'good' },
  // 设备已登记，但当前安装包没有可用的健康数据源（Android 的 Google Fit 默认没链接）
  unavailable: { key: 'unavailable', label: '待接入', tone: 'flat' },
  disconnected: { key: 'disconnected', label: '已断开', tone: 'flat' },
  error: { key: 'error', label: '连接异常', tone: 'bad' },
};

const STATUS_ORDER = { connected: 0, error: 1, unavailable: 2, disconnected: 3 };

function emptyDevices() {
  return { list: [] };
}

function catalogByKey(key) {
  return CATALOG.find((c) => c.key === key) || null;
}

function typeLabel(type) {
  return TYPES[type] || '设备';
}

function sourceLabel(source) {
  return SOURCES[source] || '未知来源';
}

function statusMeta(status) {
  return STATUS_META[status] || STATUS_META.disconnected;
}

function defaultReads(type) {
  return type === 'phone' ? ['steps'] : ALL_READS.slice();
}

/** 读成一个能直接显示在 UI 上的短句："步数 · 睡眠 · 静息心率 · HRV · 血氧" */
function readsLabel(device) {
  const reads = device && Array.isArray(device.reads) && device.reads.length ? device.reads : ALL_READS;
  return reads.map((r) => METRIC_LABELS[r] || r).join(' · ');
}

/** 把任意来源的一条记录收敛成固定形状：旧数据、手写数据都能安全进来 */
function normalizeDevice(raw) {
  if (!raw || !raw.id) return null;
  const type = TYPES[raw.type] ? raw.type : 'watch';
  return {
    id: String(raw.id),
    key: raw.key || String(raw.id),
    name: raw.name ? String(raw.name) : '未命名设备',
    type,
    source: SOURCES[raw.source] ? raw.source : 'manual',
    status: STATUS_META[raw.status] ? raw.status : 'disconnected',
    reads: Array.isArray(raw.reads) && raw.reads.length ? raw.reads.slice() : defaultReads(type),
    lastSyncAt: Number.isFinite(raw.lastSyncAt) ? raw.lastSyncAt : null,
    addedAt: Number.isFinite(raw.addedAt) ? raw.addedAt : null,
  };
}

function listOf(state) {
  const list = state && Array.isArray(state.list) ? state.list : [];
  return list.map((d) => normalizeDevice(d)).filter(Boolean);
}

/** 新建一台设备。id 里带型号和时间戳：同型号只留一台，不同型号同一毫秒建也能分开 */
function makeDevice(catalogKey, opts) {
  const o = opts || {};
  const item = catalogByKey(catalogKey);
  if (!item) return null;
  const now = Number.isFinite(o.now) ? o.now : 0;
  const seq = Number.isFinite(o.seq) ? o.seq : 0;
  return normalizeDevice({
    id: 'dev-' + item.key + '-' + now.toString(36) + '-' + seq,
    key: item.key,
    name: item.name,
    type: item.type,
    source: 'googlefit',
    status: 'connected',
    reads: item.reads,
    lastSyncAt: null,
    addedAt: now,
  });
}

function findDevice(state, id) {
  return listOf(state).find((d) => d.id === id) || null;
}

function hasCatalogKey(state, key) {
  return listOf(state).some((d) => d.key === key);
}

/**
 * 从型号目录添加设备。
 * 同一型号只保留一台：再点一次等于"重新连接"，避免列表里堆出五台小米手环。
 */
function addDeviceFromCatalog(prev, catalogKey, opts) {
  const item = catalogByKey(catalogKey);
  if (!item) return { devices: prev || emptyDevices(), device: null, added: false };

  const list = listOf(prev);
  const existing = list.find((d) => d.key === item.key);
  if (existing) {
    const devices = setStatus(prev, existing.id, 'connected');
    return { devices, device: findDevice(devices, existing.id), added: false };
  }

  const device = makeDevice(item.key, Object.assign({}, opts, { seq: list.length }));
  return { devices: { list: list.concat([device]) }, device, added: true };
}

function setStatus(prev, id, status) {
  const next = STATUS_META[status] ? status : 'disconnected';
  return {
    list: listOf(prev).map((d) => (d.id === id ? Object.assign({}, d, { status: next }) : d)),
  };
}

/** 同步成功后回写：状态一定是"已连接"，时间由调用方给，保证可测 */
function applySync(prev, id, at) {
  return {
    list: listOf(prev).map((d) =>
      d.id === id ? Object.assign({}, d, { status: 'connected', lastSyncAt: at }) : d
    ),
  };
}

/**
 * 不指定设备时的"全部同步"：已连接的都算同步过。
 * 断开中的设备没参与这次拉取，时间不能被刷新——否则界面会骗人。
 */
function applySyncAll(prev, at) {
  return {
    list: listOf(prev).map((d) => (d.status === 'connected' ? Object.assign({}, d, { lastSyncAt: at }) : d)),
  };
}

function removeDevice(prev, id) {
  return { list: listOf(prev).filter((d) => d.id !== id) };
}

/** 列表顺序：能用的排前面，同组里按最近同步时间倒序 */
function sortDevices(list) {
  const items = (list || []).map((d) => normalizeDevice(d)).filter(Boolean);
  return items.sort((a, b) => {
    const oa = STATUS_ORDER[a.status] == null ? 9 : STATUS_ORDER[a.status];
    const ob = STATUS_ORDER[b.status] == null ? 9 : STATUS_ORDER[b.status];
    if (oa !== ob) return oa - ob;
    return (b.lastSyncAt || 0) - (a.lastSyncAt || 0);
  });
}

function summary(state) {
  const list = listOf(state);
  const connected = list.filter((d) => d.status === 'connected').length;
  const lastSyncAt = list.reduce((m, d) => Math.max(m, d.lastSyncAt || 0), 0);
  return { total: list.length, connected, lastSyncAt: lastSyncAt || null };
}

/** 读盘合并：结构对不上时退回空列表，绝不让一条脏数据把整个 App 卡住 */
function mergeDevices(base, saved) {
  const b = base || emptyDevices();
  if (!saved || !Array.isArray(saved.list)) return { list: listOf(b) };
  return { list: listOf(saved) };
}

module.exports = {
  CATALOG,
  TYPES,
  SOURCES,
  METRIC_LABELS,
  ALL_READS,
  emptyDevices,
  mergeDevices,
  normalizeDevice,
  makeDevice,
  catalogByKey,
  hasCatalogKey,
  addDeviceFromCatalog,
  setStatus,
  applySync,
  applySyncAll,
  removeDevice,
  sortDevices,
  findDevice,
  listOf,
  summary,
  typeLabel,
  sourceLabel,
  readsLabel,
  statusMeta,
};
