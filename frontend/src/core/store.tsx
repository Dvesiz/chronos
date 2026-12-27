import { toast as sdkToast } from '@ui-sdk/react/toast';
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { sweepPage } from '@/components/liquid-glass/glass-sweep';
import { normalizeState, validateMigrationPath } from './migration';
import {
  applyDocumentTheme,
  getAppVersion,
  guardReady,
  haptic,
  N,
  readNativePermissionStatus,
  syncFocusGuard,
  syncNativeSchedule,
  type NativePermissionStatus,
} from './native';
import {
  applyDemoSeed,
  carryToTodayInState,
  cloneTask,
  discardNewPlanTaskInState,
  dropLeftoversInState,
  ensureTodayForState,
  leftoversFromState,
  planForDateInState,
  settleStaleTimersInState,
  taskDur,
  taskSeconds,
  type LeftoverEntry,
} from './planner';
import {
  checkPomoExpiry,
  finishPomoEarly,
  pomoChime,
  pomoFinish,
  pomoIsCountUp,
  pomoPause,
  pomoRemain,
  pomoStart,
  pomoTotal,
  POMO_FOCUS,
  shouldClearPomoBinding,
} from './pomo';
import {
  checkMilestonesInState,
  compactDaysInState,
  shouldCelebrate,
} from './stats';
import {
  clearStateIndexedDb,
  loadStateAsync,
  loadStateSync,
  persistStateNow,
  readCloudBackups,
  saveBackupSnapshot,
  STORE,
  validateImportPayload,
  withExclusiveStateSaveLock,
} from './storage';
import { hm, todayKey } from './time';
import type {
  ChronosState,
  ChronosUser,
  EffectiveTheme,
  PomoMode,
  StateBackupEntry,
  SyncStatusInfo,
  TaskItem,
  TemplateItem,
  ThemeMode,
} from './types';

export type ActiveModal =
  | { type: 'none' }
  | { type: 'taskDetail'; taskId: string; dateK: string }
  | { type: 'taskEditor'; mode: 'task' | 'template'; dateK: string; itemId: string | null; isNewTask?: boolean; returnTo?: 'close' | 'plan' | 'template' | 'taskDetail' }
  | { type: 'planChooser' }
  | { type: 'plan'; dateK: string }
  | { type: 'template' }
  | { type: 'leftover' }
  | { type: 'review' }
  | { type: 'weekly' }
  | { type: 'goal' }
  | { type: 'exam' }
  | { type: 'statsDetail'; kind: string }
  | { type: 'dayDetail'; dateK: string }
  | { type: 'auth' }
  | { type: 'profile' }
  | { type: 'feedback' }
  | { type: 'backups' }
  | { type: 'webWelcome' };

interface ChronosContextValue {
  state: ChronosState;
  effectiveTheme: EffectiveTheme;
  tabIndex: number;
  setTabIndex: (tab: number) => void;
  statsRange: 7 | 30;
  setStatsRange: (r: 7 | 30) => void;
  immerseOpen: boolean;
  setImmerseOpen: (open: boolean) => void;
  pomoExitOpen: boolean;
  setPomoExitOpen: (open: boolean) => void;
  celebrateOpen: boolean;
  openCelebrateNow: () => void;
  closeCelebrate: () => void;
  taskCompleteTask: TaskItem | null;
  closeTaskComplete: () => void;
  modal: ActiveModal;
  setModal: (m: ActiveModal) => void;
  closeModal: () => void;
  permissions: NativePermissionStatus;
  refreshPermissions: () => void;
  syncStatus: SyncStatusInfo | null;
  backups: StateBackupEntry[];
  refreshBackups: () => void;
  appVersion: string;
  showToast: (title: string, description?: string) => void;

  // Actions
  setTheme: (theme: ThemeMode, withSweep?: boolean) => void;
  setMotion: (on: boolean) => void;
  setRemind: (on: boolean) => void;
  setAdvance: (mins: number) => void;
  setPomoAuto: (on: boolean) => void;
  setPomoSound: (on: boolean) => void;
  setPomoPreset: (preset: number) => void;
  setPomoMode: (mode: PomoMode) => void;
  setGuardEnabled: (on: boolean) => void;
  startPomodoro: () => void;
  pausePomodoro: () => void;
  resetPomodoro: () => void;
  skipPomodoro: () => void;
  finishPomodoroEarly: () => number;

  startTask: (t: TaskItem, dateK?: string) => void;
  pauseTask: (t: TaskItem, dateK?: string) => void;
  completeTask: (t: TaskItem, dateK?: string) => void;
  undoTask: (t: TaskItem, dateK?: string) => void;
  delayTask: (t: TaskItem, minutes?: number, silent?: boolean, dateK?: string) => void;
  shortenTask: (t: TaskItem, minutes?: number, dateK?: string) => void;
  skipTask: (t: TaskItem, dateK?: string) => void;
  splitTask: (t: TaskItem, dateK?: string) => void;
  deleteTask: (taskId: string, dateK: string) => void;
  saveTaskItem: (dateK: string, item: TaskItem, isNew?: boolean) => void;
  discardNewTask: (dateK: string, taskId: string) => void;
  writeTaskToTemplate: (t: TaskItem) => void;

  ensurePlanForDate: (dateK: string) => void;
  resetPlanFromTemplate: (dateK: string) => void;
  saveTemplateItem: (item: TemplateItem) => void;
  deleteTemplateItem: (id: string) => void;
  restoreDefaultTemplate: () => void;

  carryLeftovers: (entries: LeftoverEntry[]) => void;
  dropAllLeftovers: (entries: LeftoverEntry[]) => void;
  saveReview: (dateK: string, text: string) => void;
  saveGoalWeekly: (hours: number) => void;
  saveExamGoal: (label: string, date: string) => void;
  clearExamGoal: () => void;

  importJsonState: (raw: unknown) => void;
  restoreBackupAt: (index: number) => void;
  seedDemoData: () => void;
  clearAllData: () => void;
  loadWebDemoData: () => void;

  setCloudUser: (u: ChronosUser | null) => void;
  syncNow: () => Promise<void>;
}

const ChronosContext = createContext<ChronosContextValue | null>(null);

export function useChronos(): ChronosContextValue {
  const ctx = useContext(ChronosContext);
  if (!ctx) throw new Error('useChronos must be used within ChronosProvider');
  return ctx;
}

