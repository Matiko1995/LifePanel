# LifePanel · React Native 应用

完整的项目介绍、截图、Android / iOS 运行说明见仓库根目录的 [README](../README.md)。

本文件只记录这个应用目录本身的东西。

## 目录

```
app/
├─ index.js                  # AppRegistry 入口
├─ src/
│  ├─ App.js                 # 三个 Tab：面板 / 学识 / 我的
│  ├─ domain/                # 纯逻辑（无 React / 无 I/O，node --test 可直接跑）
│  ├─ data/                  # AsyncStorage 读写 + repo 迁移/补算
│  ├─ store/                 # 可观察 store + selectors
│  ├─ health/                # healthkit / googlefit / mock 适配器 + index 选择
│  └─ ui/                    # theme / icons / components / screens（含 TodayScreen 今日、ReaderScreen 阅读器）
├─ assets/book/              # 《高性价比人生指南》35 章 Markdown 原文（CC BY 4.0）
├─ __tests__/                # node:test 用例
├─ android/                  # Android 原生工程
├─ scripts/                  # postinstall 补丁
├─ react-native.config.js    # Android 原生链接开关
└─ package.json
```

## 命令

| 命令 | 作用 |
| --- | --- |
| `npm start` | 启动 Metro（8081） |
| `npm run android` | 构建并安装到 Android 设备 / 模拟器 |
| `npm test` | `node --test`，跑逻辑单测（88 条） |
| `npm run bundle` | 打一个 release 的 Android JS bundle 到 `_build/`（需先建 `_build` 目录） |
| `npm run ios` / `npm run pods` | 需要先在 Mac 上补出 `ios/` 工程（见根 README） |

## postinstall 补丁

`npm install` 会自动跑两个幂等的补丁：

1. `scripts/patch-svg-codegen.js` — 让 `react-native-svg` 的新版 codegen 写法在 RN 0.75 上能打包；
2. `scripts/patch-cli-nonascii-path.js` — 修复中文项目路径下 RN CLI `/status` 响应头导致的
   Metro 启动 / dev server 检测失败。

## 本应用特有的约定

- `domain/` 不允许 `require('react-native')`、不允许读写存储（分层铁律）。
- Android 端 `react-native.config.js` 关闭了 `react-native-google-fit` 与
  `react-native-screens` 的 Android 原生链接，原因见根 README 的「已知限制」与「踩坑记录」。
- `App.js` 里 `enableScreens(false)`：bottom-tabs 用普通 View 渲染，不依赖原生 Screen。
- Android 健康数据目前只读 Google Fit / 示例数据两个来源；`health/index.js` 是唯一的切换入口。
