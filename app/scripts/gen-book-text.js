/**
 * 把 assets/book/*.md 打成一个 JS 能直接 require 的 JSON（src/data/bookText.json）。
 *
 * 为什么不是直接把 .md 当资源 require：
 *   Metro 默认不把 .md 当文本模块，而折腾 asset 解析在真机/离线包上不稳定；
 *   JSON 模块是 Metro 一等公民，dev 和 release 都走同一条路，node --test 也能直接读。
 *
 * 正文是《高性价比人生指南》的原文（CC BY 4.0），不改写；改章节标题/文件名后重新跑：
 *   node scripts/gen-book-text.js
 */
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'assets', 'book');
const OUT = path.join(__dirname, '..', 'src', 'data', 'bookText.json');

function main() {
  if (!fs.existsSync(SRC)) {
    console.warn('[gen-book-text] 没有 assets/book，跳过');
    return;
  }
  const names = fs.readdirSync(SRC).filter((n) => n.endsWith('.md')).sort();
  const out = {};
  for (const name of names) {
    const m = /^(\d{2})-/.exec(name);
    if (!m) continue;
    const id = 't' + m[1];
    const raw = fs.readFileSync(path.join(SRC, name), 'utf8').replace(/^\uFEFF/, '');
    out[id] = raw;
  }
  fs.writeFileSync(OUT, JSON.stringify(out), 'utf8');
  const totalKb = Math.round(fs.statSync(OUT).size / 1024);
  console.log(`[gen-book-text] ${Object.keys(out).length} 章 → src/data/bookText.json（${totalKb} KB）`);
}

main();
