import type { ChronosState, FocusSession, TaskItem, TemplateItem } from './types';

export const CURRENT_SCHEMA_VERSION = 3;

export const STATE_MIGRATIONS: Record<number, (state: Record<string, unknown>) => Record<string, unknown>> = {
  1: (state) => ({ ...state, schemaVersion: 2 }),
  2: (state) => ({
    ...state,
    schemaVersion: 3,
    migrationFlags: { ...((state.migrationFlags as Record<string, boolean>) || {}), indexedDbReady: false },
  }),
};

export function defaultTemplate(): TemplateItem[] {
  return [
    {
      id: 't1',
      title: '示例 · 深度工作',
      subject: '工作',
      start: 540,
      end: 600,
      note: '这是一个示例时段 · 点「编辑计划」改成你自己的安排',
      reminder: true,
      advance: 5,
      flex: true,
      priority: 2,
    },
  ];
}

export function dedupeFocusSessions(list: FocusSession[]): FocusSession[] {
  const seen = new Map<string, FocusSession>();
  (list || []).forEach((session) => {
    const normalized: FocusSession = { ...session };
    if (!normalized.sessionId) {
      normalized.sessionId = `legacy-${normalized.start || 0}-${normalized.end || 0}-${normalized.taskId || normalized.title || ''}`;
    }
    const previous = seen.get(normalized.sessionId);
    if (!previous || (normalized.seconds || 0) > (previous.seconds || 0)) {
      seen.set(normalized.sessionId, normalized);
    }
  });
  return Array.from(seen.values());
}

export function migrateState(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { schemaVersion: CURRENT_SCHEMA_VERSION };
  }

  let state = input as Record<string, unknown>;
  let version = Number.isInteger(state.schemaVersion) ? (state.schemaVersion as number) : 1;

  // 未来版本保持原样，不降级覆盖
  if (version > CURRENT_SCHEMA_VERSION) {
    return state;
  }

  while (version < CURRENT_SCHEMA_VERSION) {
    const fromVersion = version;
    const migrate = STATE_MIGRATIONS[fromVersion];

    if (typeof migrate !== 'function') {
      const message = `Missing migration from v${fromVersion} to v${fromVersion + 1}.`;
      console.error(`[Chronos] ${message}`);
      if (typeof window !== 'undefined' && window.ChronosReport) {
        window.ChronosReport.report('migration_incomplete', new Error(message), {
          currentVersion: fromVersion,
          targetVersion: CURRENT_SCHEMA_VERSION,
        });
      }
      return { schemaVersion: CURRENT_SCHEMA_VERSION, user: state.user ?? null };
    }

    try {
      state = migrate(state);
      const nextVersion = state.schemaVersion;
      if (!Number.isInteger(nextVersion)) {
        throw new Error(`Migration v${fromVersion} did not set valid schemaVersion`);
      }
      version = nextVersion as number;
      if (version < CURRENT_SCHEMA_VERSION && !STATE_MIGRATIONS[version]) {
        throw new Error(`Migration produced invalid version ${version}, no migration path forward`);
      }
    } catch (e) {
      console.error(`[Chronos] Migration v${fromVersion} failed:`, e);
      if (typeof window !== 'undefined' && window.ChronosReport) {
        window.ChronosReport.report('migration_failed', e, {
          fromVersion,
          toVersion: fromVersion + 1,
        });
      }
      return { schemaVersion: CURRENT_SCHEMA_VERSION, user: state.user ?? null };
    }
  }

  return state;
}

export function validateMigrationPath(): boolean {
  const versions = Object.keys(STATE_MIGRATIONS)
    .map(Number)
    .sort((a, b) => a - b);

  for (let i = 0; i < versions.length; i++) {
    const v = versions[i];
    const nextV = v + 1;
    if (nextV < CURRENT_SCHEMA_VERSION && !STATE_MIGRATIONS[nextV]) {
      return false;
    }
  }

  let testState: Record<string, unknown> = { schemaVersion: 1, days: {} };
  for (let v = 1; v < CURRENT_SCHEMA_VERSION; v++) {
    const migrate = STATE_MIGRATIONS[v];
    if (!migrate) return false;
    try {
      testState = migrate(testState);
      if (testState.schemaVersion !== v + 1) return false;
    } catch {
      return false;
    }
  }

  return testState.schemaVersion === CURRENT_SCHEMA_VERSION;
}

