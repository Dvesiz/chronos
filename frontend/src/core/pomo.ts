import { dedupeFocusSessions } from './migration';
import { currentInfo, newSessionId } from './planner';
import { lastDays } from './stats';
import { dateKey, todayKey } from './time';
import type { ChronosState, FocusSession, PomoMode, PomoState, TaskItem } from './types';

export const POMO_FOCUS: Record<number, number> = { 25: 1500, 50: 3000, 15: 900 };
export const POMO_BREAK: Record<number, number> = { 25: 300, 50: 600, 15: 180 };
export const POMO_MODE_DOWN: PomoMode = 'down';
export const POMO_MODE_UP: PomoMode = 'up';

export function pomoMode(p: PomoState): PomoMode {
  return p.mode === POMO_MODE_UP ? POMO_MODE_UP : POMO_MODE_DOWN;
}

export function pomoIsCountUp(p: PomoState): boolean {
  return pomoMode(p) === POMO_MODE_UP;
}

export function pomoTotal(p: PomoState): number {
  if (pomoIsCountUp(p)) return 0;
  const map = p.phase === 'break' ? POMO_BREAK : POMO_FOCUS;
  return map[p.preset] || (p.phase === 'break' ? 300 : 1500);
}

export function pomoRemain(p: PomoState, now = Date.now()): number {
  if (pomoIsCountUp(p)) return Math.max(0, p.remain || 0);
  if (p.running && p.endAt) return Math.max(0, (p.endAt - now) / 1000);
  return Math.max(0, p.remain);
}

export function pomoElapsed(p: PomoState, now = Date.now()): number {
  if (pomoIsCountUp(p)) {
    const base = Math.max(0, p.remain || 0);
    if (p.running && p.startAt) return base + Math.max(0, (now - p.startAt) / 1000);
    return base;
  }
  const total = pomoTotal(p);
  return Math.max(0, total - pomoRemain(p, now));
}

export function pomoStartKey(p: PomoState): string {
  if (p.sessionStartAt) return dateKey(new Date(p.sessionStartAt));
  return p.startAt ? dateKey(new Date(p.startAt)) : todayKey();
}

export function pomoTodayList(state: ChronosState): FocusSession[] {
  const key = todayKey();
  return dedupeFocusSessions(state.pomo.sessions[key] || []);
}

export function pomoTodayMinutes(state: ChronosState): number {
  return pomoTodayList(state).reduce((a, s) => a + (s.minutes || 0), 0);
}

export function pomoWeekCount(state: ChronosState): number {
  return lastDays(7).reduce(
    (a, k) => a + dedupeFocusSessions(state.pomo.sessions[k] || []).length,
    0
  );
}

export function pomoLinkedTask(state: ChronosState): TaskItem | null {
  const rec = state.days[todayKey()];
  if (!rec) return null;
  const p = state.pomo;
  const inSession = p.running || (!pomoIsCountUp(p) && p.remain < pomoTotal(p) - 0.5) || (pomoIsCountUp(p) && (p.remain || 0) > 0.5);
  if (inSession && p.taskId) {
    const t = rec.tasks.find((x) => x.id === p.taskId);
    if (t && t.status !== 'done' && t.status !== 'skipped') return t;
  }
  const info = currentInfo(rec);
  return info && (info.mode === 'active' || info.mode === 'doing') ? info.task : null;
}

export function shouldClearPomoBinding(state: ChronosState, dateK: string, taskId: string): boolean {
  return !!state.pomo.taskId && state.pomo.taskId === taskId && pomoStartKey(state.pomo) === dateK;
}

