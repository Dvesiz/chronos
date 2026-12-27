import { dedupeFocusSessions } from './migration';
import { addDays, clamp, dateKey, hm, nowMin, parseKey, todayKey } from './time';
import type { ChronosState, DayRecord, TaskItem, TemplateItem } from './types';

export const CARRY_LOOKBACK = 3;

export function newSessionId(): string {
  return `s-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function taskEnd(t: { end: number }): number {
  return t.end;
}

export function taskDur(t: { start: number; end: number }): number {
  return Math.max(0, taskEnd(t) - t.start);
}

export function taskSeconds(t: TaskItem, now = Date.now()): number {
  const base = t.focusStart
    ? (t.focusAcc || 0) + Math.max(0, (now - t.focusStart) / 1000)
    : t.focusAcc || 0;
  return base + (t.pomoAcc || 0);
}

export function dayActualSeconds(rec: DayRecord | null | undefined, now = Date.now()): number {
  if (!rec) return 0;
  const taskTotal = (rec.tasks || []).reduce((sum, t) => sum + taskSeconds(t, now), 0);
  const partialTotal = (rec.partialFocus || []).reduce((sum, s) => sum + (s.seconds || 0), 0);
  return taskTotal + partialTotal;
}

export function cloneTask(t: TemplateItem | TaskItem, dateK: string): TaskItem {
  return {
    id: `${dateK}:${t.id}`,
    templateId: t.id,
    title: t.title,
    subject: t.subject,
    start: t.start,
    end: t.end,
    note: t.note || '',
    reminder: t.reminder !== false,
    advance: typeof t.advance === 'number' ? t.advance : 5,
    flex: t.flex !== false,
    status: 'todo',
    actual: 0,
    focusAcc: 0,
    focusStart: null,
    pomoAcc: 0,
    pomoCount: 0,
    modified: false,
    parent: null,
    date: dateK,
  };
}

export function dedupeTodayTemplateTasks(rec: DayRecord | null | undefined): { changed: boolean; tasks: TaskItem[] } {
  if (!rec || !Array.isArray(rec.tasks)) return { changed: false, tasks: [] };
  const seen = new Map<string, TaskItem>();
  const removed = new Set<string>();
  const rank = (t: TaskItem) =>
    (t.status === 'done' || t.status === 'skipped' ? 4 : 0) +
    (t.modified ? 2 : 0) +
    ((t.focusAcc || 0) + (t.pomoAcc || 0) > 0 ? 1 : 0);

  const next: TaskItem[] = [];
  rec.tasks.forEach((task) => {
    if (!task.templateId) {
      next.push(task);
      return;
    }
    const previous = seen.get(task.templateId);
    if (!previous) {
      seen.set(task.templateId, task);
      next.push(task);
      return;
    }
    if (rank(task) > rank(previous)) {
      const idx = next.indexOf(previous);
      if (idx >= 0) next[idx] = task;
      seen.set(task.templateId, task);
      removed.add(previous.id);
    } else {
      removed.add(task.id);
    }
  });
  return { changed: removed.size > 0, tasks: next };
}

export function ensureTodayForState(state: ChronosState, k = todayKey()): { state: ChronosState; changed: boolean } {
  const existing = state.days[k];
  if (!existing) {
    return {
      changed: true,
      state: {
        ...state,
        days: {
          ...state.days,
          [k]: {
            tasks: state.template.map((t) => cloneTask(t, k)),
            createdAt: Date.now(),
          },
        },
      },
    };
  }
  const deduped = dedupeTodayTemplateTasks(existing);
  if (deduped.changed) {
    return {
      changed: true,
      state: {
        ...state,
        days: {
          ...state.days,
          [k]: { ...existing, tasks: deduped.tasks },
        },
      },
    };
  }
  return { state, changed: false };
}

export function settleStaleTimersInState(
  state: ChronosState,
  today = todayKey(),
  now = Date.now()
): { state: ChronosState; changed: boolean } {
  let changed = false;
  const nextDays = { ...state.days };
  Object.keys(nextDays).forEach((k) => {
    if (k >= today) return;
    const rec = nextDays[k];
    const dayEnd = parseKey(k).getTime() + 86400000;
    let recChanged = false;
    const nextTasks = (rec.tasks || []).map((t) => {
      if (!t.focusStart) return t;
      const end = Math.min(now, dayEnd);
      recChanged = true;
      changed = true;
      return {
        ...t,
        focusAcc: (t.focusAcc || 0) + Math.max(0, (end - t.focusStart) / 1000),
        focusStart: null,
        resumeDone: false,
      };
    });
    if (recChanged) {
      nextDays[k] = { ...rec, tasks: nextTasks };
    }
  });
  return changed ? { state: { ...state, days: nextDays }, changed: true } : { state, changed: false };
}

export function orderTodayTasks(tasks: TaskItem[] | null | undefined): TaskItem[] {
  return (tasks || []).slice().sort((a, b) => {
    const aDone = a.status === 'done' || a.status === 'skipped';
    const bDone = b.status === 'done' || b.status === 'skipped';
    return Number(aDone) - Number(bDone) || a.start - b.start;
  });
}

export interface CurrentTaskInfo {
  mode: 'doing' | 'active' | 'next' | 'idle';
  task: TaskItem | null;
  inMinutes?: number;
  later?: TaskItem;
}

export function currentInfo(rec: DayRecord | null | undefined, now = nowMin()): CurrentTaskInfo {
  const tasks = rec?.tasks || [];
  const doing = tasks.find((t) => t.status === 'doing' && t.focusStart);
  if (doing) return { mode: 'doing', task: doing };

  const active = tasks
    .filter((t) => now >= t.start && now < taskEnd(t) && t.status !== 'skipped')
    .sort((a, b) => (a.status === 'done' ? 1 : 0) - (b.status === 'done' ? 1 : 0) || a.start - b.start)[0];
  if (active && active.status !== 'done') return { mode: 'active', task: active };
  if (active && (active.focusAcc || active.pomoAcc)) return { mode: 'active', task: active };

  const next = tasks
    .filter((t) => t.status !== 'done' && t.status !== 'skipped' && t.start > now)
    .sort((a, b) => a.start - b.start)[0];
  if (next) return { mode: 'next', task: next, inMinutes: Math.round(next.start - now) };

  const later = tasks.find((t) => t.status === 'todo' && t.start > now);
  return { mode: 'idle', task: null, later };
}

export interface LeftoverEntry {
  date: string;
  task: TaskItem;
}

export function leftoversFromState(state: ChronosState, today = todayKey()): LeftoverEntry[] {
  const out: LeftoverEntry[] = [];
  Object.keys(state.days)
    .sort()
    .reverse()
    .forEach((k) => {
      if (k >= today) return;
      if ((parseKey(today).getTime() - parseKey(k).getTime()) / 86400000 > CARRY_LOOKBACK) return;
      (state.days[k].tasks || []).forEach((t) => {
        if (t.status !== 'todo' && t.status !== 'doing') return;
        if ((t as TaskItem & { movedTo?: string }).movedTo) return;
        out.push({ date: k, task: t });
      });
    });
  return out.slice(0, 12);
}

export function dayLabel(k: string, today = todayKey()): string {
  const diff = Math.round((parseKey(today).getTime() - parseKey(k).getTime()) / 86400000);
  if (diff === 1) return '昨天';
  if (diff === 2) return '前天';
  const [, m, d] = k.split('-').map(Number);
  return `${m}/${d}`;
}

export function allocateSlots(
  items: LeftoverEntry[],
  todayTasks: TaskItem[],
  now = nowMin()
): Array<{ start: number; end: number; shortened: boolean }> {
  const busy = todayTasks
    .filter((t) => t.status !== 'skipped')
    .map((t) => ({ s: t.start, e: taskEnd(t) }))
    .sort((a, b) => a.s - b.s);
  const dayStart = 8 * 60;
  const dayEnd = 23 * 60 + 55;
  let cursor = Math.max(dayStart, Math.ceil(now / 5) * 5);
  const out: Array<{ start: number; end: number; shortened: boolean }> = [];

  items.forEach(({ task }) => {
    const want = Math.max(15, Math.round(taskDur(task)));
    let start = cursor;
    let dur = want;
    let placed = false;
    while (start + dur <= dayEnd) {
      const hit = busy.find((b) => start < b.e && start + dur > b.s);
      if (!hit) {
        placed = true;
        break;
      }
      start = Math.ceil(hit.e / 5) * 5;
    }
    if (!placed) {
      const lastEnd = busy.reduce((a, b) => Math.max(a, b.e), dayStart);
      start = Math.min(Math.max(cursor, lastEnd), dayEnd - 15);
      dur = Math.min(want, dayEnd - start);
    }
    out.push({ start, end: start + dur, shortened: dur < want });
    busy.push({ s: start, e: start + dur });
    busy.sort((a, b) => a.s - b.s);
    cursor = start + dur;
  });

  return out;
}

export function carryToTodayInState(
  state: ChronosState,
  entries: LeftoverEntry[],
  k = todayKey()
): { state: ChronosState; count: number; shortened: number } {
  const rec = state.days[k];
  if (!rec || !entries.length) return { state, count: 0, shortened: 0 };
  const slots = allocateSlots(entries, rec.tasks || []);
  const nextDays = { ...state.days };
  const nextTodayTasks = [...(rec.tasks || [])];
  let shortened = 0;

  entries.forEach(({ date, task }, i) => {
    const slot = slots[i];
    if (slot.shortened) shortened += 1;
    const copy = cloneTask(task, k);
    copy.id = 'c' + Date.now().toString(36) + i + Math.random().toString(36).slice(2, 5);
    copy.start = slot.start;
    copy.end = slot.end;
    copy.note = (task.note || '').trim() || '遗留自 ' + dayLabel(date, k);
    if (slot.shortened) copy.note += '（今天空档不足，已压缩）';
    copy.carriedFrom = date;
    copy.modified = true;
    nextTodayTasks.push(copy);

    const oldRec = nextDays[date];
    if (oldRec) {
      nextDays[date] = {
        ...oldRec,
        tasks: (oldRec.tasks || []).map((item) =>
          item.id === task.id ? ({ ...item, movedTo: k } as TaskItem & { movedTo: string }) : item
        ),
      };
    }
  });

  nextTodayTasks.sort((a, b) => a.start - b.start);
  nextDays[k] = { ...rec, tasks: nextTodayTasks, updatedAt: Date.now() };
  return { state: { ...state, days: nextDays }, count: entries.length, shortened };
}

export function dropLeftoversInState(state: ChronosState, entries: LeftoverEntry[]): ChronosState {
  const nextDays = { ...state.days };
  entries.forEach(({ date, task }) => {
    const rec = nextDays[date];
    if (!rec) return;
    nextDays[date] = {
      ...rec,
      tasks: (rec.tasks || []).map((item) =>
        item.id === task.id ? ({ ...item, movedTo: 'dropped' } as TaskItem & { movedTo: string }) : item
      ),
    };
  });
  return { ...state, days: nextDays };
}

export function planTargetKey(offset: number): string {
  return dateKey(addDays(new Date(), Number(offset) || 0));
}

export function planForDateInState(state: ChronosState, k: string): { state: ChronosState; rec: DayRecord; created: boolean } {
  const rec = state.days[k];
  if (rec && Array.isArray(rec.tasks)) return { state, rec, created: false };
  const tasks = state.template.map((t) => cloneTask(t, k));
  const nextRec: DayRecord = { tasks, createdAt: Date.now() };
  return {
    created: true,
    rec: nextRec,
    state: {
      ...state,
      days: { ...state.days, [k]: nextRec },
    },
  };
}

export function discardNewPlanTaskInState(state: ChronosState, dateK: string, taskId: string): ChronosState {
  const rec = state.days[dateK];
  if (!rec) return state;
  return {
    ...state,
    days: {
      ...state.days,
      [dateK]: {
        ...rec,
        tasks: (rec.tasks || []).filter((t) => t.id !== taskId),
      },
    },
  };
}

export function applyDemoSeed(state: ChronosState): ChronosState {
  const names = [
    { title: '晨间规划', subject: '工作', start: 480, end: 540, note: '梳理今日待办 · 轻量热身' },
    { title: '深度工作 1', subject: '工作', start: 540, end: 720, note: '最重要的事 · 关闭通知' },
    { title: '读书时间', subject: '阅读', start: 840, end: 1020, note: '精读 + 笔记' },
    { title: '轻量复盘', subject: '学习', start: 1140, end: 1200, note: '整理笔记 · 查漏补缺' },
    { title: '运动', subject: '运动', start: 1200, end: 1260, note: '跑步 / 力量训练' },
    { title: '自由时段', subject: '其他', start: 1260, end: 1320, note: '灵活安排 · 放松大脑' },
  ];
  const ratios = [0.94, 0.88, 0.72, 0.98, 0.62, 0.8, 0.55];
  const nextDays = { ...state.days };
  const nextSessions = { ...state.pomo.sessions };
  let addedRounds = 0;

  for (let i = 6; i >= 1; i--) {
    const k = dateKey(addDays(new Date(), -i));
    if (nextDays[k]) continue;
    const r = ratios[6 - i];
    const tasks = names.map((n, idx) => {
      const t = cloneTask({ ...n, id: 't' + (idx + 1), reminder: true, advance: 5, flex: true }, k);
      const fill = clamp(r + (idx % 2 ? 0.06 : -0.05), 0.35, 1);
      if (fill > 0.6) {
        t.status = 'done';
        t.focusAcc = taskDur(t) * 60 * fill;
        t.actual = t.focusAcc;
      } else if (idx === 5 && r < 0.7) {
        t.status = 'skipped';
        t.focusAcc = 0;
      } else {
        t.status = 'done';
        t.focusAcc = taskDur(t) * 60 * Math.max(fill, 0.5);
        t.actual = t.focusAcc;
      }
      return t;
    });
    nextDays[k] = { tasks, createdAt: Date.now() };

    const pm = [...(nextSessions[k] || [])];
    const cnt = Math.max(1, Math.round(r * 5));
    for (let j = 0; j < cnt; j++) {
      const src = names[j % names.length];
      const at = parseKey(k);
      at.setHours(9 + j, 0, 0, 0);
      pm.push({
        sessionId: newSessionId(),
        start: at.getTime(),
        end: at.getTime() + 25 * 60000,
        minutes: 25,
        taskId: 't' + ((j % names.length) + 1),
        title: src.title,
      });
    }
    nextSessions[k] = dedupeFocusSessions(pm);
    addedRounds += cnt;
  }

  return {
    ...state,
    days: nextDays,
    demo: true,
    pomo: {
      ...state.pomo,
      sessions: nextSessions,
      round: (state.pomo.round || 0) + addedRounds,
    },
  };
}

export function formatTimeRange(t: { start: number; end: number }): string {
  return `${hm(t.start)} — ${hm(taskEnd(t))}`;
}
