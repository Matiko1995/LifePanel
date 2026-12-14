/**
 * 存储编排：读 → 迁移 → 写。
 * 所有业务规则都在 domain/actions 里，这里只负责落盘。
 */
const storage = require('./storage');
const actions = require('../domain/actions');
const devices = require('../domain/devices');
const { todayStr } = require('../domain/dates');

async function loadState() {
  const saved = await storage.load();
  if (!saved || !saved.version) {
    return actions.emptyState();
  }
  // 逐版本迁移（目前只有 v1）
  const base = actions.emptyState();
  const merged = Object.assign({}, base, saved);
  merged.profile = Object.assign({}, base.profile, saved.profile);
  merged.settings = Object.assign({}, base.settings, saved.settings);
  merged.sync = Object.assign({}, base.sync, saved.sync);
  merged.devices = devices.mergeDevices(base.devices, saved.devices);
  return merged;
}

async function saveState(state) {
  return storage.save(state);
}

async function resetState() {
  await storage.clear();
  return actions.emptyState();
}

/** 启动时补算：建立基线 + 结算所有过期周 */
async function catchUp(state, today) {
  const t = today || todayStr();
  const withBaseline = actions.ensureBaseline(state);
  const settled = actions.settleAllPendingWeeks(withBaseline.state, t);
  return {
    state: settled.state,
    baselineCreated: withBaseline.created,
    settledWeeks: settled.settledWeeks,
  };
}

module.exports = { loadState, saveState, resetState, catchUp };
