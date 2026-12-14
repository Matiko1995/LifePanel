const test = require('node:test');
const assert = require('node:assert');
const book = require('../src/domain/book');
const library = require('../src/data/bookLibrary');
const { THEMES } = require('../src/domain/themes');

const SAMPLE = [
  '[← 回总目录](../README.md)',
  '',
  '# 1. 示例章节',
  '',
  '开头的一段导读，讲这一章的口径。',
  '',
  '### 1. 把自动续费关掉',
  '<!-- 成本标签: 钱=0 时间=少 毅力=否 收益=中 -->',
  '- 成本：不花钱，一次 10 分钟。',
  '- 说人话：**翻一遍**扣款列表，见 <https://example.com/a> 与 [规定](https://example.com/b)。',
  '- 证据等级：A',
  '- 来源：某局 (2021). 某办法. <https://example.com/a>',
  '',
  '### 2. 第二条',
  '- 收益：省下的钱。',
  '',
  '---',
  '',
  '## 不是一个条目标题',
].join('\n');

test('解析一章：标题、条目、成本标签、字段都被正确切出来', () => {
  const theme = { no: 1, title: '示例章节', minutes: 10 };
  const c = book.parseChapter(SAMPLE, theme);
  assert.strictEqual(c.no, 1);
  assert.strictEqual(c.title, '示例章节');
  assert.strictEqual(c.sections.length, 2, '两个 ### 条目标题');
  assert.strictEqual(c.sections[0].index, 1);
  assert.strictEqual(c.sections[0].title, '把自动续费关掉');
  assert.deepStrictEqual(c.sections[0].tags, { 钱: '0', 时间: '少', 毅力: '否', 收益: '中' });
  assert.strictEqual(c.lead.length, 1, '第一个 ### 之前的段落是导读');
  assert.ok(c.lead[0].text.includes('开头的一段导读'));
});

test('解析一章：字段被拆成 label + body，没有字段名的 - 行退回正文', () => {
  const c = book.parseChapter(SAMPLE, { no: 1, title: '示例章节' });
  const blocks = c.sections[0].blocks;
  const cost = blocks.find((b) => b.label === '成本');
  assert.ok(cost);
  assert.strictEqual(cost.body, '不花钱，一次 10 分钟。');
  assert.strictEqual(cost.kind, 'bullet');
  const evidence = blocks.find((b) => b.label === '证据等级');
  assert.strictEqual(evidence.body, 'A');
  assert.ok(blocks.every((b) => b.kind === 'bullet' || b.kind === 'paragraph'));
});

test('导航行、HTML 注释、分隔线不进入正文', () => {
  const c = book.parseChapter(SAMPLE, { no: 1, title: '示例章节' });
  const all = JSON.stringify(c);
  assert.ok(!all.includes('回总目录'));
  assert.ok(!all.includes('<!--'));
  assert.ok(!all.includes('---'));
  assert.ok(!all.includes('# 1. 示例章节'), '一级标题不重复进正文');
  assert.strictEqual(c.sections[1].tags['时间'], undefined, '第二条没有成本标签');
  assert.strictEqual(c.sections[1].blocks[0].body, '省下的钱。');
});

test('行内解析：加粗 / 代码 / 两种链接，链接只留编号', () => {
  const doc = book.parseInline('**加粗** 和 `code`，见 <https://a.example/x> 与 [规定](https://b.example/y)。');
  const bold = doc.spans.find((s) => s.bold);
  assert.strictEqual(bold.text, '加粗');
  const code = doc.spans.find((s) => s.code);
  assert.strictEqual(code.text, 'code');
  assert.deepStrictEqual(doc.urls, ['https://a.example/x', 'https://b.example/y']);
  const linkTexts = doc.spans.filter((s) => s.link).map((s) => s.text);
  assert.deepStrictEqual(linkTexts, ['[1]', '[2]']);
  assert.ok(doc.plain.includes('规定'), '链接文字要留在正文里');
});

test('行内解析：同一个链接重复出现只占一个编号', () => {
  const doc = book.parseInline('<https://same.example/> 和 <https://same.example/>');
  assert.strictEqual(doc.urls.length, 1);
  assert.strictEqual(doc.spans.filter((s) => s.link).length, 2);
  assert.ok(doc.spans.filter((s) => s.link).every((s) => s.text === '[1]'));
});

test('行内解析：没闭合的 ** 和 ` 按普通文字处理，不吞内容', () => {
  const doc = book.parseInline('**没有闭合 和 `也没闭合');
  assert.strictEqual(doc.spans.length, 1);
  assert.strictEqual(doc.spans[0].text, '**没有闭合 和 `也没闭合');
  assert.strictEqual(doc.urls.length, 0);
});

test('全书 35 章都有正文，且都能解析出条目', () => {
  assert.strictEqual(THEMES.length, 35);
  for (const theme of THEMES) {
    assert.ok(library.hasChapter(theme.id), theme.id + ' 缺正文');
    const c = library.chapterOf(theme);
    assert.ok(c, theme.id + ' 解析失败');
    assert.ok(c.sections.length > 0, theme.id + ' 没有 ### 条目');
    assert.ok(c.charCount > 0, theme.id + ' 字数为 0');
  }
});

test('章节缓存：同一个主题两次拿到同一份解析结果', () => {
  const first = library.chapterOf('t05');
  const again = library.chapterOf('t05');
  assert.strictEqual(first, again);
  assert.strictEqual(first.no, 5);
  assert.strictEqual(first.title, '不要浪费钱');
});

test('未知主题返回 null，不抛异常；正文里的正文非空', () => {
  assert.strictEqual(library.chapterOf('t999'), null);
  assert.strictEqual(library.chapterOf(null), null);
  const c = library.chapterOf('t01');
  assert.ok(c.sections.length > 0);
  assert.ok(c.lead.length > 0, '第 1 章有导读');
});

test('估算时长：按字数向上取整到 5 分钟，最小 5', () => {
  assert.strictEqual(book.estimateMinutes({ charCount: 0 }), 5);
  assert.strictEqual(book.estimateMinutes({ charCount: 8000 }), 25); // 8000/380≈21.05 → 22 分钟 → 取整到 25
});
