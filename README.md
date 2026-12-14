# 人生面板 · LifePanel

> 把人生的六个维度量化成可成长的属性，像 RPG 一样打怪升级。

LifePanel 是一个 **React Native** 写的个人成长面板：六维雷达图 + RPG 等级 / 段位 / 进度，
当前已接入 **体能**（健康数据 → 基线 → 周结算）与 **学识**（读书 → 进度）两条成长线，
其余四维（效率 / 社交 / 财务 / 心理）先按「待接入」显示中性 50，不做假分。

| 面板 | 学识 |
| --- | --- |
| ![面板](docs/screenshots/panel.png) | ![学识](docs/screenshots/shelf.png) |

> 截图来自较早版本，当前界面细节以代码为准；`docs/screenshots/` 里还有书架、阅读页等更多截图。

## 功能

- **今日 · 打卡 / 待办**（任务结构借鉴 [BetterLifeApp](https://github.com/llzx373/BetterLifeApp)）
  - 每日习惯（按天打卡、连续天数）+ 一次性待办（截止日、逾期提示、已完成分组）
  - 每条任务挂在六维之一上：**完成一次给对应维度加进度** +2 / +4 / +6（轻 / 标准 / 深），标题自定
  - 点任务 = 完成 / 取消完成（进度实时重算），长按 = 删除
  - 上限：每个维度每日 12 / 每周 55；体能有设备兜底口径（每日 6 / 每周 24）；学识与阅读共用同一份额度
  - 打卡 / 待办会让效率 / 社交 / 财务 / 心理从「未开始」接入：状态按近 7 天完成次数做低置信度估算，
    进度按累计入账叠加到该维的 tier / progress
- **面板**
  - 六维雷达图，可在「状态（现在有多强）/ 进度（离下一阶多远）」之间切换
  - 角色等级、均衡度、已接入天数
  - 体征条：心率 / 血氧 / 睡眠 / HRV 相对基线的变化
  - 点击维度进入详情（提升路径、本周结算等）
- **学识**：内置《高性价比人生指南》35 个章节 → 35 个主题
  - 点篇目打开**离线阅读器**：导读、条目（成本标签 / 成本 / 说人话 / 收益 / 证据等级 / 来源 / 备注）、
    来源链接（点开用浏览器打开）、字号切换、上一章 / 下一章
  - 记录阅读时长 / 自评（列表右侧 ☆ 或阅读器底部「记下这次阅读」，按阅读器计时预填分钟数）
  - 正文随包离线提供（`app/assets/book/*.md`），不依赖网络
- **我的**
  - **Android · 连接设备管理**：登记手表 / 手环等数据来源设备，单台同步 / 断开 / 移除
  - **iOS · 同步健康数据**：HealthKit 授权状态、同步范围（7 / 21 / 30 天）、立即同步、自动同步
  - 示例数据开关（不需要手环，生成最近三周体征，把整条链路走通）
  - 书单来源、版本与清空数据
- **体能结算**：7 天中位数基线、按周结算「维持即进步」、每日 / 每周上限（详见技术方案）

## 当前状态

| 项目 | 状态 |
| --- | --- |
| 逻辑单测 | ✅ `npm test`，88 条（43 基础 + 设备 18 + 阅读 10 + 打卡/待办 17） |
| Android 构建 | ✅ `assembleDebug` 通过（RN 0.75.4，arm64-v8a） |
| Android 运行 | ✅ 真机验证：面板 / 今日（打卡 / 待办）/ 学识（含阅读器）/ 我的 均可打开 |
| iOS | ⚠️ 适配器与界面已写，但仓库尚未包含 `ios/` 原生工程，未在真机验证（见下文「iOS」） |
| 健康数据 · Android | ⚠️ Google Fit 原生链接在本项目中被关闭（原因见下），设备管理目前只能「登记」 |
| 健康数据 · iOS | 代码已就绪（HealthKit 只读），待 iOS 工程生成后在 Mac 上验证 |

### 关于 Android 健康数据

`react-native.config.js` 里主动关掉了 `react-native-google-fit` 的 Android 原生链接：

1. 国行小米（无 GMS）上 Google Play Services 不存在，Google Fit 授权必然失败；
2. Google 已弃用 Fit APIs，官方迁移目标是 **Health Connect**；
3. 它的 Android 原生代码在本项目里编译不过（依赖 `play-services-auth` 的类不在编译路径上）。

因此当前 Android 安装包里：

- `我的 → 连接设备管理` 可以**登记**设备（状态「待接入」）、断开 / 移除；
- 点「同步」会明确提示「当前安装包没有接入 Google Fit」，并引导用示例数据；
- 接上 Health Connect（或重新启用原生模块）后无需改 UI 即可真正同步。

## 技术栈

| 层 | 选型 |
| --- | --- |
| 客户端 | React Native **0.75.4** + React 18.3.1，CommonJS 模块 |
| 本地存储 | `@react-native-async-storage/async-storage`（单文档 JSON） |
| 状态管理 | 自建 observable + `useSyncExternalStore` |
| 路由 | `@react-navigation/native` + `@react-navigation/bottom-tabs`（无 native-stack） |
| 图表 | `react-native-svg` 自绘雷达图 |
| 健康数据 | `react-native-health`（iOS HealthKit，只读）、`react-native-google-fit`（Android，默认未链接）、示例数据 |
| 测试 | Node 内置 `node:test`（`domain/` 零 React / 零 I/O，可直接跑） |

**分层铁律**：`app/src/domain/` 不允许 `require('react-native')`、不允许读写存储，
因此结算逻辑不装依赖、不开模拟器就能用 `node --test` 验证。

## 目录结构

```
.
├─ app/                     # React Native 应用（当前主版本）
│  ├─ src/
│  │  ├─ domain/            # 纯逻辑：六维、书单、结算引擎、设备模型、打卡/待办
│  │  ├─ data/              # AsyncStorage 读写 + repo 迁移
│  │  ├─ store/             # 可观察 store + 派生选择器
│  │  ├─ health/            # HealthKit / Google Fit / 示例数据适配器
│  │  ├─ ui/                # 主题、图标、组件、页面
│  │  └─ App.js             # 四个 Tab：面板 / 今日 / 学识 / 我的
│  ├─ __tests__/            # node:test 用例（88 条）
│  ├─ android/              # Android 原生工程
│  ├─ scripts/              # postinstall 补丁（见「踩坑记录」）
│  ├─ package.json
│  └─ react-native.config.js
├─ docs/screenshots/        # 界面截图
├─ 原型/                    # 可交互 HTML 原型
├─ 开发.md                  # 最初的构想
├─ 设计规范.md              # 六维、结算、UI 设计规范
├─ 技术实现方案.md          # 架构、数据模型、算法、健康数据接入
└─ README.md
```

## 快速开始（Android / 开发环境）

环境要求：

- Node.js ≥ 18
- JDK 17
- Android SDK（compileSdk 34，minSdk 24），一台 Android 设备或模拟器
- 项目路径**尽量用纯 ASCII**；中文路径的兼容处理见「踩坑记录」

```bash
cd app
npm install            # 会执行 postinstall 补丁
npm test               # 88 条逻辑单测（不到 1 秒）

npm start              # 终端 A：启动 Metro
npm run android        # 终端 B：构建并安装到 Android 设备
```

只验证代码改动（不出包）：

```bash
cd app
node --test
node node_modules/react-native/cli.js bundle --entry-file index.js --platform android \
  --dev false --bundle-output _build/index.android.bundle --assets-dest _build/assets
```

> `app/package-lock.json` 与 `.npmrc` 指向 npmmirror（国内网络）；海外环境可删除 `app/.npmrc` 后 `npm install`。

### 示例数据

首次打开没有健康数据时，在 `我的` 页打开 **「用示例数据体验」**：
会生成最近三周、略有起伏的假体征，自动走「同步 → 基线 → 周结算」整条链路。

## iOS

仓库**暂未包含 `ios/` 原生工程**，且 iOS 只能在 macOS + Xcode 上构建。
在 Mac 上补齐工程：

```bash
cd app
npx @react-native-community/cli@14.1.0 init LifePanel --version 0.75.4 \
  --skip-install --skip-git-init --directory ../_ios_tpl
cp -R ../_ios_tpl/ios ./ios
rm -rf ../_ios_tpl

cd ios
RCT_NEW_ARCH_ENABLED=0 pod install   # 与 Android 一样先用旧架构
open LifePanel.xcworkspace          # 打开 .xcworkspace，不是 .xcodeproj
```

在 Xcode 里：

1. `Signing & Capabilities`：选 Team（Apple ID），把 Bundle Identifier 改成唯一值；
2. **+ Capability → HealthKit**；
3. `Info.plist` 增加 `NSHealthShareUsageDescription`：
   `用于把步数、睡眠、心率换算成体能数值，数据只在本机处理。`
4. 选择 iPhone 模拟器或真机运行。真机需在 iPhone 设置 → 隐私与安全性 → 开发者模式（iOS 16+）打开并信任电脑。

然后用 App：`我的 → 同步健康数据 → 立即同步`，在系统弹窗里允许 HealthKit 读取。

> ⚠️ HealthKit 能力在真机签名时通常需要付费的 Apple Developer 账号（$99/年）；
> 免费账号可先在模拟器上查看界面与流程。TestFlight / App Store 也需要付费账号。
> iOS 侧目前只做过代码级验证（界面在 Android 上强制渲染校验过），首次上真机如有报错欢迎反馈。

## 数据与隐私

- 所有记录、基线、已连接设备都只存本机 `AsyncStorage`；App 没有后端、不联网上传。
- 健康数据**只读**，不写回健康 App，不用于广告。
- 不提供医疗建议；数值仅供自我参照。

## 踩坑记录（都已修复，改动见代码）

| 问题 | 修复 |
| --- | --- |
| 中文项目路径下 Metro `/status` 把 `process.cwd()` 写进 HTTP 头，抛 `ERR_INVALID_CHAR`，App 拿不到 bundle（白屏） | `scripts/patch-cli-nonascii-path.js`（postinstall）：非 ASCII 路径用 URL 编码，并让 dev server 检测兼容 |
| 中文项目路径下 NDK/CMake 的 ninja chdir 失败（`react-native-screens` 带 C++ 构建） | `react-native.config.js` 关掉它的 Android 原生链接；`App.js` 里 `enableScreens(false)`，bottom-tabs 用回普通 View |
| `react-native-screens` 是 bottom-tabs 的 peer，被 npm 装进 node_modules 却没链接原生，启动报 `No ViewManager found for class RNSScreen` | 同上；同时把 `react-native-screens` 显式写入依赖，保证 JS 侧存在 |
| `react-native-svg` 新版用 RN 0.76+ 的 `CodegenTypes.*`，RN 0.75 打包失败 | 依赖锁 `~15.7.1` + `scripts/patch-svg-codegen.js` 兜底改写 |
| `@react-native-community/cli` 版本错配导致 `.bin` 不生成 | 锁定 `14.1.0` |
| `react-native-google-fit` 入口是 `export default new RNGoogleFit()`，直接调 `authorize` 报 not a function | 适配器里解包 `default`；并新增 `health.isAvailable()` 检测原生模块是否真的链接 |

> 更多细节见 [`技术实现方案.md`](技术实现方案.md) 与 [`app/README.md`](app/README.md)。

## 文档

- [`开发.md`](开发.md) — 最初的构想与竞品
- [`设计规范.md`](设计规范.md) — 六维定义、结算规则、UI 规范
- [`技术实现方案.md`](技术实现方案.md) — 架构、数据模型、算法、健康数据接入（含 §5.4 双端设备管理 / 健康同步）
- [`原型/角色面板.html`](原型/角色面板.html) — 可交互原型（浏览器打开）

## 已知限制 / 后续

- Android 真实健康数据：接入 **Health Connect** 适配器（`src/health/` 下新增一个文件并改 `provider()` 即可）；
- iOS：补 `ios/` 工程，真机验证 HealthKit；
- 换设备后的基线重校准（`baseline` 记录 `device_id/device_type`）尚未实现；
- 打卡 / 待办目前是轻量版：没有「请假 / 补签卡」、没有提醒和桌面组件；EFF / SOC / FIN / PSY 的状态是
  按近 7 天完成次数做的低置信度估算（进度与上限按设计规范结算），不是传感器口径；
- 借鉴自 BetterLifeApp 的其他功能（AI 问答、番茄钟专注计时、统计周报、通知提醒、备份导出）尚未搬过来；
- AI 出题 / 任务推荐 / 周报等见技术方案路线图，尚未开工。
