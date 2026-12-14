/**
 * 今日：每日习惯打卡 + 一次性待办（借鉴 BetterLifeApp 的「每日习惯 / 待办」结构）。
 *
 * 每条任务挂在六维之一上，完成一次 → 对应维度进度 +2 / +4 / +6（轻 / 标准 / 深），
 * 受每日 / 每周上限约束（规则在 domain/tasks.js）。
 * 点任务 = 完成 / 取消完成；长按 = 删除。
 */
const React = require('react');
const {
  View,
  Text,
  Pressable,
  StyleSheet,
  ScrollView,
  Modal,
  TextInput,
  Alert,
} = require('react-native');
const { SafeAreaView, useSafeAreaInsets } = require('react-native-safe-area-context');
const { C, S, R } = require('../theme');
const { SectionTitle, Icon } = require('../components/ui');
const { useAppState, store } = require('../useAppState');
const { DIMENSIONS, dimByKey } = require('../../domain/dimensions');
const tasks = require('../../domain/tasks');
const { todayStr, addDays, daysBetween } = require('../../domain/dates');

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function dateLabel(today) {
  const d = new Date(today + 'T00:00:00');
  return today.slice(5).replace('-', '/') + ' ' + WEEK[d.getDay()];
}

function dueLabel(task, today) {
  if (!task.dueDate) return '无截止日';
  const n = daysBetween(today, task.dueDate);
  if (n < 0) return '逾期 ' + -n + ' 天';
  if (n === 0) return '今天到期';
  if (n === 1) return '明天到期';
  return task.dueDate.slice(5).replace('-', '/') + ' 到期';
}

function dueTone(task, today) {
  if (task.done || !task.dueDate) return null;
  return daysBetween(today, task.dueDate) <= 0 ? { color: C.warn } : null;
}

