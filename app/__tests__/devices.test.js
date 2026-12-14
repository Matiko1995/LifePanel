const test = require('node:test');
const assert = require('node:assert');
const devices = require('../src/domain/devices');
const actions = require('../src/domain/actions');

const NOW = 1766000000000; // 固定时间，保证 id 可预测

function add(key, prev) {
  return devices.addDeviceFromCatalog(prev || devices.emptyDevices(), key, { now: NOW, rand: 0.25 });
}

test('空状态里没有设备，列表一定是数组', () => {
  const st = actions.emptyState();
  assert.deepStrictEqual(st.devices, { list: [] });
  assert.strictEqual(devices.summary(st.devices).total, 0);
});

test('makeDevice：按型号目录造一台已连接设备', () => {
  const d = devices.makeDevice('mi-band', { now: NOW, rand: 0.25 });
  assert.strictEqual(d.name, '小米手环');
  assert.strictEqual(d.type, 'band');
  assert.strictEqual(d.source, 'googlefit');
  assert.strictEqual(d.status, 'connected');
  assert.strictEqual(d.lastSyncAt, null);
  assert.deepStrictEqual(d.reads, devices.ALL_READS);
});

test('makeDevice：未知型号不造假设备', () => {
  assert.strictEqual(devices.makeDevice('no-such-device', { now: NOW }), null);
});

test('添加设备：新的一台进列表，并标为新增', () => {
  const r = add('mi-band');
  assert.strictEqual(r.added, true);
  assert.strictEqual(r.devices.list.length, 1);
  assert.strictEqual(r.device.status, 'connected');
});

test('同型号再添加：不重复，只把旧的那台重新连上', () => {
  const first = add('mi-band');
  const again = devices.addDeviceFromCatalog(
    devices.setStatus(first.devices, first.device.id, 'disconnected'),
    'mi-band',
    { now: NOW + 1000, rand: 0.9 }
  );
  assert.strictEqual(again.added, false);
  assert.strictEqual(again.devices.list.length, 1, '同型号只有一台');
  assert.strictEqual(again.device.status, 'connected', '再点一次等于重连');
  assert.strictEqual(again.device.id, first.device.id, 'id 不变，同步记录才连得上');
});

test('不同型号各自独立', () => {
  const a = add('mi-band');
  const b = add('garmin', a.devices);
  assert.strictEqual(b.devices.list.length, 2);
  assert.strictEqual(devices.summary(b.devices).total, 2);
});

test('setStatus 只动目标设备，其余原样', () => {
  const a = add('mi-band');
  const b = add('garmin', a.devices);
  const next = devices.setStatus(b.devices, a.device.id, 'error');
  assert.strictEqual(devices.findDevice(next, a.device.id).status, 'error');
  assert.strictEqual(devices.findDevice(next, b.device.id).status, 'connected');
  assert.strictEqual(devices.summary(next).connected, 1);
});

test('applySync 回写时间，并把状态拉回已连接', () => {
  const a = add('mi-band');
  const off = devices.setStatus(a.devices, a.device.id, 'error');
  const synced = devices.applySync(off, a.device.id, NOW + 5000);
  const d = devices.findDevice(synced, a.device.id);
  assert.strictEqual(d.lastSyncAt, NOW + 5000);
  assert.strictEqual(d.status, 'connected');
});

test('applySyncAll：只刷新已连接的设备，断开中的不能被"同步过"', () => {
  const a = add('mi-band');
  const b = add('garmin', a.devices);
  let s = devices.applySync(b.devices, a.device.id, NOW + 1000);
  s = devices.setStatus(s, b.device.id, 'disconnected');

  const next = devices.applySyncAll(s, NOW + 9000);
  assert.strictEqual(devices.findDevice(next, a.device.id).lastSyncAt, NOW + 9000);
  assert.strictEqual(devices.findDevice(next, b.device.id).lastSyncAt, null);
  assert.strictEqual(devices.findDevice(next, b.device.id).status, 'disconnected');
});

test('移除设备：列表里消失，其他设备不受影响', () => {
  const a = add('mi-band');
  const b = add('garmin', a.devices);
  const next = devices.removeDevice(b.devices, a.device.id);
  assert.strictEqual(next.list.length, 1);
  assert.strictEqual(devices.findDevice(next, a.device.id), null);
  assert.ok(devices.findDevice(next, b.device.id));
});

test('排序：能用的排前面，同组按最近同步倒序', () => {
  const a = add('mi-band');
  const b = add('garmin', a.devices);
  const c = add('amazfit', b.devices);
  let s = devices.setStatus(c.devices, a.device.id, 'disconnected');
  s = devices.applySync(s, b.device.id, NOW + 1000);
  s = devices.applySync(s, c.device.id, NOW + 9000);

  const sorted = devices.sortDevices(s.list).map((d) => d.name);
  assert.deepStrictEqual(sorted, ['Amazfit', 'Garmin', '小米手环']);
});

test('summary：连接数只算"已连接"，最近同步取最大值', () => {
  const a = add('mi-band');
  const b = add('garmin', a.devices);
  let s = devices.applySync(b.devices, a.device.id, NOW + 2000);
  s = devices.applySync(s, b.device.id, NOW + 8000);
  s = devices.setStatus(s, b.device.id, 'disconnected');

  const sum = devices.summary(s);
  assert.strictEqual(sum.total, 2);
  assert.strictEqual(sum.connected, 1);
  assert.strictEqual(sum.lastSyncAt, NOW + 8000);
});

test('mergeDevices：读盘遇到脏数据退回空列表，不抛异常', () => {
  assert.deepStrictEqual(devices.mergeDevices({ list: [] }, null), { list: [] });
  assert.deepStrictEqual(devices.mergeDevices({ list: [] }, { list: 'oops' }), { list: [] });
  assert.deepStrictEqual(devices.mergeDevices({ list: [] }, undefined), { list: [] });
});

test('mergeDevices：合法设备会补齐缺失字段', () => {
  const merged = devices.mergeDevices({ list: [] }, { list: [{ id: 'x1', name: '旧数据' }] });
  assert.strictEqual(merged.list.length, 1);
  const d = merged.list[0];
  assert.strictEqual(d.status, 'disconnected', '缺状态按未连接算，不假装连上了');
  assert.strictEqual(d.source, 'manual');
  assert.ok(Array.isArray(d.reads) && d.reads.length > 0);
});

test('手机计步只读步数，不承诺心率', () => {
  const d = add('phone').device;
  assert.deepStrictEqual(d.reads, ['steps']);
  assert.strictEqual(devices.readsLabel(d), '步数');
});

test('readsLabel：排序稳定，用于 UI 一行显示', () => {
  const d = add('mi-watch').device;
  assert.strictEqual(devices.readsLabel(d), '步数 · 睡眠 · 静息心率 · HRV · 血氧');
});

test('statusMeta：未知状态兜底成"已断开"，颜色不会拿到 undefined', () => {
  const meta = devices.statusMeta('whatever');
  assert.strictEqual(meta.label, '已断开');
  assert.strictEqual(meta.tone, 'flat');
});

test('设备状态迁移不修改原对象（纯函数）', () => {
  const a = add('mi-band');
  const snapshot = JSON.stringify(a.devices);
  devices.setStatus(a.devices, a.device.id, 'error');
  devices.applySync(a.devices, a.device.id, NOW + 1);
  devices.removeDevice(a.devices, a.device.id);
  assert.strictEqual(JSON.stringify(a.devices), snapshot);
});
