/**
 * 健康数据入口。上层只调这里，不关心底下是 HealthKit、Google Fit 还是示例数据。
 * 换 Health Connect 时只改这个文件。
 */
const { Platform } = require('react-native');
const healthkit = require('./healthkit');
const googlefit = require('./googlefit');
const mock = require('./mock');

function provider(settings) {
  if (settings && settings.useMockHealth) return mock;
  return Platform.OS === 'ios' ? healthkit : googlefit;
}

/**
 * Android 走「连接设备管理」：手环/手表的数据是被各家 App 写进 Google Fit 的，
 * 用户能管的是"登记了哪几台设备、哪台在同步"。iOS 的 HealthKit 由系统直接汇总
 * （Apple Watch 写进健康 App），没有"设备"这一层，所以那边只做「同步健康数据」。
 */
function supportsDevices() {
  return Platform.OS === 'android';
}

/** 当前来源在界面上该叫什么：「HealthKit」/「Google Fit」/「示例数据」 */
function sourceLabel(settings) {
  return provider(settings).name;
}

async function authorize(settings) {
  const p = provider(settings);
  if (typeof p.authorize !== 'function') return { authorized: false, error: 'no_adapter' };
  return p.authorize();
}

/**
 * 原生模块是否真的编译进了包。UI 用它决定要不要提示"这个包读不到真实数据"。
 * 没实现的适配器按"不可用"算，绝不假装成功。
 */
async function isAvailable(settings) {
  const p = provider(settings);
  if (typeof p.isAvailable !== 'function') return false;
  try {
    return !!(await p.isAvailable());
  } catch (e) {
    return false;
  }
}

/**
 * 拉取一段时间内的日粒度体征。
 * @returns {Promise<{[date:string]: {date, rhr?, hrv?, spo2?, sleepMin?, sleepOnsetMin?, steps?}}>}
 */
async function fetchRange(settings, startDate, endDate) {
  const p = provider(settings);
  if (typeof p.fetchRange !== 'function') return {};
  try {
    return await p.fetchRange(startDate, endDate);
  } catch (e) {
    return {};
  }
}

function providerName(settings) {
  return provider(settings).name;
}

function providerId(settings) {
  return provider(settings).id;
}

module.exports = {
  provider,
  authorize,
  fetchRange,
  providerName,
  providerId,
  isAvailable,
  supportsDevices,
  sourceLabel,
};
