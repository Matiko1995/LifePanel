const React = require('react');
const { View, Text, StyleSheet } = require('react-native');
const { C, S, R } = require('../theme');
const Svg = require('react-native-svg').default;
const { Path } = require('react-native-svg');
const { PATHS } = require('../icons');

function Icon({ name, size, color, strokeWidth }) {
  const d = PATHS[name];
  if (!d) return null;
  return (
    <Svg width={size || 14} height={size || 14} viewBox="0 0 24 24">
      <Path
        d={d}
        stroke={color || C.text2}
        strokeWidth={strokeWidth || 1.9}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

function ProgressBar({ value, color, height, track }) {
  const v = Math.max(0, Math.min(100, value || 0));
  return (
    <View style={[styles.track, { height: height || 4, backgroundColor: track || '#1A2230' }]}>
      <View style={{ width: v + '%', height: '100%', borderRadius: 999, backgroundColor: color || C.accent }} />
    </View>
  );
}

function Pill({ children, color, bg, border }) {
  return (
    <View
      style={[
        styles.pill,
        {
          borderColor: border || C.border,
          backgroundColor: bg || 'transparent',
        },
      ]}
    >
      <Text style={[styles.pillText, { color: color || C.text3 }]}>{children}</Text>
    </View>
  );
}

function SectionTitle({ children, right }) {
  return (
    <View style={styles.sectionTitle}>
      <Text style={styles.sectionTitleText}>{children}</Text>
      {right ? <Text style={styles.sectionRight}>{right}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { width: '100%', borderRadius: 999, overflow: 'hidden' },
  pill: {
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: R.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  pillText: { fontSize: 9.5, letterSpacing: 0.2 },
  sectionTitle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'baseline',
    marginTop: S.md,
    marginBottom: S.sm,
  },
  sectionTitleText: { color: C.text3, fontSize: 10.5, letterSpacing: 1.2 },
  sectionRight: { color: '#4A566B', fontSize: 10 },
});

module.exports = { Icon, ProgressBar, Pill, SectionTitle };
