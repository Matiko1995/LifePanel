const React = require('react');
const { View, Text, StyleSheet } = require('react-native');
const { C, S, R } = require('../theme');
const { Icon } = require('./ui');

const ICON_BY_KEY = { rhr: 'heart', spo2: 'spo2', sleep: 'moon', hrv: 'hrv' };

/** 体征条：4 格，全部来自穿戴设备，不需要打卡 */
function VitalStrip({ cells, computed }) {
  return (
    <View style={styles.wrap}>
      {cells.map((c) => (
        <View key={c.key} style={styles.cell}>
          <View style={styles.labelRow}>
            <Icon name={ICON_BY_KEY[c.key] || 'heart'} size={11} color={C.vit} />
            <Text style={styles.label}>{c.label}</Text>
          </View>
          <Text style={styles.value}>
            {c.value}
            <Text style={styles.unit}>{c.value === '--' ? '' : c.unit}</Text>
          </Text>
          <Text style={[styles.delta, c.tone === 'good' && styles.good, c.tone === 'bad' && styles.bad]}>
            {c.delta ? c.delta : computed ? '—' : ''}
            {c.verdict ? ' ' + c.verdict : ''}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flexDirection: 'row',
    marginTop: S.sm,
    paddingVertical: 6,
    paddingHorizontal: S.sm,
    borderRadius: R.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    backgroundColor: '#111721',
  },
  cell: { flex: 1, paddingHorizontal: 2 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  label: { fontSize: 9, color: C.text3, letterSpacing: 0.2 },
  value: { fontSize: 16, fontWeight: '700', color: C.text, marginTop: 1, fontVariant: ['tabular-nums'] },
  unit: { fontSize: 8.5, fontWeight: '500', color: C.text3 },
  delta: { fontSize: 8.5, color: '#4A566B', marginTop: 1, fontVariant: ['tabular-nums'] },
  good: { color: C.ok },
  bad: { color: C.text2 },
});

module.exports = VitalStrip;
