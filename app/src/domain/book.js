/**
 * 《高性价比人生指南》正文解析（从 flutter_app 的 book_content.dart 移植）。
 *
 * 原文每章结构非常规整：
 *   # 14. 章节标题
 *   开头一段"口径"说明
 *   ### 1. 条目标题  <!-- 成本标签: 钱=0 时间=少 ... -->
 *   - 成本：……
 *   - 说人话：……
 *   - 收益：……
 *   - 证据等级：A
 *   - 来源：……
 *   - 备注：……
 *
 * 只解析这本书真正用到的语法（标题、条目、六类字段、成本标签注释、行内链接/加粗），
 * 不引入 Markdown 库：内容可控，渲染也就能为阅读做定制。
 *
 * 约束：纯函数，不 require('react-native')、不读写存储，可 node --test 直接跑。
 */

/** 正文里的一种排版块 */
// block = { kind: 'paragraph' | 'bullet', text, label?, body? }

const FIELD_LABELS = ['成本', '说人话', '收益', '证据等级', '来源', '备注', '怎么用', '原理', '代价'];

const HEADING_RE = /^###\s+(.*)$/;
const NUMBER_PREFIX_RE = /^(\d+)[.、]\s*(.*)$/;
const TAG_RE = /<!--\s*成本标签[:：]?\s*(.*?)\s*-->/;
const FIELD_RE = new RegExp('^(' + FIELD_LABELS.join('|') + ')\\s*[:：]\\s*(.*)$');
const MD_LINK_RE = /^\[([^\]]+)\]\(([^)]+)\)/;
const BARE_URL_RE = /^<(https?:\/\/[^>\s]+)>/;

/**
 * 解析一行里的 **加粗**、`代码`、[文字](链接)、<裸链接>。
 * 链接在正文里只留一个 [1] 编号（完整地址由 UI 放到"来源链接"里），
 * 这样长 URL 不会把正文撑得没法读。
 *
 * @returns {{spans: Array<{text:string, bold?:boolean, code?:boolean, link?:boolean}>, urls: string[], plain: string}}
 */
function parseInline(source) {
  const s = source == null ? '' : String(source);
  const spans = [];
  const urls = [];
  const plainParts = [];
  let buf = '';

  const push = (text, style) => {
    if (text) {
      spans.push(Object.assign({ text }, style || {}));
      plainParts.push(text);
    }
  };
  const flush = () => {
    if (buf) {
      push(buf, null);
      buf = '';
    }
  };
  const addLink = (label, url) => {
    flush();
    let idx = urls.indexOf(url);
    if (idx < 0) {
      urls.push(url);
      idx = urls.length - 1;
    }
    spans.push({ text: '[' + (idx + 1) + ']', link: true });
    // 纯文字里保留链接标签（裸 URL 就是地址本身），便于搜索/复制
    plainParts.push(label);
  };

  let i = 0;
  while (i < s.length) {
    // **加粗**
    if (s.startsWith('**', i)) {
      const end = s.indexOf('**', i + 2);
      if (end > i + 2) {
        flush();
        push(s.slice(i + 2, end), { bold: true });
        i = end + 2;
        continue;
      }
    }

    // `代码`
    if (s[i] === '`') {
      const end = s.indexOf('`', i + 1);
      if (end > i + 1) {
        flush();
        push(s.slice(i + 1, end), { code: true });
        i = end + 1;
        continue;
      }
    }

    // <https://...>  和  [文字](链接)
    if (s[i] === '<') {
      const bare = BARE_URL_RE.exec(s.slice(i));
      if (bare) {
        addLink(bare[1], bare[1]);
        i += bare[0].length;
        continue;
      }
    }
    if (s[i] === '[') {
      const md = MD_LINK_RE.exec(s.slice(i));
      if (md) {
        addLink(md[1], md[2]);
        i += md[0].length;
        continue;
      }
    }

    buf += s[i];
    i += 1;
  }
  flush();

  return {
    spans,
    urls,
    plain: plainParts.join(''),
  };
}

/**
 * 解析一章 Markdown。`theme` 提供章节号 / 标题（预估时长在 theme.minutes 上）。
 *
 * @returns {{no:number, title:string, lead:Array<object>, sections:Array<{index:number,title:string,tags:object,blocks:Array<object>}>, charCount:number, sectionCount:number}}
 */
