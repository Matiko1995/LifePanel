/**
 * 章节阅读器（把 flutter_app 的 reader_screen 搬过来）。
 *
 * - 正文来自 src/data/bookText.json（assets/book/*.md 生成），离线可读；
 * - 只解析这本书用到的语法：### 条目、- 字段、成本标签注释、**加粗**、`代码`、链接；
 * - 阅读时长按"打开这一页到离开"计时（切后台自动暂停），点「记下这次阅读」
 *   会把这段时间带进原有的记录弹层（分钟 + 自评），不改变原来的学识结算口径。
 */
const React = require('react');
const {
  View,
  Text,
  Pressable,
  StyleSheet,
  FlatList,
  Modal,
  ScrollView,
  Linking,
  AppState,
  BackHandler,
} = require('react-native');
const { SafeAreaView, useSafeAreaInsets } = require('react-native-safe-area-context');
const { C, S, R } = require('../theme');
const { Icon, ProgressBar } = require('../components/ui');
const { useAppState } = require('../useAppState');
const { parseInline } = require('../../domain/book');
const { LINES, THEMES } = require('../../domain/themes');
const { chapterOf } = require('../../data/bookLibrary');

const FONT_STEPS = [0.95, 1, 1.1, 1.2, 1.3];

const LABEL_COLOR = {
  成本: '#8C9AB0',
  说人话: C.int,
  收益: C.ok,
  证据等级: C.warn,
  来源: '#6B7A91',
  备注: '#7E8DA4',
};

/** 行内解析结果缓存：来回切字号/展开导读时不用反复解析同一段文字 */
const inlineCache = new Map();
function inlineOf(text) {
  if (inlineCache.has(text)) return inlineCache.get(text);
  const doc = parseInline(text);
  inlineCache.set(text, doc);
  return doc;
}

function hostOf(url) {
  const m = /^https?:\/\/([^/?#]+)/.exec(url);
  return m ? m[1] : url;
}

/**
 * 计时器：只在 ref 里累计，不在渲染里 setState（长章节每秒重渲染会卡）。
 * 切到后台自动暂停，回到前台继续。
 */
function useReadingClock() {
  const clock = React.useRef({ acc: 0, segStart: Date.now() });

  React.useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      const c = clock.current;
      if (st === 'active') {
        if (c.segStart == null) c.segStart = Date.now();
      } else if (c.segStart != null) {
        c.acc += Date.now() - c.segStart;
        c.segStart = null;
      }
    });
    return () => {
      sub.remove();
      const c = clock.current;
      if (c.segStart != null) {
        c.acc += Date.now() - c.segStart;
        c.segStart = null;
      }
    };
  }, []);

  return () => {
    const c = clock.current;
    const ms = c.acc + (c.segStart != null ? Date.now() - c.segStart : 0);
    return Math.floor(ms / 1000);
  };
}

