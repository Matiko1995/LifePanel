const React = require('react');
const { View, Text, Pressable, StyleSheet, ScrollView, Modal } = require('react-native');
const { SafeAreaView } = require('react-native-safe-area-context');
const { C, S, R } = require('../theme');
const { Icon, Pill } = require('../components/ui');
const Radar = require('../components/Radar');
const StatCard = require('../components/StatCard');
const VitalStrip = require('../components/VitalStrip');
const DetailScreen = require('./DetailScreen');
const { useAppState, store } = require('../useAppState');
const { ago } = require('../format');

function PanelScreen({ navigation }) {
  const { view, app, busy, toast } = useAppState();
  const [mode, setMode] = React.useState('state');
  const [detailKey, setDetailKey] = React.useState(null);

  if (!view) {
    return (
      <SafeAreaView style={styles.root}>
        <Text style={styles.loading}>正在结算…</Text>
      </SafeAreaView>
    );
  }

  const radarData =
    mode === 'state'
      ? view.radar
      : view.radar.map((d) => {
          const c = view.cards.find((x) => x.key === d.key);
          return Object.assign({}, d, { value: c ? c.progress : 0 });
        });

  const needsConnect = !view.vital.calibrated && view.vital.days === 0;

  const onAction = (card) => {
    if (card.key === 'VIT') {
      store.syncHealth(21);
    } else if (card.key === 'INT') {
      navigation.navigate('Study');
    } else {
      // EFF / SOC / FIN / PSY：加任务 → 去「今日」打卡
      navigation.navigate('Today');
    }
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <Text style={styles.title}>人生面板</Text>
          <Text style={styles.syncText}>
            {view.sync && view.sync.lastSyncAt ? '已同步 ' + ago(view.sync.lastSyncAt) : '还没同步过'}
          </Text>
        </View>

        <View style={styles.hero}>
          <View style={{ flex: 1 }}>
            <View style={styles.levelRow}>
              <Text style={styles.level}>{view.levelText}</Text>
              <Pill>短板口径</Pill>
            </View>
            <Text style={styles.heroSub} numberOfLines={1}>
              均衡度 {view.balance}% · 已接入 {app ? Object.keys(app.vitals || {}).length : 0} 天体征
            </Text>
          </View>
          <Pressable style={styles.syncBtn} onPress={() => store.syncHealth(21)} disabled={busy}>
            <Icon name="sync" size={12} color={C.accent} />
            <Text style={styles.syncBtnText}>{busy ? '同步中' : '同步'}</Text>
          </Pressable>
        </View>

        {needsConnect ? (
          <Pressable style={styles.connect} onPress={() => store.syncHealth(21)}>
            <Text style={styles.connectTitle}>连接健康数据，体能自动涨</Text>
            <Text style={styles.connectSub}>读静息心率、HRV、血氧、睡眠、步数 · 只读，不上传</Text>
          </Pressable>
        ) : (
          <VitalStrip cells={view.vital.strip} computed={view.vital.calibrated} />
        )}

        <View style={styles.radarWrap}>
          <Radar data={radarData} size={268} />
        </View>

        <View style={styles.seg}>
          {[
            { k: 'state', t: '状态' },
            { k: 'progress', t: '进度' },
          ].map((o) => (
            <Pressable
              key={o.k}
              onPress={() => setMode(o.k)}
              style={[styles.segBtn, mode === o.k && styles.segOn]}
            >
              <Text style={[styles.segText, mode === o.k && styles.segTextOn]}>{o.t}</Text>
            </Pressable>
          ))}
          <Text style={styles.segHint}>{mode === 'state' ? '现在有多强' : '离下一阶多远'}</Text>
        </View>

        <View style={styles.grid}>
          {view.cards.map((card, i) => (
            <View
              key={card.key}
              style={{
                width: '48.6%',
                marginRight: i % 2 === 0 ? '2.8%' : 0,
                marginBottom: S.sm,
              }}
            >
              <StatCard card={card} onPress={() => setDetailKey(card.key)} onAction={onAction} />
            </View>
          ))}
        </View>
      </ScrollView>

      {toast ? (
        <View style={styles.toast}>
          <Text style={styles.toastText}>{toast.msg}</Text>
        </View>
      ) : null}

      <Modal
        visible={!!detailKey}
        animationType="slide"
        onRequestClose={() => setDetailKey(null)}
        statusBarTranslucent
      >
        <SafeAreaView style={styles.root} edges={['top']}>
          <DetailScreen
            dimKey={detailKey}
            onClose={() => setDetailKey(null)}
            onGoStudy={() => {
              setDetailKey(null);
              navigation.navigate('Study');
            }}
            onGoToday={() => {
              setDetailKey(null);
              navigation.navigate('Today');
            }}
          />
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  content: { paddingHorizontal: S.lg, paddingBottom: S.xxl },
  loading: { color: C.text2, margin: S.xl },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', paddingTop: S.sm },
  title: { fontSize: 18, fontWeight: '600', color: C.text, letterSpacing: 0.3 },
  syncText: { fontSize: 10, color: C.text3 },
  hero: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: S.sm,
    padding: S.md,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    backgroundColor: C.surface,
  },
  levelRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  level: { fontSize: 22, fontWeight: '700', color: C.text, fontVariant: ['tabular-nums'] },
  heroSub: { fontSize: 10, color: C.text3, marginTop: 4 },
  syncBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: R.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(76,141,255,0.4)',
    backgroundColor: 'rgba(76,141,255,0.08)',
  },
  syncBtnText: { fontSize: 10.5, color: C.accent },
  connect: {
    marginTop: S.sm,
    padding: S.md,
    borderRadius: R.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(76,141,255,0.45)',
    backgroundColor: 'rgba(76,141,255,0.07)',
  },
  connectTitle: { fontSize: 12.5, color: C.text },
  connectSub: { fontSize: 9.5, color: C.text3, marginTop: 3 },
  radarWrap: { marginTop: S.xs, alignItems: 'center' },
  seg: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 3,
    marginTop: S.xs,
    borderRadius: 9,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    backgroundColor: C.sunken,
  },
  segBtn: { flex: 1, paddingVertical: 5, borderRadius: 6, alignItems: 'center' },
  segOn: { backgroundColor: C.elevated, borderWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong },
  segText: { fontSize: 11, color: C.text3 },
  segTextOn: { color: C.text },
  segHint: { fontSize: 9.5, color: '#4A566B', width: 66, textAlign: 'right' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginTop: S.md },
  toast: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 96,
    alignItems: 'center',
  },
  toastText: {
    backgroundColor: '#1D2635',
    color: C.text,
    fontSize: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: R.pill,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.borderStrong,
  },
});

module.exports = PanelScreen;
