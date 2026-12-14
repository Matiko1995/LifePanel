const AsyncStorage = require('@react-native-async-storage/async-storage').default;

const KEY = 'life-panel/state/v1';

async function load() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    return null;
  }
}

async function save(state) {
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch (e) {
    return false;
  }
}

async function clear() {
  try {
    await AsyncStorage.removeItem(KEY);
    return true;
  } catch (e) {
    return false;
  }
}

module.exports = { KEY, load, save, clear };
