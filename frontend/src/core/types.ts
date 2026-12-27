export type ThemeMode = 'system' | 'light' | 'dark';
export type EffectiveTheme = 'light' | 'dark';
export type TaskStatus = 'todo' | 'doing' | 'done' | 'skipped';
export type PomoMode = 'down' | 'up';
export type PomoPhase = 'focus' | 'break';

export interface TemplateItem {
  id: string;
  title: string;
  subject: string;
  start: number;
  end: number;
  note?: string;
  reminder?: boolean;
  advance?: number;
  flex?: boolean;
  priority?: number;
}

export interface TaskItem {
  id: string;
  templateId?: string | null;
  title: string;
  subject: string;
  start: number;
  end: number;
  note?: string;
  reminder?: boolean;
  advance?: number;
  flex?: boolean;
  priority?: number;
  status: TaskStatus;
  actual?: number;
  focusAcc?: number;
  focusStart?: number | null;
  pomoAcc?: number;
  pomoCount?: number;
  modified?: boolean;
  parent?: string | null;
  date?: string;
  carriedFrom?: string;
  resumeDone?: boolean;
}

export interface PartialFocus {
  sessionId: string;
  start: number;
  end: number;
  seconds: number;
  title: string;
}

export interface DayRecord {
  tasks: TaskItem[];
  partialFocus?: PartialFocus[];
  createdAt?: number;
  updatedAt?: number;
}

export interface DaySummary {
  actual: number;
  planned: number;
  done: number;
  total: number;
  skipped: number;
  checked: boolean;
  at?: number;
}

export interface FocusSession {
  sessionId: string;
  start: number;
  end: number;
  minutes?: number;
  seconds?: number;
  taskId?: string | null;
  title?: string;
}

export interface PomoState {
  mode?: PomoMode;
  preset: number;
  auto: boolean;
  sound: boolean;
  sessions: Record<string, FocusSession[]>;
  phase: PomoPhase;
  remain: number;
  running: boolean;
  endAt: number | null;
  startAt?: number | null;
  round: number;
  guard: boolean;
  taskId: string | null;
  taskTitle: string;
  sessionStartAt: number | null;
}

export interface ExamGoal {
  date: string;
  label: string;
}

export interface ChronosUser {
  id?: string;
  email: string;
  nickname?: string;
  avatar?: number;
  avatarData?: string;
}

export interface ChronosState {
  schemaVersion: number;
  migrationFlags?: Record<string, boolean>;
  theme: ThemeMode;
  motion: boolean;
  remind: boolean;
  advance: number;
  template: TemplateItem[];
  days: Record<string, DayRecord>;
  summary: Record<string, DaySummary>;
  demo?: boolean;
  exam: ExamGoal | null;
  goalWeekly: number;
  reviews: Record<string, string>;
  milestones: Record<string, number>;
  celebrated: Record<string, boolean>;
  pendingCelebration: Record<string, boolean>;
  pomo: PomoState;
  user: ChronosUser | null;
}

export interface StateBackupEntry {
  at: number;
  reason: string;
  state: ChronosState;
}

export interface SyncStatusInfo {
  status: string;
  error: string | null;
  pendingCount: number;
  lastSyncAt: number;
  retryAttempt: number;
  nextRetryAt: number | null;
}

export interface SyncDeviceInfo {
  device_id: string;
  acknowledged_seq: number;
  last_seen_at: number;
  app_version?: string;
  protocol_version?: number;
  revoked_at?: number | null;
  status: 'active' | 'dormant' | 'revoked';
}

export interface AppReleaseInfo {
  version: string;
  url: string;
  notes?: string;
  publishedAt?: number;
  mandatory?: number;
}

export interface NativeBridge {
  schedule?: (json: string) => void;
  refreshWidget?: () => void;
  permissionState?: () => string;
  requestNotificationPermission?: () => void;
  openNotificationSettings?: () => void;
  openExactAlarmSettings?: () => void;
  consumePending?: () => string | null;
  consumeOverlay?: () => string | null;
  haptic?: (type: string) => void;
  share?: (text: string) => void;
  exportFile?: (name: string, content: string) => void;
  setTheme?: (theme: string) => void;
  appVersion?: () => string;
  saveState?: (json: string) => void;
  loadState?: () => string | null;
  clearState?: () => void;
  usageAccessGranted?: () => boolean;
  overlayGranted?: () => boolean;
  openUsageAccessSettings?: () => void;
  openOverlaySettings?: () => void;
  consumeGuardGiveUp?: () => boolean;
  startFocusGuard?: (json: string) => void;
  guardRunning?: () => boolean;
  stopFocusGuard?: () => void;
}

export interface ChronosCloudApi {
  enabled: () => boolean;
  hasSession: () => boolean;
  sessionUser: () => ChronosUser | null;
  sendCode: (email: string) => Promise<{ mode: string }>;
  verify: (email: string, code: string) => Promise<{ user: ChronosUser }>;
  logout: () => Promise<void>;
  updateProfile: (profile: { nickname: string; avatar: number; avatarData: string }) => Promise<{ user: ChronosUser }>;
  feedback: (body: string) => Promise<{ ok: boolean }>;
  latest: () => Promise<{ release: AppReleaseInfo | null }>;
  queueState: (nextState: Omit<ChronosState, 'user'>) => void;
  init: (hooks: { get: () => Omit<ChronosState, 'user'>; apply: (next: ChronosState, immediate?: boolean) => void }) => void;
  isSyncing: () => boolean;
  getSyncStatus: () => SyncStatusInfo;
  devices: () => Promise<{ devices: SyncDeviceInfo[]; idleTtlMs: number }>;
  revokeDevice: (id: string) => Promise<{ ok: boolean }>;
  syncNow: () => Promise<unknown>;
}

declare global {
  interface Window {
    Native?: NativeBridge;
    ChronosCloud?: ChronosCloudApi;
    ChronosReport?: {
      report: (kind?: string, err?: unknown, extra?: Record<string, unknown>) => void;
      enabled: () => boolean;
    };
    CHRONOS_API_BASE?: string;
    CHRONOS_APP_VERSION?: string;
    __applyInsets?: (top: number, bottom: number, ime: number) => void;
    __onNativeResume?: () => void;
    __backToHome?: () => string;
    __handleBack?: () => string;
    __openTask?: (id: string) => void;
  }
}
