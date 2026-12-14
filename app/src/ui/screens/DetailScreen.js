const React = require('react');
const { View, Text, Pressable, StyleSheet, ScrollView } = require('react-native');
const { SafeAreaView } = require('react-native-safe-area-context');
const { C, S, R } = require('../theme');
const { ProgressBar, Icon, SectionTitle } = require('../components/ui');
const { useAppState, store } = require('../useAppState');
const { stageFor } = require('../../domain/paths');
const { LINES, TOTAL_MINUTES, THEMES } = require('../../domain/themes');
const { dimByKey } = require('../../domain/dimensions');
const { vitWeekRows, fmt } = require('../../store/selectors');

function DetailScreen({ dimKey, onClose, onGoStudy }) {
  const { view, app, busy } = useAppState();
  const key = dimKey || 'VIT';
  const dim = dimByKey(key) || { name: '未知', color: C.text2 };
  const card = view ? view.cards.find((c) => c.key === key) : null;
  const stage = card ? stageFor(key, card.tier) : null;

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.nav}>
        <Pressable onPress={() => onClose && onClose()} style={styles.back}>
          <Icon name="chevron" size={15} color={C.text2} />
          <Text style={styles.navTitle}>{dim.name}</Text>
        </Pressable>
        <Text style={styles.navRight}>{card ? 'T' + card.tier : ''}</Text>
      </View>

      <ScrollView contentContainerStyle={{ padding: S.lg, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        {!card ? null : (
          <View style={[styles.hero, { borderColor: withAlpha(dim.color, 0.35) }]}>
            <View style={styles.heroTop}>
              <Text style={styles.tierName}>{card.inactive ? '未接入' : card.tierName}</Text>
              <Text style={styles.heroRight}>{card.inactive ? '' : 'T' + card.tier}</Text>
            </View>
            <View style={styles.heroValueRow}>
              <Text style={styles.heroValue}>{Math.round(card.state)}</Text>
              <Text style={styles.heroLab}>状态</Text>
              {!card.inactive ? (
                <Text style={styles.heroTrend}>置信度 {Math.round((card.confidence || 0) * 100)}%</Text>
              ) : null}
            </View>
            <View style={{ marginTop: S.md }}>
              <View style={styles.progRow}>
                <Text style={styles.progLab}>进度 {stage ? '→ ' + stage.name : ''}</Text>
                <Text style={styles.progVal}>{card.progress} / 100</Text>
              </View>
              <ProgressBar value={card.progress} color={dim.color} height={5} />
            </View>
          </View>
        )}

        {key === 'VIT' ? <VitalBlock app={app} view={view} /> : null}
        {key === 'INT' ? <IntelBlock view={view} onGoStudy={onGoStudy} /> : null}
        {card && card.inactive ? <InactiveBlock dimKey={key} /> : null}

        {stage ? (
          <View>
            <SectionTitle right={stage.eta}>提升路径</SectionTitle>
            <View style={styles.pathBox}>
              <Text style={styles.pathGoal}>{stage.goal}</Text>
              {stage.actions.map((a, i) => (
                <View key={i} style={styles.actRow}>
                  <Text style={styles.actDot}>›</Text>
                  <Text style={styles.actText}>{a}</Text>
                </View>
              ))}
              {stage.blocker ? <Text style={styles.blocker}>⚠ {stage.blocker}</Text> : null}
            </View>
          </View>
        ) : null}

        {key === 'VIT' ? (
          <Pressable style={[styles.primary, busy && styles.primaryDim]} onPress={() => store.syncHealth(21)} disabled={busy}>
            <Text style={styles.primaryText}>{busy ? '同步中…' : '同步体征'}</Text>
          </Pressable>
        ) : null}
        {key === 'INT' ? (
          <Pressable style={styles.primary} onPress={() => onGoStudy && onGoStudy()}>
            <Text style={styles.primaryText}>去记录阅读</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function VitalBlock({ app, view }) {
  if (!app || !view) return null;
  const calibrated = view.vital.calibrated;
  const rows = calibrated ? vitWeekRows(app).rows : [];
  const base = app.baseline && app.baseline.values ? app.baseline.values : null;
  const pv = view.vital.previewWeek;

  return (
    <View>
      <SectionTitle right={calibrated ? '已建立' : view.vital.calibrationDays + '/' + view.vital.calibrationTarget + ' 天'}>
        你的基线
      </SectionTitle>
      <View style={styles.baseBox}>
        {calibrated && base ? (
          <Text style={styles.baseText}>
            静息心率 {fmt(base.rhr)} · 血氧 {fmt(base.spo2)}% · 睡眠 {fmt(base.sleepMin / 60, 1)}h · HRV {fmt(base.hrv)}ms
          </Text>
        ) : (
          <Text style={styles.baseText}>
            {view.vital.calibrationDays >= view.vital.calibrationTarget
              ? '数据够了，正在建立基线…'
              : '再攒 ' + (view.vital.calibrationTarget - view.vital.calibrationDays) + ' 天，就有你自己的基线了'}
          </Text>
        )}
      </View>

      {calibrated ? (
        <>
          <SectionTitle right="相对基线">本周体征</SectionTitle>
          <View style={styles.listBox}>
            {rows.map((r) => (
              <View key={r.key} style={styles.vrow}>
                <Text style={styles.vn}>{r.name}</Text>
                <Text style={styles.vv}>
                  {r.baseText} → <Text style={styles.vvNow}>{r.nowText}</Text>
                </Text>
                <Text style={[styles.vd, r.tone === 'good' && styles.good]}>{r.delta} {r.verdict}</Text>
              </View>
            ))}
          </View>

          <SectionTitle right={pv ? reasonText(pv.reason) : ''}>本周进度</SectionTitle>
          <View style={styles.pathBox}>
            <Text style={styles.pathGoal}>
              {pv
                ? pv.reason === 'data_gap'
                  ? '本周有效数据不足 4 天，这周不计分'
                  : pv.reason === 'declined'
                  ? '这周身体在往回收：' + (pv.weightedTrend != null ? fmt(pv.weightedTrend * 100, 1) + '%' : '') + '，不倒扣'
                  : '维持 ' + pv.progress + ' 分' + (pv.reason === 'improved' ? '，其中改善加成已计入' : '')
                : '下周一结算本周'}
            </Text>
          </View>
        </>
      ) : null}
    </View>
  );
}

function reasonText(r) {
  return (
    { maintain: '维持', improved: '改善', declined: '回落', data_gap: '数据不足', no_baseline: '无基线', already: '已结算' }[r] ||
    ''
  );
}

function IntelBlock({ view, onGoStudy }) {
  if (!view) return null;
  const lines = view.intel.lines || {};
  return (
    <View>
      <SectionTitle right={'已读 ' + Math.round(view.intel.summary.readMin) + ' 分钟'}>三条线</SectionTitle>
      <View style={styles.listBox}>
        {LINES.map((l) => {
          const st = lines[l.key] || { score: 0, readMin: 0, totalMin: 1, finishedThemes: 0, themeCount: 0 };
          return (
            <View key={l.key} style={styles.lineRow}>
              <View style={styles.lineHead}>
                <View style={[styles.lineDot, { backgroundColor: l.color }]} />
                <Text style={styles.lineName}>{l.name}</Text>
                <Text style={styles.lineMeta}>
                  {st.finishedThemes}/{st.themeCount} 篇 · {Math.round(st.score)}
                </Text>
              </View>
              <ProgressBar value={st.score} color={l.color} height={4} />
            </View>
          );
        })}
      </View>
      <Text style={styles.note}>
        全书 {THEMES.length} 篇、约 {Math.round(TOTAL_MINUTES / 60)} 小时。已读 {view.intel.themesTouched} 篇。
      </Text>
    </View>
  );
}

function InactiveBlock({ dimKey }) {
  const names = { EFF: '效率', SOC: '社交', FIN: '财务', PSY: '心理' };
  return (
    <View style={styles.pathBox}>
      <Text style={styles.pathGoal}>
        {names[dimKey] || dimKey} 维还没接入数据源。MVP 只做了体能（自动）和学识（手动）两条线，
        其余四维等这两个跑顺了再接——现在给一个假分数没有意义。
      </Text>
    </View>
  );
}

function withAlpha(hex, a) {
  const h = String(hex).replace('#', '');
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  nav: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: S.lg, paddingTop: S.sm },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  navTitle: { color: C.text, fontSize: 16, fontWeight: '600' },
  navRight: { color: C.text3, fontSize: 11 },
  hero: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 16,
    padding: S.md,
    backgroundColor: C.surface,
  },
  heroTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  tierName: { color: C.text, fontSize: 19, fontWeight: '700', letterSpacing: 0.5 },
  heroRight: { color: C.text3, fontSize: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border, paddingHorizontal: 5, borderRadius: 5 },
  heroValueRow: { flexDirection: 'row', alignItems: 'baseline', marginTop: S.sm, gap: S.sm },
  heroValue: { fontSize: 36, fontWeight: '700', color: C.text, fontVariant: ['tabular-nums'], letterSpacing: -1 },
  heroLab: { fontSize: 10, color: C.text3 },
  heroTrend: { fontSize: 10, color: C.text3, marginLeft: 'auto' },
  progRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 5 },
  progLab: { fontSize: 10, color: C.text3 },
  progVal: { fontSize: 10, color: '#CFD8E6', fontVariant: ['tabular-nums'] },
  baseBox: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    borderRadius: R.card,
    backgroundColor: '#111721',
    padding: S.md,
  },
  baseText: { color: '#CFD8E6', fontSize: 11.5, lineHeight: 18, fontVariant: ['tabular-nums'] },
  listBox: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    borderRadius: R.card,
    backgroundColor: '#111721',
    paddingHorizontal: S.md,
    paddingVertical: 4,
  },
  vrow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 5 },
  vn: { width: 56, fontSize: 11, color: C.text2 },
  vv: { flex: 1, fontSize: 11.5, color: '#7F8CA0', fontVariant: ['tabular-nums'] },
  vvNow: { color: C.text, fontWeight: '600' },
  vd: { fontSize: 10, color: '#4A566B', width: 52, textAlign: 'right' },
  good: { color: C.ok },
  lineRow: { paddingVertical: 7 },
  lineHead: { flexDirection: 'row', alignItems: 'center', marginBottom: 5 },
  lineDot: { width: 6, height: 6, borderRadius: 3 },
  lineName: { fontSize: 11.5, color: '#CFD8E6', marginLeft: 6 },
  lineMeta: { fontSize: 9.5, color: C.text3, marginLeft: 'auto' },
  note: { fontSize: 9.5, color: '#4A566B', marginTop: S.sm, lineHeight: 15 },
  pathBox: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    borderRadius: R.card,
    backgroundColor: '#111721',
    padding: S.md,
  },
  pathGoal: { color: '#CFD8E6', fontSize: 11.5, lineHeight: 18 },
  actRow: { flexDirection: 'row', marginTop: 6 },
  actDot: { color: C.accent, fontSize: 12, marginRight: 5, lineHeight: 17 },
  actText: { flex: 1, color: '#8C9AB0', fontSize: 11, lineHeight: 17 },
  blocker: { color: C.warn, fontSize: 10, marginTop: S.sm, lineHeight: 15 },
  primary: {
    marginTop: S.lg,
    paddingVertical: 13,
    borderRadius: 11,
    alignItems: 'center',
    backgroundColor: C.accent,
  },
  primaryDim: { backgroundColor: '#2C4C86' },
  primaryText: { color: '#fff', fontSize: 13, fontWeight: '600' },
});

module.exports = DetailScreen;
