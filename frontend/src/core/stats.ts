import { dedupeFocusSessions } from './migration';
import { dayActualSeconds, taskDur, taskSeconds } from './planner';
import { addDays, dateKey, hText, parseKey, todayKey } from './time';
import type { ChronosState, DayRecord, DaySummary, FocusSession } from './types';

export const DETAIL_DAYS = 120;

export const MILESTONES = [
  { id: 'h10', label: '累计 10 小时', type: 'hours' as const, n: 10 },
  { id: 'h50', label: '累计 50 小时', type: 'hours' as const, n: 50 },
  { id: 'h100', label: '累计 100 小时', type: 'hours' as const, n: 100 },
  { id: 'h300', label: '累计 300 小时', type: 'hours' as const, n: 300 },
  { id: 's7', label: '连续 7 天', type: 'streak' as const, n: 7 },
  { id: 's30', label: '连续 30 天', type: 'streak' as const, n: 30 },
  { id: 'p50', label: '50 个番茄', type: 'pomo' as const, n: 50 },
  { id: 'p200', label: '200 个番茄', type: 'pomo' as const, n: 200 },
];

export function daySummary(rec: DayRecord | null | undefined, summaryFallback?: DaySummary): {
  planned: number;
  actual: number;
  done: number;
  total: number;
  skipped: number;
} {
  if (!rec || !rec.tasks) {
    if (summaryFallback) {
      return {
        planned: summaryFallback.planned || 0,
        actual: summaryFallback.actual || 0,
        done: summaryFallback.done || 0,
        total: summaryFallback.total || 0,
        skipped: summaryFallback.skipped || 0,
      };
    }
    return { planned: 0, actual: 0, done: 0, total: 0, skipped: 0 };
  }
  const total = rec.tasks.length;
  const done = rec.tasks.filter((t) => t.status === 'done').length;
  const skipped = rec.tasks.filter((t) => t.status === 'skipped').length;
  const planned = rec.tasks.reduce((a, t) => a + taskDur(t) * 60, 0);
  const actual = dayActualSeconds(rec);
  return { planned, actual, done, total, skipped };
}

export function compactDaysInState(state: ChronosState): ChronosState {
  const keys = Object.keys(state.days).sort();
  if (keys.length <= DETAIL_DAYS) {
    return state;
  }
  const nextDays = { ...state.days };
  const nextSummary = { ...(state.summary || {}) };
  const drop = keys.slice(0, keys.length - DETAIL_DAYS);

  drop.forEach((k) => {
    const rec = nextDays[k];
    if (rec) {
      const s = daySummary(rec);
      const prev = nextSummary[k];
      if (!prev || !(prev.at !== undefined && prev.at >= (rec.updatedAt || 0))) {
        nextSummary[k] = {
          actual: s.actual,
          planned: s.planned,
          done: s.done,
          total: s.total,
          skipped: s.skipped || 0,
          checked: !!state.celebrated[k],
          at: rec.updatedAt || 0,
        };
      }
    }
    delete nextDays[k];
  });

  const remainingKeys = Object.keys(nextDays).sort();
  const cutoff = remainingKeys.length ? remainingKeys[0] : dateKey(addDays(new Date(), -DETAIL_DAYS));
  const nextSessions = { ...(state.pomo?.sessions || {}) };
  Object.keys(nextSessions).forEach((k) => {
    if (k < cutoff) delete nextSessions[k];
  });
  const nextReviews = { ...(state.reviews || {}) };
  Object.keys(nextReviews).forEach((k) => {
    if (k < cutoff) delete nextReviews[k];
  });
  const nextCelebrated = { ...(state.celebrated || {}) };
  Object.keys(nextCelebrated).forEach((k) => {
    if (k < cutoff) delete nextCelebrated[k];
  });
  const nextPending = { ...(state.pendingCelebration || {}) };
  Object.keys(nextPending).forEach((k) => {
    if (k < cutoff) delete nextPending[k];
  });

  return {
    ...state,
    days: nextDays,
    summary: nextSummary,
    reviews: nextReviews,
    celebrated: nextCelebrated,
    pendingCelebration: nextPending,
    pomo: {
      ...state.pomo,
      sessions: nextSessions,
    },
  };
}

