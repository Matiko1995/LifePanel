/**
 * iOS HealthKit 适配器（react-native-health）。
 *
 * 只读，不写回健康 App —— 减少审核摩擦（App Store 指南 5.1.3）。
 * 需要 Info.plist: NSHealthShareUsageDescription
 * 需要在 Xcode 打开 HealthKit capability。
 */
const { toLocalDate } = require('../domain/dates');

const READ_TYPES = [
  'Steps',
  'SleepAnalysis',
  'RestingHeartRate',
  'HeartRateVariabilitySDNN',
  'OxygenSaturation',
];

function sdk() {
  try {
    // 懒加载：没有原生模块时不要直接崩在 import 阶段
    // eslint-disable-next-line global-require
    return require('react-native-health');
  } catch (e) {
    return null;
  }
}

function call(fnName, args) {
  const HK = sdk();
  if (!HK || typeof HK[fnName] !== 'function') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      HK[fnName](args, (err, res) => resolve(err ? null : res));
    } catch (e) {
      resolve(null);
    }
  });
}

function iso(d) {
  return new Date(d).toISOString();
}

/** 睡前时刻：距前一天 18:00 的分钟数（0–720） */
function onsetMinutes(startDate, endDate) {
  const end = new Date(endDate);
  const anchor = new Date(end);
  anchor.setHours(18, 0, 0, 0);
  anchor.setDate(anchor.getDate() - 1);
  const m = Math.round((new Date(startDate) - anchor) / 60000);
  return Math.max(0, Math.min(720, m));
}

function bucket(map, date) {
  if (!map[date]) map[date] = { date, sleepMin: 0, onset: null, rhr: [], hrv: [], spo2: [], steps: 0 };
  return map[date];
}

const adapter = {
  id: 'healthkit',
  name: 'HealthKit',
  isAvailable: async () => {
    if (!sdk()) return false;
    try {
      // react-native-health 的 JS 入口读取 NativeModules.AppleHealthKit；
      // 没开 HealthKit capability / 没链接原生模块时它是 undefined。
      const { NativeModules } = require('react-native');
      return !!NativeModules.AppleHealthKit;
    } catch (e) {
      return false;
    }
  },

  authorize: async () => {
    const HK = sdk();
    if (!HK) return { authorized: false, error: 'HealthKit 模块不可用（未编译进原生包）' };
    const permissions = { permissions: { read: READ_TYPES } };
    const res = await new Promise((resolve) => {
      try {
        HK.initHealthKit(permissions, (err) => resolve(!err));
      } catch (e) {
        resolve(false);
      }
    });
    return { authorized: res };
  },

  /** @returns {Promise<{[date:string]: object}>} */
  fetchRange: async (startDate, endDate) => {
    const from = iso(startDate);
    const to = iso(endDate);
    const map = {};

    const [steps, sleep, rhr, hrv, spo2] = await Promise.all([
      call('getDailyStepCountSamples', { startDate: from, endDate: to }),
      call('getSleepSamples', { startDate: from, endDate: to }),
      call('getRestingHeartRateSamples', { startDate: from, endDate: to, limit: 200 }),
      call('getHeartRateVariabilitySamples', { startDate: from, endDate: to, limit: 400 }),
      call('getOxygenSaturationSamples', { startDate: from, endDate: to, limit: 400 }),
    ]);

    if (Array.isArray(steps)) {
      for (const s of steps) {
        const d = toLocalDate(s.startDate || s.date);
        bucket(map, d).steps += s.value || 0;
      }
    }

    if (Array.isArray(sleep)) {
      for (const s of sleep) {
        const v = String(s.value || '').toUpperCase();
        if (v !== 'ASLEEP' && v !== 'CORE' && v !== 'DEEP' && v !== 'REM') continue;
        const wakeDay = toLocalDate(s.endDate);
        const b = bucket(map, wakeDay);
        b.sleepMin += Math.max(0, (new Date(s.endDate) - new Date(s.startDate)) / 60000);
        const m = onsetMinutes(s.startDate, s.endDate);
        b.onset = b.onset == null ? m : Math.min(b.onset, m);
      }
    }

    if (Array.isArray(rhr)) {
      for (const s of rhr) {
        const d = toLocalDate(s.startDate);
        bucket(map, d).rhr.push(s.value);
      }
    }

    if (Array.isArray(hrv)) {
      for (const s of hrv) {
        const d = toLocalDate(s.startDate);
        bucket(map, d).hrv.push(s.value);
      }
    }

    if (Array.isArray(spo2)) {
      for (const s of spo2) {
        const d = toLocalDate(s.startDate);
        // HealthKit 血氧是 0–1 的比例
        bucket(map, d).spo2.push((s.value || 0) <= 1 ? s.value * 100 : s.value);
      }
    }

    return finalize(map);
  },
};

function medianOf(arr) {
  if (!arr || arr.length === 0) return null;
  const a = arr.slice().sort((x, y) => x - y);
  const mid = Math.floor(a.length / 2);
  return a.length % 2 ? a[mid] : (a[mid - 1] + a[mid]) / 2;
}

function finalize(map) {
  const out = {};
  for (const date of Object.keys(map)) {
    const b = map[date];
    const row = { date, source: 'healthkit' };
    if (b.steps > 0) row.steps = Math.round(b.steps);
    if (b.sleepMin > 0) row.sleepMin = Math.round(b.sleepMin);
    if (b.onset != null) row.sleepOnsetMin = b.onset;
    const rhr = medianOf(b.rhr);
    if (rhr != null) row.rhr = Math.round(rhr);
    const hrv = medianOf(b.hrv);
    if (hrv != null) row.hrv = Math.round(hrv);
    const spo2 = medianOf(b.spo2);
    if (spo2 != null) row.spo2 = Math.round(spo2);
    out[date] = row;
  }
  return out;
}

module.exports = adapter;
