/**
 * 学识模块的书单 = 《高性价比人生指南》的 35 个章节。
 *
 * 来源：github.com/eternity4719/HowToLiveBetter 的 book/ 目录
 *      （仓库在 2026-12 新增了「35 大灾难」，这里同步到 35 篇）
 *
 * 章节名是原文标题，未做改写。
 * minutes = 按原文体量估算的阅读时长（约 1200 字节/分钟，取整到 5 分钟），
 *           用于给每个主题一个"读完了吗"的锚点。
 *
 * 版权：正文按 CC BY 4.0 发布（参见仓库 README），要求署名 + 链接。
 *      正文按章节离线打包（assets/book/*.md → src/data/bookText.json），
 *      正文未改动，只做排版适配；书架和章节页都保留作者与仓库地址。
 */

const BOOK = {
  id: 'howtolivebetter',
  title: '高性价比人生指南',
  author: 'eternity4719',
  repo: 'https://github.com/eternity4719/HowToLiveBetter',
  site: 'https://eternity4719.github.io/HowToLiveBetter/',
  license: 'CC BY 4.0（待与作者确认）',
};

/** 三条线：投资 / 编程 / 通识 */
const LINES = [
  { key: 'invest', name: '投资与钱', color: '#2FD07B', weight: 0.4 },
  { key: 'code', name: '技术与职业', color: '#4C8DFF', weight: 0.3 },
  { key: 'general', name: '生活通识', color: '#FFC247', weight: 0.3 },
];

// [章节号, 标题, 所属线, 估算分钟]
const RAW = [
  [1, '不要早死', 'general', 145],
  [2, '不要慢慢死', 'general', 120],
  [3, '不要浪费精力', 'general', 55],
  [4, '不要浪费时间', 'general', 25],
  [5, '不要浪费钱', 'invest', 125],
  [6, '反面清单', 'general', 110],
  [7, '没钱的时候怎么活', 'invest', 65],
  [8, '别把自己搭进去', 'invest', 130],
  [9, '普通人容易踩的法律红线', 'general', 95],
  [10, '恋爱和结婚划不划算', 'general', 55],
  [11, '程序员和技术人容易踩的红线', 'code', 55],
  [12, '创业与做生意', 'invest', 80],
  [13, '紧急情况', 'general', 150],
  [14, '账号与信息安全', 'general', 25],
  [15, '租房与买房', 'invest', 40],
  [16, '得了慢性病之后怎么活', 'general', 40],
  [17, '家里有老人', 'general', 40],
  [18, '养孩子划不划算', 'general', 15],
  [19, '在职离职和工伤', 'invest', 70],
  [20, '刚出生的孩子怎么带', 'general', 45],
  [21, '出国旅行与境外安全', 'general', 30],
  [22, '怎么放松', 'general', 30],
  [23, '学什么技能划算', 'code', 55],
  [24, '看病', 'general', 40],
  [25, '人走了以后要办什么', 'general', 30],
  [26, '做一个网站或平台', 'code', 35],
  [27, '怀孕和生产', 'general', 50],
  [28, '别为了外形把身体搞坏', 'general', 25],
  [29, '遭遇重大打击之后', 'general', 35],
  [30, '上学以后的孩子', 'general', 60],
  [31, '十八岁之后有哪几条路', 'code', 65],
  [32, '出国留学', 'general', 25],
  [33, '残疾之后怎么活', 'general', 55],
  [34, '家里的常备药别吃出事', 'general', 40],
  [35, '大灾难', 'general', 40],
];

const THEMES = RAW.map(([no, title, line, minutes]) => ({
  id: 't' + String(no).padStart(2, '0'),
  no,
  title,
  line,
  minutes,
  chapterFile: String(no).padStart(2, '0') + '-' + title + '.md',
}));

const TOTAL_MINUTES = THEMES.reduce((s, t) => s + t.minutes, 0);

function themesOfLine(line) {
  return THEMES.filter((t) => t.line === line);
}

function themeById(id) {
  return THEMES.find((t) => t.id === id) || null;
}

module.exports = { BOOK, LINES, THEMES, TOTAL_MINUTES, themesOfLine, themeById };
