/**
 * 「我的」页里的"数据来源"区，按平台长成两个样子：
 *   Android → 连接设备管理：手环/手表的数据是被各家 App 写进 Google Fit 的，
 *             用户能管的是"登记了哪几台、哪台在同步、单台断开/移除"。
 *   iOS     → 同步健康数据：HealthKit 由系统（Apple Watch → 健康 App）直接汇总，
 *             没有"设备"这一层，能做的只是授权 + 选范围 + 立即同步。
 *
 * 两条路底下是同一个 health 适配层，所以同步动作统一走 store.syncHealth，
 * 区别只在于 Android 那次同步会带上 deviceId，好回写设备的 lastSyncAt。
 */
const React = require('react');
const {
  View,
  Text,
  Pressable,
  StyleSheet,
  Switch,
  ScrollView,
  Modal,
  Alert,
} = require('react-native');
const { useSafeAreaInsets } = require('react-native-safe-area-context');
const { C, S, R } = require('../theme');
const { Icon, SectionTitle } = require('./ui');
const { useAppState, store } = require('../useAppState');
const devices = require('../../domain/devices');
const health = require('../../health');
const { ago } = require('../format');

const TONE_COLOR = { good: C.ok, flat: C.text3, bad: C.danger };

function iconForType(type) {
  return type === 'phone' ? 'phone' : 'watch';
}

/* ------------------------------------------------------------------ Android */

