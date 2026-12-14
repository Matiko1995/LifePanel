const React = require('react');
const { View, Text, Pressable, StyleSheet, ScrollView, Modal } = require('react-native');
const { C, S, R } = require('../theme');
const { ProgressBar } = require('../components/ui');
const { RATING_MIN, RATING_MAX } = require('../../domain/intEngine');

const QUICK = [15, 30, 45, 60];

/**
 * 记录一次阅读。两步：多久 + 自评 1–5 星。
 * 没有"提交"按钮也成立——选完星级就落库，但保留提交键给想看一眼的人。
 */
function LogSheet({ visible, theme, initialMinutes, onClose, onSubmit }) {
  const [minutes, setMinutes] = React.useState(initialMinutes || 30);
  const [rating, setRating] = React.useState(0);

  React.useEffect(() => {
    if (visible) {
      setMinutes(initialMinutes || 30);
      setRating(0);
    }
  }, [visible, initialMinutes]);

  if (!visible || !theme) return null;

  return (
    <Modal transparent animationType="slide" visible={visible} onRequestClose={onClose}>
      <Pressable style={styles.mask} onPress={onClose} />
      <View style={styles.sheet}>
        <View style={styles.handle} />
        <Text style={styles.title} numberOfLines={1}>
          记录 · {theme.title}
        </Text>
        <Text style={styles.sub}>
          第 {theme.no} 篇 · 全书约 {theme.minutes} 分钟 · 目标读完
        </Text>

        <Text style={styles.label}>这次读了多久</Text>
        <View style={styles.row}>
          {QUICK.map((m) => (
            <Pressable
              key={m}
              onPress={() => setMinutes(m)}
              style={[styles.chip, minutes === m && styles.chipOn]}
            >
              <Text style={[styles.chipText, minutes === m && styles.chipTextOn]}>{m} 分钟</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.stepper}>
          <Pressable style={styles.step} onPress={() => setMinutes(Math.max(5, minutes - 5))}>
            <Text style={styles.stepText}>−</Text>
          </Pressable>
          <Text style={styles.stepValue}>{minutes} 分钟</Text>
          <Pressable style={styles.step} onPress={() => setMinutes(Math.min(240, minutes + 5))}>
            <Text style={styles.stepText}>＋</Text>
          </Pressable>
        </View>

        <Text style={styles.label}>读完之后，你觉得自己懂了多少</Text>
        <View style={styles.stars}>
          {Array.from({ length: RATING_MAX }, (_, i) => i + RATING_MIN).map((n) => (
            <Pressable key={n} onPress={() => setRating(n)} style={styles.starHit}>
              <Text style={[styles.star, n <= rating && styles.starOn]}>★</Text>
            </Pressable>
          ))}
        </View>
        <Text style={styles.hint}>
          只读不评，这一篇最多算 60 分：时长可以造假，讲不讲得清不行。
        </Text>

        <View style={styles.actions}>
          <Pressable style={styles.cancel} onPress={onClose}>
            <Text style={styles.cancelText}>取消</Text>
          </Pressable>
          <Pressable
            style={[styles.ok, rating === 0 && styles.okDim]}
            onPress={() => onSubmit({ minutes, rating: rating || null })}
          >
            <Text style={styles.okText}>{rating ? '记下了' : '先记时长'}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  mask: { flex: 1, backgroundColor: 'rgba(4,6,10,0.72)' },
  sheet: {
    backgroundColor: '#161C26',
    borderTopLeftRadius: R.sheet,
    borderTopRightRadius: R.sheet,
    padding: S.lg,
    paddingBottom: 30,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: C.borderStrong,
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 999, backgroundColor: '#2A3444' },
  title: { color: C.text, fontSize: 15, fontWeight: '600', marginTop: S.md },
  sub: { color: C.text3, fontSize: 10, marginTop: 3 },
  label: { color: C.text3, fontSize: 10.5, marginTop: S.lg, marginBottom: S.sm, letterSpacing: 0.4 },
  row: { flexDirection: 'row', gap: S.sm },
  chip: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.borderStrong,
    backgroundColor: '#121821',
  },
  chipOn: { borderColor: C.int, backgroundColor: 'rgba(76,141,255,0.12)' },
  chipText: { color: C.text2, fontSize: 11.5 },
  chipTextOn: { color: C.text },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginTop: S.sm, gap: S.lg },
  step: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.borderStrong,
  },
  stepText: { color: C.text2, fontSize: 16, lineHeight: 20 },
  stepValue: { color: C.text, fontSize: 15, fontVariant: ['tabular-nums'], minWidth: 78, textAlign: 'center' },
  stars: { flexDirection: 'row', gap: 2 },
  starHit: { paddingVertical: 4, paddingHorizontal: 6 },
  star: { fontSize: 26, color: '#2A3444' },
  starOn: { color: C.warn },
  hint: { color: '#4A566B', fontSize: 9.5, marginTop: S.sm, lineHeight: 15 },
  actions: { flexDirection: 'row', gap: S.sm, marginTop: S.lg },
  cancel: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 11,
    alignItems: 'center',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    backgroundColor: C.sunken,
  },
  cancelText: { color: C.text2, fontSize: 12.5 },
  ok: { flex: 2, paddingVertical: 12, borderRadius: 11, alignItems: 'center', backgroundColor: C.accent },
  okDim: { backgroundColor: '#2C4C86' },
  okText: { color: '#fff', fontSize: 12.5, fontWeight: '600' },
});

module.exports = LogSheet;
