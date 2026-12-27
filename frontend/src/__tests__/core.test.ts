import fs from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  dedupeFocusSessions,
  migrateState,
  normalizeState,
  STATE_MIGRATIONS,
  validateMigrationPath,
} from '@/core/migration';
import { applyDocumentTheme } from '@/core/native';
import {
  allocateSlots,
  carryToTodayInState,
  cloneTask,
  dedupeTodayTemplateTasks,
  ensureTodayForState,
  leftoversFromState,
  orderTodayTasks,
  settleStaleTimersInState,
} from '@/core/planner';
import {
  checkPomoExpiry,
  finishPomoEarly,
  pomoElapsed,
  pomoFinish,
  pomoIsCountUp,
  pomoStart,
} from '@/core/pomo';
import { aggregateFocusHeatmap, compactDaysInState, DETAIL_DAYS } from '@/core/stats';
import {
  BACKUPS_KEY,
  buildExportFilename,
  loadStateAsync,
  MAX_BACKUPS,
  persistStateNow,
  readCloudBackups,
  resetStateDbCacheForTest,
  saveBackupSnapshot,
} from '@/core/storage';
import { addDays, dateKey, todayKey } from '@/core/time';

describe('Chronos core engine (Schema v3 & Liquid Glass parity)', () => {
  beforeEach(() => {
    localStorage.clear();
    resetStateDbCacheForTest();
  });

  it('validates schema v1 -> v2 -> v3 migration path and preserves future schema versions', () => {
    expect(validateMigrationPath()).toBe(true);

    const v1 = { schemaVersion: 1, days: {}, template: [{ id: 't1', title: 'Read', subject: '阅读', start: 540, end: 600 }] };
    const migrated = migrateState(v1);
    expect(migrated.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);

    const future = normalizeState({ schemaVersion: 99, futureFlag: true, days: {}, template: [] });
    expect(future.schemaVersion).toBe(99);
  });

  it('recovers cleanly when migration throws and logs correct fromVersion without NaN', () => {
    const reports: Array<{ kind: string; extra: Record<string, unknown> }> = [];
    window.ChronosReport = {
      enabled: () => true,
      report: (kind, _err, extra) => reports.push({ kind: kind || '', extra: extra || {} }),
    };

    const orig = STATE_MIGRATIONS[1];
    STATE_MIGRATIONS[1] = () => {
      throw new Error('boom');
    };
    try {
      const recovered = migrateState({ schemaVersion: 1, user: { email: 'u@example.com' } });
      expect(recovered.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
      expect((recovered.user as { email: string }).email).toBe('u@example.com');
      expect(reports.length).toBe(1);
      expect(reports[0].kind).toBe('migration_failed');
      expect(reports[0].extra.fromVersion).toBe(1);
    } finally {
      STATE_MIGRATIONS[1] = orig;
      delete window.ChronosReport;
    }
  });

  it('compacts days beyond DETAIL_DAYS (120) into permanent summary without deleting totals', () => {
    let state = normalizeState({ days: {}, template: [] });
    const base = new Date(2026, 0, 1);
    for (let i = 0; i < 135; i++) {
      const k = dateKey(addDays(base, i));
      const t = cloneTask({ id: 't1', title: 'Study', subject: '学习', start: 540, end: 600 }, k);
      t.status = 'done';
      t.focusAcc = 1800;
      t.actual = 1800;
      state.days[k] = { tasks: [t], createdAt: 1000, updatedAt: 2000 };
    }
    state = compactDaysInState(state);
    expect(Object.keys(state.days).length).toBe(DETAIL_DAYS);
    expect(Object.keys(state.summary).length).toBe(15);
    const oldestKey = dateKey(base);
    expect(state.summary[oldestKey].actual).toBe(1800);
    expect(state.summary[oldestKey].done).toBe(1);
  });

  it('persists state with backups capped at MAX_BACKUPS (5)', async () => {
    const s = ensureTodayForState(normalizeState(null)).state;
    persistStateNow(s);
    const loaded = await loadStateAsync();
    expect(loaded.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);

    for (let i = 0; i < 8; i++) {
      saveBackupSnapshot(s, 'manual');
    }
    expect(readCloudBackups().length).toBe(MAX_BACKUPS);
    expect(JSON.parse(localStorage.getItem(BACKUPS_KEY) || '[]').length).toBe(MAX_BACKUPS);
    expect(buildExportFilename(new Date(2026, 11, 13))).toBe('chronos-data-20261213.json');
  });

  it('dedupes template tasks, orders todo before done, carries leftovers, and settles stale timers', () => {
    const today = todayKey();
    const yesterday = dateKey(addDays(new Date(), -1));
    const state = normalizeState({
      template: [{ id: 't1', title: 'Work', subject: '工作', start: 540, end: 600 }],
      days: {
        [yesterday]: {
          tasks: [
            {
              id: `${yesterday}:t1`,
              title: 'Leftover',
              subject: '学习',
              start: 600,
              end: 630,
              status: 'doing',
              focusStart: Date.now() - 3600 * 1000,
              focusAcc: 0,
            },
          ],
        },
        [today]: {
          tasks: [
            { id: `${today}:t1`, templateId: 't1', title: 'Work', subject: '工作', start: 540, end: 600, status: 'todo' },
            { id: `${today}:t1-dup`, templateId: 't1', title: 'Work', subject: '工作', start: 540, end: 600, status: 'done', modified: true },
          ],
        },
      },
    });

    const deduped = dedupeTodayTemplateTasks(state.days[today]);
    expect(deduped.changed).toBe(true);
    expect(deduped.tasks.length).toBe(1);
    expect(deduped.tasks[0].status).toBe('done');

    const settled = settleStaleTimersInState(state, today);
    expect(settled.changed).toBe(true);
    expect(settled.state.days[yesterday].tasks[0].focusStart).toBeNull();

    const lo = leftoversFromState(settled.state, today);
    expect(lo.length).toBe(1);
    const slots = allocateSlots(lo, settled.state.days[today].tasks, 500);
    expect(slots[0].end - slots[0].start).toBeGreaterThanOrEqual(15);

    const carried = carryToTodayInState(settled.state, lo, today);
    expect(carried.count).toBe(1);
    expect(carried.state.days[today].tasks.length).toBe(3);

    const ordered = orderTodayTasks(carried.state.days[today].tasks);
    expect(ordered[ordered.length - 1].status).toBe('done');
  });

  it('fixes checkPomoExpiry calling pomoFinish and supports count-up + heatmap aggregation', () => {
    const now = 1_760_000_000_000;
    let state = normalizeState(null);
    state = ensureTodayForState(state).state;
    state.pomo.running = true;
    state.pomo.phase = 'focus';
    state.pomo.preset = 25;
    state.pomo.startAt = now - 26 * 60 * 1000;
    state.pomo.sessionStartAt = state.pomo.startAt;
    state.pomo.endAt = now - 60 * 1000;

    // Must not throw ReferenceError for missing finishPomo()
    const expiry = checkPomoExpiry(state, now);
    expect(expiry.expired).toBe(true);
    expect(expiry.state.pomo.round).toBe(1);
    expect(expiry.state.pomo.phase).toBe('break');

    // Count-up mode
    state = normalizeState({ pomo: { mode: 'up', preset: 25, remain: 0, running: false } });
    state = ensureTodayForState(state).state;
    expect(pomoIsCountUp(state.pomo)).toBe(true);
    const started = pomoStart(state, now);
    expect(started.state.pomo.running).toBe(true);
    expect(Math.round(pomoElapsed(started.state.pomo, now + 120_000))).toBe(120);
    const early = finishPomoEarly(started.state, now + 120_000);
    expect(Math.round(early.elapsed)).toBe(120);

    // Dedupe & heatmap
    const deduped = dedupeFocusSessions([
      { sessionId: 's1', start: now, end: now + 60_000, seconds: 60 },
      { sessionId: 's1', start: now, end: now + 120_000, seconds: 120 },
    ]);
    expect(deduped.length).toBe(1);
    expect(deduped[0].seconds).toBe(120);

    const grid = aggregateFocusHeatmap({ '2026-12-13': deduped });
    expect(grid.length).toBe(7);
    expect(grid[0].length).toBe(24);
    expect(pomoFinish(started.state, now + 60_000).state.pomo.round).toBe(1);
  });

  it('syncs document theme attributes, Tailwind dark class, colorScheme, meta tag, and Native bridge', () => {
    const meta = document.createElement('meta');
    meta.setAttribute('name', 'theme-color');
    meta.setAttribute('content', '#f2f2f4');
    document.head.appendChild(meta);

    const nativeThemes: string[] = [];
    window.Native = { setTheme: (t) => nativeThemes.push(t) };

    const eff = applyDocumentTheme('dark');
    expect(eff).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(meta.getAttribute('content')).toBe('#0f0f12');
    expect(nativeThemes.at(-1)).toBe('dark');

    applyDocumentTheme('light');
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.style.colorScheme).toBe('light');
  });

  it('verifies production build outputs for both Android assets/www and site', () => {
    const root = path.resolve(__dirname, '../../..');
    const wwwDir = path.join(root, 'app/src/main/assets/www');
    const siteDir = path.join(root, 'site');

    expect(fs.existsSync(path.join(wwwDir, 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(wwwDir, 'cloud-config.js'))).toBe(true);
    expect(fs.existsSync(path.join(wwwDir, 'cloud-sync.js'))).toBe(true);
    expect(fs.existsSync(path.join(wwwDir, 'error-report.js'))).toBe(true);
    expect(fs.existsSync(path.join(siteDir, 'index.html'))).toBe(true);
    expect(fs.existsSync(path.join(siteDir, 'logo.svg'))).toBe(true);

    const configJs = fs.readFileSync(path.join(wwwDir, 'cloud-config.js'), 'utf8');
    expect(configJs).toMatch(/2\.7\.18/);
  });
});
