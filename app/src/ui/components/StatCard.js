const React = require('react');
const { View, Text, Pressable, StyleSheet } = require('react-native');
const { C, S, R } = require('../theme');
const { Icon, ProgressBar } = require('./ui');

/**
 * 属性卡。动作键在右上角：＋ = 记录该维，⟳ = 同步体征。
 * 热区用 hitSlop 扩到约 44×44，不影响布局。
 */
function StatCard({ card, onPress, onAction }) {
  const { color, inactive } = card;
  return (
    <Pressable
      onPress={() => onPress && onPress(card.key)}
      style={({ pressed }) => [
        styles.card,
        { borderColor: pressed ? C.borderStrong : C.border },
        inactive && styles.inactive,
      ]}
    >
      <View style={styles.top}>
        <View style={[styles.iconWrap, { backgroundColor: withAlpha(color, 0.15) }]}>
          <Icon name={card.icon} size={12} color={color} />
        </View>
        <Text style={styles.name} numberOfLines={1}>
          {card.name}
        </Text>
        {card.action !== 'none' ? (
          <>
            {inactive ? <Text style={styles.soon}>未开始</Text> : null}
            <Pressable
              hitSlop={{ top: 14, bottom: 14, left: 14, right: 14 }}
              onPress={(e) => {
                e && e.stopPropagation && e.stopPropagation();
                onAction && onAction(card);
              }}
              style={[styles.act, { borderColor: withAlpha(color, 0.45), marginLeft: inactive ? 4 : 0 }]}
            >
              <Icon name={card.action === 'sync' ? 'sync' : 'plus'} size={11} color={color} strokeWidth={2.1} />
            </Pressable>
          </>
        ) : (
          <Text style={styles.soon}>待接入</Text>
        )}
      </View>

      <View style={styles.mid}>
        <Text style={[styles.value, { color: inactive ? '#4A566B' : C.text }]}>{Math.round(card.state)}</Text>
        {!inactive && card.tierName ? <Text style={[styles.tier, { color }]}>{card.tierName}</Text> : null}
      </View>

      <View style={styles.foot}>
        <ProgressBar value={card.progress} color={color} height={3} />
        <Text style={styles.pct}>{card.progress}%</Text>
      </View>
    </Pressable>
  );
}

function withAlpha(hex, a) {
  const h = String(hex).replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const r = parseInt(full.slice(0, 2), 16);
  const g = parseInt(full.slice(2, 4), 16);
  const b = parseInt(full.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${a})`;
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    backgroundColor: C.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: R.card,
    paddingHorizontal: S.sm + 2,
    paddingTop: 7,
    paddingBottom: 8,
  },
  inactive: { opacity: 0.55 },
  top: { flexDirection: 'row', alignItems: 'center' },
  iconWrap: { width: 19, height: 19, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  name: { color: '#CFD8E6', fontSize: 12, marginLeft: 6, flex: 1 },
  act: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: C.sunken,
  },
  soon: { fontSize: 9, color: '#3E4A5E' },
  mid: { flexDirection: 'row', alignItems: 'baseline', marginTop: 5, justifyContent: 'space-between' },
  value: { fontSize: 20, fontWeight: '700', fontVariant: ['tabular-nums'], letterSpacing: -0.5 },
  tier: { fontSize: 9.5, letterSpacing: 0.2 },
  foot: { flexDirection: 'row', alignItems: 'center', marginTop: 5, gap: 6 },
  pct: { fontSize: 9, color: '#4A566B', fontVariant: ['tabular-nums'], width: 24, textAlign: 'right' },
});

module.exports = StatCard;