export function showAppToast(title: string, description?: string): void {
  try {
    sdkToast(title, { description });
  } catch {
    // ignore outside browser
  }
}

export const ChronosProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<ChronosState>(() => {
    const initial = loadStateSync();
    const settled = settleStaleTimersInState(initial);
    return ensureTodayForState(settled.state).state;
  });
  const stateRef = useRef(state);
  stateRef.current = state;

  const [effectiveTheme, setEffectiveTheme] = useState<EffectiveTheme>(() => applyDocumentTheme(state.theme));
  const [tabIndex, setTabIndex] = useState(0);
  const [statsRange, setStatsRange] = useState<7 | 30>(7);
  const [immerseOpen, setImmerseOpen] = useState(false);
  const immerseOpenRef = useRef(immerseOpen);
  immerseOpenRef.current = immerseOpen;
  const [pomoExitOpen, setPomoExitOpen] = useState(false);
  const [celebrateOpen, setCelebrateOpen] = useState(false);
  const [taskCompleteTask, setTaskCompleteTask] = useState<TaskItem | null>(null);
  const [modal, setModal] = useState<ActiveModal>({ type: 'none' });
  const [permissions, setPermissions] = useState<NativePermissionStatus>(() => readNativePermissionStatus());
  const [syncStatus, setSyncStatus] = useState<SyncStatusInfo | null>(() =>
    typeof window !== 'undefined' && window.ChronosCloud?.getSyncStatus ? window.ChronosCloud.getSyncStatus() : null
  );
  const [backups, setBackups] = useState<StateBackupEntry[]>(() => readCloudBackups());

  const appVersion = useMemo(() => getAppVersion(), []);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nativeSyncTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingDayCelebrateRef = useRef(false);
  const lastMsCheckRef = useRef(0);

  const refreshBackups = useCallback(() => {
    setBackups(readCloudBackups());
  }, []);

  const refreshPermissions = useCallback(() => {
    setPermissions(readNativePermissionStatus());
  }, []);

  const scheduleNativeAndCloudSync = useCallback((nextState: ChronosState) => {
    if (nativeSyncTimerRef.current) clearTimeout(nativeSyncTimerRef.current);
    nativeSyncTimerRef.current = setTimeout(() => {
      syncNativeSchedule(nextState);
    }, 500);
    if (typeof window !== 'undefined' && window.ChronosCloud?.queueState) {
      const { user: _u, ...cloudPayload } = nextState;
      window.ChronosCloud.queueState(cloudPayload);
    }
  }, []);

  const persistCommit = useCallback(
    (nextState: ChronosState, immediate = false) => {
      const compacted = compactDaysInState(nextState);
      stateRef.current = compacted;
      setState(compacted);

      const performSave = () => {
        withExclusiveStateSaveLock(() => {
          persistStateNow(stateRef.current, () => {
            showAppToast('本地保存失败，请立即导出数据');
          });
        });
        scheduleNativeAndCloudSync(stateRef.current);
        refreshBackups();
      };

      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      if (immediate) {
        performSave();
      } else {
        saveTimerRef.current = setTimeout(performSave, 180);
      }
      return compacted;
    },
    [refreshBackups, scheduleNativeAndCloudSync]
  );

  const commit = useCallback(
    (updater: (prev: ChronosState) => ChronosState, immediate = false) => {
      const next = updater(stateRef.current);
      return persistCommit(next, immediate);
    },
    [persistCommit]
  );

  const runMilestoneCheck = useCallback(
    (force = false) => {
      const now = Date.now();
      if (!force && now - lastMsCheckRef.current < 60000) return;
      lastMsCheckRef.current = now;
      const res = checkMilestonesInState(stateRef.current, now);
      if (res.unlocked.length) {
        persistCommit(res.state, false);
        res.unlocked.forEach((label) => {
          setTimeout(() => showAppToast(`达成里程碑 · ${label}`), 500);
        });
      }
    },
    [persistCommit]
  );

  const openCelebrateNow = useCallback(() => {
    const k = todayKey();
    setModal({ type: 'none' });
    commit(
      (prev) => {
        const nextPending = { ...prev.pendingCelebration };
        const ts = nextPending[k] ? Date.now() : Date.now();
        delete nextPending[k];
        return {
          ...prev,
          celebrated: { ...prev.celebrated, [k]: true },
          pendingCelebration: nextPending,
          days: prev.days[k]
            ? { ...prev.days, [k]: { ...prev.days[k], updatedAt: ts } }
            : prev.days,
        };
      },
      true
    );
    setCelebrateOpen(true);
    haptic('success');
  }, [commit]);

  const closeCelebrate = useCallback(() => {
    setCelebrateOpen(false);
  }, []);

  const closeTaskComplete = useCallback(() => {
    setTaskCompleteTask(null);
    const k = todayKey();
    if (pendingDayCelebrateRef.current || stateRef.current.pendingCelebration[k]) {
      pendingDayCelebrateRef.current = false;
      setTimeout(() => openCelebrateNow(), 220);
    }
  }, [openCelebrateNow]);

  const closeModal = useCallback(() => {
    setModal({ type: 'none' });
  }, []);

  const applyThemeImmediate = useCallback((mode: ThemeMode) => {
    setEffectiveTheme(applyDocumentTheme(mode));
  }, []);

  // 消费来自通知栏 / 桌面小组件 / 悬浮窗守护的原生事件
  const consumeNative = useCallback(() => {
    const n = N();
    if (!n) return;

    let pending: string | null = null;
    try {
      pending = n.consumePending ? n.consumePending() : null;
    } catch {
      pending = null;
    }
    if (pending) {
      try {
        const p = JSON.parse(pending) as { taskId?: string; date?: string; action?: string };
        if (p.taskId) {
          const targetDate = p.date && stateRef.current.days[p.date] ? p.date : todayKey();
          const rec = stateRef.current.days[targetDate];
          const task = rec?.tasks.find((x) => x.id === p.taskId);
          if (task) {
            if (p.action === 'delay') {
              commit((prev) => {
                const day = prev.days[targetDate];
                if (!day) return prev;
                return {
                  ...prev,
                  days: {
                    ...prev.days,
                    [targetDate]: {
                      ...day,
                      tasks: day.tasks.map((item) => {
                        if (item.id !== task.id) return item;
                        const dur = taskDur(item);
                        const start = Math.min(item.start + 10, 1439 - dur);
                        return { ...item, start, end: start + dur, modified: true };
                      }),
                    },
                  },
                };
              }, true);
            } else if (p.action === 'start') {
              commit((prev) => {
                const day = prev.days[targetDate];
                if (!day) return prev;
                return {
                  ...prev,
                  days: {
                    ...prev.days,
                    [targetDate]: {
                      ...day,
                      tasks: day.tasks.map((item) =>
                        item.id === task.id && !item.focusStart
                          ? {
                              ...item,
                              focusStart: Date.now(),
                              status: 'doing',
                              resumeDone: item.status === 'done',
                              modified: true,
                            }
                          : item
                      ),
                    },
                  },
                };
              }, true);
            }
            setTimeout(() => {
              setTabIndex(0);
              setModal({ type: 'taskDetail', taskId: task.id, dateK: targetDate });
            }, 220);
          } else {
            showAppToast('这条提醒对应的任务已不在计划里');
          }
        }
      } catch {
        // ignore
      }
    }

    let overlay: string | null = null;
    try {
      overlay = n.consumeOverlay ? n.consumeOverlay() : null;
    } catch {
      overlay = null;
    }
    if (overlay) {
      try {
        const o = JSON.parse(overlay) as Record<string, Record<string, string>>;
        commit((prev) => {
          const nextDays = { ...prev.days };
          Object.keys(o).forEach((k) => {
            const rec = nextDays[k];
            if (!rec) return;
            nextDays[k] = {
              ...rec,
              tasks: rec.tasks.map((t) => {
                const val = o[k]?.[t.id];
                if (val === 'done') return { ...t, status: 'done', focusStart: null };
                if (val === 'skipped') return { ...t, status: 'skipped' };
                return t;
              }),
            };
          });
          return { ...prev, days: nextDays };
        }, true);
        showAppToast('已同步通知上的操作');
      } catch {
        // ignore
      }
    }

    let gaveUp = false;
    try {
      gaveUp = n.consumeGuardGiveUp ? !!n.consumeGuardGiveUp() : false;
    } catch {
      gaveUp = false;
    }
    if (gaveUp) {
      const next = commit((prev) => {
        const nextPomo = { ...prev.pomo, guard: false };
        if (nextPomo.running) {
          nextPomo.remain = pomoRemain(nextPomo);
          nextPomo.endAt = null;
          nextPomo.running = false;
        }
        return { ...prev, pomo: nextPomo };
      }, true);
      syncFocusGuard(next);
      showAppToast('已退出极度沉浸 · 本轮专注暂停');
    }
  }, [commit]);

  // Boot & Async Initialization
  useEffect(() => {
    let alive = true;
    const migratedKey = 'chronos.migration-validated';
    try {
      if (localStorage.getItem(migratedKey) !== '3') {
        if (!validateMigrationPath()) {
          window.ChronosReport?.report('migration_path_invalid', new Error('Migration path validation failed'));
        }
        localStorage.setItem(migratedKey, '3');
      }
    } catch {
      // ignore
    }

    // 原生备份兜底恢复
    try {
      if (!localStorage.getItem(STORE)) {
        const backup = N()?.loadState?.();
        if (backup) localStorage.setItem(STORE, backup);
      }
    } catch {
      // ignore
    }

    loadStateAsync().then((loaded) => {
      if (!alive) return;
      let next = settleStaleTimersInState(loaded).state;
      next = ensureTodayForState(next).state;
      const expiry = checkPomoExpiry(next);
      if (expiry.expired) {
        next = expiry.state;
      }
      stateRef.current = next;
      setState(next);
      applyThemeImmediate(next.theme);
      syncNativeSchedule(next);
      syncFocusGuard(next);
      consumeNative();
      refreshPermissions();
      runMilestoneCheck(true);

      // Init ChronosCloud after async state load
      if (window.ChronosCloud) {
        const sessionUser = window.ChronosCloud.sessionUser?.() || null;
        if (sessionUser && (!next.user || next.user.email !== sessionUser.email)) {
          next = { ...next, user: sessionUser };
          stateRef.current = next;
          setState(next);
        }
        window.ChronosCloud.init({
          get: () => {
            const { user: _u, ...business } = stateRef.current;
            return business;
          },
          apply: (remoteState, immediate) => {
            const cloudUser = window.ChronosCloud?.sessionUser?.() || null;
            const currentUser =
              cloudUser && stateRef.current.user?.email === cloudUser.email
                ? stateRef.current.user
                : cloudUser;
            let normalized = normalizeState(remoteState);
            normalized.user = currentUser;
            normalized = ensureTodayForState(normalized).state;
            applyThemeImmediate(normalized.theme);
            persistCommit(normalized, !!immediate);
          },
        });
      }

      // Show Web Demo welcome on browser if not seen and no native bridge
      try {
        if (!N() && !localStorage.getItem('chronos.web.demo-seen.v1')) {
          setTimeout(() => {
            if (alive) setModal({ type: 'webWelcome' });
          }, 260);
        }
      } catch {
        // ignore
      }
    });

    // System theme listener
    const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const onSystemTheme = () => {
      if (stateRef.current.theme === 'system') {
        applyThemeImmediate('system');
      }
    };
    media?.addEventListener('change', onSystemTheme);

    return () => {
      alive = false;
      media?.removeEventListener('change', onSystemTheme);
    };
  }, [applyThemeImmediate, consumeNative, persistCommit, refreshPermissions, runMilestoneCheck]);

  // 1-second Pomodoro completion watcher (does NOT trigger React re-renders when idle)
  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now();
      const cur = stateRef.current;
      const expiry = checkPomoExpiry(cur, now);
      if (expiry.expired) {
        const next = persistCommit(expiry.state, true);
        pomoChime(next.pomo.sound);
        haptic('success');
        syncFocusGuard(next);
        runMilestoneCheck();
        showAppToast(
          expiry.wasBreak ? '休息结束 · 开始下一轮专注' : `完成一个番茄 · ${expiry.minutes} 分钟`
        );
        if (immerseOpenRef.current && !next.pomo.auto) {
          setImmerseOpen(false);
        }
      }
    }, 1000);
    return () => clearInterval(id);
  }, [persistCommit, runMilestoneCheck]);

  // 3-second cloud sync status check (updates state only when fields actually change)
  useEffect(() => {
    const id = setInterval(() => {
      const next = window.ChronosCloud?.getSyncStatus?.();
      if (!next) return;
      setSyncStatus((prev) => {
        if (
          prev &&
          prev.status === next.status &&
          prev.pendingCount === next.pendingCount &&
          prev.error === next.error &&
          prev.lastSyncAt === next.lastSyncAt
        ) {
          return prev;
        }
        return next;
      });
    }, 3000);
    return () => clearInterval(id);
  }, []);

  // 15-second cross-day watcher
  useEffect(() => {
    let dayCursor = todayKey();
    const id = setInterval(() => {
      const tk = todayKey();
      if (tk !== dayCursor) {
        dayCursor = tk;
        const settled = settleStaleTimersInState(stateRef.current, tk).state;
        const ensured = ensureTodayForState(settled, tk);
        if (ensured.changed || settled !== stateRef.current) {
          persistCommit(ensured.state, false);
        }
        runMilestoneCheck(true);
      }
    }, 15000);
    return () => clearInterval(id);
  }, [persistCommit, runMilestoneCheck]);

  // Visibility & Native Resume & Insets & Back Navigation hooks
  useEffect(() => {
    const onVisible = () => {
      if (document.hidden) return;
      window.ChronosCloud?.syncNow?.();
      const settled = settleStaleTimersInState(stateRef.current).state;
      const ensured = ensureTodayForState(settled);
      const expiry = checkPomoExpiry(ensured.state);
      if (expiry.expired || ensured.changed || settled !== stateRef.current) {
        persistCommit(expiry.state, expiry.expired);
        if (expiry.expired) {
          pomoChime(expiry.state.pomo.sound);
          showAppToast(
            expiry.wasBreak ? '休息结束 · 开始下一轮专注' : `完成一个番茄 · ${expiry.minutes} 分钟`
          );
        }
      }
      refreshPermissions();
      consumeNative();
      syncFocusGuard(stateRef.current);
      runMilestoneCheck();
    };

    document.addEventListener('visibilitychange', onVisible);
    window.__onNativeResume = onVisible;
    window.__applyInsets = (top: number, bottom: number, ime: number) => {
      const root = document.documentElement;
      root.style.setProperty('--sat', `${top || 0}px`);
      root.style.setProperty('--sab', `${bottom || 0}px`);
      root.style.setProperty('--kb', `${ime || 0}px`);
      document.body.classList.toggle('kb-open', (ime || 0) > 60);
    };
    window.__openTask = (id: string) => {
      setTabIndex(0);
      setModal({ type: 'taskDetail', taskId: id, dateK: todayKey() });
    };
    window.__backToHome = () => {
      if (tabIndex !== 0) {
        setTabIndex(0);
        return '1';
      }
      return '0';
    };
    window.__handleBack = () => {
      if (celebrateOpen) {
        setCelebrateOpen(false);
        return '1';
      }
      if (taskCompleteTask) {
        closeTaskComplete();
        return '1';
      }
      if (pomoExitOpen) {
        setPomoExitOpen(false);
        return '1';
      }
      if (immerseOpen) {
        setPomoExitOpen(true);
        return '1';
      }
      if (modal.type !== 'none') {
        setModal({ type: 'none' });
        return '1';
      }
      if (tabIndex !== 0) {
        setTabIndex(0);
        return '1';
      }
      return '0';
    };

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [celebrateOpen, closeTaskComplete, consumeNative, immerseOpen, modal.type, persistCommit, pomoExitOpen, refreshPermissions, runMilestoneCheck, tabIndex, taskCompleteTask]);

  // Settings Actions
  const setTheme = useCallback(
    (theme: ThemeMode, withSweep = false) => {
      const apply = () => {
        applyThemeImmediate(theme);
        commit((prev) => ({ ...prev, theme }), true);
      };
      if (withSweep && stateRef.current.motion && typeof window !== 'undefined') {
        try {
          const started = sweepPage({
            at: { x: window.innerWidth / 2, y: 24 },
            from: 'top',
            work: Promise.resolve(),
            change: apply,
          });
          if (!started) apply();
          return;
        } catch {
          // fallback if View Transitions not supported
        }
      }
      apply();
    },
    [applyThemeImmediate, commit]
  );

  const setMotion = useCallback((motion: boolean) => commit((p) => ({ ...p, motion }), true), [commit]);
  const setRemind = useCallback((remind: boolean) => commit((p) => ({ ...p, remind }), true), [commit]);
  const setAdvance = useCallback((advance: number) => commit((p) => ({ ...p, advance }), true), [commit]);
  const setPomoAuto = useCallback(
    (auto: boolean) => commit((p) => ({ ...p, pomo: { ...p.pomo, auto } }), true),
    [commit]
  );
  const setPomoSound = useCallback(
    (sound: boolean) => commit((p) => ({ ...p, pomo: { ...p.pomo, sound } }), true),
    [commit]
  );

  const setPomoPreset = useCallback(
    (preset: number) => {
      commit((prev) => {
        if (prev.pomo.preset === preset && !prev.pomo.running) return prev;
        return {
          ...prev,
          pomo: {
            ...prev.pomo,
            preset,
            phase: 'focus',
            remain: pomoIsCountUp(prev.pomo) ? 0 : preset * 60,
            running: false,
            endAt: null,
            startAt: null,
            sessionStartAt: null,
            taskId: null,
            taskTitle: '',
          },
        };
      }, true);
      haptic('light');
      showAppToast(`番茄节奏 · ${preset} 分钟专注`);
    },
    [commit]
  );

  const setPomoModeAction = useCallback(
    (mode: PomoMode) => {
      if (stateRef.current.pomo.running) {
        showAppToast('先结束当前这一段，再切换计时方式');
        return;
      }
      commit(
        (prev) => ({
          ...prev,
          pomo: {
            ...prev.pomo,
            mode,
            phase: 'focus',
            remain: mode === 'up' ? 0 : POMO_FOCUS[prev.pomo.preset] || 1500,
            endAt: null,
            startAt: null,
            sessionStartAt: null,
            taskId: null,
            taskTitle: '',
          },
        }),
        true
      );
      haptic('light');
    },
    [commit]
  );

  const setGuardEnabled = useCallback(
    (on: boolean) => {
      if (on && N() && !guardReady()) {
        showAppToast('请先在下方「设置 → 专注」开启使用情况访问与悬浮窗权限');
        setTabIndex(3);
        return;
      }
      const next = commit((prev) => ({ ...prev, pomo: { ...prev.pomo, guard: on } }), true);
      syncFocusGuard(next);
      refreshPermissions();
      showAppToast(on ? '极度沉浸已开启' : '极度沉浸已关闭');
    },
    [commit, refreshPermissions]
  );

  const startPomodoro = useCallback(() => {
    const res = pomoStart(stateRef.current);
    const next = persistCommit(res.state, res.expiredResult ? true : false);
    if (res.expiredResult) {
      pomoChime(next.pomo.sound);
      haptic('success');
      syncFocusGuard(next);
      showAppToast(
        res.expiredResult.wasBreak
          ? '休息结束 · 开始下一轮专注'
          : `完成一个番茄 · ${res.expiredResult.minutes} 分钟`
      );
      return;
    }
    if (res.pausedTaskToast) showAppToast('已暂停任务计时 · 改用番茄钟');
    haptic('medium');
    syncFocusGuard(next);
    setImmerseOpen(true);
  }, [persistCommit]);

  const pausePomodoro = useCallback(() => {
    const next = persistCommit(pomoPause(stateRef.current), false);
    haptic('light');
    syncFocusGuard(next);
  }, [persistCommit]);

  const resetPomodoro = useCallback(() => {
    const next = commit(
      (prev) => ({
        ...prev,
        pomo: {
          ...prev.pomo,
          running: false,
          endAt: null,
          startAt: null,
          sessionStartAt: null,
          phase: 'focus',
          remain: pomoTotal(prev.pomo),
          taskId: null,
          taskTitle: '',
        },
      }),
      false
    );
    syncFocusGuard(next);
    showAppToast('已重置这一轮');
  }, [commit]);

  const skipPomodoro = useCallback(() => {
    if (pomoIsCountUp(stateRef.current.pomo)) {
      const res = finishPomoEarly(stateRef.current);
      const next = persistCommit(res.state, true);
      syncFocusGuard(next);
      setImmerseOpen(false);
      showAppToast(res.elapsed > 0 ? `已结束本次专注 · ${Math.round(res.elapsed / 60)} 分钟已计入今日` : '已结束本次专注');
      return;
    }
    const next = commit((prev) => {
      const nextPhase = prev.pomo.phase === 'focus' ? 'break' : 'focus';
      const base = {
        ...prev.pomo,
        running: false,
        endAt: null,
        startAt: null,
        sessionStartAt: null,
        taskId: null,
        taskTitle: '',
        phase: nextPhase,
      } as ChronosState['pomo'];
      base.remain = pomoTotal(base);
      return { ...prev, pomo: base };
    }, false);
    haptic('light');
    syncFocusGuard(next);
    showAppToast(next.pomo.phase === 'break' ? '跳过本轮 · 先休息一下' : '休息结束 · 回到专注');
  }, [commit, persistCommit]);

  const finishPomodoroEarly = useCallback(() => {
    const res = finishPomoEarly(stateRef.current);
    const next = persistCommit(res.state, true);
    syncFocusGuard(next);
    setImmerseOpen(false);
    setPomoExitOpen(false);
    showAppToast(
      res.elapsed > 0
        ? `已结束本次专注 · ${Math.max(1, Math.round(res.elapsed / 60))} 分钟已计入今日`
        : '已结束本次专注'
    );
    return res.elapsed;
  }, [persistCommit]);

  // Task operations
  const startTask = useCallback(
    (t: TaskItem, dateK = todayKey()) => {
      if (t.focusStart) return;
      const now = Date.now();
      let pausedPomo = false;
      const next = commit((prev) => {
        let cur = prev;
        if (cur.pomo.running && cur.pomo.phase === 'focus' && cur.pomo.taskId === t.id) {
          cur = pomoPause(cur, now);
          pausedPomo = true;
        }
        const rec = cur.days[dateK];
        if (!rec) return cur;
        return {
          ...cur,
          days: {
            ...cur.days,
            [dateK]: {
              ...rec,
              updatedAt: now,
              tasks: rec.tasks.map((item) =>
                item.id === t.id
                  ? {
                      ...item,
                      focusStart: now,
                      status: 'doing',
                      resumeDone: item.status === 'done',
                      modified: true,
                    }
                  : item
              ),
            },
          },
        };
      }, false);
      syncFocusGuard(next);
      if (pausedPomo) showAppToast('已暂停番茄钟 · 改用任务计时');
      else showAppToast(t.status === 'done' ? '继续专注 · 累计计时中' : '专注开始 · 保持节奏');
    },
    [commit]
  );

  const pauseTask = useCallback(
    (t: TaskItem, dateK = todayKey()) => {
      const now = Date.now();
      const next = commit((prev) => {
        const rec = prev.days[dateK];
        if (!rec) return prev;
        return {
          ...prev,
          days: {
            ...prev.days,
            [dateK]: {
              ...rec,
              updatedAt: now,
              tasks: rec.tasks.map((item) => {
                if (item.id !== t.id) return item;
                const focusAcc = item.focusStart
                  ? (item.focusAcc || 0) + Math.max(0, (now - item.focusStart) / 1000)
                  : item.focusAcc || 0;
                return {
                  ...item,
                  focusAcc,
                  focusStart: null,
                  status: item.status === 'doing' ? (item.resumeDone ? 'done' : 'todo') : item.status,
                  resumeDone: false,
                };
              }),
            },
          },
        };
      }, false);
      syncFocusGuard(next);
      showAppToast('已暂停计时');
    },
    [commit]
  );

  const completeTask = useCallback(
    (t: TaskItem, dateK = todayKey()) => {
      const now = Date.now();
      let completedItem: TaskItem | null = null;
      const next = commit((prev) => {
        const rec = prev.days[dateK];
        if (!rec) return prev;
        const nextTasks = rec.tasks.map((item) => {
          if (item.id !== t.id) return item;
          const focusAcc = item.focusStart
            ? (item.focusAcc || 0) + Math.max(0, (now - item.focusStart) / 1000)
            : item.focusAcc || 0;
          const actual = focusAcc + (item.pomoAcc || 0);
          completedItem = {
            ...item,
            focusAcc,
            focusStart: null,
            status: 'done',
            resumeDone: false,
            actual,
            modified: true,
          };
          return completedItem;
        });
        const draft: ChronosState = {
          ...prev,
          days: {
            ...prev.days,
            [dateK]: { ...rec, updatedAt: now, tasks: nextTasks },
          },
        };
        if (dateK === todayKey() && shouldCelebrate(draft, dateK)) {
          pendingDayCelebrateRef.current = true;
          draft.pendingCelebration = { ...draft.pendingCelebration, [dateK]: true };
        }
        return draft;
      }, true);
      syncFocusGuard(next);
      runMilestoneCheck();
      if (completedItem) {
        haptic('success');
        setModal({ type: 'none' });
        setTaskCompleteTask(completedItem);
      }
    },
    [commit, runMilestoneCheck]
  );

  const undoTask = useCallback(
    (t: TaskItem, dateK = todayKey()) => {
      commit((prev) => {
        const rec = prev.days[dateK];
        if (!rec) return prev;
        return {
          ...prev,
          days: {
            ...prev.days,
            [dateK]: {
              ...rec,
              updatedAt: Date.now(),
              tasks: rec.tasks.map((item) =>
                item.id === t.id ? { ...item, status: 'todo', resumeDone: false, modified: true } : item
              ),
            },
          },
        };
      }, true);
      showAppToast('已恢复为待开始');
    },
    [commit]
  );

  const delayTask = useCallback(
    (t: TaskItem, minutes = 10, silent = false, dateK = todayKey()) => {
      let nextStart = t.start;
      const next = commit((prev) => {
        const rec = prev.days[dateK];
        if (!rec) return prev;
        return {
          ...prev,
          days: {
            ...prev.days,
            [dateK]: {
              ...rec,
              updatedAt: Date.now(),
              tasks: rec.tasks.map((item) => {
                if (item.id !== t.id) return item;
                const dur = taskDur(item);
                nextStart = Math.min(item.start + minutes, 1439 - dur);
                return { ...item, start: nextStart, end: nextStart + dur, modified: true };
              }),
            },
          },
        };
      }, true);
      syncFocusGuard(next);
      if (!silent) showAppToast(`已延后 ${minutes} 分钟 · ${hm(nextStart)} 开始`);
    },
    [commit]
  );

  const shortenTask = useCallback(
    (t: TaskItem, minutes = 15, dateK = todayKey()) => {
      const next = commit((prev) => {
        const rec = prev.days[dateK];
        if (!rec) return prev;
        return {
          ...prev,
          days: {
            ...prev.days,
            [dateK]: {
              ...rec,
              updatedAt: Date.now(),
              tasks: rec.tasks.map((item) =>
                item.id === t.id
                  ? { ...item, end: Math.max(item.start + 15, item.end - minutes), modified: true }
                  : item
              ),
            },
          },
        };
      }, true);
      syncFocusGuard(next);
      showAppToast(`已缩短 ${minutes} 分钟 · 保留后续安排`);
    },
    [commit]
  );

  const skipTask = useCallback(
    (t: TaskItem, dateK = todayKey()) => {
      const now = Date.now();
      let newStatus = 'skipped';
      const next = commit((prev) => {
        const rec = prev.days[dateK];
        if (!rec) return prev;
        return {
          ...prev,
          days: {
            ...prev.days,
            [dateK]: {
              ...rec,
              updatedAt: now,
              tasks: rec.tasks.map((item) => {
                if (item.id !== t.id) return item;
                newStatus = item.status === 'skipped' ? 'todo' : 'skipped';
                const focusAcc = item.focusStart
                  ? (item.focusAcc || 0) + Math.max(0, (now - item.focusStart) / 1000)
                  : item.focusAcc || 0;
                return {
                  ...item,
                  focusAcc,
                  focusStart: null,
                  resumeDone: false,
                  status: newStatus as TaskItem['status'],
                  modified: true,
                };
              }),
            },
          },
        };
      }, true);
      syncFocusGuard(next);
      showAppToast(newStatus === 'skipped' ? '已跳过 · 不再提醒' : '已恢复任务');
    },
    [commit]
  );

  const splitTask = useCallback(
    (t: TaskItem, dateK = todayKey()) => {
      const dur = taskDur(t);
      if (dur < 50) {
        showAppToast('时间太短，暂时无法拆分');
        return;
      }
      const firstEnd = Math.round(t.start + dur * 0.55);
      const restStart = Math.min(firstEnd + 10, t.end - 15);
      const a: TaskItem = {
        ...t,
        id: `${t.id}a`,
        end: firstEnd,
        modified: true,
        parent: t.id,
        status: t.status === 'done' ? 'done' : 'todo',
      };
      const b: TaskItem = {
        ...t,
        id: `${t.id}b`,
        title: `复盘 · ${t.title}`,
        start: restStart,
        note: '订正错题 · 归纳复盘',
        modified: true,
        parent: t.id,
        status: 'todo',
        actual: 0,
        focusAcc: 0,
        focusStart: null,
      };
      commit((prev) => {
        const rec = prev.days[dateK];
        if (!rec) return prev;
        const idx = rec.tasks.findIndex((x) => x.id === t.id);
        if (idx < 0) return prev;
        const nextTasks = [...rec.tasks];
        nextTasks.splice(idx, 1, a, b);
        const nextPomo =
          prev.pomo.taskId === t.id ? { ...prev.pomo, taskId: a.id } : prev.pomo;
        return {
          ...prev,
          pomo: nextPomo,
          days: { ...prev.days, [dateK]: { ...rec, tasks: nextTasks, updatedAt: Date.now() } },
        };
      }, true);
      showAppToast('已拆分 · 中间留了 10 分钟休息');
      setModal({ type: 'taskDetail', taskId: a.id, dateK });
    },
    [commit]
  );

  const deleteTask = useCallback(
    (taskId: string, dateK: string) => {
      commit((prev) => {
        const rec = prev.days[dateK];
        if (!rec) return prev;
        const clearPomo = shouldClearPomoBinding(prev, dateK, taskId);
        return {
          ...prev,
          pomo: clearPomo ? { ...prev.pomo, taskId: null, taskTitle: '' } : prev.pomo,
          days: {
            ...prev.days,
            [dateK]: {
              ...rec,
              tasks: rec.tasks.filter((x) => x.id !== taskId),
              updatedAt: Date.now(),
            },
          },
        };
      }, true);
      showAppToast('已删除时段');
    },
    [commit]
  );

  const saveTaskItem = useCallback(
    (dateK: string, item: TaskItem, isNew = false) => {
      commit((prev) => {
        const ensured = planForDateInState(prev, dateK).state;
        const rec = ensured.days[dateK];
        const exists = rec.tasks.some((x) => x.id === item.id);
        const nextTasks = exists
          ? rec.tasks.map((x) => (x.id === item.id ? item : x))
          : [...rec.tasks, item];
        nextTasks.sort((a, b) => a.start - b.start);
        return {
          ...ensured,
          days: {
            ...ensured.days,
            [dateK]: { ...rec, tasks: nextTasks, updatedAt: Date.now() },
          },
        };
      }, true);
      showAppToast(isNew ? '已添加时段' : '已保存修改');
    },
    [commit]
  );

  const discardNewTask = useCallback(
    (dateK: string, taskId: string) => {
      commit((prev) => discardNewPlanTaskInState(prev, dateK, taskId), false);
    },
    [commit]
  );

  const writeTaskToTemplate = useCallback(
    (t: TaskItem) => {
      commit((prev) => {
        const entry: TemplateItem = {
          id: t.templateId || 't' + Date.now().toString(36),
          title: t.title,
          subject: t.subject,
          start: t.start,
          end: t.end,
          note: t.note || '',
          reminder: t.reminder !== false,
          advance: typeof t.advance === 'number' ? t.advance : 5,
          flex: t.flex !== false,
        };
        const idx = prev.template.findIndex((x) => x.id === entry.id);
        const nextTpl =
          idx >= 0
            ? prev.template.map((x, i) => (i === idx ? entry : x))
            : [...prev.template, entry];
        nextTpl.sort((a, b) => a.start - b.start);
        return { ...prev, template: nextTpl };
      }, true);
      showAppToast('已同步到每日模板');
    },
    [commit]
  );

  const ensurePlanForDate = useCallback(
    (dateK: string) => {
      commit((prev) => planForDateInState(prev, dateK).state, false);
    },
    [commit]
  );

  const resetPlanFromTemplate = useCallback(
    (dateK: string) => {
      commit((prev) => {
        const rec = prev.days[dateK];
        const prevMap = new Map((rec?.tasks || []).map((t) => [t.templateId || t.id, t]));
        const tasks = prev.template.map((tpl) => {
          const old = prevMap.get(tpl.id);
          const fresh = cloneTask(tpl, dateK);
          if (old && (old.status === 'done' || taskSeconds(old) > 0)) {
            return {
              ...fresh,
              status: old.status,
              focusAcc: old.focusAcc || 0,
              pomoAcc: old.pomoAcc || 0,
              pomoCount: old.pomoCount || 0,
              actual: old.actual || 0,
            };
          }
          return fresh;
        });
        return {
          ...prev,
          days: {
            ...prev.days,
            [dateK]: { tasks, createdAt: rec?.createdAt || Date.now(), updatedAt: Date.now() },
          },
        };
      }, true);
      showAppToast('已按每日模板重建安排');
    },
    [commit]
  );

  const saveTemplateItem = useCallback(
    (item: TemplateItem) => {
      commit((prev) => {
        const exists = prev.template.some((x) => x.id === item.id);
        const nextTpl = exists
          ? prev.template.map((x) => (x.id === item.id ? item : x))
          : [...prev.template, item];
        nextTpl.sort((a, b) => a.start - b.start);
        return { ...prev, template: nextTpl };
      }, true);
      showAppToast('每日模板已更新');
    },
    [commit]
  );

  const deleteTemplateItem = useCallback(
    (id: string) => {
      commit((prev) => ({ ...prev, template: prev.template.filter((x) => x.id !== id) }), true);
      showAppToast('已从模板移除');
    },
    [commit]
  );

  const restoreDefaultTemplate = useCallback(() => {
    commit(
      (prev) => ({
        ...prev,
        template: [
          {
            id: 't1',
            title: '晨间规划',
            subject: '工作',
            start: 480,
            end: 540,
            note: '梳理今日待办',
            reminder: true,
            advance: 5,
            flex: true,
          },
          {
            id: 't2',
            title: '深度工作',
            subject: '工作',
            start: 540,
            end: 720,
            note: '最重要的事 · 关闭通知',
            reminder: true,
            advance: 5,
            flex: true,
          },
          {
            id: 't3',
            title: '读书时间',
            subject: '阅读',
            start: 840,
            end: 960,
            note: '精读 + 笔记',
            reminder: true,
            advance: 5,
            flex: true,
          },
          {
            id: 't4',
            title: '运动放松',
            subject: '运动',
            start: 1140,
            end: 1200,
            note: '跑步 / 拉伸',
            reminder: true,
            advance: 5,
            flex: true,
          },
        ],
      }),
      true
    );
    showAppToast('已恢复推荐模板');
  }, [commit]);

  const carryLeftovers = useCallback(
    (entries: LeftoverEntry[]) => {
      const res = carryToTodayInState(stateRef.current, entries);
      if (!res.count) return;
      persistCommit(res.state, true);
      showAppToast(
        res.shortened
          ? `已排入 ${res.count} 项 · ${res.shortened} 项因空档不足被压缩`
          : `已把 ${res.count} 项排进今天`
      );
    },
    [persistCommit]
  );

  const dropAllLeftovers = useCallback(
    (entries: LeftoverEntry[]) => {
      commit((prev) => dropLeftoversInState(prev, entries), true);
      showAppToast('已标记为不补');
    },
    [commit]
  );

  const saveReview = useCallback(
    (dateK: string, text: string) => {
      commit(
        (prev) => ({
          ...prev,
          reviews: { ...prev.reviews, [dateK]: text },
        }),
        true
      );
      showAppToast('复盘已记下');
    },
    [commit]
  );

  const saveGoalWeekly = useCallback(
    (goalWeekly: number) => {
      commit((prev) => ({ ...prev, goalWeekly }), true);
      showAppToast(goalWeekly ? `本周目标已设为 ${goalWeekly} 小时` : '已清除本周目标');
    },
    [commit]
  );

  const saveExamGoal = useCallback(
    (label: string, date: string) => {
      commit((prev) => ({ ...prev, exam: { label: label || '目标日', date } }), true);
      showAppToast('目标倒计时已更新');
    },
    [commit]
  );

  const clearExamGoal = useCallback(() => {
    commit((prev) => ({ ...prev, exam: null }), true);
    showAppToast('已清除倒计时');
  }, [commit]);

  const importJsonState = useCallback(
    (raw: unknown) => {
      const obj = validateImportPayload(raw);
      saveBackupSnapshot(stateRef.current, 'import');
      const next = ensureTodayForState(normalizeState(obj)).state;
      applyThemeImmediate(next.theme);
      persistCommit(next, true);
      showAppToast('导入成功，已自动备份原数据');
    },
    [applyThemeImmediate, persistCommit]
  );

  const restoreBackupAt = useCallback(
    (index: number) => {
      const list = readCloudBackups();
      const target = list[index];
      if (!target?.state) return;
      saveBackupSnapshot(stateRef.current, 'restore');
      const restored = ensureTodayForState(normalizeState(target.state)).state;
      applyThemeImmediate(restored.theme);
      persistCommit(restored, true);
      showAppToast('已恢复同步前的本机数据');
    },
    [applyThemeImmediate, persistCommit]
  );

  const seedDemoData = useCallback(() => {
    const next = ensureTodayForState(applyDemoSeed(stateRef.current)).state;
    persistCommit(next, true);
    showAppToast('已填充近 7 天示例数据');
  }, [persistCommit]);

  const clearAllData = useCallback(() => {
    saveBackupSnapshot(stateRef.current, 'manual');
    try {
      localStorage.removeItem(STORE);
    } catch {
      // ignore
    }
    clearStateIndexedDb().catch(() => undefined);
    N()?.clearState?.();
    const fresh = ensureTodayForState(normalizeState(null)).state;
    fresh.user = stateRef.current.user;
    applyThemeImmediate(fresh.theme);
    persistCommit(fresh, true);
    setImmerseOpen(false);
    setModal({ type: 'none' });
    showAppToast('已清除全部记录');
  }, [applyThemeImmediate, persistCommit]);

  const loadWebDemoData = useCallback(() => {
    try {
      localStorage.setItem('chronos.web.demo-seen.v1', '1');
    } catch {
      // ignore
    }
    const next = ensureTodayForState(applyDemoSeed(stateRef.current)).state;
    if (!next.exam) {
      next.exam = { date: '2026-12-26', label: '考研' };
    }
    if (!next.goalWeekly) next.goalWeekly = 20;
    persistCommit(next, true);
    setModal({ type: 'none' });
    showAppToast('已加载体验数据');
  }, [persistCommit]);

  const setCloudUser = useCallback(
    (user: ChronosUser | null) => {
      setState((prev) => {
        const next = { ...prev, user };
        stateRef.current = next;
        persistStateNow(next);
        return next;
      });
    },
    []
  );

  const syncNow = useCallback(async () => {
    if (!window.ChronosCloud?.hasSession?.()) {
      showAppToast('请先登录账号');
      return;
    }
    try {
      await window.ChronosCloud.syncNow();
      setSyncStatus(window.ChronosCloud.getSyncStatus());
      showAppToast('同步完成');
    } catch {
      setSyncStatus(window.ChronosCloud.getSyncStatus());
      showAppToast('同步暂时失败，将在后台自动重试');
    }
  }, []);

  const value = useMemo<ChronosContextValue>(
    () => ({
      state,
      effectiveTheme,
      tabIndex,
      setTabIndex,
      statsRange,
      setStatsRange,
      immerseOpen,
      setImmerseOpen,
      pomoExitOpen,
      setPomoExitOpen,
      celebrateOpen,
      openCelebrateNow,
      closeCelebrate,
      taskCompleteTask,
      closeTaskComplete,
      modal,
      setModal,
      closeModal,
      permissions,
      refreshPermissions,
      syncStatus,
      backups,
      refreshBackups,
      appVersion,
      showToast: showAppToast,
      setTheme,
      setMotion,
      setRemind,
      setAdvance,
      setPomoAuto,
      setPomoSound,
      setPomoPreset,
      setPomoMode: setPomoModeAction,
      setGuardEnabled,
      startPomodoro,
      pausePomodoro,
      resetPomodoro,
      skipPomodoro,
      finishPomodoroEarly,
      startTask,
      pauseTask,
      completeTask,
      undoTask,
      delayTask,
      shortenTask,
      skipTask,
      splitTask,
      deleteTask,
      saveTaskItem,
      discardNewTask,
      writeTaskToTemplate,
      ensurePlanForDate,
      resetPlanFromTemplate,
      saveTemplateItem,
      deleteTemplateItem,
      restoreDefaultTemplate,
      carryLeftovers,
      dropAllLeftovers,
      saveReview,
      saveGoalWeekly,
      saveExamGoal,
      clearExamGoal,
      importJsonState,
      restoreBackupAt,
      seedDemoData,
      clearAllData,
      loadWebDemoData,
      setCloudUser,
      syncNow,
    }),
    [
      appVersion,
      backups,
      carryLeftovers,
      celebrateOpen,
      clearAllData,
      clearExamGoal,
      closeCelebrate,
      closeModal,
      closeTaskComplete,
      completeTask,
      delayTask,
      deleteTask,
      deleteTemplateItem,
      discardNewTask,
      dropAllLeftovers,
      effectiveTheme,
      ensurePlanForDate,
      finishPomodoroEarly,
      immerseOpen,
      importJsonState,
      loadWebDemoData,
      modal,
      openCelebrateNow,
      pausePomodoro,
      pauseTask,
      permissions,
      pomoExitOpen,
      refreshBackups,
      refreshPermissions,
      resetPlanFromTemplate,
      resetPomodoro,
      restoreBackupAt,
      restoreDefaultTemplate,
      saveExamGoal,
      saveGoalWeekly,
      saveReview,
      saveTaskItem,
      saveTemplateItem,
      seedDemoData,
      setAdvance,
      setCloudUser,
      setGuardEnabled,
      setMotion,
      setPomoAuto,
      setPomoModeAction,
      setPomoPreset,
      setPomoSound,
      setRemind,
      setTheme,
      shortenTask,
      skipPomodoro,
      skipTask,
      splitTask,
      startPomodoro,
      startTask,
      state,
      statsRange,
      syncNow,
      syncStatus,
      tabIndex,
      taskCompleteTask,
      undoTask,
      writeTaskToTemplate,
    ]
  );

  return <ChronosContext.Provider value={value}>{children}</ChronosContext.Provider>;
};
