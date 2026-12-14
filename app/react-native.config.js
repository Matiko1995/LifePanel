/**
 * React Native 自动链接配置。
 *
 * 为什么在 Android 上关掉 react-native-google-fit：
 *
 * 1. 国行小米（无 GMS）上 Google Play Services 不存在，Google Fit 授权必然失败；
 * 2. Google 已废弃 Fit APIs，官方迁移目标是 Health Connect（见 README §1.4）；
 * 3. 它的 Android 原生代码在本项目里编译不过（依赖 play-services-auth 的类不在编译路径上）。
 *
 * 关掉原生链接后：
 * - Android 端 `health/index.js` 会拿到 unavailable 的适配器，
 *   应用自动降级到「示例数据」或纯手动，不会崩；
 * - 以后接 Health Connect 时，只需新增一个 adapter，再把这里放开即可。
 *
 * iOS 侧不受影响（HealthKit 走 react-native-health）。
 *
 * 为什么在 Android 上关掉 react-native-screens：
 *
 * 1. 它是 @react-navigation/bottom-tabs 的 peer（npm 会自动装），但这里只用 bottom-tabs，
 *    没有 native-stack，用不到它的原生 Screen；
 * 2. 它的 android 模块带 CMake/NDK 编译，本项目路径含中文（E:\人生指南App），
 *    ninja 在中文路径下会 chdir 失败，构建直接挂住；
 * 3. JS 侧仍在（App.js 里 enableScreens(false)），bottom-tabs 会走普通 View 的降级路径。
 */
module.exports = {
  dependencies: {
    'react-native-google-fit': {
      platforms: {
        android: null,
      },
    },
    'react-native-screens': {
      platforms: {
        android: null,
      },
    },
  },
};
