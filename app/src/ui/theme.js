/** 设计令牌（对应《设计规范》§7.2–§7.4） */
const C = {
  bg: '#0B0E14',
  surface: '#141922',
  elevated: '#1B2230',
  sunken: '#0F141C',
  border: '#232C3A',
  borderStrong: '#33405A',
  text: '#E8EDF5',
  text2: '#8C9AB0',
  text3: '#5A677D',
  accent: '#4C8DFF',
  ok: '#2FD07B',
  warn: '#FFC247',
  danger: '#FF5C5C',
  vit: '#FF6752',
  int: '#4C8DFF',
};

const S = { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 28 };
const R = { chip: 8, card: 12, sheet: 18, pill: 999 };

const font = {
  num: { fontVariant: ['tabular-nums'] },
};

module.exports = { C, S, R, font };