export function normalizeState(input: unknown): ChronosState {
  let raw = migrateState(input);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    raw = {
      theme: 'system',
      motion: true,
      remind: true,
      advance: 5,
      template: defaultTemplate(),
      days: {},
      demo: false,
    };
  }

  const s = raw as Record<string, unknown>;
  const template = Array.isArray(s.template)
    ? (s.template as TemplateItem[]).filter((t) => t && typeof t === 'object' && isFinite(t.start) && isFinite(t.end))
    : defaultTemplate();

  const rawDays = (s.days && typeof s.days === 'object' && !Array.isArray(s.days) ? s.days : {}) as Record<
    string,
    Record<string, unknown>
  >;
  const days: ChronosState['days'] = {};
  Object.keys(rawDays).forEach((k) => {
    const rec = rawDays[k];
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return;
    let tasks: TaskItem[];
    if (Array.isArray(rec.tasks)) {
      tasks = rec.tasks as TaskItem[];
    } else {
      const taskObj = rec.tasks && typeof rec.tasks === 'object' ? (rec.tasks as Record<string, TaskItem>) : {};
      tasks = Object.entries(taskObj)
        .filter(([key, task]) => key.startsWith('@id:') && task && typeof task.id === 'string' && key === '@id:' + task.id)
        .map(([, task]) => task);
    }
    tasks = tasks.filter((t) => t && typeof t === 'object' && isFinite(t.start) && isFinite(t.end));
    days[k] = {
      tasks,
      partialFocus: Array.isArray(rec.partialFocus) ? rec.partialFocus : [],
      createdAt: typeof rec.createdAt === 'number' ? rec.createdAt : undefined,
      updatedAt: typeof rec.updatedAt === 'number' ? rec.updatedAt : undefined,
    };
  });

  const theme = s.theme === 'system' || s.theme === 'light' || s.theme === 'dark' ? s.theme : 'system';
  const motion = typeof s.motion === 'boolean' ? s.motion : true;
  const remind = typeof s.remind === 'boolean' ? s.remind : true;
  const advance = s.advance === 0 || (typeof s.advance === 'number' && isFinite(s.advance)) ? (s.advance as number) : 5;
  const rawUser = s.user as Record<string, unknown> | null;
  const user =
    rawUser && typeof rawUser === 'object' && typeof rawUser.email === 'string' && rawUser.email
      ? {
          id: typeof rawUser.id === 'string' ? rawUser.id : undefined,
          email: rawUser.email,
          nickname: typeof rawUser.nickname === 'string' ? rawUser.nickname : '',
          avatar: typeof rawUser.avatar === 'number' ? rawUser.avatar : 0,
          avatarData: typeof rawUser.avatarData === 'string' ? rawUser.avatarData : '',
        }
      : null;

  const rawExam = s.exam as Record<string, unknown> | null;
  const exam =
    rawExam && typeof rawExam === 'object' && typeof rawExam.date === 'string' && rawExam.date
      ? { date: rawExam.date, label: typeof rawExam.label === 'string' && rawExam.label ? rawExam.label : '考研' }
      : null;

  const goalWeekly =
    typeof s.goalWeekly === 'number' && s.goalWeekly >= 0 && isFinite(s.goalWeekly) ? s.goalWeekly : 0;

  const objOrEmpty = <T>(val: unknown): Record<string, T> =>
    val && typeof val === 'object' && !Array.isArray(val) ? { ...(val as Record<string, T>) } : {};

  const summary = objOrEmpty<ChronosState['summary'][string]>(s.summary);
  Object.keys(summary).forEach((k) => {
    const v = summary[k];
    if (!v || typeof v !== 'object' || Array.isArray(v)) {
      delete summary[k];
      return;
    }
    summary[k] = {
      actual: typeof v.actual === 'number' && isFinite(v.actual) ? v.actual : 0,
      planned: typeof v.planned === 'number' && isFinite(v.planned) ? v.planned : 0,
      done: typeof v.done === 'number' ? v.done : 0,
      total: typeof v.total === 'number' ? v.total : 0,
      skipped: typeof v.skipped === 'number' ? v.skipped : 0,
      checked: !!v.checked,
      at: typeof v.at === 'number' ? v.at : undefined,
    };
  });

  const rawPomo = (s.pomo && typeof s.pomo === 'object' && !Array.isArray(s.pomo) ? s.pomo : {}) as Record<
    string,
    unknown
  >;
  const rawSessions = objOrEmpty<FocusSession[]>(rawPomo.sessions);
  const sessions: Record<string, FocusSession[]> = {};
  Object.keys(rawSessions).forEach((k) => {
    sessions[k] = dedupeFocusSessions(rawSessions[k]);
  });
  const mode = rawPomo.mode === 'up' ? 'up' : 'down';
  const preset = typeof rawPomo.preset === 'number' ? rawPomo.preset : 25;
  const phase = rawPomo.phase === 'break' ? 'break' : 'focus';
  const remain =
    mode === 'up'
      ? typeof rawPomo.remain === 'number' && rawPomo.remain >= 0
        ? rawPomo.remain
        : 0
      : typeof rawPomo.remain === 'number' && rawPomo.remain > 0
        ? rawPomo.remain
        : preset * 60;

  const schemaVersion = Math.max(
    CURRENT_SCHEMA_VERSION,
    Number.isInteger(s.schemaVersion) ? (s.schemaVersion as number) : CURRENT_SCHEMA_VERSION
  );

  return {
    schemaVersion,
    migrationFlags: objOrEmpty<boolean>(s.migrationFlags),
    theme,
    motion,
    remind,
    advance,
    template,
    days,
    summary,
    demo: !!s.demo,
    exam,
    goalWeekly,
    reviews: objOrEmpty<string>(s.reviews),
    milestones: objOrEmpty<number>(s.milestones),
    celebrated: objOrEmpty<boolean>(s.celebrated),
    pendingCelebration: objOrEmpty<boolean>(s.pendingCelebration),
    user,
    pomo: {
      mode,
      preset,
      auto: typeof rawPomo.auto === 'boolean' ? rawPomo.auto : false,
      sound: typeof rawPomo.sound === 'boolean' ? rawPomo.sound : true,
      sessions,
      phase,
      remain,
      running: typeof rawPomo.running === 'boolean' ? rawPomo.running : false,
      endAt: typeof rawPomo.endAt === 'number' ? rawPomo.endAt : null,
      startAt: typeof rawPomo.startAt === 'number' ? rawPomo.startAt : null,
      round: typeof rawPomo.round === 'number' ? rawPomo.round : 0,
      guard: typeof rawPomo.guard === 'boolean' ? rawPomo.guard : false,
      taskId: typeof rawPomo.taskId === 'string' && rawPomo.taskId ? rawPomo.taskId : null,
      taskTitle: typeof rawPomo.taskTitle === 'string' ? rawPomo.taskTitle : '',
      sessionStartAt: typeof rawPomo.sessionStartAt === 'number' ? rawPomo.sessionStartAt : null,
    },
  };
}