function parseChapter(markdown, theme) {
  const lines = String(markdown || '').split(/\r?\n/);
  const lead = [];
  const sections = [];

  let buffer = null;
  let sectionTitle = null;
  let sectionTags = {};
  let sectionIndex = 0;
  let charCount = 0;
  let seenTitle = false;

  const closeSection = () => {
    if (sectionTitle == null) {
      if (buffer) lead.push.apply(lead, buffer);
    } else {
      sections.push({
        index: sectionIndex,
        title: sectionTitle,
        tags: sectionTags,
        blocks: buffer || [],
      });
    }
    buffer = null;
    sectionTitle = null;
    sectionTags = {};
  };

  for (const rawLine of lines) {
    const line = (rawLine || '').replace(/\s+$/, '');
    const trimmed = line.trim();
    if (!trimmed) continue;

    // 「[← 回总目录](../README.md)」这类导航行
    if (trimmed.startsWith('[←') || trimmed.startsWith('[<')) continue;

    // 一级标题：章节名，用 theme 的标题，不重复显示
    if (!seenTitle && trimmed.startsWith('# ')) {
      seenTitle = true;
      continue;
    }

    const heading = HEADING_RE.exec(trimmed);
    if (heading) {
      closeSection();
      buffer = [];
      let rawTitle = heading[1].trim();

      // 有些章节把成本标签写在标题同一行：「### 1. xxx <!-- 成本标签: ... -->」
      let inlineTags = {};
      const inlineTag = TAG_RE.exec(rawTitle);
      if (inlineTag) {
        inlineTags = parseTags(inlineTag[1]);
        rawTitle = rawTitle.replace(inlineTag[0], '').trim();
      }

      const numbered = NUMBER_PREFIX_RE.exec(rawTitle);
      if (numbered) {
        sectionIndex = parseInt(numbered[1], 10) || sections.length + 1;
        sectionTitle = numbered[2].trim();
      } else {
        sectionIndex = sections.length + 1;
        sectionTitle = rawTitle;
      }
      sectionTags = inlineTags;
      charCount += sectionTitle.length;
      continue;
    }

    if (!buffer) buffer = [];

    // 成本标签注释
    const tagMatch = TAG_RE.exec(trimmed);
    if (tagMatch) {
      if (sectionTitle != null) sectionTags = parseTags(tagMatch[1]);
      continue;
    }
    // 其他 HTML 注释直接丢掉
    if (trimmed.startsWith('<!--')) continue;

    // 条目行
    if (trimmed.startsWith('- ')) {
      const content = trimmed.slice(2).trim();
      charCount += content.length;
      const field = FIELD_RE.exec(content);
      if (field) {
        buffer.push({
          kind: 'bullet',
          text: content,
          label: field[1],
          body: field[2].trim(),
        });
      } else {
        buffer.push({ kind: 'bullet', text: content, body: content });
      }
      continue;
    }

    // 分隔线
    if (trimmed === '---' || trimmed === '***') continue;

    charCount += trimmed.length;
    buffer.push({ kind: 'paragraph', text: trimmed });
  }

  closeSection();

  return {
    no: theme ? theme.no : 0,
    title: theme ? theme.title : '',
    lead,
    sections,
    charCount,
    sectionCount: sections.length,
  };
}

/** "钱=0 时间=少" → { 钱: '0', 时间: '少' }（值里可能带逗号，按空白切） */
function parseTags(raw) {
  const out = {};
  const tokens = String(raw || '').split(/\s+/);
  for (const token of tokens) {
    const t = token.trim();
    if (!t) continue;
    const m = /^([^=＝]+)[=＝](.+)$/.exec(t);
    if (!m) continue;
    out[m[1]] = m[2];
  }
  return out;
}

/** 阅读时长的兜底估算：按每分钟约 380 字，向上取整到 5 分钟。 */
function estimateMinutes(content) {
  const byChar = Math.ceil((content && content.charCount ? content.charCount : 0) / 380);
  const rounded = Math.ceil(byChar / 5) * 5;
  return rounded < 5 ? 5 : rounded;
}

module.exports = {
  FIELD_LABELS,
  parseInline,
  parseChapter,
  parseTags,
  estimateMinutes,
};