export function pomoFinish(
  state: ChronosState,
  now = Date.now()
): { state: ChronosState; wasBreak: boolean; minutes: number } {
  const p = state.pomo;
  const wasBreak = p.phase === 'break';
  const minutes = Math.round(pomoTotal(p) / 60);
  const endedAt = p.endAt || now;

  let nextDays = state.days;
  const nextSessions = { ...p.sessions };
  let nextRound = p.round || 0;

  if (!wasBreak) {
    const key = pomoStartKey(p);
    const list = [...(nextSessions[key] || [])];
    list.push({
      sessionId: newSessionId(),
      start: p.startAt || endedAt - minutes * 60000,
      end: endedAt,
      minutes,
      taskId: p.taskId || null,
      title: p.taskTitle || '自由专注',
    });
    nextSessions[key] = dedupeFocusSessions(list);
    nextRound += 1;

    if (p.taskId && nextDays[key]) {
      const rec = nextDays[key];
      nextDays = {
        ...nextDays,
        [key]: {
          ...rec,
          tasks: rec.tasks.map((t) =>
            t.id === p.taskId
              ? {
                  ...t,
                  pomoAcc: (t.pomoAcc || 0) + minutes * 60,
                  pomoCount: (t.pomoCount || 0) + 1,
                }
              : t
          ),
        },
      };
    }
  }

  const nextPhase = wasBreak ? 'focus' : 'break';
  const nextPomoBase: PomoState = {
    ...p,
    phase: nextPhase,
    sessions: nextSessions,
    round: nextRound,
    startAt: null,
    sessionStartAt: null,
    taskId: null,
    taskTitle: '',
  };
  const nextRemain = pomoTotal(nextPomoBase);
  const nextPomo: PomoState = p.auto
    ? {
        ...nextPomoBase,
        remain: nextRemain,
        running: true,
        endAt: now + nextRemain * 1000,
        startAt: now,
      }
    : {
        ...nextPomoBase,
        remain: nextRemain,
        running: false,
        endAt: null,
      };

  return {
    state: {
      ...state,
      days: nextDays,
      pomo: nextPomo,
    },
    wasBreak,
    minutes,
  };
}

/**
 * 检查番茄钟是否已过期（修复原版 app.js 中错误调用未定义的 finishPomo() 的 Bug，统一调用 pomoFinish）。
 */
export function checkPomoExpiry(
  state: ChronosState,
  now = Date.now()
): { expired: boolean; state: ChronosState; wasBreak?: boolean; minutes?: number } {
  const p = state.pomo;
  if (!p.running || pomoIsCountUp(p) || !p.endAt) {
    return { expired: false, state };
  }
  if (p.endAt <= now) {
    const res = pomoFinish(state, now);
    return { expired: true, ...res };
  }
  return { expired: false, state };
}

export function pomoStart(
  state: ChronosState,
  now = Date.now()
): { state: ChronosState; expiredResult?: { wasBreak: boolean; minutes: number }; pausedTaskToast?: boolean } {
  const expiry = checkPomoExpiry(state, now);
  if (expiry.expired) {
    return {
      state: expiry.state,
      expiredResult: { wasBreak: !!expiry.wasBreak, minutes: expiry.minutes || 0 },
    };
  }

  const p = { ...state.pomo };
  const total = pomoTotal(p);
  p.running = true;
  if (pomoIsCountUp(p)) {
    p.remain = Math.max(0, p.remain || 0);
    p.startAt = now;
    p.endAt = null;
    p.sessionStartAt = p.sessionStartAt || now - p.remain * 1000;
  } else {
    if (p.remain <= 0.5 || p.remain > total) p.remain = total;
    p.endAt = now + p.remain * 1000;
    p.startAt = now - (total - p.remain) * 1000;
    p.sessionStartAt = p.sessionStartAt || p.startAt;
  }

  let nextDays = state.days;
  let pausedTaskToast = false;
  if (p.phase === 'focus') {
    const t = pomoLinkedTask(state);
    if (t && t.focusStart) {
      const k = todayKey();
      const rec = nextDays[k];
      if (rec) {
        nextDays = {
          ...nextDays,
          [k]: {
            ...rec,
            tasks: rec.tasks.map((item) =>
              item.id === t.id
                ? {
                    ...item,
                    focusAcc: (item.focusAcc || 0) + Math.max(0, (now - item.focusStart!) / 1000),
                    focusStart: null,
                    status: item.resumeDone ? 'done' : 'todo',
                    resumeDone: false,
                  }
                : item
            ),
          },
        };
        pausedTaskToast = true;
      }
    }
    p.taskId = t ? t.id : null;
    p.taskTitle = t ? t.title : '';
  }

  return {
    state: { ...state, days: nextDays, pomo: p },
    pausedTaskToast,
  };
}

