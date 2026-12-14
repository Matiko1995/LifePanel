/**
 * Android Google Fit 适配器（react-native-google-fit）。
 *
 * ⚠️ 重要事实：Google 已于 2024 年宣布弃用 Fit APIs，官方迁移到 Health Connect。
 *    如果你的目标用户在 2026 年之后装 App，Android 端大概率要换 Health Connect
 *    （react-native-health-connect）。所以这里只在 health/index.js 里做薄封装，
 *    换底层不会影响 domain 层——上层只认 fetchRange 返回的日粒度对象。
 *
 * 需要 AndroidManifest 里声明 fitness 权限，并在 Google Cloud 建 OAuth 客户端。
 */
const { toLocalDate, addDays } = require('../domain/dates');

const SCOPES = [
  'https://www.googleapis.com/auth/fitness.activity.read',
  'https://www.googleapis.com/auth/fitness.sleep.read',
  'https://www.googleapis.com/auth/fitness.heart_rate.read',
  'https://www.googleapis.com/auth/fitness.body.read',
];

function sdk() {
  try {
    // eslint-disable-next-line global-require
    const mod = require('react-native-google-fit');
    // 0.21 的入口是 `export default new RNGoogleFit()`：require 拿到的是 { default: 实例 }，
    // 直接调 mod.authorize 会得到 "GF.authorize is not a function"。
    return mod && mod.default ? mod.default : mod;
  } catch (e) {
    return null;
  }
}

const adapter = {
  id: 'googlefit',
  name: 'Google Fit',
  isAvailable: async () => {
    const GF = sdk();
    if (!GF) return false;
    try {
      // 0.21 的 JS 入口在加载时就取 NativeModules.RNGoogleFit；
      // 原生没链接时（见 react-native.config.js 里的禁用配置）它是 null。
      // 光 require 得到 JS 对象 ≠ 原生模块可用。
      const { NativeModules } = require('react-native');
      return !!NativeModules.RNGoogleFit;
    } catch (e) {
      return false;
    }
  },

  authorize: async () => {
    const GF = sdk();
    if (!GF) return { authorized: false, error: 'Google Fit 模块不可用（未编译进原生包）' };
    try {
      const res = await GF.authorize({ scopes: SCOPES });
      return { authorized: !!res.success, error: res.message };
    } catch (e) {
      const msg = e && e.message ? e.message : String(e);
      return { authorized: false, error: 'Google Fit 授权失败：' + msg };
    }
  },

  fetchRange: async (startDate, endDate) => {
    const GF = sdk();
    if (!GF) return {};
    const from = new Date(startDate).toISOString();
    const to = new Date(endDate).toISOString();
    const map = {};

    const safely = async (fnName, args) => {
      if (typeof GF[fnName] !== 'function') return null;
      try {
        return await GF[fnName](args);
      } catch (e) {
        return null;
      }
    };

    const steps = await safely('getDailyStepCountSamples', { startDate: from, endDate: to });
    if (Array.isArray(steps)) {
      for (const bucket of steps) {
        const inner = bucket.steps || [];
        for (const s of inner) {
          const d = toLocalDate(s.date);
          map[d] = Object.assign({ date: d, source: 'googlefit' }, map[d]);
          map[d].steps = (map[d].steps || 0) + (s.value || 0);
        }
      }
    }

    const sleep = await safely('getSleepSamples', { startDate: from, endDate: to });
    if (Array.isArray(sleep)) {
      for (const s of sleep) {
        const wakeDay = toLocalDate(s.endDate);
        map[wakeDay] = Object.assign({ date: wakeDay, source: 'googlefit' }, map[wakeDay]);
        map[wakeDay].sleepMin = (map[wakeDay].sleepMin || 0) +
          Math.max(0, (new Date(s.endDate) - new Date(s.startDate)) / 60000);
        if (map[wakeDay].sleepOnsetMin == null) {
          map[wakeDay].sleepOnsetMin = onsetMinutes(s.startDate, s.endDate);
        }
      }
    }

    for (const m of ['getHeartRateSamples', 'getOxygenSaturationSamples']) {
      const samples = await safely(m, { startDate: from, endDate: to });
      if (!Array.isArray(samples)) continue;
      const buckets = {};
      for (const s of samples) {
        const d = toLocalDate(s.startDate);
        (buckets[d] = buckets[d] || []).push(s.value);
      }
      for (const d of Object.keys(buckets)) {
        map[d] = Object.assign({ date: d, source: 'googlefit' }, map[d]);
        const med = medianOf(buckets[d]);
        if (med == null) continue;
        if (m === 'getHeartRateSamples') map[d].hrv = Math.round(med); // 注意：这是心率，不是 HRV
        else map[d].spo2 = Math.round(med <= 1 ? med * 100 : med);
      }
    }

    // 静息心率单独取（若 SDK 支持）
    const resting = await safely('getRestingHeartRate', { startDate: from, endDate: to });
    if (Array.isArray(resting)) {
      for (const s of resting) {
        const d = toLocalDate(s.startDate || s.date);
        if (s.value) {
          map[d] = Object.assign({ date: d, source: 'googlefit' }, map[d]);
          map[d].rhr = Math.round(s.value);
        }
      }
    }

    // 收尾：整数化
    const out = {};
    for (const d of Object.keys(map)) {
      const row = map[d];
      if (row.steps) row.steps = Math.round(row.steps);
      if (row.sleepMin) row.sleepMin = Math.round(row.sleepMin);
      out[d] = row;
    }
    return out;
  },
};

function onsetMinutes(startDate, endDate) {
  const end = new Date(endDate);
  const anchor = new Date(end);
  anchor.setHours(18, 0, 0, 0);
  anchor.setDate(anchor.getDate() - 1);
  const m = Math.round((new Date(startDate) - anchor) / 60000);
  return Math.max(0, Math.min(720, m));
}

function medianOf(arr) {
  if (!arr || arr.length === 0) return null;
  const a = arr.slice().sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

module.exports = adapter;
