/**
 * postinstall 补丁：修复中文项目路径下 Metro 的 /status 崩溃（RN CLI 0.75）。
 *
 * 背景
 * ----
 * @react-native-community/cli-server-api 的 statusPageMiddleware 会做：
 *
 *     res.setHeader('X-React-Native-Project-Root', process.cwd());
 *
 * Node 的 HTTP 头只允许可见的 ASCII 字符。本项目路径是 `E:\人生指南App\app`，
 * 于是 /status 一被请求就抛 ERR_INVALID_CHAR，CLI 自己检查 dev server 时也会拿到
 * 坏掉的响应头，表现为 Metro 刚启动就报错、App 拿不到 bundle（红屏/白屏）。
 *
 * 做法
 * ----
 * 1. statusPageMiddleware：路径含非 ASCII 时，header 用 encodeURIComponent 存，
 *    纯 ASCII 路径保持原样（不影响旧客户端的判断）；
 * 2. isDevServerRunning：比较项目根目录时，多接受一次 decodeURIComponent 的结果。
 *
 * 幂等：已打过补丁的文件会跳过。
 */

const fs = require('fs');
const path = require('path');

const nm = path.join(__dirname, '..', 'node_modules');

function patchFile(file, marker, transform) {
  if (!fs.existsSync(file)) return false;
  const src = fs.readFileSync(file, 'utf8');
  if (src.includes(marker)) return false;
  const next = transform(src);
  if (next === src) {
    console.warn('[patch-cli-nonascii-path] 未匹配到预期代码，跳过：' + file);
    return false;
  }
  fs.writeFileSync(file, next, 'utf8');
  return true;
}

// ---- 1. /status 不再因为非 ASCII 路径炸掉 ----
const statusFile = path.join(
  nm,
  '@react-native-community',
  'cli-server-api',
  'build',
  'statusPageMiddleware.js'
);
const statusMarker = 'NONASCII_PATH_PATCH';
const statusOld = "  res.setHeader('X-React-Native-Project-Root', process.cwd());";
const statusNew = `  // ${statusMarker}：项目路径含非 ASCII 字符时 setHeader 会抛 ERR_INVALID_CHAR，
  // 改用 URL 编码；纯 ASCII 路径保持原样。见 scripts/patch-cli-nonascii-path.js
  var __projectRoot = process.cwd();
  if (/^[\\x20-\\x7E]*$/.test(__projectRoot)) {
    res.setHeader('X-React-Native-Project-Root', __projectRoot);
  } else {
    res.setHeader('X-React-Native-Project-Root', encodeURIComponent(__projectRoot));
  }`;

const didStatus = patchFile(statusFile, statusMarker, (src) => src.split(statusOld).join(statusNew));

// ---- 2. CLI 检查"是否已有 dev server 在跑"时接受编码后的路径 ----
const runningFile = path.join(
  nm,
  '@react-native',
  'community-cli-plugin',
  'dist',
  'utils',
  'isDevServerRunning.js'
);
const runningMarker = 'headerMatchesProjectRoot';
const runningOld =
  'statusResponse.headers.get("X-React-Native-Project-Root") === projectRoot';
const runningNew =
  'headerMatchesProjectRoot(statusResponse.headers.get("X-React-Native-Project-Root"), projectRoot)';
const runningHelper = `
// ${runningMarker}：兼容 statusPageMiddleware 对非 ASCII 路径做的 encodeURIComponent
function headerMatchesProjectRoot(headerValue, projectRoot) {
  if (headerValue == null) return false;
  if (headerValue === projectRoot) return true;
  try {
    return decodeURIComponent(headerValue) === projectRoot;
  } catch (e) {
    return false;
  }
}
`;

const didRunning = patchFile(runningFile, runningMarker, (src) => {
  if (!src.includes(runningOld)) return src;
  return src.split(runningOld).join(runningNew) + runningHelper;
});

if (didStatus || didRunning) {
  console.log('[patch-cli-nonascii-path] 已修复中文路径下的 Metro /status 与 dev server 检测');
}