export function pomoPause(state: ChronosState, now = Date.now()): ChronosState {
  const p = { ...state.pomo };
  if (pomoIsCountUp(p)) {
    p.remain = pomoElapsed(p, now);
    p.startAt = null;
  } else {
    p.remain = pomoRemain(p, now);
    p.endAt = null;
    p.startAt = null;
  }
  p.running = false;
  return { ...state, pomo: p };
}

export function finishPomoEarly(
  state: ChronosState,
  now = Date.now()
): { state: ChronosState; elapsed: number } {
  const p = state.pomo;
  const wasBreak = p.phase === 'break';
  const elapsed = pomoIsCountUp(p)
    ? Math.max(0, pomoElapsed(p, now))
    : Math.max(0, Math.min(pomoTotal(p), pomoTotal(p) - pomoRemain(p, now)));

  let nextDays = state.days;
  if (!wasBreak && elapsed > 0) {
    const startK = pomoStartKey(p);
    const rec = nextDays[startK];
    if (rec) {
      const target = p.taskId ? rec.tasks.find((x) => x.id === p.taskId) : null;
      if (target) {
        nextDays = {
          ...nextDays,
          [startK]: {
            ...rec,
            tasks: rec.tasks.map((t) =>
              t.id === target.id
                ? {
                    ...t,
                    pomoAcc: (t.pomoAcc || 0) + elapsed,
                    actual: (t.focusAcc || 0) + ((t.pomoAcc || 0) + elapsed),
                    modified: true,
                  }
                : t
            ),
          },
        };
      } else {
        const partialFocus = [...(rec.partialFocus || [])];
        partialFocus.push({
          sessionId: newSessionId(),
          start: p.sessionStartAt || p.startAt || now - elapsed * 1000,
          end: now,
          seconds: elapsed,
          title: p.taskTitle || '自由专注',
        });
        nextDays = {
          ...nextDays,
          [startK]: { ...rec, partialFocus },
        };
      }
    }
  }

  const nextPomo: PomoState = {
    ...p,
    running: false,
    endAt: null,
    startAt: null,
    sessionStartAt: null,
    phase: 'focus',
    remain: pomoIsCountUp(p) ? 0 : POMO_FOCUS[p.preset] || 1500,
    taskId: null,
    taskTitle: '',
  };

  return {
    state: { ...state, days: nextDays, pomo: nextPomo },
    elapsed,
  };
}

let pomoAudio: AudioContext | null = null;
export function pomoChime(soundEnabled: boolean): void {
  if (!soundEnabled) return;
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    try {
      navigator.vibrate([30, 60, 30]);
    } catch {
      // ignore
    }
  }
  if (typeof window === 'undefined') return;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    pomoAudio = pomoAudio || new Ctx();
    const now = pomoAudio.currentTime;
    [880, 1174].forEach((f, i) => {
      if (!pomoAudio) return;
      const o = pomoAudio.createOscillator();
      const g = pomoAudio.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0, now + i * 0.18);
      g.gain.linearRampToValueAtTime(0.12, now + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.18 + 0.42);
      o.connect(g);
      g.connect(pomoAudio.destination);
      o.start(now + i * 0.18);
      o.stop(now + i * 0.18 + 0.46);
    });
  } catch {
    // ignore audio block
  }
}
