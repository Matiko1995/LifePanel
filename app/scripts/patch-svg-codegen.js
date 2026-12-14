/**
 * postinstall 补丁：让 react-native-svg 在 RN 0.75 上能被打包。
 *
 * 背景
 * ----
 * react-native-svg >= 15.10 的 Fabric 原生组件声明改用了命名空间写法：
 *
 *     opacity?: CodegenTypes.WithDefault<CodegenTypes.Float, 1.0>;
 *
 * 而 `CodegenTypes` 这个命名空间是 RN **0.76** 才引入的。RN 0.75 的
 * @react-native/codegen 解析到 `CodegenTypes.WithDefault` 时拿不到类型，
 * Metro 打包直接失败：
 *
 *     Unknown prop type for "opacity": "undefined".
 *
 * 做法
 * ----
 * 把 `node_modules/react-native-svg/src/fabric/*.ts` 里的 `CodegenTypes.X`
 * 改写成 `X`（RN 0.75 codegen 认的名字）。Babel 对类型是直接剥离、不做校验，
 * 所以这样在运行时完全等价。
 *
 * 幂等：文件里没有 `CodegenTypes.` 就静默跳过（装了兼容版本时不会做任何事）。
 */

const fs = require('fs');
const path = require('path');

function main() {
  const fabricDir = path.join(__dirname, '..', 'node_modules', 'react-native-svg', 'src', 'fabric');

  if (!fs.existsSync(fabricDir)) {
    // 没装 react-native-svg，或版本够新没有这个目录，都不用管
    return;
  }

  let files = 0;
  let hits = 0;

  for (const name of fs.readdirSync(fabricDir)) {
    if (!name.endsWith('.ts')) continue;
    const file = path.join(fabricDir, name);
    const src = fs.readFileSync(file, 'utf8');
    if (!src.includes('CodegenTypes.')) continue;

    const count = (src.match(/CodegenTypes\./g) || []).length;
    fs.writeFileSync(file, src.split('CodegenTypes.').join(''), 'utf8');
    files += 1;
    hits += count;
  }

  if (files > 0) {
    console.log(`[patch-svg-codegen] 已改写 ${files} 个文件 / ${hits} 处，使其兼容 RN 0.75 codegen`);
  }
}

main();