function DeviceManager() {
  const { app, busy } = useAppState();
  const [sheet, setSheet] = React.useState(null); // null | 'add' | deviceId
  const [available, setAvailable] = React.useState(null); // null = 检测中

  const saved = app ? app.devices : null;
  const list = devices.sortDevices(saved && saved.list);
  const sum = devices.summary(saved);
  const open = sheet && sheet !== 'add' ? devices.findDevice(saved, sheet) : null;
  const mockOn = !!(app && app.settings && app.settings.useMockHealth);
  const authorized = !!(app && app.sync && app.sync.authorized);
  const lastSyncAt = app && app.sync ? app.sync.lastSyncAt : null;
  const lastError = app && app.sync ? app.sync.lastError : null;
  const days = app && app.settings && app.settings.syncDays ? app.settings.syncDays : 21;
  const sourceName = health.sourceLabel(app && app.settings);

  React.useEffect(() => {
    let alive = true;
    health.isAvailable(app ? app.settings : null).then((v) => {
      if (alive) setAvailable(!!v);
    });
    return () => {
      alive = false;
    };
  }, [mockOn]);

  return (
    <>
      <SectionTitle right={sum.total ? '已连接 ' + sum.connected + ' / ' + sum.total : '未连接'}>
        连接设备管理
      </SectionTitle>

      <View style={styles.box}>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>数据来源</Text>
          <Text style={styles.rowValue}>
            {mockOn ? '示例数据' : sourceName + (available === false ? ' · 未接入' : '')}
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>授权状态</Text>
          <Text style={[styles.rowValue, !mockOn && authorized && { color: C.ok }]}>
            {mockOn ? '示例数据' : authorized ? '已授权' : '未授权'}
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>最近同步</Text>
          <Text style={styles.rowValue}>{lastSyncAt ? ago(lastSyncAt) : '从未'}</Text>
        </View>
        {lastError && !mockOn ? <Text style={styles.err}>{lastError}</Text> : null}
        {available === false && !mockOn ? (
          <Text style={styles.hint}>
            当前安装包没有接入 {sourceName}（原生模块没有编译进来），所以暂时同步不到真实数据。
            {'\n'}设备可以先登记；想先看整条链路，打开下面的「示例数据」。
          </Text>
        ) : null}
        <Pressable
          style={styles.btn}
          disabled={busy}
          onPress={() => store.syncHealth(days)}
        >
          <Icon name="sync" size={13} color={C.accent} />
          <Text style={styles.btnText}>{busy ? '同步中…' : '全部设备同步 ' + days + ' 天'}</Text>
        </Pressable>
      </View>

      {list.length === 0 ? (
        <View style={[styles.box, { marginTop: S.sm }]}>
          <Text style={styles.emptyTitle}>还没有连接设备</Text>
          <Text style={styles.hint}>
            连上手表或手环后，静息心率、HRV、睡眠、步数会自动算进体能数值。
            {'\n'}只读，不上传，也不写回健康 App。
          </Text>
          <Pressable style={styles.addBtn} onPress={() => setSheet('add')}>
            <Icon name="plus" size={13} color={C.accent} />
            <Text style={styles.addText}>添加设备</Text>
          </Pressable>
        </View>
      ) : (
        <View style={{ marginTop: S.sm }}>
          {list.map((d) => (
            <DeviceCard key={d.id} device={d} onPress={() => setSheet(d.id)} />
          ))}
          <Pressable style={styles.addBtn} onPress={() => setSheet('add')}>
            <Icon name="plus" size={13} color={C.accent} />
            <Text style={styles.addText}>添加设备</Text>
          </Pressable>
        </View>
      )}

      {sheet === 'add' ? (
        <AddDeviceSheet
          existing={list}
          sourceReady={available !== false}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {open ? <DeviceSheet device={open} onClose={() => setSheet(null)} /> : null}
    </>
  );
}

function DeviceCard({ device, onPress }) {
  const meta = devices.statusMeta(device.status);
  return (
    <Pressable style={styles.device} onPress={onPress}>
      <View style={styles.deviceHead}>
        <View style={[styles.dot, { backgroundColor: TONE_COLOR[meta.tone] || C.text3 }]} />
        <Text style={styles.deviceName} numberOfLines={1}>
          {device.name}
        </Text>
        <Text style={[styles.deviceStatus, { color: TONE_COLOR[meta.tone] || C.text3 }]}>{meta.label}</Text>
      </View>
      <Text style={styles.deviceMeta}>
        {devices.typeLabel(device.type)} · {devices.sourceLabel(device.source)}
      </Text>
      <View style={styles.deviceFoot}>
        <Text style={styles.deviceReads} numberOfLines={1}>
          {devices.readsLabel(device)}
        </Text>
        <Text style={styles.deviceSync}>{device.lastSyncAt ? ago(device.lastSyncAt) : '还没同步'}</Text>
      </View>
    </Pressable>
  );
}

function AddDeviceSheet({ existing, onClose, sourceReady }) {
  const { busy } = useAppState();
  const insets = useSafeAreaInsets();

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, S.lg) }]}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>添加设备</Text>
          <Text style={styles.hint}>
            Android 没有 HealthKit，设备数据统一从 Google Fit 读。选一台你手上的设备，连上后立刻同步一次。
          </Text>
          {!sourceReady ? (
            <Text style={styles.err}>
              当前安装包还没接入数据源，现在只能先把设备登记下来，等原生模块接好之后才能同步。
            </Text>
          ) : null}
          <ScrollView style={{ maxHeight: 340 }} showsVerticalScrollIndicator={false}>
            {devices.CATALOG.map((item) => {
              const added = existing.some((d) => d.key === item.key);
              return (
                <Pressable
                  key={item.key}
                  style={styles.catalogRow}
                  disabled={busy}
                  onPress={() => {
                    onClose();
                    store.addDevice(item.key);
                  }}
                >
                  <Icon name={iconForType(item.type)} size={17} color={C.text2} />
                  <View style={{ flex: 1, marginLeft: S.md }}>
                    <Text style={styles.catalogName}>{item.name}</Text>
                    <Text style={styles.catalogNote}>{item.note}</Text>
                  </View>
                  <Text style={[styles.catalogAction, added && { color: C.text3 }]}>
                    {!sourceReady ? '登记' : added ? '重新连接' : '连接'}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Text style={styles.sheetFoot}>只读。不会写回健康 App，也不会上传。</Text>
        </View>
      </View>
    </Modal>
  );
}

function DeviceSheet({ device, onClose }) {
  const { busy } = useAppState();
  const insets = useSafeAreaInsets();
  const meta = devices.statusMeta(device.status);
  const connected = device.status === 'connected';
  const unavailable = device.status === 'unavailable';

  const onToggle = () => {
    const id = device.id;
    onClose();
    if (connected) store.disconnectDevice(id);
    else store.reconnectDevice(id);
  };

  const onRemove = () => {
    Alert.alert(
      '移除「' + device.name + '」？',
      '这台设备不再参与同步。已经存下来的体征不受影响。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '移除',
          style: 'destructive',
          onPress: () => {
            onClose();
            store.removeDevice(device.id);
          },
        },
      ]
    );
  };

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, S.lg) }]}>
          <View style={styles.handle} />
          <View style={styles.sheetHead}>
            <Icon name={iconForType(device.type)} size={18} color={C.text2} />
            <Text style={[styles.sheetTitle, { flex: 1, marginLeft: S.sm }]} numberOfLines={1}>
              {device.name}
            </Text>
            <Text style={[styles.deviceStatus, { color: TONE_COLOR[meta.tone] || C.text3 }]}>{meta.label}</Text>
          </View>
          <Text style={styles.hint}>
            {devices.typeLabel(device.type)} · {devices.sourceLabel(device.source)}
          </Text>

          <View style={styles.detailBox}>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>可读数据</Text>
              <Text style={styles.rowValue}>{devices.readsLabel(device)}</Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>上次同步</Text>
              <Text style={styles.rowValue}>{device.lastSyncAt ? ago(device.lastSyncAt) : '从未'}</Text>
            </View>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>添加时间</Text>
              <Text style={styles.rowValue}>{device.addedAt ? ago(device.addedAt) : '—'}</Text>
            </View>
          </View>

          <Pressable
            style={[styles.btn, !connected && styles.btnOff]}
            disabled={busy || !connected}
            onPress={() => {
              onClose();
              store.syncDevice(device.id);
            }}
          >
            <Icon name="sync" size={13} color={connected ? C.accent : C.text3} />
            <Text style={[styles.btnText, !connected && { color: C.text3 }]}>
              {busy ? '同步中…' : connected ? '立即同步这台' : unavailable ? '数据源未接入，待接入后再同步' : '先连接再同步'}
            </Text>
          </Pressable>

          <Pressable style={styles.ghostBtn} onPress={onToggle} disabled={busy}>
            <Icon name={connected ? 'unlink' : 'link'} size={13} color={C.text2} />
            <Text style={styles.ghostText}>{connected ? '断开连接' : '重新连接'}</Text>
          </Pressable>

          <Pressable style={styles.ghostBtn} onPress={onRemove} disabled={busy}>
            <Icon name="trash" size={13} color={C.danger} />
            <Text style={[styles.ghostText, { color: C.danger }]}>移除设备</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/* ---------------------------------------------------------------------- iOS */