export function lastDays(n: number, refDate = new Date()): string[] {
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i--) out.push(dateKey(addDays(refDate, -i)));
  return out;
}

export function isCheckedIn(state: ChronosState, k: string): boolean {
  if (state.celebrated[k]) return true;
  if (!state.days[k] && state.summary?.[k]) return !!state.summary[k].checked;
  const rec = state.days[k];
  if (!rec || !rec.tasks || !rec.tasks.length) return false;
  const done = rec.tasks.filter((t) => t.status === 'done').length;
  const skipped = rec.tasks.filter((t) => t.status === 'skipped').length;
  return done > 0 && done + skipped === rec.tasks.length;
}

export function celebratedCount(state: ChronosState, days: string[]): number {
  return (days || []).filter((k) => isCheckedIn(state, k)).length;
}

export function shouldCelebrate(state: ChronosState, k = todayKey()): boolean {
  const rec = state.days[k];
  if (!rec || state.celebrated[k]) return false;
  const tasks = rec.tasks || [];
  if (!tasks.length) return false;
  const done = tasks.filter((t) => t.status === 'done').length;
  const skipped = tasks.filter((t) => t.status === 'skipped').length;
  return done > 0 && done + skipped === tasks.length;
}

export function aggregateFocusHeatmap(sessionsByDay: Record<string, FocusSession[]>): number[][] {
  const grid = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
  Object.entries(sessionsByDay || {}).forEach(([date, sessions]) => {
    const d = parseKey(date);
    const dow = (d.getDay() + 6) % 7;
    dedupeFocusSessions(sessions || []).forEach((session) => {
      const start = new Date(session.start || 0);
      const hour = start.getHours();
      if (hour >= 0 && hour < 24) {
        grid[dow][hour] += Number(session.seconds || (session.minutes || 0) * 60) || 0;
      }
    });
  });
  return grid;
}

export function categoryTotals(state: ChronosState, keys: string[]): Array<{ s: string; sec: number }> {
  const map: Record<string, number> = {};
  keys.forEach((k) => {
    const rec = state.days[k];
    (rec ? rec.tasks : []).forEach((t) => {
      const sec = taskSeconds(t);
      if (sec <= 0) return;
      const s = t.subject || '其他';
      map[s] = (map[s] || 0) + sec;
    });
  });
  return Object.keys(map)
    .map((s) => ({ s, sec: map[s] }))
    .sort((a, b) => b.sec - a.sec);
}

export function pomoRecords(state: ChronosState, keys: string[]): Array<FocusSession & { date: string }> {
  const out: Array<FocusSession & { date: string }> = [];
  keys.forEach((k) => {
    dedupeFocusSessions(state.pomo.sessions[k] || []).forEach((s) => out.push({ ...s, date: k }));
  });
  return out.sort((a, b) => b.start - a.start);
}

export function calcStreak(state: ChronosState): number {
  let count = 0;
  const today = new Date();
  for (let i = 0; i < DETAIL_DAYS; i++) {
    const k = dateKey(addDays(today, -i));
    const s = daySummary(state.days[k], state.summary?.[k]);
    if (s.done > 0) count++;
    else if (i === 0) continue;
    else break;
  }
  return count;
}

export function recSpanAvg(state: ChronosState): string {
  let m = 0;
  let a = 0;
  let e = 0;
  Object.values(state.days).forEach((rec) => {
    (rec.tasks || []).forEach((t) => {
      const sec = taskSeconds(t);
      if (sec <= 0) return;
      if (t.start < 720) m += sec;
      else if (t.start < 1020) a += sec;
      else e += sec;
    });
  });
  if (!m && !a && !e) return '——';
  if (m >= a && m >= e) return '上午';
  if (a >= e) return '下午';
  return '晚上';
}

