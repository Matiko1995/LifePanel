/**
 * 极小的可观察 store（不用 zustand，少一个依赖）。
 * 状态 = { ready, busy, app, view, toast }
 */
const repo = require('../data/repo');
const actions = require('../domain/actions');
const devices = require('../domain/devices');
const tasks = require('../domain/tasks');
const { dimByKey } = require('../domain/dimensions');
const health = require('../health');
const selectors = require('./selectors');
const { todayStr, addDays } = require('../domain/dates');

const DEFAULT_SYNC_DAYS = 21;
const MIN_SYNC_DAYS = 1;
const MAX_SYNC_DAYS = 90;

function clampDays(days) {
  const n = Math.round(Number(days));
  if (!Number.isFinite(n)) return DEFAULT_SYNC_DAYS;
  return Math.max(MIN_SYNC_DAYS, Math.min(MAX_SYNC_DAYS, n));
}

function createStore() {
  let state = { ready: false, busy: false, app: null, view: null, toast: null };
  const subs = new Set();

  const emit = () => {
    for (const fn of subs) fn(state);
  };
  const set = (patch) => {
    state = Object.assign({}, state, patch);
    emit();
  };

  let toastTimer = null;
  const toast = (msg, tone) => {
    set({ toast: { msg, tone: tone || 'good', id: Date.now() } });
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => set({ toast: null }), 2000);
  };

  const refresh = (app) => {
    set({ app, view: selectors.derive(app, todayStr()) });
  };

  const init = async () => {
    set({ busy: true });
    const loaded = await repo.loadState();
    const caught = await repo.catchUp(loaded, todayStr());
    await repo.saveState(caught.state);
    refresh(caught.state);
    set({ busy: false, ready: true });
    if (caught.baselineCreated) toast('基线建立好了，从现在开始算进退');

    // 自动同步：只在"已经授权过"的前提下跑，避免每次启动都弹授权框
    const app = state.app;
    if (app && app.settings && app.settings.autoSync && app.sync && app.sync.authorized) {
      syncHealth(app.settings.syncDays || DEFAULT_SYNC_DAYS, { silent: true });
    }
  };

  const recordReading = async ({ themeId, minutes, rating }) => {
    if (!state.app) return null;
    const res = actions.applyReading(state.app, { themeId, minutes, rating, now: Date.now() });
    if (res.exp <= 0 && res.reason !== 'ok') {
      const map = {
        daily_cap: '今天学识的进度已经加满了',
        weekly_cap: '本周学识已经加满，下周继续',
        no_change: '这一条没产生新进度',
      };
      toast(map[res.reason] || '记下了', res.reason === 'ok' ? 'good' : 'flat');
    } else {
      toast('+' + res.exp + ' 学识', 'good');
    }
    await repo.saveState(res.state);
    refresh(res.state);
    return res;
  };

  /**
   * 同步：授权 → 拉取 → 写体征 → 建基线/结算 → 落盘。
   * @param {number} days 同步天数
   * @param {{deviceId?: string, silent?: boolean}} [opts]
   *   deviceId 表示"这次同步是哪台设备触发的"，成功后回写该设备的 lastSyncAt；
   *   silent 用于启动时自动同步，失败不弹提示只记 lastError。
   * @returns {Promise<{ok: boolean, days?: number, error?: string}>}
   */
  const syncHealth = async (days, opts) => {
    const o = opts || {};
    if (!state.app) return { ok: false, error: 'not_ready' };

    const n = clampDays(days);
    set({ busy: true });

    const app = actions.clone(state.app);
    const endDate = todayStr();
    const startDate = addDays(endDate, -(n - 1));

    if (app.settings.useMockHealth) {
      // 示例数据不需要授权
    } else {
      // 先看原生模块在不在：Android 的 react-native-google-fit 默认被 react-native.config.js
      // 关掉了链接（见那个文件的注释），这时授权必然失败，不如直接说清楚。
      const available = await health.isAvailable(app.settings);
      if (!available) {
        const name = health.providerName(app.settings);
        const msg =
          '当前安装包没有接入 ' + name + '，读不到健康数据。打开下面的「示例数据」可以先把流程走通。';
        app.sync = Object.assign({}, app.sync, {
          provider: health.providerId(app.settings),
          lastError: msg,
        });
        if (o.deviceId) app.devices = devices.setStatus(app.devices, o.deviceId, 'unavailable');
        await repo.saveState(app);
        refresh(app);
        set({ busy: false });
        if (!o.silent) toast(msg, 'bad');
        return { ok: false, error: 'unavailable' };
      }

      const auth = await health.authorize(app.settings);
      app.sync = Object.assign({}, app.sync, {
        authorized: !!auth.authorized,
        provider: health.providerId(app.settings),
        lastError: auth.authorized ? null : auth.error || '未授权',
      });
      if (!auth.authorized) {
        if (o.deviceId) app.devices = devices.setStatus(app.devices, o.deviceId, 'error');
        await repo.saveState(app);
        refresh(app);
        set({ busy: false });
        if (!o.silent) toast('没拿到健康数据权限，可以先试试示例数据', 'bad');
        return { ok: false, error: app.sync.lastError };
      }
    }

    const range = await health.fetchRange(app.settings, startDate, endDate);
    const rows = Object.keys(range || {}).map((d) => range[d]);
    if (rows.length === 0) {
      if (o.deviceId) app.devices = devices.setStatus(app.devices, o.deviceId, 'error');
      await repo.saveState(app);
      refresh(app);
      set({ busy: false });
      if (!o.silent) toast('这次没读到数据，检查下手环或权限', 'bad');
      return { ok: false, error: 'no_rows' };
    }

    let next = app;
    for (const row of rows) next = actions.applyVitalDay(next, row);

    const at = Date.now();
    next.sync = Object.assign({}, next.sync, {
      lastSyncAt: at,
      lastSyncDays: n,
      provider: health.providerId(next.settings),
      authorized: true,
      lastError: null,
    });
    if (o.deviceId) next.devices = devices.applySync(next.devices, o.deviceId, at);
    else if (next.devices && next.devices.list && next.devices.list.length) {
      // 不指定设备的"全部同步"：已连接的设备都刷新时间，断开的保持原样
      next.devices = devices.applySyncAll(next.devices, at);
    }

    const withBaseline = actions.ensureBaseline(next);
    const settled = actions.settleAllPendingWeeks(withBaseline.state, todayStr());

    await repo.saveState(settled.state);
    refresh(settled.state);
    set({ busy: false });

    if (withBaseline.created) toast('基线建立好了：' + rows.length + ' 天数据');
    else if (!o.silent) toast('已同步 ' + rows.length + ' 天体征', 'good');
    return { ok: true, days: rows.length };
  };

  const useMockHealth = async (on) => {
    if (!state.app) return;
    const app = actions.clone(state.app);
    app.settings.useMockHealth = !!on;
    await repo.saveState(app);
    refresh(app);
    if (on) {
      await syncHealth(app.settings.syncDays || DEFAULT_SYNC_DAYS);
    }
  };

  /** 同步范围（7/21/30 天）——存进 settings，下次同步和"立即同步"按钮都用它 */
  const setSyncDays = async (days) => {
    if (!state.app) return;
    const app = actions.clone(state.app);
    app.settings.syncDays = clampDays(days);
    await repo.saveState(app);
    refresh(app);
  };

  const setAutoSync = async (on) => {
    if (!state.app) return;
    const app = actions.clone(state.app);
    app.settings.autoSync = !!on;
    await repo.saveState(app);
    refresh(app);
    toast(on ? '以后每次打开 App 自动同步一次' : '已关闭自动同步', 'flat');
  };

  /**
   * 添加设备：先登记，再判断能不能同步。
   * 数据源没接入时只登记（状态"待接入"），不假装连上了；
   * 数据源可用时才立刻走一次授权+同步。
   */
  const addDevice = async (catalogKey) => {
    if (!state.app) return null;
    const res = devices.addDeviceFromCatalog(state.app.devices, catalogKey, { now: Date.now() });
    if (!res.device) {
      toast('暂不支持这个设备', 'bad');
      return null;
    }

    const settings = state.app.settings;
    const sourceReady = settings.useMockHealth ? true : await health.isAvailable(settings);

    const app = actions.clone(state.app);
    app.devices = sourceReady
      ? res.devices
      : devices.setStatus(res.devices, res.device.id, 'unavailable');
    await repo.saveState(app);
    refresh(app);

    if (!sourceReady) {
      toast(
        '已登记「' + res.device.name + '」；当前安装包还没接入 ' + health.providerName(settings) + '，暂时读不到数据',
        'flat'
      );
      return devices.findDevice(app.devices, res.device.id);
    }

    await syncHealth(settings.syncDays || DEFAULT_SYNC_DAYS, { deviceId: res.device.id });
    return res.device;
  };

  const syncDevice = async (id) => {
    if (!state.app) return;
    const device = devices.findDevice(state.app.devices, id);
    if (!device) return;
    if (device.status === 'disconnected') {
      toast('先把设备连上再同步', 'bad');
      return;
    }
    await syncHealth(state.app.settings.syncDays || DEFAULT_SYNC_DAYS, { deviceId: id });
  };

  const disconnectDevice = async (id) => {
    if (!state.app) return;
    const app = actions.clone(state.app);
    app.devices = devices.setStatus(app.devices, id, 'disconnected');
    await repo.saveState(app);
    refresh(app);
    toast('已断开连接', 'flat');
  };

  const reconnectDevice = async (id) => {
    if (!state.app) return;
    const app = actions.clone(state.app);
    app.devices = devices.setStatus(app.devices, id, 'connected');
    await repo.saveState(app);
    refresh(app);
    await syncHealth(app.settings.syncDays || DEFAULT_SYNC_DAYS, { deviceId: id });
  };

  const removeDevice = async (id) => {
    if (!state.app) return;
    const app = actions.clone(state.app);
    app.devices = devices.removeDevice(app.devices, id);
    await repo.saveState(app);
    refresh(app);
    toast('已移除设备', 'flat');
  };

  /**
   * 打卡 / 待办：完成一次就给对应维度加进度（受每日/每周上限约束）。
   * 具体规则在 domain/tasks.js（纯函数），这里只负责落盘 + 提示。
   */
  const addTask = async (input) => {
    if (!state.app) return null;
    const res = tasks.addTask(state.app, input, Date.now());
    if (!res.task) {
      toast(res.reason === 'empty_title' ? '先给任务起个名字' : '这条任务没建成功', 'bad');
      return null;
    }
    await repo.saveState(res.state);
    refresh(res.state);
    toast('已添加「' + res.task.title + '」', 'good');
    return res.task;
  };

  const toggleTask = async (id) => {
    if (!state.app) return null;
    const today = todayStr();
    const res = tasks.toggleTask(state.app, id, today, Date.now());
    if (!res.changed) return null;

    await repo.saveState(res.state);
    refresh(res.state);

    const dim = dimByKey(res.task.dimension);
    const dimName = dim ? dim.name : res.task.dimension;
    if (res.done) {
      if (res.exp > 0) toast('+' + res.exp + ' ' + dimName + '进度', 'good');
      else if (res.cappedReason === 'daily') toast(dimName + '今天已经加满（每日上限）', 'flat');
      else toast(dimName + '本周已经加满（每周上限）', 'flat');
    } else {
      toast(res.task.kind === tasks.HABIT ? '已取消今天的打卡' : '已取消完成', 'flat');
    }
    return res;
  };

  const removeTask = async (id) => {
    if (!state.app) return;
    const res = tasks.removeTask(state.app, id);
    if (!res.changed) return;
    await repo.saveState(res.state);
    refresh(res.state);
    toast('已删除「' + res.task.title + '」', 'flat');
  };

  const resetAll = async () => {
    const fresh = await repo.resetState();
    refresh(fresh);
    toast('数据已清空', 'flat');
  };

  const dismissToast = () => set({ toast: null });

  return {
    subscribe(fn) {
      subs.add(fn);
      return () => subs.delete(fn);
    },
    get: () => state,
    init,
    recordReading,
    syncHealth,
    useMockHealth,
    setSyncDays,
    setAutoSync,
    addDevice,
    syncDevice,
    disconnectDevice,
    reconnectDevice,
    removeDevice,
    addTask,
    toggleTask,
    removeTask,
    resetAll,
    dismissToast,
  };
}

const store = createStore();
module.exports = store;