function TodayScreen() {
  const { view, app, toast } = useAppState();
  const [adding, setAdding] = React.useState(false);
  const today = view && view.today ? view.today : todayStr();
  const summ = view && view.todayTasks ? view.todayTasks : { habits: 0, doneHabits: 0, todos: 0, openTodos: 0, doneToday: 0, expToday: 0 };

  const all = tasks.taskList(app || {});
  const habits = all.filter((t) => t.kind === tasks.HABIT).map((t) => tasks.decorate(app, t, today));
  const todoAll = all.filter((t) => t.kind === tasks.TODO).map((t) => tasks.decorate(app, t, today));
  const openTodos = todoAll
    .filter((t) => !t.done)
    .sort((a, b) => (a.dueDate || '9999') .localeCompare(b.dueDate || '9999') || a.createdAt - b.createdAt);
  const doneTodos = todoAll.filter((t) => t.done).sort((a, b) => b.createdAt - a.createdAt);

  const confirmRemove = (item) => {
    Alert.alert('删除「' + item.title + '」？', '它的打卡/完成记录也会删掉，对应维度的进度会重新结算。', [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => store.removeTask(item.id) },
    ]);
  };

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>今日</Text>
          <Text style={styles.sub}>
            {dateLabel(today)} · 完成 {summ.doneToday} 项 · +{summ.expToday} 进度
          </Text>
        </View>
        <Pressable style={styles.addBtn} onPress={() => setAdding(true)}>
          <Icon name="plus" size={13} color={C.accent} />
          <Text style={styles.addBtnText}>添加</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: S.lg, paddingBottom: 40 }} showsVerticalScrollIndicator={false}>
        <SectionTitle right={summ.habits ? summ.doneHabits + ' / ' + summ.habits : '还没有'} >每日习惯</SectionTitle>
        <View style={styles.box}>
          {habits.length === 0 ? (
            <Text style={styles.empty}>
              还没有每日习惯。添加一条每天都会做的事，比如「读 20 分钟书」「散步 30 分钟」，
              完成一次就给对应维度加进度。
            </Text>
          ) : (
            habits.map((h) => (
              <TaskRow key={h.id} item={h} today={today} onToggle={store.toggleTask} onRemove={confirmRemove} />
            ))
          )}
        </View>

        <SectionTitle right={summ.todos ? summ.openTodos + ' 个未完成' : '还没有'}>待办</SectionTitle>
        <View style={styles.box}>
          {openTodos.length === 0 && doneTodos.length === 0 ? (
            <Text style={styles.empty}>
              没有待办。一次性的事写在这里——设个截止日，完成了就给对应维度加进度。
            </Text>
          ) : null}
          {openTodos.map((t) => (
            <TaskRow key={t.id} item={t} today={today} onToggle={store.toggleTask} onRemove={confirmRemove} />
          ))}
          {doneTodos.length ? (
            <>
              <Text style={styles.doneHead}>已完成 · {doneTodos.length}</Text>
              {doneTodos.map((t) => (
                <TaskRow key={t.id} item={t} today={today} onToggle={store.toggleTask} onRemove={confirmRemove} />
              ))}
            </>
          ) : null}
        </View>

        <Text style={styles.foot}>
          点任务 = 完成 / 取消完成，长按 = 删除。完成一次 → 对应维度进度 +2 / +4 / +6（轻 / 标准 / 深）。
          {'\n'}每个维度每日上限 12、每周 55（体能是手动兜底，每日 6 / 每周 24）；学识与阅读共用同一份额度。
        </Text>
      </ScrollView>

      <AddTaskSheet visible={adding} today={today} onClose={() => setAdding(false)} />

      {toast ? (
        <View style={styles.toast} pointerEvents="none">
          <Text style={styles.toastText}>{toast.msg}</Text>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function TaskRow({ item, today, onToggle, onRemove }) {
  const dim = dimByKey(item.dimension) || { name: item.dimension, color: C.text2 };
  return (
    <Pressable
      style={styles.taskRow}
      onPress={() => onToggle(item.id)}
      onLongPress={() => onRemove(item)}
      delayLongPress={350}
    >
      <View style={[styles.check, item.done && { borderColor: dim.color, backgroundColor: dim.color }]}>
        {item.done ? <Icon name="check" size={11} color="#0B0E14" strokeWidth={2.6} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.taskTitle, item.done && styles.taskTitleDone]} numberOfLines={2}>
          {item.title}
        </Text>
        <View style={styles.metaRow}>
          <View style={[styles.dimDot, { backgroundColor: dim.color }]} />
          <Text style={[styles.metaText, { color: dim.color }]}>{dim.name}</Text>
          <Text style={styles.metaText}>· +{item.exp}</Text>
          {item.kind === tasks.HABIT ? (
            <Text style={styles.metaText}>· 连续 {item.streak} 天</Text>
          ) : (
            <Text style={[styles.metaText, dueTone(item, today)]}>· {dueLabel(item, today)}</Text>
          )}
        </View>
      </View>
    </Pressable>
  );
}

/* ------------------------------------------------------------------ 添加弹层 */

function AddTaskSheet({ visible, today, onClose }) {
  const insets = useSafeAreaInsets();
  const [title, setTitle] = React.useState('');
  const [kind, setKind] = React.useState(tasks.HABIT);
  const [dim, setDim] = React.useState('EFF');
  const [effort, setEffort] = React.useState(tasks.DEFAULT_EFFORT);
  const [duePreset, setDuePreset] = React.useState('none');

  React.useEffect(() => {
    if (visible) {
      setTitle('');
      setKind(tasks.HABIT);
      setDim('EFF');
      setEffort(tasks.DEFAULT_EFFORT);
      setDuePreset('none');
    }
  }, [visible]);

  const exp = tasks.expOfEffort(effort) || 4;
  const dueDate = duePreset === 'none' ? null : addDays(today, Number(duePreset));

  const submit = async () => {
    if (!title.trim()) {
      Alert.alert('给任务起个名字', '比如「每天读 20 分钟书」或「约一次体检」。');
      return;
    }
    const t = await store.addTask({ title, kind, dimension: dim, effort, dueDate });
    if (t) onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={{ flex: 1 }} onPress={onClose} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, S.lg) }]}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>添加任务</Text>

          <TextInput
            style={styles.input}
            placeholder="要养成的习惯 / 要做的事"
            placeholderTextColor="#4A566B"
            value={title}
            onChangeText={setTitle}
            maxLength={60}
          />

          <Text style={styles.label}>类型</Text>
          <View style={styles.chips}>
            {[
              { k: tasks.HABIT, t: '每日习惯' },
              { k: tasks.TODO, t: '待办（一次性）' },
            ].map((o) => (
              <Pressable
                key={o.k}
                style={[styles.chip, kind === o.k && styles.chipOn]}
                onPress={() => setKind(o.k)}
              >
                <Text style={[styles.chipText, kind === o.k && styles.chipTextOn]}>{o.t}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>挂在哪个维度上</Text>
          <View style={styles.chips}>
            {DIMENSIONS.map((d) => (
              <Pressable
                key={d.key}
                style={[styles.chip, dim === d.key && { borderColor: d.color, backgroundColor: 'rgba(255,255,255,0.04)' }]}
                onPress={() => setDim(d.key)}
              >
                <View style={[styles.dimDot, { backgroundColor: d.color, marginRight: 4 }]} />
                <Text style={[styles.chipText, dim === d.key && { color: C.text }]}>{d.name}</Text>
              </Pressable>
            ))}
          </View>

          <Text style={styles.label}>完成一次给多少进度</Text>
          <View style={styles.chips}>
            {tasks.EFFORTS.map((e) => (
              <Pressable
                key={e.key}
                style={[styles.chip, effort === e.key && styles.chipOn]}
                onPress={() => setEffort(e.key)}
              >
                <Text style={[styles.chipText, effort === e.key && styles.chipTextOn]}>
                  {e.label} +{e.exp}
                </Text>
              </Pressable>
            ))}
          </View>
          <Text style={styles.hint}>
            {(tasks.EFFORTS.find((e) => e.key === effort) || {}).note} · 过每日 / 每周上限后不再加
          </Text>

          {kind === tasks.TODO ? (
            <>
              <Text style={styles.label}>截止日</Text>
              <View style={styles.chips}>
                {[
                  { k: 'none', t: '不设' },
                  { k: '0', t: '今天' },
                  { k: '1', t: '明天' },
                  { k: '3', t: '3 天后' },
                  { k: '7', t: '7 天后' },
                ].map((o) => (
                  <Pressable
                    key={o.k}
                    style={[styles.chip, duePreset === o.k && styles.chipOn]}
                    onPress={() => setDuePreset(o.k)}
                  >
                    <Text style={[styles.chipText, duePreset === o.k && styles.chipTextOn]}>{o.t}</Text>
                  </Pressable>
                ))}
              </View>
            </>
          ) : null}

          <Pressable style={[styles.submit, !title.trim() && styles.submitDim]} onPress={submit}>
            <Text style={styles.submitText}>{title.trim() ? '添加 · +' + exp + ' 进度' : '先写个名字'}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: C.bg },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: S.lg, paddingTop: S.sm, paddingBottom: S.xs },
  title: { fontSize: 18, fontWeight: '600', color: C.text },
  sub: { fontSize: 10, color: C.text3, marginTop: 2 },
  addBtn: {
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
  addBtnText: { color: C.accent, fontSize: 11.5 },
  box: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    borderRadius: R.card,
    backgroundColor: C.surface,
    paddingHorizontal: S.md,
  },
  empty: { color: '#4A566B', fontSize: 10, lineHeight: 16, paddingVertical: S.md },
  taskRow: { flexDirection: 'row', alignItems: 'flex-start', paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#1A2230' },
  check: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: C.borderStrong,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  taskTitle: { color: '#CFD8E6', fontSize: 13, lineHeight: 19, marginLeft: 10 },
  taskTitleDone: { color: C.text3, textDecorationLine: 'line-through' },
  metaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', marginLeft: 10, marginTop: 4, gap: 5 },
  dimDot: { width: 6, height: 6, borderRadius: 3 },
  metaText: { color: '#4A566B', fontSize: 9.5 },
  doneHead: { color: C.text3, fontSize: 9.5, marginTop: S.sm, marginBottom: 2 },
  foot: { color: '#3E4A5E', fontSize: 9.5, lineHeight: 16, marginTop: S.lg },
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
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(4,7,12,0.6)' },
  sheet: {
    backgroundColor: C.surface,
    borderTopLeftRadius: R.sheet,
    borderTopRightRadius: R.sheet,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: C.borderStrong,
    paddingHorizontal: S.lg,
    paddingTop: S.sm,
  },
  handle: { alignSelf: 'center', width: 34, height: 3.5, borderRadius: 2, backgroundColor: C.borderStrong, marginBottom: S.md },
  sheetTitle: { color: C.text, fontSize: 14, fontWeight: '600' },
  input: {
    marginTop: S.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.borderStrong,
    borderRadius: 10,
    backgroundColor: C.sunken,
    color: C.text,
    fontSize: 13,
    paddingHorizontal: S.md,
    paddingVertical: 9,
  },
  label: { color: C.text3, fontSize: 10.5, marginTop: S.md, marginBottom: S.sm, letterSpacing: 0.3 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: R.pill,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: C.border,
    backgroundColor: C.sunken,
  },
  chipOn: { borderColor: 'rgba(76,141,255,0.5)', backgroundColor: 'rgba(76,141,255,0.12)' },
  chipText: { color: C.text2, fontSize: 11 },
  chipTextOn: { color: C.text },
  hint: { color: '#4A566B', fontSize: 9.5, marginTop: S.sm, lineHeight: 15 },
  submit: {
    marginTop: S.lg,
    paddingVertical: 12,
    borderRadius: 11,
    alignItems: 'center',
    backgroundColor: C.accent,
  },
  submitDim: { backgroundColor: '#2C4C86' },
  submitText: { color: '#fff', fontSize: 13, fontWeight: '600' },
});

module.exports = TodayScreen;