export function metricValue(state: ChronosState, type: 'hours' | 'streak' | 'pomo'): number {
  if (type === 'hours') {
    const detailSec = Object.keys(state.days).reduce((a, k) => a + daySummary(state.days[k]).actual, 0);
    const summarySec = Object.keys(state.summary || {}).reduce((a, k) => a + (state.summary[k]?.actual || 0), 0);
    return (detailSec + summarySec) / 3600;
  }
  if (type === 'streak') return calcStreak(state);
  return Object.keys(state.pomo.sessions).reduce(
    (a, k) => a + dedupeFocusSessions(state.pomo.sessions[k] || []).length,
    0
  );
}

export function milestoneList(state: ChronosState) {
  return MILESTONES.map((m) => {
    const v = metricValue(state, m.type);
    return {
      ...m,
      value: v,
      reached: v >= m.n,
      progress: Math.min(100, Math.round((v / m.n) * 100)),
    };
  });
}

export function checkMilestonesInState(state: ChronosState, now = Date.now()): {
  state: ChronosState;
  unlocked: string[];
} {
  const unlocked: string[] = [];
  const nextMilestones = { ...(state.milestones || {}) };
  MILESTONES.forEach((m) => {
    if (nextMilestones[m.id]) return;
    if (metricValue(state, m.type) >= m.n) {
      nextMilestones[m.id] = now;
      unlocked.push(m.label);
    }
  });
  if (!unlocked.length) return { state, unlocked };
  return { state: { ...state, milestones: nextMilestones }, unlocked };
}

export function examDaysRemaining(state: ChronosState): number | null {
  if (!state.exam || !state.exam.date) return null;
  const target = parseKey(state.exam.date);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - today.getTime()) / 86400000);
}

export function monthDayLabel(k: string): string {
  const [, m, d] = k.split('-').map(Number);
  return `${m}月${d}日`;
}

export function weekDayLabel(k: string): string {
  const dow = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return dow[parseKey(k).getDay()];
}

export function weeklyText(state: ChronosState): string {
  const keys = lastDays(7);
  const sums = keys.map((k) => daySummary(state.days[k], state.summary?.[k]));
  const total = sums.reduce((a, s) => a + s.actual, 0);
  const done = sums.reduce((a, s) => a + s.done, 0);
  const totalCount = sums.reduce((a, s) => a + s.total, 0);
  const rate = totalCount ? Math.round((done / totalCount) * 100) : 0;
  const active = keys.filter((k) => state.days[k]).length || 1;
  const pomo = keys.reduce((a, k) => a + dedupeFocusSessions(state.pomo.sessions[k] || []).length, 0);
  const cats = categoryTotals(state, keys);
  let bestIdx = 0;
  sums.forEach((s, i) => {
    if (s.actual > sums[bestIdx].actual) bestIdx = i;
  });
  const best =
    sums[bestIdx] && sums[bestIdx].actual > 0
      ? `${monthDayLabel(keys[bestIdx])} ${weekDayLabel(keys[bestIdx])} · ${hText(sums[bestIdx].actual)}`
      : '——';
  const reviews = keys
    .filter((k) => state.reviews[k] && (typeof state.reviews[k] === 'string' ? state.reviews[k] : (state.reviews[k] as unknown as { text?: string }).text))
    .map((k) => {
      const rv = state.reviews[k] as unknown as string | { text?: string };
      const txt = typeof rv === 'string' ? rv : rv.text || '';
      return `${monthDayLabel(k)}  ${txt}`;
    });

  return [
    '时序 · 本周复盘',
    `${monthDayLabel(keys[0])} — ${monthDayLabel(keys[6])}`,
    '',
    `投入 ${hText(total)} · 日均 ${hText(total / active)}`,
    `完成率 ${rate}%（${done}/${totalCount} 个时段）`,
    `番茄 ${pomo} 个 · 连续坚持 ${calcStreak(state)} 天`,
    `最多投入 ${cats[0] ? cats[0].s + ' · ' + hText(cats[0].sec) : '——'}`,
    `最高一天 ${best}`,
    '',
    reviews.length ? '每日复盘：' : '这一周还没写复盘。',
    ...reviews,
  ].join('\n');
}
