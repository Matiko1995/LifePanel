/**
 * 示例数据适配器：没有手环、在模拟器里、或不想授权时用。
 * 生成一段"最近三周、略有起伏"的体征，便于把两条主流程走通。
 *
 * 刻意做成"看起来像真的"：有周末晚睡、有一天掉了步数、心率缓慢下降。
 */
const { addDays, toLocalDate } = require('../domain/dates');

function seeded(n) {
  // 简单确定性伪随机，避免每次刷新数字都变
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

function generate(endDate, days) {
  const out = {};
  for (let i = days - 1; i >= 0; i--) {
    const date = addDays(endDate, -i);
    const idx = days - 1 - i;
    const r = seeded(idx + 1);
    const r2 = seeded(idx + 101);
    const weekend = [0, 6].includes(new Date(date).getDay());

    const drift = (1 - idx / days) * 3; // 越往后静息心率越低一点
    const rhr = Math.round(64 - drift + r * 3 - (weekend ? 2 : 0));
    const hrv = Math.round(42 + drift * 2 + r2 * 6);
    const sleepMin = Math.round((weekend ? 8.4 : 7.1) * 60 + r2 * 40 - r * 25);
    const onset = Math.round((weekend ? 400 : 330) + r * 40); // 距 18:00 的分钟
    const steps = Math.round((weekend ? 5200 : 8300) + r2 * 2500 - (idx === 9 ? 3800 : 0));

    out[date] = {
      date,
      rhr,
      hrv,
      spo2: Math.round(96 + r2 * 2),
      sleepMin,
      sleepOnsetMin: onset,
      steps: Math.max(600, steps),
      source: 'mock',
    };
  }
  return out;
}

const adapter = {
  id: 'mock',
  name: '示例数据',
  isAvailable: async () => true,
  authorize: async () => ({ authorized: true }),
  fetchRange: async (startDate, endDate) => generate(endDate, 21),
};

module.exports = adapter;
