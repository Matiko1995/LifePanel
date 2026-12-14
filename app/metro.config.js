const { getDefaultConfig, mergeConfig } = require('@react-native/metro-config');

/**
 * 默认配置即可。domain/ 层是纯 CommonJS，Metro 与 node --test 都能直接吃。
 */
const config = {};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
