const React = require('react');
const { View, Text, Pressable, StyleSheet, SectionList } = require('react-native');
const { SafeAreaView } = require('react-native-safe-area-context');
const { C, S, R } = require('../theme');
const { ProgressBar } = require('../components/ui');
const LogSheet = require('../components/LogSheet');
const ReaderScreen = require('./ReaderScreen');
const { useAppState, store } = require('../useAppState');
const { LINES, THEMES, TOTAL_MINUTES, BOOK } = require('../../domain/themes');

/**
 * 学识书单：35 个章节就是 35 个"主题"。
 * 点一篇 → 打开阅读器读正文；点右侧 ☆ → 直接记录时长 + 自评。
 * （阅读器底部的「记下这次阅读」也会走同一个记录弹层，时间按阅读器计时预填。）
 */
function StudyScreen() {
  const { view, app } = useAppState();
  const [active, setActive] = React.useState(null); // 记录弹层的主题
  const [activeMinutes, setActiveMinutes] = React.useState(undefined); // 预填分钟
  const [reading, setReading] = React.useState(null); // 正在读的主题

  const readings = (app && app.readings) || {};
  const sections = LINES.map((l) => ({
    line: l,
    data: THEMES.filter((t) => t.line === l.key),
  }));

  const readMin = view ? view.intel.summary.readMin : 0;
  const finished = view ? view.intel.summary.finished : 0;

  const openRecord = (theme, minutes) => {
    setActiveMinutes(minutes);
    setActive(theme);
  };

  const logSheet = (
    <LogSheet
      visible={!!active}
      theme={active}
      initialMinutes={activeMinutes}
      onClose={() => {
        setActive(null);
        setActiveMinutes(undefined);
      }}
      onSubmit={async ({ minutes, rating }) => {
        const theme = active;
        setActive(null);
        setActiveMinutes(undefined);
        await store.recordReading({ themeId: theme.id, minutes, rating });
      }}
    />
  );

  // 阅读器占满整页（不走 Modal，避免和记录弹层叠两层 Modal）
  if (reading) {
    return (
      <>
        <ReaderScreen
          key={reading.id}
          theme={reading}
          onClose={() => setReading(null)}
          onNavigate={(t) => setReading(t)}
          onRecord={(minutes) => openRecord(reading, minutes)}
        />
        {logSheet}
      </>
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>学识</Text>
        <Text style={styles.sub}>
          {finished}/{THEMES.length} 篇读完 · {Math.round(readMin / 6) / 10}h / {Math.round(TOTAL_MINUTES / 6) / 10}h
        </Text>
      </View>

      <View style={styles.overall}>
        <ProgressBar value={view ? view.intel.summary.percent : 0} color={C.int} height={5} />
      </View>

      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingBottom: S.xxl }}
        renderSectionHeader={({ section }) => {
          const lineStats = view && view.intel.lines ? view.intel.lines[section.line.key] : null;
          const score = lineStats ? Math.round(lineStats.score) : 0;
          return (
            <View style={styles.sectionHeader}>
              <View style={[styles.lineDot, { backgroundColor: section.line.color }]} />
              <Text style={styles.sectionName}>{section.line.name}</Text>
              <Text style={styles.sectionMeta}>
                {section.data.length} 篇 · 线进度 {score}
              </Text>
            </View>
          );
        }}
        renderItem={({ item }) => {
          const r = readings[item.id];
          const done = r ? Math.min(1, (r.minutes || 0) / item.minutes) : 0;
          return (
            <Pressable style={styles.row} onPress={() => setReading(item)}>
              <View style={styles.noWrap}>
                <Text style={styles.no}>{String(item.no).padStart(2, '0')}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <View style={styles.rowMeta}>
                  <View style={{ flex: 1, marginRight: S.sm }}>
                    <ProgressBar value={done * 100} color={C.int} height={3} />
                  </View>
                  <Text style={styles.rowMin}>
                    {r ? Math.round(r.minutes) + '/' : ''}
                    {item.minutes}min
                  </Text>
                </View>
              </View>
              <Pressable style={styles.rateBtn} hitSlop={8} onPress={() => openRecord(item)}>
                <Text style={[styles.rating, r && r.rating ? styles.ratingOn : null]}>
                  {r && r.rating ? '★'.repeat(r.rating) : '☆'}
                </Text>
              </Pressable>
            </Pressable>
          );
        }}
        ListFooterComponent={
          <Text style={styles.footer}>
            正文来自《{BOOK.title}》（{BOOK.author}，CC BY 4.0），按章节离线打包，正文未改动，只做排版适配。
            {'\n'}点一篇开始阅读；点右侧 ☆ 可以直接记录这次读到哪、读懂了多少。
          </Text>
        }
      />

      {logSheet}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  header: { paddingHorizontal: S.lg, paddingTop: S.sm, flexDirection: 'row', alignItems: 'baseline', gap: S.sm },
  title: { fontSize: 18, fontWeight: '600', color: C.text },
  sub: { fontSize: 10, color: C.text3 },
  overall: { paddingHorizontal: S.lg, marginTop: S.sm, marginBottom: S.xs },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: S.lg, marginTop: S.lg, marginBottom: S.sm },
  lineDot: { width: 6, height: 6, borderRadius: 3 },
  sectionName: { color: C.text2, fontSize: 11, marginLeft: 6, letterSpacing: 0.4 },
  sectionMeta: { color: '#4A566B', fontSize: 9.5, marginLeft: 'auto' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: S.lg,
    paddingVertical: 9,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#1A2230',
  },
  noWrap: { width: 26 },
  no: { color: '#3E4A5E', fontSize: 11, fontVariant: ['tabular-nums'] },
  rowTitle: { color: '#CFD8E6', fontSize: 13 },
  rowMeta: { flexDirection: 'row', alignItems: 'center', marginTop: 5 },
  rowMin: { fontSize: 9, color: '#4A566B', fontVariant: ['tabular-nums'] },
  rateBtn: { marginLeft: S.sm, width: 54, paddingVertical: 6, alignItems: 'flex-end' },
  rating: { fontSize: 11, color: '#2A3444', textAlign: 'right' },
  ratingOn: { color: C.warn },
  footer: { color: '#3E4A5E', fontSize: 9.5, lineHeight: 16, padding: S.lg },
});

module.exports = StudyScreen;
