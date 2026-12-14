/**
 * 章节正文的加载与缓存。
 *
 * 正文随 App 打包（src/data/bookText.json，由 assets/book/*.md 生成），
 * 所以没有网络也能读；解析结果缓存在内存里，来回翻章不重复解析。
 */
const { parseChapter } = require('../domain/book');
const { themeById } = require('../domain/themes');
const TEXT = require('./bookText.json');

const cache = {};

function rawTextOf(theme) {
  return theme && TEXT[theme.id] ? TEXT[theme.id] : '';
}

/**
 * @param {object|string} themeOrId 主题对象或主题 id（如 't05'）
 * @returns {{no,title,lead,sections,charCount,sectionCount} | null}
 */
function chapterOf(themeOrId) {
  const theme = typeof themeOrId === 'string' ? themeById(themeOrId) : themeOrId;
  if (!theme) return null;
  if (cache[theme.id]) return cache[theme.id];

  const raw = rawTextOf(theme);
  const content = raw.trim()
    ? parseChapter(raw, theme)
    : {
        no: theme.no,
        title: theme.title,
        lead: [{ kind: 'paragraph', text: '这一章的正文没有随包打进来。' }],
        sections: [],
        charCount: 0,
        sectionCount: 0,
      };

  cache[theme.id] = content;
  return content;
}

function hasChapter(themeId) {
  return typeof TEXT[themeId] === 'string' && TEXT[themeId].trim().length > 0;
}

function chapterIds() {
  return Object.keys(TEXT).sort();
}

module.exports = { chapterOf, hasChapter, rawTextOf, chapterIds };