const SYNC_RANGES = [7, 21, 30];

function HealthSyncPanel() {
  const { app, busy } = useAppState();
  const [available, setAvailable] = React.useState(null); // null = 检测中

  const settings = app ? app.settings : null;
  const mockOn = !!(settings && settings.useMockHealth);
  const authorized = !!(app && app.sync && app.sync.authorized);
  const lastSyncAt = app && app.sync ? app.sync.lastSyncAt : null;
  const lastDays = app && app.sync ? app.sync.lastSyncDays : null;
  const lastError = app && app.sync ? app.sync.lastError : null;
  const days = settings && settings.syncDays ? settings.syncDays : 21;
  const autoSync = !!(settings && settings.autoSync);
  const vitalDays = app ? Object.keys(app.vitals || {}).length : 0;

  React.useEffect(() => {
    let alive = true;
    health.isAvailable(settings).then((v) => {
      if (alive) setAvailable(!!v);
    });
    return () => {
      alive = false;
    };
    // 换到示例数据时不查原生模块
  }, [mockOn]);

  const missing = available === false && !mockOn;

  return (
    <>
      <SectionTitle right={mockOn ? '示例数据' : 'HealthKit'}>同步健康数据</SectionTitle>

      <View style={styles.box}>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>授权状态</Text>
          <Text style={[styles.rowValue, !mockOn && authorized && { color: C.ok }]}>
            {mockOn ? '示例数据' : authorized ? '已授权' : '未授权'}
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>读取内容</Text>
          <Text style={styles.rowValue} numberOfLines={1}>
            步数 · 睡眠 · 静息心率 · HRV · 血氧
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>最近同步</Text>
          <Text style={styles.rowValue}>
            {lastSyncAt ? ago(lastSyncAt) + (lastDays ? ' · ' + lastDays + ' 天' : '') : '从未'}
          </Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.rowLabel}>已存体征</Text>
          <Text style={styles.rowValue}>{vitalDays} 天</Text>
        </View>

        {lastError && !mockOn ? <Text style={styles.err}>{lastError}</Text> : null}
        {missing ? (
          <Text style={styles.err}>
            这个安装包没有编译 HealthKit 模块，读不到真实数据。可以先用下面的示例数据把流程走通。
          </Text>
        ) : null}

        <View style={styles.rangeRow}>
          <Text style={styles.rowLabel}>同步范围</Text>
          <View style={styles.chips}>
            {SYNC_RANGES.map((n) => (
              <Pressable
                key={n}
                style={[styles.chip, days === n && styles.chipOn]}
                onPress={() => store.setSyncDays(n)}
              >
                <Text style={[styles.chipText, days === n && styles.chipTextOn]}>{n} 天</Text>
              </Pressable>
            ))}
          </View>
        </View>

        <Pressable style={styles.btn} disabled={busy} onPress={() => store.syncHealth(days)}>
          <Icon name="sync" size={13} color={C.accent} />
          <Text style={styles.btnText}>{busy ? '同步中…' : '立即同步 ' + days + ' 天'}</Text>
        </Pressable>
      </View>

      <View style={[styles.box, { marginTop: S.sm }]}>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <Text style={styles.rowLabel}>打开 App 自动同步</Text>
            <Text style={styles.hint}>
              每次启动在后台拉一次最近 {days} 天。失败只记错误，不弹窗打断你。
            </Text>
          </View>
          <Switch
            value={autoSync}
            onValueChange={(v) => store.setAutoSync(v)}
            trackColor={{ true: 'rgba(76,141,255,0.5)', false: '#2A3444' }}
            thumbColor={autoSync ? C.accent : '#8C9AB0'}
          />
        </View>
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  box: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    borderRadius: R.card,
    backgroundColor: C.surface,
    padding: S.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 5,
    gap: S.sm,
  },
  rowLabel: { color: '#CFD8E6', fontSize: 12 },
  rowValue: { color: C.text3, fontSize: 11, flexShrink: 1, textAlign: 'right' },
  hint: { color: '#4A566B', fontSize: 9.5, lineHeight: 16, marginTop: 4 },
  err: { color: C.warn, fontSize: 10, marginTop: 4, lineHeight: 15 },
  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: S.md,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(76,141,255,0.4)',
    backgroundColor: 'rgba(76,141,255,0.08)',
  },
  btnOff: { borderColor: C.border, backgroundColor: 'transparent' },
  btnText: { color: C.accent, fontSize: 12 },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: S.sm,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(76,141,255,0.35)',
    backgroundColor: 'rgba(76,141,255,0.06)',
  },
  addText: { color: C.accent, fontSize: 12 },
  emptyTitle: { color: C.text, fontSize: 12.5 },
  device: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    borderRadius: R.card,
    backgroundColor: C.surface,
    padding: S.md,
    marginBottom: S.sm,
  },
  deviceHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  deviceName: { flex: 1, color: C.text, fontSize: 12.5 },
  deviceStatus: { fontSize: 10 },
  deviceMeta: { color: '#4A566B', fontSize: 9.5, marginTop: 5, marginLeft: 12 },
  deviceFoot: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 6,
    marginLeft: 12,
    gap: S.sm,
  },
  deviceReads: { flex: 1, color: C.text3, fontSize: 9.5 },
  deviceSync: { color: '#4A566B', fontSize: 9.5 },
  rangeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: S.sm,
    gap: S.sm,
  },
  chips: { flexDirection: 'row', gap: 6 },
  chip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: R.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    backgroundColor: C.sunken,
  },
  chipOn: { borderColor: 'rgba(76,141,255,0.5)', backgroundColor: 'rgba(76,141,255,0.12)' },
  chipText: { color: C.text3, fontSize: 10.5 },
  chipTextOn: { color: C.accent },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(4,7,12,0.6)' },
  sheet: {
    backgroundColor: C.surface,
    borderTopLeftRadius: R.sheet,
    borderTopRightRadius: R.sheet,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: C.borderStrong,
    paddingHorizontal: S.lg,
    paddingTop: S.sm,
  },
  handle: {
    alignSelf: 'center',
    width: 34,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: C.borderStrong,
    marginBottom: S.md,
  },
  sheetHead: { flexDirection: 'row', alignItems: 'center' },
  sheetTitle: { color: C.text, fontSize: 14, fontWeight: '600' },
  sheetFoot: { color: '#3E4A5E', fontSize: 9.5, marginTop: S.md, lineHeight: 15 },
  catalogRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 11 },
  catalogName: { color: C.text, fontSize: 12.5 },
  catalogNote: { color: '#4A566B', fontSize: 9.5, marginTop: 3 },
  catalogAction: { color: C.accent, fontSize: 11 },
  detailBox: {
    marginTop: S.sm,
    paddingHorizontal: S.md,
    paddingVertical: S.xs,
    borderRadius: 10,
    backgroundColor: C.sunken,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  ghostBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: S.sm,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
  },
  ghostText: { color: C.text2, fontSize: 12 },
});

module.exports = { DeviceManager, HealthSyncPanel };
