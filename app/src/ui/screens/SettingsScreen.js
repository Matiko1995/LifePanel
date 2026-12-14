const React = require('react');
const { View, Text, Pressable, StyleSheet, Switch, ScrollView, Alert, Platform } = require('react-native');
const { SafeAreaView } = require('react-native-safe-area-context');
const { C, S, R } = require('../theme');
const { SectionTitle } = require('../components/ui');
const { DeviceManager, HealthSyncPanel } = require('../components/HealthSource');
const { useAppState, store } = require('../useAppState');
const { BOOK, LINES, THEMES, TOTAL_MINUTES } = require('../../domain/themes');

function SettingsScreen() {
  const { app, view, toast } = useAppState();
  const mockOn = app ? !!(app.settings && app.settings.useMockHealth) : false;
  const isAndroid = Platform.OS === 'android';

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: S.lg, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>我的</Text>

        {/* Android 管设备、iOS 同步健康数据：两个平台的数据来源机制根本不同，不硬凑成一个入口 */}
        {isAndroid ? <DeviceManager /> : <HealthSyncPanel />}

        <SectionTitle right="不需要手环">示例数据</SectionTitle>
        <View style={styles.box}>
          <View style={styles.row}>
            <View style={{ flex: 1 }}>
              <Text style={styles.rowLabel}>用示例数据体验</Text>
              <Text style={styles.hint}>
                生成最近三周、略有起伏的假体征，把「同步 → 基线 → 周结算」整条链路走通。
                正式使用前记得关掉。
              </Text>
            </View>
            <Switch
              value={mockOn}
              onValueChange={(v) => store.useMockHealth(v)}
              trackColor={{ true: 'rgba(76,141,255,0.5)', false: '#2A3444' }}
              thumbColor={mockOn ? C.accent : '#8C9AB0'}
            />
          </View>
        </View>

        <SectionTitle>书单来源</SectionTitle>
        <View style={styles.box}>
          <Text style={styles.rowLabel}>《{BOOK.title}》</Text>
          <Text style={styles.hint}>
            作者 {BOOK.author} · {BOOK.license}
            {'\n'}{THEMES.length} 个章节 → {THEMES.length} 个主题，共约 {Math.round(TOTAL_MINUTES / 60)} 小时。
            {'\n'}
            {LINES.map((l) => l.name + ' ' + THEMES.filter((t) => t.line === l.key).length + ' 篇').join(' · ')}
          </Text>
          <Text style={styles.hint}>仓库：{BOOK.repo}</Text>
          <Text style={styles.hint}>
            正文按 CC BY 4.0 随包离线提供，正文未改动，只做排版适配；阅读与进度记录都在本机。
          </Text>
        </View>

        <SectionTitle>关于</SectionTitle>
        <View style={styles.box}>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>版本</Text>
            <Text style={styles.rowValue}>0.1.0 (MVP)</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>平台</Text>
            <Text style={styles.rowValue}>{isAndroid ? 'Android · Google Fit' : 'iOS · HealthKit'}</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>已接入维度</Text>
            <Text style={styles.rowValue}>体能 · 学识</Text>
          </View>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>角色等级</Text>
            <Text style={styles.rowValue}>{view ? view.levelText : '—'}</Text>
          </View>
        </View>

        <Pressable
          style={styles.danger}
          onPress={() =>
            Alert.alert('清空所有数据？', '本地记录、基线、已连接的设备和进度都会删掉，且不可恢复。', [
              { text: '算了', style: 'cancel' },
              { text: '清空', style: 'destructive', onPress: () => store.resetAll() },
            ])
          }
        >
          <Text style={styles.dangerText}>清空所有数据</Text>
        </Pressable>

        <Text style={styles.footer}>
          健康数据只读、只在本机处理，不上传、不用于广告。
          {'\n'}本 App 不提供医疗建议；数值仅供自我参照。
        </Text>
      </ScrollView>

      {toast ? (
        <View style={styles.toast} pointerEvents="none">
          <Text style={styles.toastText}>{toast.msg}</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  title: { fontSize: 18, fontWeight: '600', color: C.text },
  box: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    borderRadius: R.card,
    backgroundColor: C.surface,
    padding: S.md,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 5 },
  rowLabel: { color: '#CFD8E6', fontSize: 12 },
  rowValue: { color: C.text3, fontSize: 11 },
  hint: { color: '#4A566B', fontSize: 9.5, lineHeight: 16, marginTop: 4 },
  danger: { marginTop: S.xl, paddingVertical: 12, alignItems: 'center', borderRadius: 11, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,92,92,0.35)' },
  dangerText: { color: C.danger, fontSize: 12 },
  footer: { color: '#3E4A5E', fontSize: 9.5, lineHeight: 16, marginTop: S.lg },
  toast: { position: 'absolute', left: 0, right: 0, bottom: 96, alignItems: 'center' },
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

module.exports = SettingsScreen;