function ReaderScreen({ theme, onClose, onNavigate, onRecord }) {
  const { app } = useAppState();
  const insets = useSafeAreaInsets();
  const [fontIdx, setFontIdx] = React.useState(1);
  const [leadOpen, setLeadOpen] = React.useState(false);
  const [links, setLinks] = React.useState(null);

  const elapsedSeconds = useReadingClock();

  const closeRef = React.useRef(onClose);
  closeRef.current = onClose;
  React.useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (closeRef.current) closeRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  const fontScale = FONT_STEPS[fontIdx];
  const content = React.useMemo(() => chapterOf(theme), [theme]);
  const lineName = React.useMemo(() => {
    const l = LINES.find((x) => x.key === theme.line);
    return l ? l.name : '';
  }, [theme.line]);

  const reading = app && app.readings ? app.readings[theme.id] : null;
  const readMin = reading && reading.minutes ? reading.minutes : 0;
  const progress = Math.max(0, Math.min(100, (readMin / theme.minutes) * 100));

  const index = THEMES.findIndex((t) => t.id === theme.id);
  const prev = index > 0 ? THEMES[index - 1] : null;
  const next = index >= 0 && index < THEMES.length - 1 ? THEMES[index + 1] : null;

  const items = React.useMemo(() => {
    if (!content) return [];
    const arr = [];
    if (content.lead && content.lead.length) arr.push({ key: 'lead' });
    for (const sec of content.sections) arr.push({ key: 's' + sec.index, section: sec });
    return arr;
  }, [content]);

  const cycleFont = () => setFontIdx((i) => (i + 1) % FONT_STEPS.length);

  const onPressRecord = () => {
    const secs = elapsedSeconds();
    // 读了不到 5 分钟不替用户填数字，交给他在弹层里选（默认 30）
    const minutes = secs >= 300 ? Math.max(5, Math.round(secs / 60 / 5) * 5) : undefined;
    if (onRecord) onRecord(minutes);
  };

  const renderItem = ({ item }) => {
    if (item.key === 'lead') {
      return LeadCard({
        content,
        theme,
        expanded: leadOpen,
        onToggle: () => setLeadOpen((v) => !v),
        fontScale,
        onLinks: setLinks,
      });
    }
    return SectionCard({ section: item.section, fontScale, onLinks: setLinks });
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.topBar}>
        <Pressable onPress={onClose} hitSlop={8} style={styles.back}>
          <Icon name="chevron" size={18} color={C.text2} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.crumb}>
            第 {theme.no} 篇 · {lineName}
          </Text>
          <Text style={styles.topTitle} numberOfLines={1}>
            {theme.title}
          </Text>
        </View>
        <Pressable onPress={cycleFont} hitSlop={8} style={styles.fontBtn}>
          <Text style={styles.fontBtnText}>Aa</Text>
        </Pressable>
      </View>

      <ProgressBar value={progress} color={C.int} height={2} />

      {content ? (
        <FlatList
          data={items}
          keyExtractor={(it) => it.key}
          renderItem={renderItem}
          initialNumToRender={3}
          maxToRenderPerBatch={4}
          windowSize={7}
          contentContainerStyle={{ paddingHorizontal: S.lg, paddingTop: S.sm, paddingBottom: S.xl }}
          showsVerticalScrollIndicator={false}
          ListFooterComponent={
            <Text style={styles.footer}>
              正文来自《高性价比人生指南》（eternity4719，CC BY 4.0），按章节离线打包，正文未改动，只做排版适配。
            </Text>
          }
        />
      ) : (
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ color: C.text3, fontSize: 12 }}>这一篇暂时打不开</Text>
        </View>
      )}

      <View style={styles.bottomBar}>
        <Pressable
          onPress={() => prev && onNavigate && onNavigate(prev)}
          disabled={!prev}
          hitSlop={6}
          style={styles.navBtn}
        >
          <Icon name="chevron" size={18} color={prev ? C.text2 : '#2C3646'} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={styles.bottomMain} numberOfLines={1}>
            已读 {Math.round(readMin)}/{theme.minutes} 分钟
          </Text>
          <Text style={styles.bottomSub} numberOfLines={1}>
            {prev ? prev.title : ''} ← · → {next ? next.title : ''}
          </Text>
        </View>
        <Pressable style={styles.recordBtn} onPress={onPressRecord}>
          <Text style={styles.recordText}>记下这次阅读</Text>
        </Pressable>
        <Pressable
          onPress={() => next && onNavigate && onNavigate(next)}
          disabled={!next}
          hitSlop={6}
          style={styles.navBtn}
        >
          <Icon name="chevronR" size={18} color={next ? C.text2 : '#2C3646'} />
        </Pressable>
      </View>

      <LinkSheet links={links} onClose={() => setLinks(null)} insets={insets} />
    </SafeAreaView>
  );
}

/* ---------------------------------------------------------------- 正文块 */

