import { cloneTask, taskEnd } from './planner';
import { addDays, dateKey, todayKey } from './time';
import type { ChronosState, EffectiveTheme, NativeBridge, ThemeMode } from './types';

export const N = (): NativeBridge | null => (typeof window !== 'undefined' && window.Native ? window.Native : null);

export function getAppVersion(): string {
  const n = N();
  try {
    const nativeVer = n && n.appVersion ? n.appVersion() : '';
    if (nativeVer) return nativeVer;
  } catch {
    // ignore
  }
  if (typeof window !== 'undefined' && window.CHRONOS_APP_VERSION) {
    return String(window.CHRONOS_APP_VERSION);
  }
  return '2.7.18';
}

export function haptic(type: 'light' | 'medium' | 'success' = 'light'): void {
  const n = N();
  if (n && n.haptic) {
    try {
      n.haptic(type);
      return;
    } catch {
      // ignore
    }
  }
  if (typeof navigator !== 'undefined' && navigator.vibrate) {
    try {
      navigator.vibrate(type === 'success' ? 24 : type === 'medium' ? 14 : 8);
    } catch {
      // ignore
    }
  }
}

export function shareText(text: string, title = '时序 · Chronos'): 'native' | 'share' | 'clipboard' | 'unsupported' {
  const n = N();
  if (n && n.share) {
    try {
      n.share(text);
      return 'native';
    } catch {
      // fallback
    }
  }
  if (typeof navigator !== 'undefined' && navigator.share) {
    try {
      const pending = navigator.share({ title, text });
      if (pending && typeof pending.catch === 'function') pending.catch(() => undefined);
      return 'share';
    } catch {
      // fallback
    }
  }
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    navigator.clipboard.writeText(text).catch(() => undefined);
    return 'clipboard';
  }
  return 'unsupported';
}

export function exportJsonFile(name: string, content: string): boolean {
  const n = N();
  if (n && n.exportFile) {
    try {
      n.exportFile(name, content);
      return true;
    } catch {
      return false;
    }
  }
  try {
    const blob = new Blob([content], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}

export function resolveEffectiveTheme(theme: ThemeMode): EffectiveTheme {
  if (theme === 'dark') return 'dark';
  if (theme === 'light') return 'light';
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

export function applyDocumentTheme(theme: ThemeMode): EffectiveTheme {
  const effective = resolveEffectiveTheme(theme);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.dataset.theme = effective;
    root.classList.toggle('dark', effective === 'dark');
    root.style.colorScheme = effective;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', effective === 'dark' ? '#0f0f12' : '#f2f2f4');
    }
  }
  const n = N();
  if (n && n.setTheme) {
    try {
      n.setTheme(effective);
    } catch {
      // ignore
    }
  }
  return effective;
}

let lastSyncJson = '';

export function syncNativeSchedule(state: ChronosState): void {
  const n = N();
  if (!n || !n.schedule) return;
  const days = [];
  const today = new Date();
  for (let i = 0; i < 7; i++) {
    const d = addDays(today, i);
    const k = dateKey(d);
    const rec = state.days[k];
    const tasks = rec ? rec.tasks : state.template.map((t) => cloneTask(t, k));
    days.push({
      date: k,
      tasks: tasks.map((t) => ({
        id: t.id,
        title: t.title,
        subject: t.subject,
        start: Math.round(t.start),
        end: Math.round(taskEnd(t)),
        status: t.status || 'todo',
        reminder: t.reminder !== false && state.remind !== false,
        advance: state.advance,
      })),
    });
  }
  const payload = JSON.stringify({
    days,
    settings: { remind: state.remind, advance: state.advance },
    exam: state.exam ? { date: state.exam.date, label: state.exam.label } : null,
  });
  if (payload === lastSyncJson) return;
  try {
    n.schedule(payload);
    lastSyncJson = payload;
    n.refreshWidget?.();
  } catch {
    // ignore
  }
}

export function usageAccessGranted(): boolean {
  const n = N();
  if (!n || !n.usageAccessGranted) return true;
  try {
    return !!n.usageAccessGranted();
  } catch {
    return false;
  }
}

export function overlayGranted(): boolean {
  const n = N();
  if (!n || !n.overlayGranted) return true;
  try {
    return !!n.overlayGranted();
  } catch {
    return false;
  }
}

export function guardReady(): boolean {
  return usageAccessGranted() && overlayGranted();
}

export interface GuardSessionInfo {
  endAt: number;
  title: string;
  minutes: number;
}

export function activeGuardSession(state: ChronosState): GuardSessionInfo | null {
  const p = state.pomo;
  if (p.running && p.phase === 'focus' && p.endAt && p.endAt > Date.now()) {
    return {
      endAt: p.endAt,
      title: p.taskTitle || '番茄专注',
      minutes: p.preset || 25,
    };
  }
  const rec = state.days[todayKey()];
  const t = rec?.tasks.find((x) => x.status === 'doing' && x.focusStart);
  if (t) {
    const targetEnd = (t.focusStart || Date.now()) + Math.max(15, taskEnd(t) - t.start) * 60000;
    const endAt = Math.max(targetEnd, Date.now() + 5 * 60000);
    return {
      endAt,
      title: t.title || '专注计时',
      minutes: Math.max(15, Math.round(taskEnd(t) - t.start)),
    };
  }
  return null;
}

export function syncFocusGuard(state: ChronosState): void {
  const n = N();
  if (!n || !n.startFocusGuard) return;
  if (!state.pomo.guard || !guardReady()) {
    n.stopFocusGuard?.();
    return;
  }
  const s = activeGuardSession(state);
  if (s) {
    try {
      n.startFocusGuard(JSON.stringify(s));
    } catch {
      // ignore
    }
  } else {
    n.stopFocusGuard?.();
  }
}

export interface NativePermissionStatus {
  isNative: boolean;
  notifyGranted: boolean;
  exactGranted: boolean;
  sdk: number;
  usageGranted: boolean;
  overlayGranted: boolean;
  guardRunning: boolean;
}

export function readNativePermissionStatus(): NativePermissionStatus {
  const n = N();
  if (!n) {
    return {
      isNative: false,
      notifyGranted: true,
      exactGranted: true,
      sdk: 0,
      usageGranted: true,
      overlayGranted: true,
      guardRunning: false,
    };
  }
  let notifyGranted = true;
  let exactGranted = true;
  let sdk = 33;
  try {
    if (n.permissionState) {
      const p = JSON.parse(n.permissionState());
      notifyGranted = !!p.notify;
      exactGranted = !!p.exact;
      sdk = Number(p.sdk || 33);
    }
  } catch {
    // ignore
  }
  let guardRunning = false;
  try {
    guardRunning = !!n.guardRunning?.();
  } catch {
    guardRunning = false;
  }
  return {
    isNative: true,
    notifyGranted,
    exactGranted,
    sdk,
    usageGranted: usageAccessGranted(),
    overlayGranted: overlayGranted(),
    guardRunning,
  };
}
