const { useSyncExternalStore } = require('react');
const store = require('../store/store');

function useAppState() {
  return useSyncExternalStore(store.subscribe, store.get, store.get);
}

module.exports = { useAppState, store };