function InlineBlock({ text, size, color, onLinks }) {
  const doc = inlineOf(text);
  return (
    <View style={{ marginBottom: 7 }}>
      <Text style={{ color, fontSize: size, lineHeight: Math.round(size * 1.72) }}>
        {doc.spans.map((sp, i) => (
          <Text
            key={i}
            style={
              sp.bold
                ? styles.bold
                : sp.code
                ? [styles.code, { fontSize: Math.max(10, size - 1) }]
                : sp.link
                ? styles.link
                : null
            }
          >
            {sp.text}
          </Text>
        ))}
      </Text>
      {doc.urls.length && onLinks ? (
        <Pressable onPress={() => onLinks(doc.urls)} hitSlop={6}>
          <Text style={styles.linkHint}>
            {doc.urls.length} 个来源链接 ›
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function LeadCard({ content, theme, expanded, onToggle, fontScale, onLinks }) {
  const lead = content.lead || [];
  const shown = expanded ? lead : lead.slice(0, 3);
  return (
    <View style={[styles.card, { marginBottom: S.sm }]}>
      <View style={styles.leadHead}>
        <Text style={styles.leadLabel}>本篇导读</Text>
        <Text style={styles.leadMeta}>
          {content.sectionCount} 条 · 约 {theme.minutes} 分钟
        </Text>
      </View>
      <View style={{ marginTop: 6 }}>
        {shown.map((b, i) => (
          <InlineBlock key={i} text={b.text} size={12.5 * fontScale} color="#9FB0C7" onLinks={onLinks} />
        ))}
      </View>
      {lead.length > 3 ? (
        <Pressable onPress={onToggle} hitSlop={6}>
          <Text style={styles.expand}>
            {expanded ? '收起导读' : '展开导读（共 ' + lead.length + ' 段）'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function SectionCard({ section, fontScale, onLinks }) {
  const tagKeys = Object.keys(section.tags || {});
  return (
    <View style={[styles.card, { marginBottom: 10 }]}>
      <View style={styles.secHead}>
        <View style={styles.secNo}>
          <Text style={styles.secNoText}>{section.index}</Text>
        </View>
        <Text
          style={[
            styles.secTitle,
            { fontSize: 14.5 * fontScale, lineHeight: Math.round(21 * fontScale) },
          ]}
        >
          {section.title}
        </Text>
      </View>
      {tagKeys.length ? (
        <View style={styles.tags}>
          {tagKeys.map((k) => (
            <Text key={k} style={styles.tag}>
              {k} {section.tags[k]}
            </Text>
          ))}
        </View>
      ) : null}
      <View style={{ marginTop: 8 }}>
        {section.blocks.map((b, i) => (
          <BlockView key={i} block={b} fontScale={fontScale} onLinks={onLinks} />
        ))}
      </View>
    </View>
  );
}

function BlockView({ block, fontScale, onLinks }) {
  if (block.kind === 'paragraph') {
    return <InlineBlock text={block.text} size={13 * fontScale} color="#C8D3E3" onLinks={onLinks} />;
  }
  const label = block.label || '·';
  const body = block.body == null ? block.text : block.body;
  const meta = block.label === '来源' || block.label === '备注';
  return (
    <View style={styles.blockRow}>
      <Text style={[styles.blockLabel, { color: LABEL_COLOR[block.label] || C.text3 }]} numberOfLines={1}>
        {label}
      </Text>
      <View style={{ flex: 1 }}>
        <InlineBlock
          text={body}
          size={(meta ? 12 : 13) * fontScale}
          color={meta ? '#93A2B8' : '#C8D3E3'}
          onLinks={onLinks}
        />
      </View>
    </View>
  );
}

/* -------------------------------------------------------------- 来源链接 */

function LinkSheet({ links, onClose, insets }) {
  const open = (url) => {
    onClose();
    Linking.openURL(url).catch(() => {});
  };
  return (
    <Modal visible={!!links} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, S.lg) }]}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>来源链接</Text>
          <Text style={styles.sheetHint}>点一条用浏览器打开；原文引用都在正文里写明了标题。</Text>
          <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
            {(links || []).map((url, i) => (
              <Pressable key={url} style={styles.linkRow} onPress={() => open(url)}>
                <Text style={styles.linkNo}>[{i + 1}]</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.linkHost}>{hostOf(url)}</Text>
                  <Text style={styles.linkUrl} numberOfLines={2}>
                    {url}
                  </Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingLeft: 4, paddingRight: S.md, paddingTop: S.xs, paddingBottom: 6 },
  back: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  crumb: { color: C.text3, fontSize: 9.5 },
  topTitle: { color: C.text, fontSize: 14, fontWeight: '600', marginTop: 1 },
  fontBtn: { paddingHorizontal: 8, height: 34, alignItems: 'center', justifyContent: 'center' },
  fontBtnText: { color: C.text2, fontSize: 14, fontWeight: '600' },
  card: { backgroundColor: C.surface, borderRadius: R.card, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border, padding: S.md },
  leadHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  leadLabel: { color: C.text3, fontSize: 9.5 },
  leadMeta: { color: C.text3, fontSize: 9.5 },
  expand: { color: C.int, fontSize: 10.5, marginTop: 2 },
  secHead: { flexDirection: 'row', alignItems: 'flex-start' },
  secNo: { marginTop: 2, width: 18, height: 18, borderRadius: 5, backgroundColor: 'rgba(76,141,255,0.12)', alignItems: 'center', justifyContent: 'center' },
  secNoText: { color: C.int, fontSize: 9.5, fontWeight: '700' },
  secTitle: { flex: 1, color: C.text, fontWeight: '600', marginLeft: 7 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 7 },
  tag: { color: C.text3, fontSize: 9, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 99, borderWidth: StyleSheet.hairlineWidth, borderColor: C.border, backgroundColor: '#111721', overflow: 'hidden' },
  blockRow: { flexDirection: 'row', marginBottom: 2 },
  blockLabel: { width: 54, fontSize: 10, lineHeight: 20 },
  bold: { fontWeight: '600' },
  code: { fontFamily: 'monospace', color: '#CFD8E6', backgroundColor: '#1B2230' },
  link: { color: C.accent, fontWeight: '600' },
  linkHint: { color: C.accent, fontSize: 10, marginTop: 3 },
  footer: { color: '#3E4A5E', fontSize: 9.5, lineHeight: 16, marginTop: S.md },
  bottomBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 4, paddingVertical: 5, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.border },
  navBtn: { width: 32, height: 38, alignItems: 'center', justifyContent: 'center' },
  bottomMain: { color: C.text2, fontSize: 11, fontVariant: ['tabular-nums'] },
  bottomSub: { color: C.text3, fontSize: 8.5, marginTop: 1 },
  recordBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: R.pill, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(76,141,255,0.5)', backgroundColor: 'rgba(76,141,255,0.14)', marginHorizontal: 4 },
  recordText: { color: C.int, fontSize: 11.5, fontWeight: '600' },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(4,7,12,0.6)' },
  sheet: { backgroundColor: '#161C26', borderTopLeftRadius: R.sheet, borderTopRightRadius: R.sheet, borderTopWidth: StyleSheet.hairlineWidth, borderColor: C.borderStrong, paddingHorizontal: S.lg, paddingTop: S.sm },
  handle: { alignSelf: 'center', width: 34, height: 3.5, borderRadius: 2, backgroundColor: C.borderStrong, marginBottom: S.md },
  sheetTitle: { color: C.text, fontSize: 14, fontWeight: '600' },
  sheetHint: { color: C.text3, fontSize: 10, marginTop: 3, marginBottom: S.sm },
  linkRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 9, gap: 6 },
  linkNo: { color: C.accent, fontSize: 11, width: 26 },
  linkHost: { color: C.text, fontSize: 11.5 },
  linkUrl: { color: C.text3, fontSize: 9.5, marginTop: 2 },
});

module.exports = ReaderScreen;
