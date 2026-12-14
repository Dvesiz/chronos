/* =========================================================
   时序 · Chronos — app logic
   ========================================================= */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const STORE = 'chronos.state.v1';
const STATE_META_KEY = 'chronos.state.meta.v1';
const LOCAL_REVISION_KEY = 'chronos.state.local-revision.v1';
const N = () => (window.Native ? window.Native : null);

/* ---------------- 工具 ---------------- */
const pad = n => String(n).padStart(2, '0');
const dateKey = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60; };
const hm = m => { const v = Math.max(0, Math.round(m)); return `${pad(Math.floor(v / 60))}:${pad(v % 60)}`; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const DOW = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const DOW_CN = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function humanSec(sec) {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
  if (h && m) return `${h} 小时 ${m} 分`;
  if (h) return `${h} 小时`;
  return `${m} 分钟`;
}
function clockStr(sec) {
  sec = Math.max(0, Math.floor(sec));
  return `${pad(Math.floor(sec / 3600))}:${pad(Math.floor((sec % 3600) / 60))}:${pad(sec % 60)}`;
}
const hours = sec => (sec / 3600);
function hText(sec) {
  const h = sec / 3600;
  if (h <= 0) return '0h';
  return (h >= 10 ? h.toFixed(0) : h.toFixed(1)) + 'h';
}

const SUBJECTS = {
  '工作': '#3478f6',
  '学习': '#af52de',
  '阅读': '#34c759',
  '运动': '#ff9f0a',
  '休息': '#8e8e93',
  '其他': '#8e8e93'
};
const subjectColor = s => SUBJECTS[s] || '#8e8e93';

/** 柱状图配色：让每根柱子有各自的色彩 */
const BAR_GRADS = [
  ['#ffb26b', '#ff7a1f'], ['#7ec8ff', '#3478f6'], ['#b39bff', '#7b52dd'],
  ['#6ee7a8', '#1fae6e'], ['#ffd166', '#f59e0b'], ['#ff9ec4', '#f43f75'],
  ['#7de0ea', '#1a9ec0'], ['#a8d94a', '#65a30d']
];
const barGrad = i => BAR_GRADS[((i % BAR_GRADS.length) + BAR_GRADS.length) % BAR_GRADS.length];

const STATUS_TEXT = { todo: '待开始', doing: '进行中', done: '已完成', skipped: '已跳过' };

/* ---------------- 默认模板：仅一个示例时段，供新用户参考 ---------------- */
function defaultTemplate() {
  return [
    { id: 't1', title: '示例 · 深度工作', subject: '工作', start: 540, end: 600, note: '这是一个示例时段 · 点「编辑计划」改成你自己的安排', reminder: true, advance: 5, flex: true, priority: 2 }
  ];
}

var CURRENT_SCHEMA_VERSION = 3;
var STATE_MIGRATIONS = {
  1: state => ({ ...state, schemaVersion: 2 }),
  2: state => ({ ...state, schemaVersion: 3, migrationFlags: { ...(state.migrationFlags || {}), indexedDbReady: false } })
};
var STATE_DB = 'chronos-state-v1';
var stateDbPromise = null;
var stateWriteChain = Promise.resolve();

function indexedDbApi() {
  try { return typeof window !== 'undefined' && window.indexedDB ? window.indexedDB : null; } catch (e) { return null; }
}

function openStateDb() {
  var indexedDb = indexedDbApi();
  if (!indexedDb) return Promise.resolve(null);
  if (stateDbPromise) return stateDbPromise;
  stateDbPromise = new Promise(function (resolve) {
    try {
      var req = indexedDb.open(STATE_DB, 1);
      req.onupgradeneeded = function () {
        var names = req.result.objectStoreNames;
        if (!names || typeof names.contains !== 'function' || !names.contains('state')) {
          req.result.createObjectStore('state', { keyPath: 'key' });
        }
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { resolve(null); };
    } catch (e) { resolve(null); }
  });
  return stateDbPromise;
}

function readStateIndexedDb(db) {
  if (!db) return Promise.resolve(null);
  return new Promise(function (resolve) {
    try {
      var req = db.transaction('state', 'readonly').objectStore('state').get('current');
      req.onsuccess = function () { resolve(req.result || null); };
      req.onerror = function () { resolve(null); };
    } catch (e) { resolve(null); }
  });
}

function saveStateIndexedDb(snapshot, savedAt, localRevision) {
  var copy;
  try { copy = JSON.parse(JSON.stringify(snapshot)); } catch (e) { return Promise.resolve(false); }
  stateWriteChain = stateWriteChain.catch(function () {}).then(function () {
    return openStateDb().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction('state', 'readwrite');
          tx.objectStore('state').put({ key: 'current', state: copy, savedAt: savedAt || Date.now(), localRevision: Number(localRevision || 0), schemaVersion: copy.schemaVersion || CURRENT_SCHEMA_VERSION });
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
          tx.onabort = function () { resolve(false); };
        } catch (e) { resolve(false); }
      });
    });
  });
  return stateWriteChain;
}

function clearStateIndexedDb() {
  stateWriteChain = stateWriteChain.catch(function () {}).then(function () {
    return openStateDb().then(function (db) {
      if (!db) return false;
      return new Promise(function (resolve) {
        try {
          var tx = db.transaction('state', 'readwrite');
          tx.objectStore('state').delete('current');
          tx.oncomplete = function () { resolve(true); };
          tx.onerror = function () { resolve(false); };
          tx.onabort = function () { resolve(false); };
        } catch (e) { resolve(false); }
      });
    });
  });
  return stateWriteChain;
}

function storedStateMeta() {
  try { return JSON.parse(localStorage.getItem(STATE_META_KEY) || 'null') || {}; } catch (e) { return {}; }
}
function stateFingerprint(value) {
  let text = '';
  try { text = JSON.stringify(value) || ''; } catch (e) { return ''; }
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16);
}
function localRevision() {
  try { return Number(localStorage.getItem(LOCAL_REVISION_KEY) || 0); } catch (e) { return 0; }
}

/* ---------------- 状态 ---------------- */
let state = loadState();

function cloudState() {
  const { user, ...data } = state;
  return data;
}

function cloudAccount() {
  const cloud = window.ChronosCloud;
  const user = cloud && cloud.sessionUser ? cloud.sessionUser() : null;
  return user && state.user && state.user.email === user.email ? state.user : user;
}

function applyCloudState(nextState, immediate) {
  if (!nextState || typeof nextState !== 'object') return;
  const user = cloudAccount();
  state = normalizeState(nextState);
  state.user = user;
  applyTheme();
  const themeControl = $('#setTheme');
  if (themeControl) themeControl.value = state.theme;
  // 云端旧快照可能携带历史模板重复项，应用前先迁移今日计划，
  // 否则每次同步都会把旧模板再次叠加回来。
  dedupeTodayTemplateTasks(todayKey());
  save(!!immediate);
  renderAccountUI();
  renderHome();
  refreshStats();
}

function initCloudSync() {
  if (!window.ChronosCloud) return;
  if (window.ChronosCloud.hasSession()) state.user = cloudAccount();
  window.ChronosCloud.init({
    get: cloudState,
    apply: applyCloudState
  });
}

function queueCloudSync() {
  if (window.ChronosCloud && window.ChronosCloud.queueState) window.ChronosCloud.queueState(cloudState());
}

function loadState() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) { s = null; }
  return normalizeState(s);
}

async function loadStateAsync() {
  // 使用 Web Locks 保护读取，防止多标签页竞态条件
  if (navigator.locks) {
    return new Promise((resolve) => {
      navigator.locks.request('chronos-state-load', { mode: 'shared', ifAvailable: false }, async (lock) => {
        if (!lock) {
          // Web Locks 不可用时降级方案：直接读取
          const fallback = loadState();
          resolve(normalizeState(fallback));
          return;
        }
        
        const db = await openStateDb();
        const record = await readStateIndexedDb(db);
        const fallback = loadState();
        let rawLocal = null;
        try { rawLocal = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) {}
        const meta = storedStateMeta();
        const localSavedAt = Number(meta.savedAt || 0);
        const indexedSavedAt = Number(record && record.savedAt || 0);
        const localChangedOutsideSave = !!(rawLocal && meta.fingerprint && stateFingerprint(rawLocal) !== meta.fingerprint);
        
        if (record && record.state && !localChangedOutsideSave && (!rawLocal || indexedSavedAt >= localSavedAt)) {
          resolve(normalizeState(record.state));
          return;
        }
        
        const savedAt = Date.now();
        saveStateIndexedDb(fallback, savedAt, localRevision()).catch(() => {});
        try { localStorage.setItem(STATE_META_KEY, JSON.stringify({ savedAt, localRevision: localRevision(), schemaVersion: fallback.schemaVersion, fingerprint: stateFingerprint(fallback) })); } catch (e) {}
        resolve(normalizeState(fallback));
      });
    });
  } else {
    // 降级方案：Web Locks 不支持时直接读取（无多标签页保护）
    const db = await openStateDb();
    const record = await readStateIndexedDb(db);
    const fallback = loadState();
    let rawLocal = null;
    try { rawLocal = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) {}
    const meta = storedStateMeta();
    const localSavedAt = Number(meta.savedAt || 0);
    const indexedSavedAt = Number(record && record.savedAt || 0);
    const localChangedOutsideSave = !!(rawLocal && meta.fingerprint && stateFingerprint(rawLocal) !== meta.fingerprint);
    if (record && record.state && !localChangedOutsideSave && (!rawLocal || indexedSavedAt >= localSavedAt)) {
      return normalizeState(record.state);
    }
    const savedAt = Date.now();
    saveStateIndexedDb(fallback, savedAt, localRevision()).catch(() => {});
    try { localStorage.setItem(STATE_META_KEY, JSON.stringify({ savedAt, localRevision: localRevision(), schemaVersion: fallback.schemaVersion, fingerprint: stateFingerprint(fallback) })); } catch (e) {}
    return fallback;
  }
}

function migrateState(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { schemaVersion: CURRENT_SCHEMA_VERSION };
  }
  
  let state = input;
  let version = Number.isInteger(state.schemaVersion) ? state.schemaVersion : 1;
  
  // 不程序颜的数据（未来版本）：保持原样，不下较
  // 以便新客户端登录时可以恪谨地读取这些数据
  if (version > CURRENT_SCHEMA_VERSION) {
    return state;  // 原样返回，保留所有字段以供新客户端使用
  }
  
  // 检查迁移链完整性
  while (version < CURRENT_SCHEMA_VERSION) {
    const migrate = STATE_MIGRATIONS[version];
    
    if (typeof migrate !== 'function') {
      // 迁移函数缺失 = 程序员错误，应该在开发时发现
      const error = `Missing migration from v${version} to v${version + 1}. This is a development error.`;
      console.error(`[Chronos] ${error}`);
      
      // 在生产环境：宁可重置也不要让用户继续用不完整的数据
      if (window.ChronosReport) {
        window.ChronosReport.report('migration_incomplete', new Error(error), {
          currentVersion: version,
          targetVersion: CURRENT_SCHEMA_VERSION
        });
      }
      
      // 重置为默认状态（保留 user 信息）
      const user = state.user;
      state = { schemaVersion: CURRENT_SCHEMA_VERSION, user };
      return state;
    }
    
    try {
      state = migrate(state);
      version = state.schemaVersion;
      
      // 验证迁移后的版本号是否有效
      if (!Number.isInteger(version)) {
        throw new Error(`Migration v${version - 1} didn't set valid schemaVersion`);
      }
      
      if (version < CURRENT_SCHEMA_VERSION && !STATE_MIGRATIONS[version]) {
        throw new Error(`Migration produced invalid version ${version}, no migration path forward`);
      }
    } catch (e) {
      console.error(`[Chronos] Migration v${version - 1} failed:`, e);
      
      if (window.ChronosReport) {
        window.ChronosReport.report('migration_failed', e, {
          fromVersion: version - 1,
          toVersion: version
        });
      }
      
      // 迁移失败：保留 user，重置其他
      const user = state.user;
      state = { schemaVersion: CURRENT_SCHEMA_VERSION, user };
      return state;
    }
  }
  
  return state;
}

// 新增：迁移测试（可在启动时或开发环境运行）
function validateMigrationPath() {
  const versions = Object.keys(STATE_MIGRATIONS).map(Number).sort((a, b) => a - b);
  
  // 检查迁移链是否连续
  for (let i = 0; i < versions.length; i++) {
    const v = versions[i];
    const nextV = v + 1;
    
    if (nextV < CURRENT_SCHEMA_VERSION && !STATE_MIGRATIONS[nextV]) {
      console.error(`[Chronos] Migration path broken: v${v} → v${nextV} missing`);
      return false;
    }
  }
  
  // 模拟从 v1 到最新版本的迁移
  let testState = { schemaVersion: 1, days: {} };
  for (let v = 1; v < CURRENT_SCHEMA_VERSION; v++) {
    const migrate = STATE_MIGRATIONS[v];
    if (!migrate) {
      console.error(`[Chronos] Cannot find migration from v${v}`);
      return false;
    }
    
    try {
      testState = migrate(testState);
      if (testState.schemaVersion !== v + 1) {
        console.error(`[Chronos] Migration v${v} didn't increment version correctly`);
        return false;
      }
    } catch (e) {
      console.error(`[Chronos] Migration v${v} threw error:`, e);
      return false;
    }
  }
  
  if (testState.schemaVersion !== CURRENT_SCHEMA_VERSION) {
    console.error(`[Chronos] Final version ${testState.schemaVersion} doesn't match CURRENT_SCHEMA_VERSION ${CURRENT_SCHEMA_VERSION}`);
    return false;
  }
  
  console.log(`[Chronos] Migration path validated: v1 → v${CURRENT_SCHEMA_VERSION}`);
  return true;
}

/** 把任意来源的数据补全成可用的 state（本地读取 / 导入共用） */
function normalizeState(s) {
  s = migrateState(s);
  // schemaVersion=3：迁移只补结构字段，不覆盖用户已有业务数据；重复执行无副作用。
  // 只有「完全没有存档」才回退到默认值：模板被删空是合法状态，
  // 不能因此把 days / 番茄记录等历史数据一起丢掉。
  if (!s || typeof s !== 'object' || Array.isArray(s)) {
    s = {
      theme: 'system',
      motion: true,
      remind: true,
      advance: 5,
      template: defaultTemplate(),
      days: {},
      demo: false
    };
  }
  if (!Array.isArray(s.template)) s.template = defaultTemplate();
  s.template = s.template.filter(t => t && typeof t === 'object' && isFinite(t.start) && isFinite(t.end));
  s.days = s.days || {};
  if (!['system', 'light', 'dark'].includes(s.theme)) s.theme = 'system';
  // 导入的数据可能不干净：丢掉坏记录，别让后面的渲染直接崩掉
  Object.keys(s.days).forEach(k => {
    const rec = s.days[k];
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) { delete s.days[k]; return; }
    if (!Array.isArray(rec.tasks)) {
      const tasks = rec.tasks && typeof rec.tasks === 'object' ? rec.tasks : {};
      rec.tasks = Object.entries(tasks)
        .filter(([key, task]) => key.startsWith('@id:') && task && typeof task.id === 'string' && key === '@id:' + task.id)
        .map(([, task]) => task);
    }
    rec.tasks = rec.tasks.filter(t => t && typeof t === 'object' && isFinite(t.start) && isFinite(t.end));
    if (!Array.isArray(rec.partialFocus)) rec.partialFocus = [];
  });
  if (typeof s.motion !== 'boolean') s.motion = true;
  if (typeof s.remind !== 'boolean') s.remind = true;
  if (!s.advance && s.advance !== 0) s.advance = 5;
  if (!s.user || typeof s.user !== 'object' || !s.user.email) s.user = null;

  // 目标 / 复盘 / 里程碑
  s.exam = (s.exam && s.exam.date) ? { date: s.exam.date, label: s.exam.label || '考研' } : null;
  if (typeof s.goalWeekly !== 'number' || s.goalWeekly < 0 || !isFinite(s.goalWeekly)) s.goalWeekly = 0;
  if (!s.reviews || typeof s.reviews !== 'object' || Array.isArray(s.reviews)) s.reviews = {};
  if (!s.milestones || typeof s.milestones !== 'object' || Array.isArray(s.milestones)) s.milestones = {};
  if (!s.celebrated || typeof s.celebrated !== 'object' || Array.isArray(s.celebrated)) s.celebrated = {};
  if (!s.pendingCelebration || typeof s.pendingCelebration !== 'object' || Array.isArray(s.pendingCelebration)) s.pendingCelebration = {};
  s.schemaVersion = Math.max(CURRENT_SCHEMA_VERSION, Number.isInteger(s.schemaVersion) ? s.schemaVersion : CURRENT_SCHEMA_VERSION);

  // 超窗日期的每日汇总（明细只留 DETAIL_DAYS 天，更早的压到这里）
  // 导入 / 云端下发都必须保留，否则年度趋势会丢
  if (!s.summary || typeof s.summary !== 'object' || Array.isArray(s.summary)) s.summary = {};
  Object.keys(s.summary).forEach(k => {
    const v = s.summary[k];
    if (!v || typeof v !== 'object' || Array.isArray(v)) { delete s.summary[k]; return; }
    if (typeof v.actual !== 'number' || !isFinite(v.actual)) v.actual = 0;
    if (typeof v.planned !== 'number' || !isFinite(v.planned)) v.planned = 0;
    if (typeof v.done !== 'number') v.done = 0;
    if (typeof v.total !== 'number') v.total = 0;
    if (typeof v.skipped !== 'number') v.skipped = 0;
    v.checked = !!v.checked;
  });

  // 番茄钟
  s.pomo = s.pomo || {};
  const p = s.pomo;
  if (p.mode !== 'up') p.mode = 'down';   // 计时方向：down 倒计时 / up 正计时
  if (typeof p.preset !== 'number') p.preset = 25;
  if (typeof p.auto !== 'boolean') p.auto = false;
  if (typeof p.sound !== 'boolean') p.sound = true;
  if (!p.sessions || typeof p.sessions !== 'object') p.sessions = {};
  Object.keys(p.sessions).forEach(k => { p.sessions[k] = dedupeFocusSessions(p.sessions[k]); });
  if (p.phase !== 'break') p.phase = 'focus';
  if (typeof p.remain !== 'number' || p.remain <= 0) p.remain = p.preset * 60;
  if (typeof p.running !== 'boolean') p.running = false;
  if (!p.endAt) p.endAt = null;
  if (typeof p.round !== 'number') p.round = 0;
  if (typeof p.guard !== 'boolean') p.guard = false;
  if (!p.taskId) p.taskId = null;
  if (typeof p.taskTitle !== 'string') p.taskTitle = '';
  if (!p.sessionStartAt) p.sessionStartAt = null;
  return s;
}

/** 导入导出的 JSON：覆盖当前数据，先在本机留一份备份 */
function importState(raw) {
  let obj = raw;
  if (obj && typeof obj === 'object' && obj.app === 'Chronos' && obj.state) obj = obj.state;
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('文件内容不是有效的 JSON 数据');
  if (!obj.days && !Array.isArray(obj.template)) throw new Error('缺少计划或学习记录');
  if (!confirm('导入会覆盖当前全部数据（计划、统计、设置），确定继续吗？')) return null;
  saveBackupSnapshot(state, 'import');
  state = normalizeState(obj);
  save(true);
  return state;
}

let saveTimer = null;
const BACKUPS_KEY = 'chronos.state.backups.v1';
const MAX_BACKUPS = 5;

function saveBackupSnapshot(snapshot, reason) {
  try {
    const current = JSON.parse(localStorage.getItem(BACKUPS_KEY) || '[]');
    const next = [{ at: Date.now(), reason: reason || 'manual', state: JSON.parse(JSON.stringify(snapshot)) }, ...current]
      .filter((item, index, all) => item && item.state && index < MAX_BACKUPS);
    localStorage.setItem(BACKUPS_KEY, JSON.stringify(next));
    return true;
  } catch (e) {
    try { toast('本地备份失败，请立即导出数据'); } catch (ignored) {}
    return false;
  }
}

/** 逐日明细保留天数；更早的日期只留每日汇总（见 summary 字段） */
const DETAIL_DAYS = 120;

/**
 * 把超出明细窗口的日期压缩成「每日汇总」，永久保留。
 *
 * 旧实现直接 delete 掉第 121 天及更早的数据：用户用满 4 个月后，
 * 最早的记录被静默删除，年度回顾做不了 —— 这对「长期规划」定位是矛盾的。
 * 现在改为：明细只留 DETAIL_DAYS 天，更早的只保留 total/完成数/打卡，
 * 体积几乎不增长，但年度趋势能看。
 */
function compactDays() {
  const keys = Object.keys(state.days).sort();
  if (keys.length <= DETAIL_DAYS) return;
  state.summary = state.summary || {};
  const drop = keys.slice(0, keys.length - DETAIL_DAYS);
  drop.forEach(k => {
    const rec = state.days[k];
    if (rec) {
      const s = daySummary(rec);
      // 已经有汇总且更新更晚就不覆盖
      const prev = state.summary[k];
      if (!prev || !(prev.at >= (rec.updatedAt || 0))) {
        state.summary[k] = {
          actual: s.actual,
          planned: s.planned,
          done: s.done,
          total: s.total,
          skipped: s.skipped || 0,
          checked: !!state.celebrated[k],
          at: rec.updatedAt || 0
        };
      }
    }
    delete state.days[k];
  });
}

function save(immediate) {
  const doSave = () => {
    // 在 exclusive 模式下写入，确保同时只有一个标签页在写
    if (navigator.locks) {
      navigator.locks.request('chronos-state-save', { mode: 'exclusive', ifAvailable: false }, (lock) => {
        if (!lock) {
          // Web Locks 不可用时直接执行写入
          performSave();
          return;
        }
        performSave();
      });
    } else {
      performSave();
    }
  };
  
  const performSave = () => {
    compactDays();
    const keys = Object.keys(state.days).sort();
    const cutoff = keys.length ? keys[0] : dateKey(addDays(new Date(), -DETAIL_DAYS));
    // 番茄明细同样只留明细窗口；汇总里已经记了当天投入，不影响历史趋势
    const sessions = (state.pomo && state.pomo.sessions) || {};
    Object.keys(sessions).forEach(k => { if (k < cutoff) delete sessions[k]; });
    Object.keys(state.reviews || {}).forEach(k => { if (k < cutoff) delete state.reviews[k]; });
    Object.keys(state.celebrated || {}).forEach(k => { if (k < cutoff) delete state.celebrated[k]; });
    Object.keys(state.pendingCelebration || {}).forEach(k => { if (k < cutoff) delete state.pendingCelebration[k]; });
    const savedAt = Date.now();
    const nextLocalRevision = localRevision() + 1;
    try {
      localStorage.setItem(STORE, JSON.stringify(state));
      localStorage.setItem(STATE_META_KEY, JSON.stringify({ savedAt, localRevision: nextLocalRevision, schemaVersion: state.schemaVersion, fingerprint: stateFingerprint(state) }));
      localStorage.setItem(LOCAL_REVISION_KEY, String(nextLocalRevision));
    } catch (e) {
      toast('本地保存失败，请立即导出数据');
      if (window.ChronosReport) window.ChronosReport.report('local_storage', e, { where: 'save' });
    }
    saveStateIndexedDb(state, savedAt, nextLocalRevision).catch(() => {});
    const n = N();
    if (n && n.saveState) {
      try { n.saveState(JSON.stringify(state)); } catch (e) {}
    }
    syncNative();
    queueCloudSync();
  };
  if (immediate) { clearTimeout(saveTimer); doSave(); return; }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(doSave, 180);
}

/* ---------------- 当日任务 ---------------- */
function newSessionId() {
  return `s-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function cloneTask(t, dateK) {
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
    date: dateK
  };
}

function dedupeTodayTemplateTasks(dateK = todayKey()) {
  const rec = state.days[dateK];
  if (!rec || !Array.isArray(rec.tasks)) return false;
  const seen = new Map();
  const removed = new Set();
  const rank = t => ((t.status === 'done' || t.status === 'skipped') ? 4 : 0)
    + (t.modified ? 2 : 0) + ((t.focusAcc || 0) + (t.pomoAcc || 0) > 0 ? 1 : 0);
  const next = [];
  rec.tasks.forEach(task => {
    if (!task.templateId) { next.push(task); return; }
    const previous = seen.get(task.templateId);
    if (!previous) { seen.set(task.templateId, task); next.push(task); return; }
    if (rank(task) > rank(previous)) {
      const index = next.indexOf(previous);
      if (index >= 0) next[index] = task;
      seen.set(task.templateId, task);
      removed.add(previous.id);
    } else {
      removed.add(task.id);
    }
  });
  if (!removed.size) return false;
  rec.tasks = next;
  return true;
}

function ensureToday() {
  const k = dateKey(new Date());
  if (!state.days[k]) {
    state.days[k] = {
      tasks: state.template.map(t => cloneTask(t, k)),
      createdAt: Date.now()
    };
    // 单独记录自动生成的计划，随后对任务的修改按字段同步。
    queueCloudSync();
    save();
  } else if (dedupeTodayTemplateTasks(k)) {
    save();
  }
  return state.days[k];
}

const todayRec = () => state.days[dateKey(new Date())];
const todayKey = () => dateKey(new Date());
function pomoStartKey() {
  const p = state.pomo;
  if (p.sessionStartAt) return dateKey(new Date(p.sessionStartAt));
  return p.startAt ? dateKey(new Date(p.startAt)) : todayKey();
}
function pomoStartRec() { return state.days[pomoStartKey()] || null; }

/**
 * 跨天结算：昨天及更早仍在跑的计时按当天 0 点截止并停下。
 * 否则 focusStart 会一直留着，昨天/前天的「实际投入」随时间无限增长。
 */
function settleStaleTimers() {
  const today = todayKey();
  let changed = false;
  Object.keys(state.days).forEach(k => {
    if (k >= today) return;
    const rec = state.days[k];
    const dayEnd = parseKey(k).getTime() + 86400000;
    (rec.tasks || []).forEach(t => {
      if (!t.focusStart) return;
      const end = Math.min(Date.now(), dayEnd);
      t.focusAcc = (t.focusAcc || 0) + Math.max(0, (end - t.focusStart) / 1000);
      t.focusStart = null;
      t.resumeDone = false;
      changed = true;
    });
  });
  if (changed) save();
}

/* ---------------- 遗留任务顺延 ---------------- */
const CARRY_LOOKBACK = 3;

/** 最近几天没做完、也没处理过的任务 */
function leftovers() {
  const today = todayKey();
  const out = [];
  Object.keys(state.days).sort().reverse().forEach(k => {
    if (k >= today) return;
    if ((parseKey(today) - parseKey(k)) / 86400000 > CARRY_LOOKBACK) return;
    (state.days[k].tasks || []).forEach(t => {
      if (t.status !== 'todo' && t.status !== 'doing') return;
      if (t.movedTo) return;
      out.push({ date: k, task: t });
    });
  });
  return out.slice(0, 12);
}

const dayLabel = k => {
  const diff = Math.round((parseKey(todayKey()) - parseKey(k)) / 86400000);
  return diff === 1 ? '昨天' : diff === 2 ? '前天' : `${monthDay(k)}`;
};

/** 在今天的空闲时段里给遗留任务找位置，尽量不重叠、不超过 23:55 */
function allocateSlots(items) {
  const rec = todayRec();
  const busy = (rec ? rec.tasks : [])
    .filter(t => t.status !== 'skipped')
    .map(t => ({ s: t.start, e: taskEnd(t) }))
    .sort((a, b) => a.s - b.s);
  const dayStart = 8 * 60;
  const dayEnd = 23 * 60 + 55;
  let cursor = Math.max(dayStart, Math.ceil(nowMin() / 5) * 5);
  const out = [];
  items.forEach(({ task }) => {
    const want = Math.max(15, Math.round(taskDur(task)));
    let start = cursor;
    let dur = want;
    let placed = false;
    while (start + dur <= dayEnd) {
      const hit = busy.find(b => start < b.e && start + dur > b.s);
      if (!hit) { placed = true; break; }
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

function carryToToday(entries) {
  const rec = todayRec();
  if (!rec || !entries.length) return;
  const slots = allocateSlots(entries);
  const k = todayKey();
  rec.tasks = rec.tasks || [];
  let shortened = 0;
  entries.forEach(({ date, task }, i) => {
    const slot = slots[i];
    if (slot.shortened) shortened++;
    const copy = cloneTask(task, k);
    copy.id = 'c' + Date.now().toString(36) + i + Math.random().toString(36).slice(2, 5);
    copy.start = slot.start;
    copy.end = slot.end;
    copy.note = (task.note || '').trim() || ('遗留自 ' + dayLabel(date));
    if (slot.shortened) copy.note += '（今天空档不足，已压缩）';
    copy.carriedFrom = date;
    copy.modified = true;
    rec.tasks.push(copy);
    task.movedTo = k;
  });
  rec.tasks.sort((a, b) => a.start - b.start);
  save(true);
  renderHome();
  toast(shortened
    ? `已排入 ${entries.length} 项 · ${shortened} 项因空档不足被压缩`
    : `已把 ${entries.length} 项排进今天`);
}

function dropLeftovers(entries) {
  entries.forEach(({ task }) => { task.movedTo = 'dropped'; });
  save(true);
  renderHome();
  toast('已标记为不补');
}

function renderCarryBanner() {
  const el = $('#leftoverRow');
  if (!el) return;
  const list = leftovers();
  if (!list.length) { el.hidden = true; return; }
  const mins = list.reduce((a, { task }) => a + Math.max(15, Math.round(taskDur(task))), 0);
  el.hidden = false;
  el.innerHTML = `<span class="lb-dot"></span><b>${list.length} 项遗留</b><span>${humanSec(mins * 60)} · 排到今天</span>`;
}

function openLeftoverSheet() {
  const list = leftovers();
  if (!list.length) { toast('没有遗留任务'); return; }
  const rows = list.map(({ date, task }, i) => `
    <div class="row">
      <div class="row-icon" style="background:var(--warn-soft);color:var(--warn);box-shadow:none">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 1.8"/></svg>
      </div>
      <div class="row-body">
        <div class="row-title">${esc(task.title)}</div>
        <div class="row-sub">${dayLabel(date)} · ${Math.round(taskDur(task))} 分钟${task.subject ? ' · ' + esc(task.subject) : ''}</div>
      </div>
      <button class="pill-btn" data-pick="${i}">排入</button>
    </div>`).join('');

  openSheet(`
    <div class="sheet-head">
      <div style="flex:1">
        <div class="sheet-eyebrow">CARRY OVER · 遗留</div>
        <h2 class="sheet-title">还没做完的</h2>
        <div class="sheet-meta">排进今天会把时间接在今天已有的安排之后，不覆盖原计划</div>
      </div>
      <button class="sheet-close" aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    </div>
    <div class="list-card" style="margin-top:14px">${rows}</div>
    <div class="sheet-actions">
      <button class="btn btn-ghost" style="flex:1" id="lvDrop">都不补了</button>
      <button class="btn btn-primary" style="flex:1" id="lvAll">全部排到今天</button>
    </div>`, panel => {
    panel.querySelectorAll('[data-pick]').forEach(btn => {
      btn.addEventListener('click', () => {
        haptic('light');
        const i = Number(btn.dataset.pick);
        carryToToday([list[i]]);
        closeSheet();
      });
    });
    $('#lvAll', panel).addEventListener('click', () => { haptic('light'); carryToToday(list); closeSheet(); });
    $('#lvDrop', panel).addEventListener('click', () => { dropLeftovers(list); closeSheet(); });
  });
}

/* ---------------- 每日复盘 / 周报 ---------------- */
const todayReview = () => state.reviews[todayKey()] || null;

function renderReviewBar() {
  const el = $('#reviewBar');
  if (!el) return;
  const rv = todayReview();
  if (!rv && new Date().getHours() < 19) { el.hidden = true; return; }
  el.hidden = false;
  el.classList.toggle('is-done', !!rv);
  el.innerHTML = rv
    ? `<span class="rv-label">今日复盘</span><span class="rv-text">${esc(rv.text)}</span>`
    : `<span class="rv-label">今日复盘</span><span class="rv-text">今天最值钱的一段是什么？</span><span class="rv-go">写一句 →</span>`;
}

function openReviewSheet() {
  const k = todayKey();
  const cur = (state.reviews[k] || {}).text || '';
  openSheet(`
    <div class="sheet-head">
      <div style="flex:1">
        <div class="sheet-eyebrow">REVIEW · ${k}</div>
        <h2 class="sheet-title">今天的一句话</h2>
        <div class="sheet-meta">写给明天的自己 · 最多 140 字</div>
      </div>
      <button class="sheet-close" aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    </div>
    <div class="form">
      <div class="field field-col">
        <label>复盘</label>
        <textarea id="rvText" maxlength="140" placeholder="例如：上午刷真题效率最高，晚上背单词一直走神。">${esc(cur)}</textarea>
      </div>
    </div>
    <div class="sheet-actions">
      <button class="btn btn-primary" id="rvSave">保存复盘</button>
    </div>`, panel => {
    const ta = $('#rvText', panel);
    setTimeout(() => ta.focus(), 300);
    $('#rvSave', panel).addEventListener('click', () => {
      const text = ta.value.trim();
      if (!text) { toast('写一句再保存'); return; }
      state.reviews[k] = { text, at: Date.now() };
      save(true);
      closeSheet();
      renderHome();
      toast('复盘已记下');
    });
  });
}

function weeklyText() {
  const keys = lastDays(7);
  const sums = keys.map(k => daySummary(state.days[k]));
  const total = sums.reduce((a, s) => a + s.actual, 0);
  const done = sums.reduce((a, s) => a + s.done, 0);
  const totalCount = sums.reduce((a, s) => a + s.total, 0);
  const rate = totalCount ? Math.round(done / totalCount * 100) : 0;
  const active = keys.filter(k => state.days[k]).length || 1;
  const pomo = keys.reduce((a, k) => a + dedupeFocusSessions(state.pomo.sessions[k] || []).length, 0);
  const cats = categoryTotals(keys);
  let bestIdx = 0;
  sums.forEach((s, i) => { if (s.actual > sums[bestIdx].actual) bestIdx = i; });
  const best = sums[bestIdx] && sums[bestIdx].actual > 0
    ? `${monthDay(keys[bestIdx])} ${weekDay(keys[bestIdx])} · ${hText(sums[bestIdx].actual)}`
    : '——';
  const reviews = keys
    .filter(k => state.reviews[k] && state.reviews[k].text)
    .map(k => `${monthDay(k)}  ${state.reviews[k].text}`);

  return [
    '时序 · 本周复盘',
    `${monthDay(keys[0])} — ${monthDay(keys[6])}`,
    '',
    `投入 ${hText(total)} · 日均 ${hText(total / active)}`,
    `完成率 ${rate}%（${done}/${totalCount} 个时段）`,
    `番茄 ${pomo} 个 · 连续坚持 ${calcStreak()} 天`,
    `最多投入 ${cats[0] ? cats[0].s + ' · ' + hText(cats[0].sec) : '——'}`,
    `最高一天 ${best}`,
    '',
    reviews.length ? '每日复盘：' : '这一周还没写复盘。',
    ...reviews
  ].join('\n');
}

function openWeeklyReport() {
  const text = weeklyText();
  openSheet(`
    <div class="sheet-head">
      <div style="flex:1">
        <div class="sheet-eyebrow">WEEKLY · 周报</div>
        <h2 class="sheet-title">这一周</h2>
        <div class="sheet-meta">最近 7 天 · 可直接分享</div>
      </div>
      <button class="sheet-close" aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    </div>
    <pre class="weekly-text">${esc(text)}</pre>
    <div class="sheet-actions">
      <button class="btn btn-primary" id="wkShare">分享这周</button>
    </div>
    <div class="detail-note" style="margin-bottom:18px">分享会打开系统分享面板；内容只在本机生成，不上传。</div>`, panel => {
    $('#wkShare', panel).addEventListener('click', () => {
      haptic('light');
      const n = N();
      shareText(text, '时序 · 本周周报');
    });
  });
}

/* ---------------- 目标与里程碑 ---------------- */
const MILESTONES = [
  { id: 'h10', label: '累计 10 小时', type: 'hours', n: 10 },
  { id: 'h50', label: '累计 50 小时', type: 'hours', n: 50 },
  { id: 'h100', label: '累计 100 小时', type: 'hours', n: 100 },
  { id: 'h300', label: '累计 300 小时', type: 'hours', n: 300 },
  { id: 's7', label: '连续 7 天', type: 'streak', n: 7 },
  { id: 's30', label: '连续 30 天', type: 'streak', n: 30 },
  { id: 'p50', label: '50 个番茄', type: 'pomo', n: 50 },
  { id: 'p200', label: '200 个番茄', type: 'pomo', n: 200 }
];

function metricValue(type) {
  if (type === 'hours') {
    return Object.keys(state.days).reduce((a, k) => a + daySummary(state.days[k]).actual, 0) / 3600;
  }
  if (type === 'streak') return calcStreak();
  return Object.keys(state.pomo.sessions).reduce((a, k) => a + dedupeFocusSessions(state.pomo.sessions[k] || []).length, 0);
}

function milestoneList() {
  return MILESTONES.map(m => {
    const v = metricValue(m.type);
    return { ...m, value: v, reached: v >= m.n, progress: Math.min(100, Math.round(v / m.n * 100)) };
  });
}

let lastMsCheck = 0;
function checkMilestones(force) {
  const now = Date.now();
  if (!force && now - lastMsCheck < 60000) return;
  lastMsCheck = now;
  let changed = false;
  MILESTONES.forEach(m => {
    if (state.milestones[m.id]) return;
    if (metricValue(m.type) >= m.n) {
      state.milestones[m.id] = now;
      changed = true;
      setTimeout(() => toast('达成里程碑 · ' + m.label), 700);
    }
  });
  if (changed) save();
}

function renderGoalCard() {
  const el = $('#goalCard');
  if (!el) return;
  const keys = lastDays(7);
  const hours = keys.reduce((a, k) => a + daySummary(state.days[k]).actual, 0) / 3600;
  const goal = state.goalWeekly || 0;
  const pct = goal ? Math.min(100, Math.round(hours / goal * 100)) : 0;
  const ms = milestoneList();
  const reached = ms.filter(m => m.reached);
  const next = ms.find(m => !m.reached);

  el.innerHTML = `
    <div class="card-head" style="margin-bottom:14px">
      <div>
        <div class="micro-label">WEEKLY GOAL</div>
        <h2 class="card-title">本周目标与里程碑</h2>
      </div>
      <button class="pill-btn" id="goalEdit">${goal ? '修改' : '设定目标'}</button>
    </div>
    ${goal
      ? `<div class="goal-numbers"><b>${hours.toFixed(1)}</b><span>/ ${goal} 小时</span><i>${pct}%</i></div>
         <div class="goal-track"><div class="goal-fill" style="width:${pct}%"></div></div>`
      : `<div class="goal-empty">设一个本周投入目标（比如 25 小时）。<br>周末回看时，比「感觉挺努力」具体得多。</div>`}
    <div class="ms-wrap">
      ${ms.map(m => `<span class="ms-chip ${m.reached ? 'on' : ''}">${m.reached ? '✓ ' : ''}${m.label}</span>`).join('')}
    </div>
    <div class="goal-note">${reached.length} / ${ms.length} 已达成${next ? ` · 下一个：${next.label}（${next.progress}%）` : ' · 全部达成'}</div>`;

  const btn = $('#goalEdit', el);
  if (btn) btn.addEventListener('click', () => { haptic('light'); openGoalSheet(); });
}

function openGoalSheet() {
  const cur = state.goalWeekly || 25;
  openSheet(`
    <div class="sheet-head">
      <div style="flex:1">
        <div class="sheet-eyebrow">GOAL · 周目标</div>
        <h2 class="sheet-title">每周投入多少小时</h2>
        <div class="sheet-meta">只影响统计页的进度条，不改变计划</div>
      </div>
      <button class="sheet-close" aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    </div>
    <div class="form">
      <div class="field">
        <label>每周目标（小时）</label>
        <input id="goalHours" type="number" inputmode="numeric" min="1" max="100" value="${cur}">
      </div>
    </div>
    <div class="sheet-actions">
      <button class="btn btn-ghost" style="flex:1" id="goalClear">清除</button>
      <button class="btn btn-primary" style="flex:1" id="goalSave">保存</button>
    </div>`, panel => {
    $('#goalSave', panel).addEventListener('click', () => {
      const v = Math.round(Number($('#goalHours', panel).value));
      if (!v || v < 1 || v > 100) { toast('填 1–100 之间的小时数'); return; }
      state.goalWeekly = v;
      save(true);
      closeSheet();
      refreshStats();
      bindSettingsStatic();
      toast(`本周目标 · ${v} 小时`);
    });
    $('#goalClear', panel).addEventListener('click', () => {
      state.goalWeekly = 0;
      save(true);
      closeSheet();
      refreshStats();
      bindSettingsStatic();
      toast('已清除周目标');
    });
  });
}

/* ---------------- 考试倒计时 ---------------- */
function examDays() {
  if (!state.exam || !state.exam.date) return null;
  const target = parseKey(state.exam.date);
  if (isNaN(target.getTime())) return null;
  return Math.round((target - parseKey(todayKey())) / 86400000);
}

function renderExamBanner() {
  const el = $('#examBanner');
  if (!el) return;
  const d = examDays();
  if (d == null || d < 0) { el.hidden = true; return; }
  el.hidden = false;
  const label = (state.exam && state.exam.label) || '考研';
  $('#ebTitle').textContent = d === 0 ? `今天 · ${label}` : `距${label}`;
  $('#ebDays').textContent = d;
  $('#ebDate').textContent = state.exam.date.replace(/-/g, '.');
  el.onclick = () => { haptic('light'); openExamSheet(); };
}

function openExamSheet() {
  const cur = state.exam || {};
  openSheet(`
    <div class="sheet-head">
      <div style="flex:1">
        <div class="sheet-eyebrow">COUNTDOWN · 倒计时</div>
        <h2 class="sheet-title">考试倒计时</h2>
        <div class="sheet-meta">显示在首页顶部，可随时改</div>
      </div>
      <button class="sheet-close" aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    </div>
    <div class="form">
      <div class="field"><label>名称</label><input id="exLabel" maxlength="8" value="${escAttr(cur.label || '考研')}" placeholder="考研"></div>
      <div class="field"><label>考试日期</label><input id="exDate" type="date" value="${escAttr(cur.date || '')}"></div>
    </div>
    <div class="sheet-actions">
      <button class="btn btn-ghost" style="flex:1" id="exClear">清除</button>
      <button class="btn btn-primary" style="flex:1" id="exSave">保存</button>
    </div>`, panel => {
    $('#exSave', panel).addEventListener('click', () => {
      const date = $('#exDate', panel).value;
      const label = $('#exLabel', panel).value.trim() || '考研';
      if (!date) { toast('选一个考试日期'); return; }
      state.exam = { date, label };
      save(true);
      closeSheet();
      renderHome();
      bindSettingsStatic();
      toast(`已设置 · 距${label} ${examDays()} 天`);
    });
    $('#exClear', panel).addEventListener('click', () => {
      state.exam = null;
      save(true);
      closeSheet();
      renderHome();
      bindSettingsStatic();
      toast('已清除倒计时');
    });
  });
}
/* ---------------- 每日打卡 ---------------- */
function celebratedCount(days) {
  return (days || []).filter(k => state.celebrated[k]).length;
}

/** 当天计划全部处理完（完成或跳过）且至少完成一项，并且今天还没打过卡 */
function shouldCelebrate() {
  const rec = todayRec();
  if (!rec || state.celebrated[todayKey()]) return false;
  const tasks = rec.tasks || [];
  if (!tasks.length) return false;
  const done = tasks.filter(t => t.status === 'done').length;
  const skipped = tasks.filter(t => t.status === 'skipped').length;
  return done > 0 && done + skipped === tasks.length;
}

let celebrateTimer = null;
let pendingDayCelebrate = false;
function maybeCelebrate() {
  const k = todayKey();
  const taskOpen = $('#taskComplete') && $('#taskComplete').classList.contains('open');
  if (taskOpen) {
    if (shouldCelebrate()) {
      pendingDayCelebrate = true;
      state.pendingCelebration[k] = state.pendingCelebration[k] || Date.now();
      save();
    }
    return;
  }
  if (state.pendingCelebration[k]) {
    pendingDayCelebrate = true;
    clearTimeout(celebrateTimer);
    celebrateTimer = setTimeout(openCelebrate, 480);
    return;
  }
  if (pendingDayCelebrate || !shouldCelebrate()) return;
  clearTimeout(celebrateTimer);
  celebrateTimer = setTimeout(openCelebrate, 480);
}

function buildConfetti() {
  const box = $('#cbConfetti');
  if (!box) return;
  box.innerHTML = '';
  if (!state.motion) return;
  const colors = ['#ff5a1f', '#ffb26b', '#3478f6', '#7b52dd', '#1fae6e', '#f59e0b', '#f43f75', '#1a9ec0'];
  for (let i = 0; i < 30; i++) {
    const p = document.createElement('i');
    p.style.setProperty('--x', (Math.random() * 100).toFixed(1) + '%');
    p.style.setProperty('--c', colors[i % colors.length]);
    p.style.setProperty('--w', (4 + Math.random() * 5).toFixed(1) + 'px');
    p.style.setProperty('--h', (7 + Math.random() * 9).toFixed(1) + 'px');
    p.style.setProperty('--rot', Math.round(Math.random() * 360) + 'deg');
    p.style.setProperty('--d', (1.7 + Math.random() * 1.6).toFixed(2) + 's');
    p.style.setProperty('--delay', (Math.random() * .45).toFixed(2) + 's');
    box.appendChild(p);
  }
}

function openCelebrate() {
  const el = $('#celebrate');
  if (!el) return;
  const k = todayKey();
  state.celebrated[k] = state.pendingCelebration[k] || Date.now();
  delete state.pendingCelebration[k];
  save(true);
  if (sheetOpen) closeSheet();
  const rec = todayRec();
  const tasks = (rec && rec.tasks) || [];
  const done = tasks.filter(t => t.status === 'done').length;
  const actual = dayActualSeconds(rec);
  const streak = calcStreak();
  const week = celebratedCount(lastDays(7));
  $('#cbEyebrow').textContent = `CHECK-IN · ${todayKey().replace(/-/g, '.')}`;
  $('#cbStats').innerHTML = `
    <div><b>${done}/${tasks.length}</b><i>完成时段</i></div>
    <div><b>${hText(actual)}</b><i>专注时长</i></div>
    <div><b>${streak}</b><i>连续天数</i></div>`;
  $('#cbNote').textContent = week > 1 ? `本周第 ${week} 次打卡 · 保持住这个节奏` : '今天这一步，算数。';
  el.classList.add('open');
  el.setAttribute('aria-hidden', 'false');
  buildConfetti();
  haptic('success');
  if (navigator.vibrate) navigator.vibrate([18, 50, 18, 50, 28]);
}

function closeCelebrate() {
  const el = $('#celebrate');
  if (!el) return;
  el.classList.remove('open');
  el.setAttribute('aria-hidden', 'true');
  setTimeout(() => {
    const box = $('#cbConfetti');
    if (box) box.innerHTML = '';
  }, 420);
}

function shareText(text, title = '时序 · Chronos') {
  const n = N();
  if (n && n.share) {
    try { n.share(text); return true; } catch (e) {}
  }
  if (navigator.share) {
    try {
      const pending = navigator.share({ title, text });
      if (pending && pending.catch) pending.catch(() => {});
      return true;
    } catch (e) {}
  }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text)
      .then(() => toast('内容已复制，可粘贴分享'))
      .catch(() => toast('浏览器预览无法调起分享'));
    return true;
  }
  toast('浏览器预览无法调起分享');
  return false;
}

function shareCelebrate() {
  const rec = todayRec();
  const tasks = (rec && rec.tasks) || [];
  const done = tasks.filter(t => t.status === 'done').length;
  const actual = dayActualSeconds(rec);
  const text = `时序 · 今日打卡\n${todayKey()}\n完成 ${done}/${tasks.length} 个时段 · 专注 ${hText(actual)} · 连续 ${calcStreak()} 天`;
  shareText(text, '时序 · 今日打卡');
}

function renderGoalSettings() {
  const examSub = $('#examSub');
  if (examSub) {
    const d = examDays();
    examSub.textContent = state.exam
      ? `${state.exam.label} · ${state.exam.date}${d != null && d >= 0 ? `（还有 ${d} 天）` : '（已过）'}`
      : '未设置';
  }
  const goalSub = $('#goalSub');
  if (goalSub) goalSub.textContent = state.goalWeekly ? `${state.goalWeekly} 小时 / 周` : '未设置';
}


function taskSeconds(t) {
  const base = t.focusStart ? (t.focusAcc || 0) + (Date.now() - t.focusStart) / 1000 : (t.focusAcc || 0);
  return base + (t.pomoAcc || 0);
}

function dayActualSeconds(rec) {
  if (!rec) return 0;
  const taskTotal = (rec.tasks || []).reduce((sum, t) => sum + taskSeconds(t), 0);
  const partialTotal = (rec.partialFocus || []).reduce((sum, s) => sum + (s.seconds || 0), 0);
  return taskTotal + partialTotal;
}

function planTargetKey(offset) {
  return dateKey(addDays(new Date(), Number(offset) || 0));
}

function shouldClearPomoBinding(dateK, taskId) {
  return !!state.pomo.taskId && state.pomo.taskId === taskId && pomoStartKey() === dateK;
}

function discardNewPlanTask(dateK, taskId) {
  const rec = state.days[dateK];
  if (!rec) return false;
  const original = rec.tasks.length;
  rec.tasks = rec.tasks.filter(t => t.id !== taskId);
  return rec.tasks.length !== original;
}

function planForDate(k) {
  const rec = state.days[k];
  if (rec && Array.isArray(rec.tasks)) return rec;
  const tasks = state.template.map(t => cloneTask(t, k));
  state.days[k] = { tasks, createdAt: Date.now() };
  return state.days[k];
}
function taskEnd(t) { return t.end; }
function taskDur(t) { return Math.max(0, taskEnd(t) - t.start); }

function currentInfo(rec) {
  const now = nowMin();
  const tasks = rec.tasks || [];
  const doing = tasks.find(t => t.status === 'doing' && t.focusStart);
  if (doing) return { mode: 'doing', task: doing };
  /* 时间窗内：优先未完成项；若当前时段已标记完成但还有补时需求（曾开始过计时），仍选中它 */
  const active = tasks
    .filter(t => now >= t.start && now < taskEnd(t) && t.status !== 'skipped')
    .sort((a, b) => (a.status === 'done' ? 1 : 0) - (b.status === 'done' ? 1 : 0) || a.start - b.start)[0];
  if (active && active.status !== 'done') return { mode: 'active', task: active };
  if (active && (active.focusAcc || active.pomoAcc)) return { mode: 'active', task: active };
  const next = tasks
    .filter(t => t.status !== 'done' && t.status !== 'skipped' && t.start > now)
    .sort((a, b) => a.start - b.start)[0];
  if (next) return { mode: 'next', task: next, inMinutes: Math.round(next.start - now) };
  const later = tasks.filter(t => t.status === 'todo' && t.start > now)[0];
  return { mode: 'idle', task: null, later };
}

/* ---------------- 原生同步 ---------------- */
let syncTimer = null;
let lastSyncJson = '';
let lastExactState = null;
function syncNative() {
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    const n = N();
    if (!n || !n.schedule) return;
    const days = [];
    const today = new Date();
    for (let i = 0; i < 7; i++) {
      const d = addDays(today, i);
      const k = dateKey(d);
      const rec = state.days[k];
      const tasks = rec ? rec.tasks : state.template.map(t => cloneTask(t, k));
      days.push({
        date: k,
        tasks: tasks.map(t => ({
          id: t.id,
          title: t.title,
          subject: t.subject,
          start: Math.round(t.start),
          end: Math.round(taskEnd(t)),
          status: t.status || 'todo',
          reminder: t.reminder !== false && state.remind !== false,
          advance: state.advance
        }))
      });
    }
    const payload = JSON.stringify({
      days: days,
      settings: { remind: state.remind, advance: state.advance },
      exam: state.exam ? { date: state.exam.date, label: state.exam.label } : null
    });
    // 时间、状态、提醒设置都没变时跳过：原生侧每次全量重建几十个闹钟，没必要
    if (payload === lastSyncJson) return;
    try {
      n.schedule(payload);
      lastSyncJson = payload;
      if (n.refreshWidget) n.refreshWidget();
    } catch (e) {}
  }, 500);
}

function consumeNative() {
  const n = N();
  if (!n) return;
  let pending = null;
  try { pending = n.consumePending ? n.consumePending() : null; } catch (e) {}
  if (pending) {
    try {
      const p = JSON.parse(pending);
      if (p.taskId) {
        // 通知里带了 date：23:59 的提醒、或"延后"跨到次日，也能定位到正确的任务
        const rec = (p.date && state.days[p.date]) || todayRec();
        const t = rec && rec.tasks.find(x => x.id === p.taskId);
        if (t) {
          if (p.action === 'delay') delayTask(t, 10, true);
          else if (p.action === 'start') startTask(t);
          setTimeout(() => { switchTab(0); openTaskSheet(t); }, 260);
        } else {
          toast('这条提醒对应的任务已不在计划里');
        }
      }
    } catch (e) {}
  }
  let overlay = null;
  try { overlay = n.consumeOverlay ? n.consumeOverlay() : null; } catch (e) {}
  if (overlay) {
    try {
      const o = JSON.parse(overlay);
      Object.keys(o).forEach(k => {
        const rec = state.days[k];
        if (!rec) return;
        Object.keys(o[k]).forEach(id => {
          const t = rec.tasks.find(x => x.id === id);
          if (t) {
            if (o[k][id] === 'done') {
              // 只标记完成，不伪造时长：没计时就是 0，统计才可信
              t.status = 'done';
              t.focusStart = null;
            } else if (o[k][id] === 'skipped') t.status = 'skipped';
          }
        });
      });
      save(true);
      renderHome();
      toast('已同步通知上的操作');
    } catch (e) {}
  }
  // 用户在锁定面板确认放弃本轮
  let gaveUp = false;
  try { gaveUp = n.consumeGuardGiveUp ? !!n.consumeGuardGiveUp() : false; } catch (e) {}
  if (gaveUp) {
    state.pomo.guard = false;
    // 只有用户自己确认放弃才算结束；这里不额外改动计时，避免静默打断
    if (state.pomo.running) {
      state.pomo.remain = pomoRemain();
      state.pomo.endAt = null;
      state.pomo.running = false;
    }
    save(true);
    syncGuard();
    renderFocus();
    toast('已退出极度沉浸 · 本轮专注暂停');
  }
}

/* ---------------- 时间格式 ---------------- */
/* ---------------- 首页渲染 ---------------- */
function renderHome() {
  const rec = ensureToday();
  const d = new Date();
  $('#dow').textContent = DOW[d.getDay()];
  $('#dateText').textContent = `${d.getMonth() + 1} 月 ${d.getDate()} 日`;

  const tasks = rec.tasks || [];
  const total = tasks.length;
  const done = tasks.filter(t => t.status === 'done').length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  $('#doneCount').textContent = done;
  $('.ring-center span').textContent = `/ ${total}`;
  $('#pct').textContent = pct;

  const planned = tasks.reduce((a, t) => a + taskDur(t) * 60, 0);
  const actual = dayActualSeconds(rec);
  $('#planText').textContent = hText(planned);
  $('#actualText').textContent = hText(actual);
  const scheduleMeta = $('#scheduleMeta');
  if (scheduleMeta) scheduleMeta.textContent = `${total} 个时段 · ${hText(planned)}`;

  const circumference = 2 * Math.PI * 51;
  const ring = $('#ringFg');
  ring.style.strokeDasharray = circumference;
  requestAnimationFrame(() => {
    ring.style.strokeDashoffset = circumference * (1 - pct / 100);
  });

  renderNow();
  renderTimeline();
  renderExamBanner();
  renderCarryBanner();
  renderReviewBar();
  updateClocks();
  maybeCelebrate();
}

function renderNow() {
  const rec = todayRec();
  if (!rec) return;
  const info = currentInfo(rec);
  const el = $('#nowCard');
  const timeStr = new Date().toTimeString().slice(0, 5);

  if (!info.task) {
    el.classList.remove('is-lit');
    el.innerHTML = `
      <div class="sheen"></div>
      <div class="now-top">
        <div class="state-pill idle"><span class="dot"></span>IDLE · 空闲</div>
        <div class="now-subject">${timeStr}</div>
      </div>
      <div class="now-empty">
        <h3>当前没有计划安排</h3>
        <p>${info.inMinutes != null ? `距离下一项任务还有 ${info.inMinutes} 分钟，先让自己松一口气。` : '今天的安排已经走完了，剩下的时间留给休息。'}</p>
      </div>
      <div class="now-actions">
        <button class="btn btn-ghost" style="flex:1" data-hero="plan">查看今日计划</button>
      </div>`;
    bindHero(el);
    el.dataset.sig = 'idle';
    return;
  }

  const t = info.task;
  const dur = taskDur(t);
  const elapsed = clamp(nowMin() - t.start, 0, dur);
  const remaining = Math.max(0, dur - elapsed);
  const pct = dur ? clamp(elapsed / dur * 100, 0, 100) : 0;
  const sec = taskSeconds(t);

  let pillClass, pillText, timerMain = '', timerSub = '';
  if (info.mode === 'doing' || (info.mode === 'active' && t.status === 'doing')) {
    pillClass = 'accent';
    pillText = 'NOW · 正在进行';
    timerMain = clockStr(sec);
    timerSub = '已专注';
  } else if (info.mode === 'active') {
    pillClass = 'accent';
    pillText = 'NOW · 正在进行';
    timerMain = humanSec(remaining * 60);
    timerSub = '距离结束';
  } else {
    pillClass = 'idle';
    pillText = 'UP NEXT · 即将开始';
    timerMain = info.inMinutes >= 60 ? humanSec(info.inMinutes * 60) : info.inMinutes + ' 分钟';
    timerSub = '距离开始';
  }

  el.innerHTML = `
    <div class="sheen"></div>
    <div class="now-top">
      <div class="state-pill ${pillClass}"><span class="dot"></span>${pillText}</div>
      <div class="now-subject">${t.subject || '学习'}</div>
    </div>
    <h2 class="now-title">${esc(t.title)}</h2>
    <div class="now-meta">
      <span>${hm(t.start)} — ${hm(taskEnd(t))}</span>
      <span class="sep"></span>
      <span>${info.mode === 'active' || info.mode === 'doing' ? '已进行 ' + Math.round(elapsed) + ' 分钟' : '共 ' + Math.round(dur) + ' 分钟'}</span>
    </div>
    <div class="now-timer"><b id="heroTimer" class="${timerMain.length > 6 ? 'is-long' : ''}">${timerMain}</b><span>${timerSub}</span></div>
    ${info.mode === 'active' || info.mode === 'doing' ? `<div class="now-progress"><i style="width:${pct}%"></i></div>` : ''}
    <div class="now-actions">
      <button class="btn btn-primary" data-hero="start">
        ${t.status === 'doing' ? '暂停专注' : '开始专注'}
      </button>
      <button class="btn btn-ghost hero-guard${state.pomo.guard ? ' is-on' : ''}" data-hero="guard"
              aria-pressed="${state.pomo.guard ? 'true' : 'false'}">
        <span class="gdot"></span>${state.pomo.guard ? '沉浸中' : '沉浸'}
      </button>
      <button class="btn btn-ghost" data-hero="detail">查看任务</button>
    </div>`;
  el.classList.toggle('is-lit', info.mode === 'active' || info.mode === 'doing');
  el.dataset.sig = info.mode + ':' + t.id + ':' + t.status;
  bindHero(el, t);
}

function bindHero(el, task) {
  const n = N();
  el.querySelectorAll('[data-hero]').forEach(btn => {
    btn.addEventListener('click', () => {
      haptic('light');
      const act = btn.dataset.hero;
      if (act === 'start' && task) {
        if (task.status === 'doing') pauseTask(task); else startTask(task);
        renderHome();
        if (sheetOpen && sheetTaskId === task.id) openTaskSheet(task, true);
      } else if (act === 'guard') {
        setGuardEnabled(!state.pomo.guard);
        renderNow();
      } else if (act === 'detail' && task) {
        openTaskSheet(task);
      } else if (act === 'plan') {
        openPlanSheet();
      }
    });
  });
}

function orderTodayTasks(tasks) {
  return (tasks || []).slice().sort((a, b) => {
    const aDone = a.status === 'done' || a.status === 'skipped';
    const bDone = b.status === 'done' || b.status === 'skipped';
    return Number(aDone) - Number(bDone) || a.start - b.start;
  });
}

function renderTimeline() {
  const rec = todayRec();
  const wrap = $('#timeline');
  if (!rec) return;
  const info = currentInfo(rec);
  const tasks = orderTodayTasks(rec.tasks);

  if (!tasks.length) {
    wrap.innerHTML = '<div class="empty-state">今天还没有安排。<br>点右上角「编辑计划」添加时段。</div>';
    return;
  }

  wrap.innerHTML = tasks.map((t, i) => {
    const isNow = info.task && info.task.id === t.id && (info.mode === 'active' || info.mode === 'doing');
    const sec = taskSeconds(t);
    const p = taskDur(t) ? clamp(sec / 60 / taskDur(t) * 100, 0, 100) : 0;
    const statusIcon = t.status === 'done'
      ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M4.5 12.5l5 5 10-11"/></svg>'
      : '';
    return `
      <div class="tl-item ${t.status === 'done' ? 'is-done' : ''} ${t.status === 'skipped' ? 'is-skipped' : ''} ${isNow ? 'is-now' : ''}"
           data-id="${t.id}" style="animation-delay:${Math.min(i * 0.045, .3)}s">
        <div class="tl-time"><b>${hm(t.start)}</b><i>${hm(taskEnd(t))}</i></div>
        <div class="tl-card">
          <div class="tl-top">
            <h3 class="tl-title">${esc(t.title)}</h3>
            <span class="tl-status">${statusIcon}</span>
          </div>
          <p class="tl-note">${esc(t.note || t.subject || '')}</p>
          ${(isNow && sec > 0) ? `<div class="tl-bar"><i style="width:${p}%"></i></div>` : ''}
        </div>
      </div>`;
  }).join('');

  wrap.querySelectorAll('.tl-item').forEach(row => {
    row.addEventListener('click', () => {
      const t = rec.tasks.find(x => x.id === row.dataset.id);
      if (t) { haptic('light'); openTaskSheet(t); }
    });
  });
}

function updateClocks() {
  const d = new Date();
  const s = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  ['#liveClock', '#clockFocus', '#clockStats', '#clockSettings'].forEach(sel => {
    const el = $(sel);
    if (el) el.textContent = s;
  });
}

/* ---------------- 任务操作 ---------------- */
function startTask(t) {
  if (t.focusStart) return;              // 已经在计时中
  // 同一个任务不要同时跑番茄钟和任务计时，否则这段时长会被算两遍
  if (state.pomo.running && state.pomo.phase === 'focus' && state.pomo.taskId === t.id) {
    pomoPause();
    toast('已暂停番茄钟 · 改用任务计时');
  }
  if (t.status === 'done') {
    /* 完成后继续补时：保留已累计的专注时长，在其基础上继续计时 */
    t.status = 'doing';
    t.resumeDone = true;                 // 暂停时回到「已完成」，不退回「待开始」
    t.focusStart = Date.now();
    t.modified = true;
    save();
    syncGuard();
    toast('继续专注 · 已累计 ' + humanSec(taskSeconds(t)));
    return;
  }
  t.focusStart = Date.now();
  t.status = 'doing';
  t.modified = true;
  save();
  syncGuard();
  toast('专注开始 · 保持节奏');
}

function pauseTask(t) {
  if (t.focusStart) {
    t.focusAcc = (t.focusAcc || 0) + (Date.now() - t.focusStart) / 1000;
    t.focusStart = null;
  }
  if (t.status === 'doing') t.status = t.resumeDone ? 'done' : 'todo';
  t.resumeDone = false;
  save();
  syncGuard();
  toast('已暂停计时');
}

let taskCompleteTimer = null;
function taskCompletionText(t) {
  const sec = taskSeconds(t);
  return sec > 0 ? `专注 ${Math.round(sec / 60)} 分钟` : '未计时';
}
function openTaskComplete(t) {
  const el = $('#taskComplete');
  if (!el) return;
  $('#tcTitle').textContent = `「${t.title || '这一段'}」完成了`;
  $('#tcTime').textContent = taskCompletionText(t);
  $('#tcNote').textContent = pendingDayCelebrate ? '今天的安排也完成了，收下这一步。' : '把这一小步记下来，继续下一段。';
  el.classList.add('open');
  el.setAttribute('aria-hidden', 'false');
  haptic('success');
  if (navigator.vibrate) navigator.vibrate(18);
}
function closeTaskComplete() {
  const el = $('#taskComplete');
  if (!el) return;
  el.classList.remove('open');
  el.setAttribute('aria-hidden', 'true');
  if (pendingDayCelebrate || state.pendingCelebration[todayKey()]) {
    pendingDayCelebrate = false;
    clearTimeout(taskCompleteTimer);
    taskCompleteTimer = setTimeout(openCelebrate, 220);
  }
}

function completeTask(t) {
  if (t.focusStart) {
    t.focusAcc = (t.focusAcc || 0) + (Date.now() - t.focusStart) / 1000;
    t.focusStart = null;
  }
  t.status = 'done';
  t.resumeDone = false;
  t.actual = (t.focusAcc || 0) + (t.pomoAcc || 0);
  t.modified = true;
  pendingDayCelebrate = shouldCelebrate();
  if (pendingDayCelebrate) state.pendingCelebration[todayKey()] = Date.now();
  save(true);
  syncGuard();
  checkMilestones();
  openTaskComplete(t);
}

function undoTask(t) {
  t.status = 'todo';
  t.resumeDone = false;
  t.modified = true;
  save(true);
  toast('已恢复为待开始');
}

function delayTask(t, minutes, silent) {
  const m = minutes || 10;
  const dur = taskDur(t);
  t.start = Math.min(t.start + m, 1439 - dur);
  t.end = t.start + dur;
  t.modified = true;
  save(true);
  syncGuard();
  if (!silent) toast(`已延后 ${m} 分钟 · ${hm(t.start)} 开始`);
}

function shortenTask(t, minutes) {
  const m = minutes || 15;
  t.end = Math.max(t.start + 15, taskEnd(t) - m);
  t.modified = true;
  save(true);
  syncGuard();
  toast(`已缩短 ${m} 分钟 · 保留后续安排`);
}

function skipTask(t) {
  if (t.focusStart) {
    t.focusAcc = (t.focusAcc || 0) + (Date.now() - t.focusStart) / 1000;
    t.focusStart = null;
  }
  t.resumeDone = false;
  t.status = t.status === 'skipped' ? 'todo' : 'skipped';
  t.modified = true;
  save(true);
  syncGuard();
  toast(t.status === 'skipped' ? '已跳过 · 不再提醒' : '已恢复任务');
}

function splitTask(t) {
  const rec = todayRec();
  if (!rec) return;
  const dur = taskDur(t);
  if (dur < 50) { toast('时间太短，暂时无法拆分'); return; }
  const firstEnd = Math.round(t.start + dur * 0.55);
  const restStart = Math.min(firstEnd + 10, taskEnd(t) - 15);
  const a = { ...t, id: t.id + 'a', title: t.title, end: firstEnd, modified: true, parent: t.id, status: t.status === 'done' ? 'done' : 'todo' };
  const b = { ...t, id: t.id + 'b', title: '复盘 · ' + t.title, start: restStart, note: '订正错题 · 归纳复盘', modified: true, parent: t.id, status: 'todo', actual: 0, focusAcc: 0, focusStart: null };
  const idx = rec.tasks.findIndex(x => x.id === t.id);
  rec.tasks.splice(idx, 1, a, b);
  if (state.pomo.taskId === t.id) state.pomo.taskId = a.id;   // 番茄还绑着这个名字
  save(true);
  toast('已拆分 · 中间留了 10 分钟休息');
  renderHome();
  openTaskSheet(a);
}

/* ---------------- 任务详情面板 ---------------- */
let sheetOpen = false;
let sheetTaskId = null;
let sheetBuild = null;

function openSheet(html, afterMount) {
  const layer = $('#sheetLayer');
  const panel = $('#sheetPanel');
  panel.innerHTML = `<div class="sheet-grabber" id="grabber"></div>` + html;
  layer.classList.add('open');
  layer.setAttribute('aria-hidden', 'false');
  sheetOpen = true;
  panel.scrollTop = 0;
  if (afterMount) afterMount(panel);
  bindSheetDrag(panel);
  const closeBtn = $('.sheet-close', panel);
  if (closeBtn) closeBtn.addEventListener('click', () => { haptic('light'); closeSheet(); });
}

function closeSheet() {
  const layer = $('#sheetLayer');
  layer.classList.remove('open');
  layer.setAttribute('aria-hidden', 'true');
  sheetOpen = false;
  sheetTaskId = null;
  sheetBuild = null;
  renderHome();
}

let dragState = null;
function bindSheetDrag(panel) {
  const grab = panel.querySelector('.sheet-grabber');
  if (!grab) return;
  let startY = 0, dy = 0, active = false;
  const down = e => {
    if (panel.scrollTop > 0) return;
    active = true; startY = e.touches ? e.touches[0].clientY : e.clientY; dy = 0;
    panel.classList.add('dragging');
    if (!e.touches) {
      window.addEventListener('mousemove', move);
      window.addEventListener('mouseup', up);
    }
  };
  const move = e => {
    if (!active) return;
    const y = e.touches ? e.touches[0].clientY : e.clientY;
    dy = Math.max(0, y - startY);
    if (dy > 0) {
      panel.style.transform = `translateY(${dy}px)`;
      if (e.cancelable) e.preventDefault();
    }
  };
  const up = () => {
    window.removeEventListener('mousemove', move);
    window.removeEventListener('mouseup', up);
    if (!active) return;
    active = false;
    panel.classList.remove('dragging');
    panel.style.transform = '';
    if (dy > 90) closeSheet();
  };
  grab.addEventListener('touchstart', down, { passive: true });
  grab.addEventListener('touchmove', move, { passive: false });
  grab.addEventListener('touchend', up);
  grab.addEventListener('mousedown', down);
}

function openTaskSheet(t, keep) {
  if (!t) return;
  sheetTaskId = t.id;
  const rec = todayRec();
  const live = rec.tasks.find(x => x.id === t.id) || t;
  const sec = taskSeconds(live);
  const plannedMin = Math.round(taskDur(live));
  const status = STATUS_TEXT[live.status] || '待开始';
  const isDone = live.status === 'done';
  const isSkip = live.status === 'skipped';
  const isFocus = !!live.focusStart;

  const html = `
    <div class="sheet-head">
      <div style="flex:1;min-width:0">
        <div class="sheet-eyebrow">TASK · ${esc(live.subject || '学习')}</div>
        <h2 class="sheet-title">${esc(live.title)}</h2>
        <div class="sheet-meta">${hm(live.start)} — ${hm(taskEnd(live))} · ${plannedMin} 分钟</div>
      </div>
      <button class="sheet-close" aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    </div>
    ${live.note ? `<p class="sheet-note">${esc(live.note)}</p>` : ''}
    <div class="sheet-stats">
      <div class="sheet-stat"><q>计划</q><b>${plannedMin} 分钟</b></div>
      <div class="sheet-stat"><q>实际</q><b id="sheetActual">${Math.round(sec / 60)} 分钟</b></div>
      <div class="sheet-stat"><q>状态</q><b>${status}</b></div>
    </div>
    <div class="focus-panel">
      <div>
        <div class="focus-time" id="focusTime">${clockStr(sec)}</div>
        <div class="focus-label">${isFocus ? '专注中' : (sec > 0 ? '已累计专注' : (isDone ? '已标记完成 · 可继续补时' : '尚未开始计时'))}</div>
      </div>
      <div class="focus-btns">
        <button class="btn btn-ghost" data-act="${isFocus ? 'pause' : 'start'}" style="height:40px;padding:0 16px">
          ${isFocus ? '暂停' : (isDone ? '继续' : '开始')}
        </button>
      </div>
    </div>
    <div class="action-grid">
      <button class="action" data-act="delay">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 8v4l3 2"/><circle cx="12" cy="12" r="9"/></svg>
        延后 10 分钟
      </button>
      <button class="action" data-act="shorten">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 12h9M9 8l4 4-4 4"/><path d="M17 5v14"/></svg>
        缩短 15 分钟
      </button>
      <button class="action" data-act="split">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M12 3v6M12 15v6"/><circle cx="12" cy="12" r="3"/></svg>
        拆分任务
      </button>
      <button class="action ${isSkip ? 'ok' : 'warn'}" data-act="skip">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M5 6l14 12M19 6L5 18"/></svg>
        ${isSkip ? '恢复任务' : '跳过任务'}
      </button>
      <button class="action" data-act="edit">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 20h4l11-11-4-4L4 16z"/><path d="M13 5l4 4"/></svg>
        调整计划
      </button>
      <button class="action" data-act="template">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><rect x="4" y="4" width="16" height="16" rx="4"/><path d="M8 9h8M8 13h5"/></svg>
        写入每日模板
      </button>
    </div>
    <div class="sheet-actions">
      <button class="btn btn-primary" data-act="${isDone ? 'undo' : 'done'}">
        ${isDone ? '撤销完成' : '完成任务'}
      </button>
    </div>
    <button class="btn btn-ghost btn-del" data-act="delete" style="width:100%;margin-top:10px">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" style="width:16px;height:16px"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6.5 7l1 12a1.6 1.6 0 0 0 1.6 1.5h5.8a1.6 1.6 0 0 0 1.6-1.5l1-12"/></svg>
      删除这个时段 · 仅今日
    </button>`;

  openSheet(html, panel => {
    panel.querySelectorAll('[data-act]').forEach(btn => {
      btn.addEventListener('click', () => {
        const act = btn.dataset.act;
        haptic('light');
        if (act === 'start') { startTask(live); renderHome(); openTaskSheet(live, true); }
        else if (act === 'pause') { pauseTask(live); renderHome(); openTaskSheet(live, true); }
        else if (act === 'done') { closeSheet(); completeTask(live); renderHome(); }
        else if (act === 'undo') { undoTask(live); renderHome(); openTaskSheet(live, true); }
        else if (act === 'delay') { delayTask(live, 10); renderHome(); openTaskSheet(live, true); }
        else if (act === 'shorten') { shortenTask(live, 15); renderHome(); openTaskSheet(live, true); }
        else if (act === 'skip') { skipTask(live); renderHome(); openTaskSheet(live, true); }
        else if (act === 'split') { closeSheet(); splitTask(live); }
        else if (act === 'edit') { openEditor(live, 'day'); }
        else if (act === 'template') { writeToTemplate(live); }
        else if (act === 'delete') { armDelete(btn, () => {
          const r = todayRec();
          if (r) r.tasks = r.tasks.filter(x => x.id !== live.id);
          if (state.pomo.taskId === live.id) { state.pomo.taskId = null; state.pomo.taskTitle = ''; }
          save(true); closeSheet(); renderHome(); refreshStats(); syncGuard();
          toast('已从今日计划删除');
        }); }
      });
    });
  });
}

function writeToTemplate(t) {
  const tpl = state.template.find(x => x.id === t.id || x.title === t.title);
  if (tpl) {
    tpl.start = Math.round(t.start); tpl.end = Math.round(t.end);
    tpl.title = t.title; tpl.subject = t.subject; tpl.note = t.note;
    tpl.reminder = t.reminder;
  } else {
    state.template.push({ id: 't' + Date.now(), title: t.title, subject: t.subject, start: Math.round(t.start), end: Math.round(t.end), note: t.note, reminder: true, advance: 5, flex: true });
  }
  state.template.sort((a, b) => a.start - b.start);
  save(true);
  toast('已写入每日模板 · 明天起生效');
}

/* ---------------- 编辑面板 ---------------- */
function openEditor(t, mode, dateVals) {
  const isTpl = mode === 'template';
  const targetDate = dateVals || todayKey();
  const targetLabel = targetDate === todayKey() ? '今天' : '明天';
  const isNewTask = !isTpl && !state.days[targetDate]?.tasks.some(x => x.id === t.id);
  const startVal = hm(isTpl ? t.start : (t.start));
  const endVal = hm(taskEnd(t));
  const subjects = Object.keys(SUBJECTS).filter(s => s !== '休息');
  const html = `
    <div class="sheet-head">
      <div style="flex:1">
        <div class="sheet-eyebrow">${isTpl ? 'TEMPLATE · 每日模板' : `EDIT · 仅修改${targetLabel}`}</div>
        <h2 class="sheet-title">调整学习时段</h2>
        <div class="sheet-meta">${isTpl ? '影响之后自动生成的日期' : `只影响${targetLabel}这一份计划`}</div>
      </div>
      <button class="sheet-close" aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    </div>
    <div class="form">
      <div class="field"><label>任务</label><input id="fTitle" value="${escAttr(t.title)}" placeholder="例如 408 真题"></div>
      <div class="field"><label>科目</label>
        <select id="fSubject">${subjects.map(s => `<option value="${s}" ${s === t.subject ? 'selected' : ''}>${s}</option>`).join('')}</select>
      </div>
      <div class="field"><label>开始</label><input type="time" id="fStart" value="${startVal}"></div>
      <div class="field"><label>结束</label><input type="time" id="fEnd" value="${endVal}"></div>
      <div class="field field-col"><label>说明</label><textarea id="fNote" placeholder="这一段时间要完成什么">${esc(t.note || '')}</textarea></div>
      <div class="toggle-row">开始提醒 <label class="switch ${t.reminder !== false ? 'on' : ''}"><input type="checkbox" id="fRemind" ${t.reminder !== false ? 'checked' : ''}><i></i></label></div>
      <div class="toggle-row">允许弹性调整 <label class="switch ${t.flex !== false ? 'on' : ''}"><input type="checkbox" id="fFlex" ${t.flex !== false ? 'checked' : ''}><i></i></label></div>
    </div>
    <div class="sheet-actions">
      <button class="btn btn-ghost" style="flex:1" id="btnCancelEdit">取消</button>
      <button class="btn btn-primary" style="flex:1" id="btnSaveEdit">保存</button>
    </div>`;

  openSheet(html, panel => {
    const syncSwitch = () => {
      panel.querySelectorAll('.toggle-row .switch').forEach(sw => {
        const input = sw.querySelector('input');
        sw.classList.toggle('on', input.checked);
      });
    };
    panel.querySelectorAll('.toggle-row .switch input').forEach(i => i.addEventListener('change', syncSwitch));
    $('#btnCancelEdit', panel).addEventListener('click', () => {
      haptic('light');
      // 模板里连续增删时段：取消后回到模板列表，不要退出整个弹层
      if (isTpl) { openTemplateSheet(); return; }
      closeSheet();
      if (isNewTask) openPlanSheet(targetDate);
    });
    $('#btnSaveEdit', panel).addEventListener('click', () => {
      const title = $('#fTitle', panel).value.trim() || '学习任务';
      const subject = $('#fSubject', panel).value;
      const st = toMinutes($('#fStart', panel).value, t.start);
      const en = toMinutes($('#fEnd', panel).value, taskEnd(t));
      const note = $('#fNote', panel).value.trim();
      const remind = $('#fRemind', panel).checked;
      const flex = $('#fFlex', panel).checked;
      if (en <= st) { toast('结束时间需要晚于开始时间'); return; }
      if (isTpl) {
        const tpl = state.template.find(x => x.id === t.id);
        if (tpl) {
          Object.assign(tpl, { title, subject, start: st, end: en, note, reminder: remind, flex });
          state.template.sort((a, b) => a.start - b.start);
        }
        toast('模板已更新 · 明天起生效');
      } else {
        Object.assign(t, { title, subject, start: st, end: en, note, reminder: remind, flex, modified: true });
        const rec = state.days[targetDate];
        if (rec) {
          if (!rec.tasks.some(x => x.id === t.id)) rec.tasks.push(t);
          rec.tasks.sort((a, b) => a.start - b.start);
        }
        toast(`${targetDate === todayKey() ? '今日' : '明日'}计划已更新`);
      }
      save(true);
      // 模板里连续增删时段：保存后回到模板列表，方便接着添加下一个
      if (isTpl) {
        openTemplateSheet();
        renderHome();
        refreshStats();
        return;
      }
      closeSheet();
      renderHome();
      refreshStats();
    });
  });
}

function toMinutes(v, fallback) {
  if (!v || !/^\d{1,2}:\d{2}$/.test(v)) return fallback;
  const [h, m] = v.split(':').map(Number);
  return h * 60 + m;
}
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }
function escAttr(s) { return esc(s); }

/* ---------------- 计划列表 ---------------- */
/* 两次点击确认删除：第一次点亮按钮，第二次执行 */
function armDelete(btn, onConfirm) {
  if (btn.classList.contains('armed')) {
    btn.classList.remove('armed');
    onConfirm();
    return;
  }
  btn.classList.add('armed');
  haptic('light');
  toast('再点一次确认删除');
  setTimeout(() => btn.classList.remove('armed'), 2800);
}

const delIconSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M6.5 7l1 12a1.6 1.6 0 0 0 1.6 1.5h5.8a1.6 1.6 0 0 0 1.6-1.5l1-12"/></svg>';

function openPlanChooser() {
  openSheet(`
    <div class="sheet-head">
      <div style="flex:1"><div class="sheet-eyebrow">PLAN · 编辑范围</div><h2 class="sheet-title">你要调整哪一份计划？</h2><div class="sheet-meta">今日的修改只影响当天，模板只影响之后自动生成的日期</div></div>
      <button class="sheet-close" aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    </div>
    <div class="plan-choice-list">
      <button class="plan-choice" data-plan-offset="0"><span class="plan-choice-icon">今</span><span><b>编辑今日计划</b><small>${dateKey(new Date())} · 只影响今天</small></span><i>›</i></button>
      <button class="plan-choice" data-plan-offset="1"><span class="plan-choice-icon">明</span><span><b>编辑明日计划</b><small>${planTargetKey(1)} · 只影响明天</small></span><i>›</i></button>
      <button class="plan-choice" data-plan-template="1"><span class="plan-choice-icon">模</span><span><b>编辑每日模板</b><small>${state.template.length} 个时段 · 之后自动生成</small></span><i>›</i></button>
    </div>`, panel => {
    panel.querySelectorAll('[data-plan-offset]').forEach(btn => btn.addEventListener('click', () => {
      const k = planTargetKey(Number(btn.dataset.planOffset));
      planForDate(k);
      save(true);
      openPlanSheet(k);
    }));
    panel.querySelector('[data-plan-template]').addEventListener('click', () => openTemplateSheet());
  });
}

function openPlanSheet(dateK = todayKey()) {
  const rec = planForDate(dateK);
  const tasks = dateK === todayKey() ? orderTodayTasks(rec.tasks) : (rec.tasks || []).slice().sort((a, b) => a.start - b.start);
  const rows = tasks.map(t => `
    <div class="row" data-id="${t.id}" style="cursor:pointer">
      <div class="row-icon" style="background:${subjectColor(t.subject)}33;color:${subjectColor(t.subject)};box-shadow:none">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 1.8"/></svg>
      </div>
      <div class="row-body">
        <div class="row-title">${hm(t.start)} · ${esc(t.title)}</div>
        <div class="row-sub">${esc(t.subject)} · ${Math.round(taskDur(t))} 分钟 · ${STATUS_TEXT[t.status]}</div>
      </div>
      <button class="row-del" data-del="${t.id}" aria-label="删除">${delIconSvg}</button>
    </div>`).join('');

  openSheet(`
    <div class="sheet-head">
      <div style="flex:1">
        <div class="sheet-eyebrow">PLAN · ${dateK}</div>
        <h2 class="sheet-title">${dateK === todayKey() ? '今日计划' : '明日计划'}</h2>
        <div class="sheet-meta">${tasks.length} 个学习时段 · 点任意一项调整</div>
      </div>
      <button class="sheet-close" aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    </div>
    <div class="list-card" style="margin-top:14px">${rows}</div>
    <div class="sheet-actions">
      <button class="btn btn-ghost" style="flex:1" id="addDaySlot">添加时段</button>
      <button class="btn btn-ghost" style="flex:1" id="toTemplate">编辑每日模板</button>
      <button class="btn btn-primary" style="flex:1" id="resetDay">从模板重置本日</button>
    </div>`, panel => {
    panel.querySelectorAll('.row[data-id]').forEach(row => {
      row.addEventListener('click', () => {
        const t = rec.tasks.find(x => x.id === row.dataset.id);
        if (t) openEditor(t, 'day', dateK);
      });
    });
    panel.querySelectorAll('.row-del').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        armDelete(btn, () => {
          rec.tasks = rec.tasks.filter(x => x.id !== btn.dataset.del);
          if (shouldClearPomoBinding(dateK, btn.dataset.del)) { state.pomo.taskId = null; state.pomo.taskTitle = ''; state.pomo.sessionStartAt = null; }
          save(true);
          closeSheet();
          renderHome();
          syncGuard();
          openPlanSheet(dateK);
          toast(`已从${dateK === todayKey() ? '今日' : '明日'}计划删除`);
        });
      });
    });
    $('#addDaySlot', panel).addEventListener('click', () => {
      const last = rec.tasks.slice().sort((a, b) => b.end - a.end)[0];
      const start = last ? Math.min(last.end, 1380) : 480;
      const t = cloneTask({ id: 'd' + Date.now(), title: '新的学习时段', subject: '其他', start, end: Math.min(start + 60, 1439), reminder: true, advance: 5, flex: true }, dateK);
      t.modified = true;
      openEditor(t, 'day', dateK);
    });
    $('#toTemplate', panel).addEventListener('click', () => openTemplateSheet());
    $('#resetDay', panel).addEventListener('click', () => {
      state.days[dateK] = { tasks: state.template.map(t => cloneTask(t, dateK)), createdAt: Date.now() };
      dedupeTodayTemplateTasks(dateK);
      save(true);
      closeSheet();
      renderHome();
      toast(`已从每日模板重置${dateK === todayKey() ? '今日' : '明日'}计划`);
    });
  });
}

function openTemplateSheet() {
  const rows = state.template.slice().sort((a, b) => a.start - b.start).map(t => `
    <div class="row" data-id="${t.id}" style="cursor:pointer">
      <div class="row-icon" style="background:${subjectColor(t.subject)}33;color:${subjectColor(t.subject)};box-shadow:none">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 1.8"/></svg>
      </div>
      <div class="row-body">
        <div class="row-title">${hm(t.start)} — ${hm(t.end)} · ${esc(t.title)}</div>
        <div class="row-sub">${esc(t.subject)} · 每天重复 · ${t.reminder !== false ? '提醒开启' : '无提醒'}</div>
      </div>
      <button class="row-del" data-del="${t.id}" aria-label="删除">${delIconSvg}</button>
    </div>`).join('');

  openSheet(`
    <div class="sheet-head">
      <div style="flex:1">
        <div class="sheet-eyebrow">TEMPLATE · 每日计划模板</div>
        <h2 class="sheet-title">固定的学习节奏</h2>
        <div class="sheet-meta">模板每天自动复制到新的一天，当天修改不会影响其他日期</div>
      </div>
      <button class="sheet-close" aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    </div>
    <div class="list-card" style="margin-top:14px">${rows}</div>
    <div class="sheet-actions">
      <button class="btn btn-ghost" style="flex:1" id="addSlot">添加时段</button>
      <button class="btn btn-primary" style="flex:1" id="syncToday">同步到今日</button>
    </div>`, panel => {
    panel.querySelectorAll('.row[data-id]').forEach(row => {
      row.addEventListener('click', () => {
        const t = state.template.find(x => x.id === row.dataset.id);
        if (t) openEditor(t, 'template');
      });
    });
    panel.querySelectorAll('.row-del').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        armDelete(btn, () => {
          const gone = state.template.find(x => x.id === btn.dataset.del);
          state.template = state.template.filter(x => x.id !== btn.dataset.del);
          save(true);
          closeSheet();
          openTemplateSheet();
          toast(gone ? `已删除「${gone.title}」· 明天起不再生成` : '已删除该时段');
        });
      });
    });
    $('#addSlot', panel).addEventListener('click', () => {
      const last = state.template.slice().sort((a, b) => b.end - a.end)[0];
      const st = last ? Math.min(last.end, 1380) : 480;
      const t = { id: 't' + Date.now(), title: '新的学习时段', subject: '其他', start: st, end: Math.min(st + 60, 1439), note: '', reminder: true, advance: 5, flex: true };
      state.template.push(t);
      save(true);
      openEditor(t, 'template');
    });
    $('#syncToday', panel).addEventListener('click', () => {
      const k = todayKey();
      const rec = state.days[k];
      if (!rec) return;
      const dones = rec.tasks.filter(t => t.status === 'done' || t.status === 'skipped' || t.modified);
      const fresh = state.template.map(t => {
        const kept = dones.find(d => d.id === t.id || d.templateId === t.id);
        return kept ? kept : cloneTask(t, k);
      });
      state.days[k] = { tasks: fresh.sort((a, b) => a.start - b.start), createdAt: Date.now() };
      dedupeTodayTemplateTasks(k);
      save(true);
      closeSheet();
      renderHome();
      toast('今日已同步模板');
    });
  });
}

/* ---------------- 番茄钟 ---------------- */
const POMO_FOCUS = { 25: 1500, 50: 3000, 15: 900 };
const POMO_BREAK = { 25: 300, 50: 600, 15: 180 };
const POMO_C = 2 * Math.PI * 86;

/**
 * 番茄钟两种计时方向：
 *  - 'down' 经典倒计时（25/5），到点自动结束并进入休息
 *  - 'up'   正向计时，从 0 开始累加、不限时长，由用户手动结束
 * mode 存在 state.pomo 里并随云同步下发；缺省按倒计时处理。
 */
const POMO_MODE_DOWN = 'down';
const POMO_MODE_UP = 'up';

const mmss = s => {
  const v = Math.max(0, Math.floor(s));
  return `${pad(Math.floor(v / 60))}:${pad(v % 60)}`;
};

function pomoMode() { return state.pomo.mode === POMO_MODE_UP ? POMO_MODE_UP : POMO_MODE_DOWN; }
function pomoIsCountUp() { return pomoMode() === POMO_MODE_UP; }

function pomoTotal() {
  if (pomoIsCountUp()) return 0;          // 正向计时没有上限
  const p = state.pomo;
  const map = p.phase === 'break' ? POMO_BREAK : POMO_FOCUS;
  return map[p.preset] || (p.phase === 'break' ? 300 : 1500);
}

/** 已计时长（秒）：两种模式统一口径 */
function pomoElapsed() {
  const p = state.pomo;
  if (pomoIsCountUp()) {
    const base = Math.max(0, p.remain || 0);
    if (p.running && p.startAt) return base + Math.max(0, (Date.now() - p.startAt) / 1000);
    return base;
  }
  const total = pomoTotal();
  return Math.max(0, total - pomoRemain());
}

function pomoRemain() {
  const p = state.pomo;
  // 正向模式没有「剩余」概念；返回累计值保持旧调用点不炸
  if (pomoIsCountUp()) return Math.max(0, p.remain || 0);
  if (p.running && p.endAt) return Math.max(0, (p.endAt - Date.now()) / 1000);
  return Math.max(0, p.remain);
}
function dedupeFocusSessions(list) {
  const seen = new Map();
  (list || []).forEach(session => {
    const normalized = { ...session };
    if (!normalized.sessionId) {
      normalized.sessionId = `legacy-${normalized.start || 0}-${normalized.end || 0}-${normalized.taskId || normalized.title || ''}`;
    }
    const previous = seen.get(normalized.sessionId);
    if (!previous || (normalized.seconds || 0) > (previous.seconds || 0)) seen.set(normalized.sessionId, normalized);
  });
  return Array.from(seen.values());
}

function aggregateFocusHeatmap(sessionsByDay) {
  const grid = Array.from({ length: 7 }, () => Array(24).fill(0));
  Object.entries(sessionsByDay || {}).forEach(([date, sessions]) => {
    const d = parseKey(date);
    const dow = (d.getDay() + 6) % 7;
    dedupeFocusSessions(sessions || []).forEach(session => {
      const start = new Date(session.start || 0);
      const hour = start.getHours();
      if (hour >= 0 && hour < 24) grid[dow][hour] += Number(session.seconds || (session.minutes || 0) * 60) || 0;
    });
  });
  return grid;
}

function pomoTodayList() {
  const key = todayKey();
  const list = state.pomo.sessions[key] || [];
  const deduped = dedupeFocusSessions(list);
  if (deduped.length !== list.length) state.pomo.sessions[key] = deduped;
  return deduped;
}
function pomoTodayMinutes() {
  return pomoTodayList().reduce((a, s) => a + (s.minutes || 0), 0);
}
function pomoWeekCount() {
  return lastDays(7).reduce((a, k) => a + dedupeFocusSessions(state.pomo.sessions[k] || []).length, 0);
}
function pomoLinkedTask() {
  const rec = todayRec();
  if (!rec) return null;
  const p = state.pomo;
  // 只有「这一轮已经开始（运行或暂停在中途）」才认绑定任务；
  // 空闲状态下跟着当前时间段走，否则会一直显示上一次的旧任务。
  const inSession = p.running || p.remain < pomoTotal() - .5;
  if (inSession && p.taskId) {
    const t = rec.tasks.find(x => x.id === p.taskId);
    if (t && t.status !== 'done' && t.status !== 'skipped') return t;
  }
  const info = currentInfo(rec);
  return info && (info.mode === 'active' || info.mode === 'doing') ? info.task : null;
}

function pomoStart() {
  const p = state.pomo;
  
  // 检查上个番茄是否已过期
  if (checkPomoExpiry()) {
    // 番茄已过期，自动完成
    return;
  }
  
  const total = pomoTotal();
  p.running = true;
  if (pomoIsCountUp()) {
    // 正向计时：不为 endAt 设上限，只记录"这一段从什么时候继续"
    p.remain = Math.max(0, p.remain || 0);
    p.startAt = Date.now();
    p.endAt = null;
    p.sessionStartAt = p.sessionStartAt || (Date.now() - p.remain * 1000);
  } else {
    if (p.remain <= .5 || p.remain > total) p.remain = total;
    p.endAt = Date.now() + p.remain * 1000;
    p.startAt = Date.now() - (total - p.remain) * 1000;
    p.sessionStartAt = p.sessionStartAt || p.startAt;
  }
  if (p.phase === 'focus') {
    const t = pomoLinkedTask();
    // 同一任务不要同时跑两种计时，避免时长被重复计入
    if (t && t.focusStart) {
      pauseTask(t);
      toast('已暂停任务计时 · 改用番茄钟');
    }
    p.taskId = t ? t.id : null;
    p.taskTitle = t ? t.title : '';
  }
  save();
  haptic('medium');
  syncGuard();
  renderFocus();
  if (immerseOpen) renderImmerse();   // 暂停后继续：不要重放入场动画
  else openImmerse();
}

/** 检查番茄是否已过期 */
function checkPomoExpiry() {
  const p = state.pomo;
  
  if (!p.running || !p.endAt) return false;
  
  if (p.endAt < Date.now()) {
    console.log('[Chronos] Pomodoro已过期，自动结束');
    finishPomo();
    return true;
  }
  
  return false;
}

function pomoPause() {
  const p = state.pomo;
  if (pomoIsCountUp()) {
    p.remain = pomoElapsed();     // 把已计时长固化下来
    p.startAt = null;
  } else {
    p.remain = pomoRemain();
    p.endAt = null;
    p.startAt = null;
  }
  p.running = false;
  save();
  haptic('light');
  syncGuard();
  renderFocus();
  if (immerseOpen) renderImmerse();
}

/** 切换计时方向：正计时 / 倒计时 */
function setPomoMode(mode) {
  const next = mode === POMO_MODE_UP ? POMO_MODE_UP : POMO_MODE_DOWN;
  const p = state.pomo;
  if (p.running) {
    toast('先结束当前这一段，再切换计时方式');
    return;
  }
  p.mode = next;
  p.phase = 'focus';
  p.remain = next === POMO_MODE_UP ? 0 : (POMO_FOCUS[p.preset] || 1500);
  p.endAt = null;
  p.startAt = null;
  p.sessionStartAt = null;
  p.taskId = null;
  p.taskTitle = '';
  save();
  renderFocus();
}

function finishPomoEarly() {
  const p = state.pomo;
  const wasBreak = p.phase === 'break';
  const elapsed = pomoIsCountUp()
    ? Math.max(0, pomoElapsed())
    : Math.max(0, Math.min(pomoTotal(), pomoTotal() - pomoRemain()));
  if (!wasBreak && elapsed > 0) {
    const rec = pomoStartRec();
    const t = rec && p.taskId ? rec.tasks.find(x => x.id === p.taskId) : null;
    if (t) {
      t.pomoAcc = (t.pomoAcc || 0) + elapsed;
      t.actual = (t.focusAcc || 0) + (t.pomoAcc || 0);
      t.modified = true;
    } else {
      const day = rec && (rec.partialFocus || (rec.partialFocus = []));
      if (day) day.push({ sessionId: newSessionId(), start: p.sessionStartAt || p.startAt || Date.now() - elapsed * 1000, end: Date.now(), seconds: elapsed, title: p.taskTitle || '自由专注' });
    }
  }
  p.running = false;
  p.endAt = null;
  p.startAt = null;
  p.sessionStartAt = null;
  p.phase = 'focus';
  p.remain = pomoIsCountUp() ? 0 : (POMO_FOCUS[p.preset] || 1500);
  p.taskId = null;
  p.taskTitle = '';
  save(true);
  syncGuard();
  renderHome();
  renderFocus();
  refreshStats();
  if (immerseOpen) closeImmerse();
  toast(elapsed > 0 ? `已结束本次专注 · ${humanSec(elapsed)} 已计入今日` : '已结束本次专注');
  return elapsed;
}

function pomoReset() {
  const p = state.pomo;
  p.running = false;
  p.endAt = null;
  p.startAt = null;
  p.sessionStartAt = null;
  p.phase = 'focus';
  p.remain = pomoTotal();
  p.taskId = null;      // 重置后不再绑定旧任务
  p.taskTitle = '';
  save();
  syncGuard();
  renderFocus();
  if (immerseOpen) renderImmerse();
}

function pomoSkip() {
  const p = state.pomo;
  // 正计时没有「下一阶段」概念：跳过 = 结束这一段并计入今日
  if (pomoIsCountUp()) { finishPomoEarly(); return; }
  p.running = false;
  p.endAt = null;
  p.startAt = null;
  p.sessionStartAt = null;
  p.taskId = null;
  p.taskTitle = '';
  p.phase = p.phase === 'focus' ? 'break' : 'focus';
  p.remain = pomoTotal();
  save();
  haptic('light');
  syncGuard();
  renderFocus();
  if (immerseOpen) renderImmerse();
  toast(p.phase === 'break' ? '跳过本轮 · 先休息一下' : '休息结束 · 回到专注');
}

function pomoFinish() {
  const p = state.pomo;
  const wasBreak = p.phase === 'break';
  const minutes = Math.round(pomoTotal() / 60);
  // 用计划结束时刻记录，而不是"发现到点"的时刻：
  // 息屏后 JS 定时器可能晚醒十几分钟，用 Date.now() 会让时长和落点都漂
  const endedAt = p.endAt || Date.now();

  if (!wasBreak) {
    const key = pomoStartKey();
    const list = p.sessions[key] || (p.sessions[key] = []);
    list.push({
      sessionId: newSessionId(),
      start: p.startAt || endedAt - minutes * 60000,
      end: endedAt,
      minutes,
      taskId: p.taskId || null,
      title: p.taskTitle || '自由专注'
    });
    p.round = (p.round || 0) + 1;
    if (p.taskId) {
      const rec = pomoStartRec();
      const t = rec && rec.tasks.find(x => x.id === p.taskId);
      if (t) {
        t.pomoAcc = (t.pomoAcc || 0) + minutes * 60;
        t.pomoCount = (t.pomoCount || 0) + 1;
      }
    }
  }

  p.phase = wasBreak ? 'focus' : 'break';
  p.remain = pomoTotal();
  p.startAt = null;
  p.sessionStartAt = null;
  p.taskId = null;
  p.taskTitle = '';
  if (p.auto) {
    p.running = true;
    p.endAt = Date.now() + p.remain * 1000;
    p.startAt = Date.now();
  } else {
    p.running = false;
    p.endAt = null;
  }
  save(true);
  pomoChime();
  haptic('success');
  syncGuard();
  checkMilestones();
  toast(wasBreak ? '休息结束 · 开始下一轮专注' : `完成一个番茄 · ${minutes} 分钟`);
  renderHome();
  renderFocus();
  refreshStats();
  if (immerseOpen) {
    if (p.auto) renderImmerse();
    else closeImmerse();
  }
}

let pomoAudio = null;
function pomoChime() {
  if (!state.pomo.sound) return;
  if (navigator.vibrate) navigator.vibrate([30, 60, 30]);
  try {
    pomoAudio = pomoAudio || new (window.AudioContext || window.webkitAudioContext)();
    const now = pomoAudio.currentTime;
    [880, 1174].forEach((f, i) => {
      const o = pomoAudio.createOscillator(), g = pomoAudio.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0, now + i * .18);
      g.gain.linearRampToValueAtTime(.12, now + i * .18 + .02);
      g.gain.exponentialRampToValueAtTime(.0001, now + i * .18 + .42);
      o.connect(g);
      g.connect(pomoAudio.destination);
      o.start(now + i * .18);
      o.stop(now + i * .18 + .46);
    });
  } catch (e) {}
}

function moveGlider(container, glider, btn) {
  if (!container || !glider || !btn) return;
  requestAnimationFrame(() => {
    glider.style.width = btn.offsetWidth + 'px';
    glider.style.transform = `translateX(${btn.offsetLeft - 4}px)`;
  });
}

function setPomoPreset(v) {
  const p = state.pomo;
  if (p.preset === v && !p.running) return;
  p.preset = v;
  p.phase = 'focus';
  p.remain = v * 60;
  p.running = false;
  p.endAt = null;
  p.startAt = null;
  p.sessionStartAt = null;
  p.taskId = null;
  p.taskTitle = '';
  save(true);
  haptic('light');
  renderFocus();
  toast(`番茄节奏 · ${v} 分钟专注`);
}


/* ---------------- 极简专注界面 ---------------- */
const FOCUS_LINES = [
  '别想太多，先做二十五分钟。',
  '你不需要状态，你只需要开始。',
  '这一轮只做一件事。',
  '慢一点没关系，别停下来。',
  '把手机放远一点，把书拉近一点。',
  '注意力是这年头最贵的东西，别随手送人。',
  '你不是在熬时间，你是在攒筹码。',
  '再坚持十分钟，感觉会不一样。',
  '现在的每一分钟，都是给明年自己的。',
  '一天不需要完美，只需要推进。',
  '累了就慢一点，但别关掉计时。',
  '做完这一段，你就有资格休息。'
];
const BREAK_LINES = [
  '站起来，走两步，看看远处。',
  '眼睛离开屏幕，喝口水。',
  '休息也是计划的一部分。',
  '别刷手机，那不算休息。'
];

let immerseOpen = false;

function immerseLine(phase, remain, total) {
  const list = phase === 'break' ? BREAK_LINES : FOCUS_LINES;
  const elapsed = Math.max(0, total - remain);
  return list[Math.floor(elapsed / 45) % list.length];   // 每 45 秒换一句，不打断阅读
}

/** 番茄页右侧统计区（切页/计时中都会重绘，单独抽出） */
function renderPomoSide() {
  const list = pomoTodayList();
  $('#pomoSummary').innerHTML = `
    <div class="ps"><i>TODAY</i><b>${list.length}<small>个</small></b></div>
    <div class="ps"><i>FOCUS</i><b>${pomoTodayMinutes()}<small>分</small></b></div>
    <div class="ps"><i>7 DAYS</i><b>${pomoWeekCount()}<small>个</small></b></div>`;

  $('#pomoTodayLegend').textContent = `${list.length} 个`;
  const recent = list.slice(-8).reverse();
  $('#pomoLog').innerHTML = recent.length ? recent.map(s => {
    const d = new Date(s.start);
    return `<div class="pomo-log-row">
      <span class="t">${pad(d.getHours())}:${pad(d.getMinutes())}</span>
      <span class="n">${esc(s.title || '自由专注')}</span>
      <span class="m">${s.minutes}′</span>
    </div>`;
  }).join('') : '<div class="empty-state">今天还没有番茄。<br>点上面的按钮，开始第一段。</div>';

  const keys = lastDays(7);
  const counts = keys.map(k => dedupeFocusSessions(state.pomo.sessions[k] || []).length);
  renderPomoBars($('#pomoWeekBars'), keys, counts);
}

function renderImmerse() {
  const el = $('#immerse');
  if (!el) return;
  const p = state.pomo;
  const up = pomoIsCountUp();
  const isBreak = p.phase === 'break' && !up;
  const remain = up ? (p.running ? pomoElapsed() : Math.max(0, p.remain || 0)) : pomoRemain();
  const total = pomoTotal();

  $('#imEyebrow').textContent = isBreak ? 'BREAK · 休息' : (up ? 'COUNT UP · 正计时' : 'FOCUS · 专注');
  $('#imTime').textContent = mmss(remain);
  $('#imLine').textContent = up
    ? immerseLine('focus', 0, Math.max(1, Math.floor(remain / 45) * 45 + 1))
    : immerseLine(p.phase, remain, total);
  $('#imPause').textContent = p.running
    ? (isBreak ? '暂停休息' : '暂停')
    : (isBreak ? '继续休息' : '继续');
  const linked = isBreak ? null : pomoLinkedTask();
  $('#imTask').textContent = isBreak
    ? (p.round ? `已完成 ${p.round} 个番茄` : '休息一下，再回来')
    : (linked ? linked.title : (up ? '正计时 · 不限时长，随时结束' : '自由专注 · 不绑定具体任务'));
  const cycle = POMO_FOCUS[p.preset] || 1500;
  $('#imBar').style.width = up
    ? ((remain % cycle) / cycle * 100).toFixed(2) + '%'
    : (100 - clamp(remain / total, 0, 1) * 100).toFixed(2) + '%';
}

function openImmerse() {
  const el = $('#immerse');
  if (!el) return;
  immerseOpen = true;
  el.classList.add('open');
  el.setAttribute('aria-hidden', 'false');
  renderImmerse();
  $('#imBar').style.width = '0%';
  requestAnimationFrame(() => {
    const p = state.pomo;
    const remain = pomoRemain();
    $('#imBar').style.width = (100 - clamp(remain / pomoTotal(), 0, 1) * 100).toFixed(2) + '%';
  });
}

function closeImmerse() {
  const el = $('#immerse');
  if (!el) return;
  immerseOpen = false;
  el.classList.remove('open');
  el.setAttribute('aria-hidden', 'true');
}

function openPomoExit() {
  const el = $('#pomoExit');
  if (!el) return;
  el.classList.add('open');
  el.setAttribute('aria-hidden', 'false');
}
function closePomoExit() {
  const el = $('#pomoExit');
  if (!el) return;
  el.classList.remove('open');
  el.setAttribute('aria-hidden', 'true');
}

/** 每秒同步一次（由 tickPomo 调用），只改会变的两个东西 */
function tickImmerse() {
  if (!immerseOpen) return;
  const p = state.pomo;
  const remain = pomoRemain();
  const total = pomoTotal();
  const t = $('#imTime');
  if (t) t.textContent = mmss(remain);
  const bar = $('#imBar');
  if (bar) bar.style.width = (100 - clamp(remain / total, 0, 1) * 100).toFixed(2) + '%';
  const line = $('#imLine');
  const next = immerseLine(p.phase, remain, total);
  if (line && line.textContent !== next) line.textContent = next;
}

/* ---------------- 极度沉浸（强制专注） ---------------- */
function usageAccessGranted() {
  const n = N();
  if (!n || !n.usageAccessGranted) return false;
  try { return !!n.usageAccessGranted(); } catch (e) { return false; }
}

function overlayGranted() {
  const n = N();
  if (!n || !n.overlayGranted) return false;
  try { return !!n.overlayGranted(); } catch (e) { return false; }
}

function guardReady() { return usageAccessGranted() && overlayGranted(); }

let guardPendingStart = false;

/**
 * 当前这一轮需要守护的时间段。
 * 番茄钟和「任务计时」两种模式都算——之前只认番茄钟，
 * 但界面写的是"专注期间自动屏蔽"，用户点任务上的开始却不会被拦。
 */
function guardSession() {
  const p = state.pomo;
  if (!p.guard) return null;

  if (p.running && p.phase === 'focus' && p.endAt && p.endAt > Date.now()) {
    return {
      endAt: p.endAt,
      title: (pomoLinkedTask() || {}).title || p.taskTitle || '',
      minutes: Math.round(pomoTotal() / 60)
    };
  }

  const rec = todayRec();
  if (!rec) return null;
  const t = rec.tasks.find(x => x.focusStart);
  if (!t) return null;
  const endMs = parseKey(todayKey()).getTime() + taskEnd(t) * 60000;
  if (endMs <= Date.now() + 5000) return null;
  return {
    endAt: endMs,
    title: t.title || '',
    minutes: Math.max(1, Math.round((endMs - (t.focusStart || Date.now())) / 60000))
  };
}

function syncGuard() {
  const n = N();
  if (!n || !n.startFocusGuard) return;
  const s = guardSession();
  if (!s) {
    guardPendingStart = false;
    try { n.stopFocusGuard(); } catch (e) {}
    return;
  }
  if (!guardReady()) {
    guardPendingStart = true;
    try { n.stopFocusGuard(); } catch (e) {}
    return;
  }
  guardPendingStart = false;
  try { n.startFocusGuard(JSON.stringify(s)); } catch (e) {}
  updateGuardRow();
}

function updateGuardRow() {
  const sub = $('#guardSub');
  const sw = $('#setGuard');
  const p = state.pomo;
  const usage = usageAccessGranted();
  const overlay = overlayGranted();
  const active = !!guardSession() && usage && overlay;
  const n = N();
  if (sw) sw.checked = !!p.guard;

  if (sub) {
    if (active) {
      const alive = n && n.guardRunning ? !!n.guardRunning() : true;
      sub.textContent = alive
        ? '屏蔽中 · 切到无关应用会被立即盖住'
        : '守护未运行 · 开关关掉再打开可重启';
    } else if (p.guard && !(usage && overlay)) {
      sub.textContent = '权限未齐 · 需开启使用情况访问与悬浮窗';
    } else if (p.guard) {
      sub.textContent = '已就绪 · 开始专注后生效';
    } else {
      sub.textContent = '专注期间自动屏蔽无关应用';
    }
  }
}

/** 统一设置极度沉浸开关（专注页与首页共用） */
function setGuardEnabled(on) {
  state.pomo.guard = !!on;
  save(true);
  haptic('light');
  const n = N();
  if (on && n && !usageAccessGranted()) {
    toast('先开启「使用情况访问」权限');
    if (n.openUsageAccessSettings) { try { n.openUsageAccessSettings(); } catch (e) {} }
  } else if (on && n && !overlayGranted()) {
    toast('再开启「显示在其他应用上层」权限');
    if (n.openOverlaySettings) { try { n.openOverlaySettings(); } catch (e) {} }
  } else if (on) {
    toast(state.pomo.running ? '极度沉浸已开启 · 开始屏蔽无关应用' : '极度沉浸已开启 · 开始专注后生效');
  } else {
    toast('极度沉浸已关闭');
  }
  // 只切换守护，不暂停计时
  syncGuard();
  updateGuardRow();
}

function bindGuard() {
  const sw = $('#setGuard');
  if (!sw) return;
  sw.addEventListener('change', () => setGuardEnabled(sw.checked));
}

/* ---------------- 账户（本地版 · Resend 就绪） ---------------- */
const USERS_KEY = 'chronos.users.v1';
const CODES_KEY = 'chronos.codes.v1';

const AVATAR_GRADS = [
  ['#ff8a5c', '#ff5a1f'], ['#5c8fff', '#3478f6'], ['#9b7bff', '#7b52dd'],
  ['#3fcf8e', '#1fae6e'], ['#ffb340', '#f59e0b'], ['#ff6b9e', '#f43f75'],
  ['#42c8d8', '#1a9ec0'], ['#8ec31a', '#65a30d'], ['#c86bff', '#a855f7'],
  ['#ff7a45', '#e04f1f'], ['#4fb3ff', '#2196f3'], ['#66d1a3', '#34a97b']
];

/** 头像：优先用自定义图片，否则用渐变色 + 首字母 */
function avatarHtml(u, cls) {
  const user = u || {};
  if (user.avatarData) {
    return `<span class="avatar-circle ${cls || ''} avatar-photo"><img src="${user.avatarData}" alt=""></span>`;
  }
  const i = typeof user.avatar === 'number' ? user.avatar : 0;
  const g = AVATAR_GRADS[((i || 0) + AVATAR_GRADS.length) % AVATAR_GRADS.length];
  const raw = (user.nickname || user.email || '?').trim();
  const letter = raw.charAt(0).toUpperCase() || '?';
  return `<span class="avatar-circle ${cls || ''}" style="background:linear-gradient(135deg,${g[0]},${g[1]})">${esc(letter)}</span>`;
}
function hashStr(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}

function readJson(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
}
function writeJson(key, val) {
  try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
}

async function requestCodeFor(email) {
  if (window.ChronosCloud && window.ChronosCloud.enabled()) {
    await window.ChronosCloud.sendCode(email);
    return { code: null, mode: 'sent' };
  }
  const code = String(Math.floor(100000 + Math.random() * 900000));
  const store = readJson(CODES_KEY, {});
  store[email] = { code, exp: Date.now() + 10 * 60 * 1000 };
  writeJson(CODES_KEY, store);
  return { code, mode: 'dev' };
}
function verifyCodeFor(email, code) {
  const store = readJson(CODES_KEY, {});
  const rec = store[email];
  if (!rec) return false;
  if (Date.now() > rec.exp) {
    delete store[email];
    writeJson(CODES_KEY, store);
    return false;
  }
  if (String(rec.code) !== String(code).trim()) {
    rec.tries = (rec.tries || 0) + 1;
    if (rec.tries >= 5) delete store[email];   // 试错上限，挡一下暴力猜
    writeJson(CODES_KEY, store);
    return false;
  }
  delete store[email];                          // 一次性：用过即失效
  writeJson(CODES_KEY, store);
  return true;
}

function setUser(u) {
  state.user = u ? {
    email: u.email,
    nickname: u.nickname || '',
    phone: u.phone || '',
    avatar: typeof u.avatar === 'number' ? u.avatar : 0,
    avatarData: u.avatarData || null
  } : null;
  save(true);
  renderAccountUI();
}

function renderAccountUI() {
  const card = $('#profileCard');
  const u = state.user;
  if (card) {
    if (u) {
      card.innerHTML = `
        ${avatarHtml(u, 'avatar-lg')}
        <div class="profile-body">
          <b class="profile-name">${esc(u.nickname || '未命名')}</b>
          <span class="profile-mail">${esc(u.email)}</span>
          ${u.phone ? `<span class="profile-phone">${esc(u.phone)}</span>` : ''}
        </div>
        <button class="pill-btn" data-acct="manage">管理</button>`;
      card.onclick = e => {
        haptic('light');
        openProfileSheet();
      };
    } else {
      card.innerHTML = `
        <span class="avatar-circle avatar-lg avatar-dashed">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="12" cy="8" r="3.6"/><path d="M5 19c.8-3.4 3.6-5 7-5s6.2 1.6 7 5"/></svg>
        </span>
        <div class="profile-body">
          <b class="profile-name">未登录</b>
          <span class="profile-mail">邮箱验证码登录 · 数据保存在本机</span>
        </div>
        <button class="pill-btn" data-acct="login">登录 / 注册</button>`;
      card.onclick = e => {
        haptic('light');
        openAuthSheet();
      };
    }
  }
}

function openAuthSheet() {
  let cooldown = 0;
  let sentCode = null;
  let sentMode = 'dev';
  const html = `
    <div class="sheet-head">
      <div style="flex:1">
        <div class="sheet-eyebrow">ACCOUNT · 账户</div>
        <h2 class="sheet-title">登录 / 注册</h2>
        <div class="sheet-meta">邮箱验证码登录，未注册将自动创建账号</div>
      </div>
      <button class="sheet-close" aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    </div>
    <div class="form">
      <div class="field"><label>邮箱</label><input id="auEmail" type="email" inputmode="email" placeholder="you@example.com"></div>
      <div class="field field-row">
        <input id="auCode" type="text" inputmode="numeric" maxlength="6" placeholder="6 位验证码">
        <button class="pill-btn" id="auSend">获取验证码</button>
      </div>
      <div class="auth-hint" id="auHint" hidden></div>
    </div>
    <div class="sheet-actions">
      <button class="btn btn-primary" id="auNext">下一步</button>
    </div>`;

  openSheet(html, panel => {
    const emailIn = $('#auEmail', panel);
    const codeIn = $('#auCode', panel);
    const sendBtn = $('#auSend', panel);
    const hint = $('#auHint', panel);
    emailIn.focus && setTimeout(() => emailIn.focus(), 350);

    const startCooldown = () => {
      cooldown = 60;
      sendBtn.classList.add('cool');
      const tick = () => {
        if (!document.body.contains(sendBtn)) return;
        if (cooldown <= 0) { sendBtn.disabled = false; sendBtn.textContent = '重新获取'; sendBtn.classList.remove('cool'); return; }
        sendBtn.textContent = cooldown + 's';
        cooldown--;
        setTimeout(tick, 1000);
      };
      tick();
    };

    sendBtn.addEventListener('click', () => {
      const email = emailIn.value.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('请输入有效的邮箱地址'); return; }
      if (cooldown > 0) return;
      sendBtn.disabled = true;
      sendBtn.textContent = '发送中…';
      requestCodeFor(email).then(r => {
        sentCode = r.code; sentMode = r.mode;
        haptic('light');
        startCooldown();
        if (r.mode === 'sent') {
          hint.hidden = false;
          hint.textContent = `验证码已发送到 ${email}，10 分钟内有效`;
          toast('验证码已发送 · 查收邮箱');
        } else {
          hint.hidden = false;
          hint.textContent = `本机模式 · 验证码 ${r.code}（未接邮箱服务，仅本机校验）`;
          toast('开发模式 · 验证码见下方提示');
        }
      }).catch(e => {
        sendBtn.disabled = false;
        sendBtn.textContent = '获取验证码';
        hint.hidden = false;
        hint.textContent = e && e.code === 'rate_limited' ? '请求过于频繁，请稍后再试' : e && e.code === 'cloud_timeout' ? '网络响应超时，请检查网络后重试' : '发送失败，请稍后重试';
        toast(hint.textContent);
      });
    });

    $('#auNext', panel).addEventListener('click', async () => {
      const email = emailIn.value.trim().toLowerCase();
      const code = codeIn.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { toast('请输入有效的邮箱地址'); return; }
      if (!/^\d{6}$/.test(code)) { toast('请输入 6 位验证码'); return; }
      if (window.ChronosCloud && window.ChronosCloud.enabled()) {
        try {
          const auth = await window.ChronosCloud.verify(email, code);
          const users = readJson(USERS_KEY, {});
          const local = users[email] || {};
          setUser({ ...local, ...(auth.user || {}), email });
          closeSheet();
          toast(`欢迎回来 · ${auth.user && auth.user.nickname || local.nickname || email}`);
        } catch (e) {
          toast(e && e.code === 'code_invalid' ? '验证码不正确或已过期' : '登录失败，请稍后重试');
        }
        return;
      }
      if (!verifyCodeFor(email, code)) { toast('验证码不正确或已过期'); return; }
      const users = readJson(USERS_KEY, {});
      if (users[email]) {
        setUser({ ...users[email], email });
        closeSheet();
        toast(`欢迎回来 · ${users[email].nickname || email}`);
      } else {
        openRegisterStep(email);
      }
    });
  });
}

function openRegisterStep(email) {
  const html = `
    <div class="sheet-head">
      <div style="flex:1">
        <div class="sheet-eyebrow">REGISTER · 新账号</div>
        <h2 class="sheet-title">创建账号</h2>
        <div class="sheet-meta">${esc(email)} · 尚未注册</div>
      </div>
      <button class="sheet-close" aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    </div>
    <div class="form">
      <div class="field"><label>昵称</label><input id="rgName" maxlength="12" placeholder="怎么称呼你"></div>
      <div class="field"><label>手机号（可选）</label><input id="rgPhone" type="tel" inputmode="tel" maxlength="20" placeholder="仅保存在本机"></div>
    </div>
    <div class="sheet-actions">
      <button class="btn btn-primary" id="rgCreate">创建账号</button>
    </div>`;
  openSheet(html, panel => {
    setTimeout(() => $('#rgName', panel).focus(), 350);
    $('#rgCreate', panel).addEventListener('click', () => {
      const nickname = $('#rgName', panel).value.trim();
      const phone = $('#rgPhone', panel).value.trim();
      if (!nickname) { toast('给自己起个昵称吧'); return; }
      const users = readJson(USERS_KEY, {});
      const u = { email, nickname, phone, avatar: hashStr(email) % AVATAR_GRADS.length, createdAt: Date.now() };
      users[email] = u;
      writeJson(USERS_KEY, users);
      const codes = readJson(CODES_KEY, {});
      delete codes[email];
      writeJson(CODES_KEY, codes);
      setUser({ ...u, email });
      closeSheet();
      toast('账号已创建 · 欢迎使用时序');
    });
  });
}

function openProfileSheet() {
  const u = state.user;
  if (!u) { openAuthSheet(); return; }
  const html = `
    <div class="sheet-head">
      <div style="flex:1">
        <div class="sheet-eyebrow">PROFILE · 资料</div>
        <h2 class="sheet-title">我的账户</h2>
        <div class="sheet-meta">邮箱 ${esc(u.email)}</div>
      </div>
      <button class="sheet-close" aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    </div>
    <div class="avatar-section">
      <div class="micro-label">头像</div>
      <div class="avatar-custom">
        <span class="avatar-circle avatar-lg" id="pfPreview"></span>
        <div class="avatar-custom-btns">
          <button class="pill-btn" id="pfUpload">从相册选择</button>
          <button class="pill-btn ghost" id="pfClearUpload">清除</button>
        </div>
      </div>
      <input type="file" id="pfFile" accept="image/*" hidden>
      <div class="micro-label" style="margin-top:16px">或选一个渐变</div>
      <div class="avatar-grid" id="pfGrid"></div>
    </div>
    <div class="form">
      <div class="field"><label>昵称</label><input id="pfName" maxlength="12" value="${escAttr(u.nickname || '')}"></div>
      <div class="field"><label>手机号</label><input id="pfPhone" type="tel" inputmode="tel" maxlength="20" value="${escAttr(u.phone || '')}" placeholder="选填"></div>
    </div>
    <div class="sheet-actions">
      <button class="btn btn-primary" id="pfSave">保存</button>
    </div>
    <button class="btn btn-ghost btn-del" id="pfLogout" style="width:100%;margin-top:10px">退出登录</button>`;

  openSheet(html, panel => {
    const grid = $('#pfGrid', panel);
    const nameIn = $('#pfName', panel);
    const fileIn = $('#pfFile', panel);
    let picked = state.user.avatar || 0;
    let avatarData = state.user.avatarData || null;

    const drawPreview = () => {
      const holder = $('#pfPreview', panel);
      if (!holder) return;
      const tmp = document.createElement('div');
      tmp.innerHTML = avatarHtml({ avatar: picked, avatarData, nickname: nameIn.value || state.user.nickname, email: state.user.email }, 'avatar-lg');
      tmp.firstElementChild.id = 'pfPreview';
      holder.replaceWith(tmp.firstElementChild);
    };
    const drawGrid = () => {
      grid.innerHTML = AVATAR_GRADS.map((g, i) => `
        <button class="avatar-opt ${!avatarData && i === picked ? 'is-picked' : ''}" data-g="${i}" style="background:linear-gradient(135deg,${g[0]},${g[1]})">${!avatarData && i === picked ? '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>' : ''}</button>`).join('');
      grid.querySelectorAll('.avatar-opt').forEach(b => {
        b.addEventListener('click', () => {
          picked = Number(b.dataset.g);
          avatarData = null;
          haptic('light');
          drawGrid();
          drawPreview();
        });
      });
    };
    drawGrid();
    drawPreview();

    $('#pfUpload', panel).addEventListener('click', () => { haptic('light'); fileIn.click(); });
    $('#pfClearUpload', panel).addEventListener('click', () => {
      avatarData = null;
      haptic('light');
      drawGrid();
      drawPreview();
      toast('已改用渐变头像');
    });
    fileIn.addEventListener('change', () => {
      const f = fileIn.files && fileIn.files[0];
      if (!f) return;
      if (f.size > 3 * 1024 * 1024) { toast('图片请小于 3MB'); fileIn.value = ''; return; }
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          // 裁成正方形并压到 256px，避免撑爆本地存储
          const S = 256;
          const cv = document.createElement('canvas');
          cv.width = S; cv.height = S;
          const ctx = cv.getContext('2d');
          const side = Math.min(img.width, img.height);
          const sx = (img.width - side) / 2, sy = (img.height - side) / 2;
          ctx.drawImage(img, sx, sy, side, side, 0, 0, S, S);
          avatarData = cv.toDataURL('image/jpeg', .82);
          drawGrid();
          drawPreview();
          haptic('success');
          toast('头像已就绪 · 记得保存');
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(f);
      fileIn.value = '';
    });

    $('#pfSave', panel).addEventListener('click', () => {
      const users = readJson(USERS_KEY, {});
      const nickname = nameIn.value.trim() || state.user.nickname;
      const phone = $('#pfPhone', panel).value.trim();
      const nu = { ...state.user, nickname, phone, avatar: picked, avatarData };
      users[state.user.email] = nu;
      writeJson(USERS_KEY, users);
      setUser(nu);
      if (window.ChronosCloud && window.ChronosCloud.hasSession()) {
        window.ChronosCloud.updateProfile({ nickname, avatar: picked, avatarData }).then(result => {
          if (result && result.user) setUser({ ...nu, ...(result.user || {}) });
        }).catch(e => toast(e && e.code === 'avatar_invalid' ? '头像格式不支持或文件过大' : '本地已保存，云端资料稍后重试'));
      }
      closeSheet();
      toast('资料已保存');
    });
    $('#pfLogout', panel).addEventListener('click', async () => {
      if (window.ChronosCloud && window.ChronosCloud.hasSession()) await window.ChronosCloud.logout();
      setUser(null);
      closeSheet();
      toast('已退出登录 · 数据仍保留在本机');
    });
  });
}

function renderFocus() {
  const p = state.pomo;
  const up = pomoIsCountUp();
  const total = pomoTotal();
  const remain = up
    ? (p.running ? pomoElapsed() : Math.max(0, p.remain || 0))
    : (p.running ? pomoRemain() : p.remain);
  const isBreak = p.phase === 'break' && !up;
  const started = up ? remain > .5 : remain < total - .5;

  $('#pomoPhase').textContent = isBreak ? 'BREAK · 休息' : (up ? 'FOCUS · 正计时' : 'FOCUS · 专注');
  $('#pomoTime').textContent = mmss(remain);

  if (p.running) {
    $('#pomoSub').textContent = isBreak ? '放空一会儿，别刷手机' : (up ? '自由计时 · 结束这一段才计入' : '保持专注 · 别切走');
  } else {
    $('#pomoSub').textContent = started
      ? (isBreak ? '休息已暂停' : '已暂停 · 继续这一段')
      : (isBreak ? '准备休息一下' : (up ? '正计时 · 不限时长，随时结束' : '准备好就开始'));
  }

  if (up) {
    // 正向模式：一圈一个 25 分钟节拍，不是剩余进度
    const cycle = POMO_FOCUS[p.preset] || 1500;
    const frac = (remain % cycle) / cycle;
    $('#pomoFill').style.strokeDashoffset = POMO_C * (p.running || started ? (1 - frac) : 1);
    $('#pomoFill').closest('.pomo-ring').classList.remove('is-break');
  } else {
    const ringWrap = $('#pomoFill').closest('.pomo-ring');
    ringWrap.classList.toggle('is-break', isBreak);
    $('#pomoFill').style.strokeDashoffset = POMO_C * clamp(remain / total, 0, 1);
  }

  $('#pomoMain').textContent = p.running
    ? (isBreak ? '暂停休息' : '暂停专注')
    : started
      ? (isBreak ? '继续休息' : '继续专注')
      : (isBreak ? '开始休息' : (up ? '开始正计时' : '开始专注'));

  $('#pomoSkip').textContent = up ? '结束这一段 · 计入今日' : (isBreak ? '跳过休息 · 直接下一轮' : '跳过这一段');

  const cycle = 4;
  const done = (p.round || 0) % cycle;
  const nowIdx = (!isBreak && started) ? done % cycle : -1;
  $('#pomoDots').innerHTML = Array.from({ length: cycle }, (_, i) =>
    `<i class="${i < done ? 'done' : ''}${i === nowIdx ? ' now' : ''}"></i>`).join('');

  const t = pomoLinkedTask();
  $('#pomoTask').innerHTML = isBreak
    ? (p.round ? `已完成 ${p.round} 个番茄 · 先休息` : '休息一下，不绑定任务')
    : (t ? `当前任务 · <b>${esc(t.title)}</b>` : '自由专注 · 不绑定具体任务');

  $$('#pomoPresets button').forEach(b => b.classList.toggle('on', Number(b.dataset.preset) === p.preset));
  moveGlider($('#pomoPresets'), $('#pomoPresetGlider'), $('#pomoPresets button.on'));
  // 正计时没有「25/5 预设」的概念：把这一排当作节拍提示，标题改掉并弱化
  const presets = $('#pomoPresets');
  if (presets) {
    presets.classList.toggle('is-beat', up);
    const labels = up ? ['25 分圈', '50 分圈', '15 分圈'] : ['25 / 5', '50 / 10', '15 / 3'];
    $$('#pomoPresets button').forEach((b, i) => { b.textContent = labels[i]; });
  }
  $$('#pomoMode button').forEach(b => b.classList.toggle('on', (b.dataset.mode === 'up') === up));
  moveGlider($('#pomoMode'), $('#pomoModeGlider'), $('#pomoMode button.on'));
  renderPomoSide();
  updateGuardRow();
}

function renderPomoBars(container, keys, counts) {
  if (!container) return;
  const max = Math.max(4, ...counts);
  container.innerHTML = keys.map((k, i) => {
    const d = parseKey(k);
    const isToday = k === todayKey();
    const g = barGrad(i);
    return `
      <div class="bar-col ${isToday ? 'is-today' : ''}">
        <div class="bar-val">${counts[i] || ''}</div>
        <div class="bar-track"><div class="bar-fill" data-h="${counts[i] ? clamp(counts[i] / max * 100, 8, 100) : 0}" ${isToday ? '' : `style="background:linear-gradient(180deg,${g[0]},${g[1]})"`}></div></div>
        <div class="bar-label">${isToday ? '今天' : DOW_CN[d.getDay()]}</div>
      </div>`;
  }).join('');
  setTimeout(() => {
    $$('.bar-fill', container).forEach(b => { b.style.height = b.dataset.h + '%'; });
  }, 50);
}

function tickPomo() {
  const p = state.pomo;
  if (!p.running) return;

  if (pomoIsCountUp()) {
    // 正向计时：只刷新显示，永不自动结束
    const secs = pomoElapsed();
    const time = $('#pomoTime');
    if (time) time.textContent = mmss(secs);
    // 进度环在正向模式下按「每 25 分钟一圈」循环，给一点节奏感
    const ring = $('#pomoFill');
    if (ring) {
      const cycle = POMO_FOCUS[p.preset] || 1500;
      const frac = (secs % cycle) / cycle;
      ring.style.strokeDashoffset = POMO_C * (1 - frac);
    }
    tickImmerse();
    return;
  }

  if (!p.endAt) return;
  const remain = pomoRemain();
  if (remain <= .3) {
    p.remain = 0;
    p.running = false;
    pomoFinish();          // 交给 pomoFinish 读取 p.endAt 作为真实结束时刻
    return;
  }
  const total = pomoTotal();
  const time = $('#pomoTime');
  if (time) time.textContent = mmss(remain);
  const ring = $('#pomoFill');
  if (ring) ring.style.strokeDashoffset = POMO_C * clamp(remain / total, 0, 1);
  tickImmerse();
}

/* ---------------- 统计 ---------------- */
function daySummary(rec) {
  if (!rec || !rec.tasks) return { planned: 0, actual: 0, done: 0, total: 0, skipped: 0 };
  const total = rec.tasks.length;
  const done = rec.tasks.filter(t => t.status === 'done').length;
  const skipped = rec.tasks.filter(t => t.status === 'skipped').length;
  const planned = rec.tasks.reduce((a, t) => a + taskDur(t) * 60, 0);
  const actual = dayActualSeconds(rec);
  return { planned, actual, done, total, skipped };
}

function lastDays(n) {
  const out = [];
  const today = new Date();
  for (let i = n - 1; i >= 0; i--) out.push(dateKey(addDays(today, -i)));
  return out;
}

/* ---------------- 打卡日历 ---------------- */
let calDate = new Date();
calDate.setDate(1);

/** 打卡判定：新数据看 celebrated，历史数据按「全部处理完」反推 */
function isCheckedIn(k) {
  if (state.celebrated[k]) return true;
  const rec = state.days[k];
  if (!rec || !rec.tasks || !rec.tasks.length) return false;
  const done = rec.tasks.filter(t => t.status === 'done').length;
  const skipped = rec.tasks.filter(t => t.status === 'skipped').length;
  return done > 0 && done + skipped === rec.tasks.length;
}

function renderCalendar() {
  const el = $('#calendarCard');
  if (!el) return;
  const now = new Date();
  const year = calDate.getFullYear();
  const month = calDate.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const startDow = (new Date(year, month, 1).getDay() + 6) % 7;  // 周一 = 0
  const isCurrent = year === now.getFullYear() && month === now.getMonth();

  const summaries = [null];
  let checks = 0, monthSec = 0, monthDone = 0, monthTotal = 0;
  for (let d = 1; d <= daysInMonth; d++) {
    const k = dateKey(new Date(year, month, d));
    const s = daySummary(state.days[k]);
    summaries[d] = s;
    monthSec += s.actual;
    monthDone += s.done;
    monthTotal += s.total;
  }
  const max = Math.max(1, ...summaries.slice(1).map(s => s.actual));
  const monthRate = monthTotal ? Math.round(monthDone / monthTotal * 100) : 0;

  let cells = '';
  for (let i = 0; i < startDow; i++) cells += '<span class="cal-day out"></span>';
  for (let d = 1; d <= daysInMonth; d++) {
    const dayDate = new Date(year, month, d);
    const k = dateKey(dayDate);
    const sec = summaries[d].actual;
    const checked = isCheckedIn(k);
    if (checked) checks++;
    let lvl = '';
    if (sec > 0) {
      const r = sec / max;
      lvl = r > .8 ? 'l4' : r > .55 ? 'l3' : r > .28 ? 'l2' : 'l1';
    }
    const isToday = k === todayKey();
    const future = dayDate.getTime() > now.getTime() && !isToday;
    cells += `<button class="cal-day ${lvl} ${checked ? 'checked' : ''} ${isToday ? 'today' : ''} ${future ? 'future' : ''}"
      data-date="${k}" aria-label="${k}${checked ? ' 已打卡' : ''}">${d}</button>`;
  }
  const total = startDow + daysInMonth;
  const tail = (7 - total % 7) % 7;
  for (let i = 0; i < tail; i++) cells += '<span class="cal-day out"></span>';

  el.innerHTML = `
    <div class="cal-head">
      <div>
        <div class="micro-label">CHECK-IN CALENDAR</div>
        <h2 class="card-title">打卡日历</h2>
      </div>
      <div class="cal-nav">
        <button class="cal-btn" id="calPrev" aria-label="上个月">‹</button>
        <button class="cal-btn" id="calNext" aria-label="下个月" ${isCurrent ? 'disabled' : ''}>›</button>
      </div>
    </div>
    <div class="cal-layout">
      <div class="cal-main">
        <div class="cal-month">${year} 年 ${month + 1} 月</div>
        <div class="cal-grid cal-dows">${['一', '二', '三', '四', '五', '六', '日'].map(x => `<span class="cal-dow">${x}</span>`).join('')}</div>
        <div class="cal-grid">${cells}</div>
      </div>
      <div class="cal-side">
        <div class="cal-side-title">本月概览</div>
        <div class="cal-summary-grid">
          <div class="cal-stat"><b>${checks}</b><span>打卡天数</span></div>
          <div class="cal-stat"><b>${hText(monthSec)}</b><span>实际投入</span></div>
          <div class="cal-stat"><b>${monthRate}%</b><span>计划完成率</span></div>
          <div class="cal-stat"><b>${calcStreak()}</b><span>当前连续</span></div>
        </div>
        <div class="cal-legend"><i class="h1"></i><i class="h2"></i><i class="h3"></i><i class="h4"></i><span>投入强度</span></div>
        <div class="cal-tip">橙点为打卡 · 点日期查看当天记录</div>
      </div>
    </div>`;

  $('#calPrev', el).addEventListener('click', () => {
    haptic('light');
    calDate.setMonth(calDate.getMonth() - 1);
    renderCalendar();
  });
  $('#calNext', el).addEventListener('click', () => {
    if (isCurrent) return;
    haptic('light');
    calDate.setMonth(calDate.getMonth() + 1);
    renderCalendar();
  });
  el.querySelectorAll('.cal-day[data-date]').forEach(btn => {
    btn.addEventListener('click', () => {
      haptic('light');
      openDaySheet(btn.dataset.date);
    });
  });
}

function openDaySheet(k) {
  const rec = state.days[k];
  const s = daySummary(rec);
  const tasks = (rec && rec.tasks) || [];
  const done = tasks.filter(t => t.status === 'done').length;
  const skipped = tasks.filter(t => t.status === 'skipped').length;
  const rv = state.reviews[k];
  const checked = isCheckedIn(k);
  const d = parseKey(k);
  openSheet(`
    <div class="sheet-head">
      <div style="flex:1">
        <div class="sheet-eyebrow">${k}</div>
        <h2 class="sheet-title">${d.getMonth() + 1} 月 ${d.getDate()} 日 · ${DOW_CN[d.getDay()]}</h2>
        <div class="sheet-meta">${checked ? '已打卡 · ' : ''}实际 ${hText(s.actual)} · 完成 ${done}/${tasks.length}${skipped ? ' · 跳过 ' + skipped : ''}</div>
      </div>
      <button class="sheet-close" aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    </div>
    ${rv && rv.text ? `<div class="sheet-note">${esc(rv.text)}</div>` : ''}
    <div class="report-list" style="margin-top:16px">
      <div class="report-row"><span>计划投入</span><b>${hText(s.planned)}</b></div>
      <div class="report-row"><span>实际投入</span><b>${hText(s.actual)}</b></div>
      <div class="report-row"><span>完成率</span><b>${s.total ? Math.round(s.done / s.total * 100) : 0}%</b></div>
      <div class="report-row"><span>番茄</span><b>${dedupeFocusSessions(state.pomo.sessions[k] || []).length} 个</b></div>
    </div>
    <div class="detail-note">${checked ? '这天完成了当日计划，已计入打卡。' : '这天没有完成全部计划，未打卡。'}</div>`);
}

let statsRange = 7;

/** 统计页不可见时不必重算：切到统计页时会整体重绘 */
function refreshStats() { if (tabIndex === 2) renderStats(); }

/**
 * 7/30 天切换时给「周期段」一个短促的高亮，让人一眼看出变化的只是这一段，
 * 下面的「按月回顾」不参与区间切换。
 */
function flashStatsPeriod() {
  const cards = Array.from(document.querySelectorAll('.period-card'));
  if (!cards.length) return;
  cards.forEach(card => {
    card.classList.remove('is-period-flash');
    void card.offsetWidth;      // 强制回流，连续切换也能重新触发
    card.classList.add('is-period-flash');
  });
  clearTimeout(flashStatsPeriod._timer);
  flashStatsPeriod._timer = setTimeout(() => {
    cards.forEach(card => card.classList.remove('is-period-flash'));
  }, 620);
}

/** 「按月回顾」折叠：手机默认收起，大屏默认展开 */
function bindMonthToggle() {
  const toggle = $('#monthToggle');
  const card = $('#calendarCard');
  if (!toggle || !card) return;
  if (toggle.dataset.bound === '1') return;
  toggle.dataset.bound = '1';

  const wide = () => globalThis.matchMedia && globalThis.matchMedia('(min-width: 760px)').matches;
  const setOpen = open => {
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    card.classList.toggle('is-collapsed', !open);
    if (open) renderCalendar();
  };
  setOpen(wide());
  toggle.addEventListener('click', () => {
    if (wide()) return;
    haptic('light');
    const open = toggle.getAttribute('aria-expanded') !== 'true';
    setOpen(open);
  });
}

function buildExportFilename(date = new Date()) {
  return `chronos-${dateKey(date)}.json`;
}

function renderFocusHeatmap() {
  const el = $('#focusHeatmap');
  if (!el) return;
  const grid = aggregateFocusHeatmap(Object.fromEntries(lastDays(30).map(k => [k, state.pomo.sessions[k] || []])));
  const max = Math.max(1, ...grid.flat());
  const labels = ['一', '二', '三', '四', '五', '六', '日'];
  el.innerHTML = `<div class="heatmap-wrap"><div class="heatmap-hours"><span></span>${Array.from({length:24}, (_, h) => `<span>${h % 3 === 0 ? String(h).padStart(2, '0') : ''}</span>`).join('')}</div>${grid.map((row, dow) => `<div class="heatmap-row"><span class="heatmap-day">周${labels[dow]}</span>${row.map((seconds, hour) => `<i class="heatmap-cell" title="周${labels[dow]} ${hour}:00 · ${hText(seconds)}" style="--heat:${seconds ? Math.max(.12, seconds / max) : 0}"></i>`).join('')}</div>`).join('')}</div><div class="heatmap-legend"><span>少</span><i style="--heat:.12"></i><i style="--heat:.45"></i><i style="--heat:.8"></i><i style="--heat:1"></i><span>多</span></div>`;
}

function renderStats() {
  const range = statsRange;
  const keys = lastDays(range);
  const sums = keys.map(k => daySummary(state.days[k]));
  const totalActual = sums.reduce((a, s) => a + s.actual, 0);
  const totalPlanned = sums.reduce((a, s) => a + s.planned, 0);
  const doneCount = sums.reduce((a, s) => a + s.done, 0);
  const totalCount = sums.reduce((a, s) => a + s.total, 0);
  const rate = totalCount ? Math.round(doneCount / totalCount * 100) : 0;
  const streak = calcStreak();
  // 完成率的分母只含"有记录的日期"，日均也必须同口径，
  // 否则会出现"日均 1.2h / 完成率 87%"这种互相打架的组合
  const activeDays = keys.filter(k => state.days[k]).length || 1;
  const avg = totalActual / activeDays;

  const pomoMap = state.pomo.sessions;
  const pomoCount = keys.reduce((a, k) => a + dedupeFocusSessions(pomoMap[k] || []).length, 0);
  const pomoMins = keys.reduce((a, k) =>
    a + dedupeFocusSessions(pomoMap[k] || []).reduce((x, s) => x + (s.minutes || 0), 0), 0);

  renderFocusHeatmap();

  $('#statHero').innerHTML = `
    <div class="stat-block">
      <div class="k">${range} 天投入</div>
      <div class="v">${hText(totalActual)}</div>
      <div class="s">日均 ${hText(avg)} · ${activeDays} 天有记录</div>
    </div>
    <div class="stat-block">
      <div class="k">完成率</div>
      <div class="v">${rate}<small>%</small></div>
      <div class="s">${doneCount} / ${totalCount} 个时段</div>
    </div>
    <div class="stat-block">
      <div class="k">连续坚持</div>
      <div class="v">${streak}<small>天</small></div>
      <div class="s">${streak > 0 ? '保持住这个节奏' : '今天开始第一天'}</div>
    </div>
    <div class="stat-block">
      <div class="k">番茄专注</div>
      <div class="v">${pomoCount}<small>个</small></div>
      <div class="s">${pomoMins ? hText(pomoMins * 60) + ' 深度专注' : '去专注页开始第一个'}</div>
    </div>`;

  // 每日柱状
  const maxSec = Math.max(3600 * 8, ...sums.map(s => s.actual));
  $('#barsLabel').textContent = range === 7 ? 'LAST 7 DAYS' : 'LAST 30 DAYS';
  $('#bars').classList.toggle('dense', range > 7);
  $('#bars').innerHTML = keys.map((k, i) => {
    const s = sums[i];
    const hgt = s.actual > 0 ? clamp(s.actual / maxSec * 100, 5, 100) : 0;
    const d = parseKey(k);
    const isToday = k === todayKey();
    const sparse = range > 7 && !isToday && (i % 5 !== 4);
    const label = isToday ? '今天' : (range > 7 ? `${d.getMonth() + 1}/${d.getDate()}` : DOW_CN[d.getDay()]);
    const g = barGrad(i);
    return `
      <div class="bar-col ${isToday ? 'is-today' : ''}">
        <div class="bar-val">${s.actual > 0 && !sparse ? hText(s.actual) : ''}</div>
        <div class="bar-track"><div class="bar-fill" data-h="${hgt}" ${isToday ? '' : `style="background:linear-gradient(180deg,${g[0]},${g[1]})"`}></div></div>
        <div class="bar-label">${sparse ? '' : label}</div>
      </div>`;
  }).join('');

  // 科目分布（当前区间）
  const subjectSec = {};
  Object.keys(SUBJECTS).forEach(s => subjectSec[s] = 0);
  keys.forEach(k => {
    const rec = state.days[k];
    (rec ? rec.tasks : []).forEach(t => {
      if (t.status === 'done' || taskSeconds(t) > 0) {
        const s = t.subject || '其他';
        subjectSec[s] = (subjectSec[s] || 0) + taskSeconds(t);
      }
    });
  });
  const subjArr = Object.keys(subjectSec).filter(s => s !== '休息' && subjectSec[s] > 0)
    .map(s => ({ s, sec: subjectSec[s] })).sort((a, b) => b.sec - a.sec);
  const subjMax = Math.max(1, ...subjArr.map(x => x.sec));
  $('#subjectList').innerHTML = subjArr.length ? subjArr.map(x => `
    <div class="subject-row">
      <div class="subject-name">${x.s}</div>
      <div class="subject-track"><div class="subject-fill" data-w="${clamp(x.sec / subjMax * 100, 6, 100)}" style="background:${subjectColor(x.s)}"></div></div>
      <div class="subject-time">${hText(x.sec)}</div>
    </div>`).join('') : `<div class="empty-state">还没有记录。<br>完成第一个学习时段后，这里会亮起来。</div>`;
  $('#subjectTotal').textContent = subjArr.length
    ? '共 ' + Math.round(subjArr.reduce((a, x) => a + x.sec, 0) / 3600) + ' 小时'
    : '暂无数据';

  // 与上一周期对比
  const prevKeys = lastDays(range * 2).slice(0, range);
  const prevActual = prevKeys.reduce((a, k) => a + daySummary(state.days[k]).actual, 0);
  const diff = prevActual > 0 ? Math.round((totalActual - prevActual) / prevActual * 100) : null;
  const bestIdx = sums.reduce((mi, s, i) => s.actual > sums[mi].actual ? i : mi, 0);
  const bestDay = sums.length && sums[bestIdx].actual > 0
    ? DOW_CN[parseKey(keys[bestIdx]).getDay()] + ' · ' + hText(sums[bestIdx].actual)
    : '——';

  // 阶段总结
  const subjBest = subjArr[0] ? subjArr[0].s : '——';
  const win = recSpanAvg();
  $('#reportCard').innerHTML = `
    <div class="micro-label">PERIOD REVIEW</div>
    <h2 class="card-title" style="margin-bottom:14px">近 ${range} 天的投入总结</h2>
    <div class="report-list">
      <div class="report-row"><span>计划投入</span><b>${hText(totalPlanned)}</b></div>
      <div class="report-row"><span>实际投入</span><b>${hText(totalActual)}</b></div>
      <div class="report-row"><span>计划完成率</span><b>${rate}%</b></div>
      <div class="report-row"><span>番茄专注</span><b>${pomoCount} 个 · ${hText(pomoMins * 60)}</b></div>
      <div class="report-row"><span>投入最多的分类</span><b>${subjBest}</b></div>
      <div class="report-row"><span>单日最高投入</span><b>${bestDay}</b></div>
      <div class="report-row"><span>最稳定的时段</span><b>${win}</b></div>
      <div class="report-row"><span>较上一周期</span><b>${diff == null ? '——' : (diff >= 0 ? '+' : '') + diff + '%'}</b></div>
      <div class="report-row"><span>完成 / 跳过</span><b>${doneCount} / ${sums.reduce((a, s) => a + s.skipped, 0)}</b></div>
    </div>
    ${state.demo ? '<div class="report-row" style="margin-top:12px;font-size:10px;color:var(--ink-3)">含演示数据 · 可在设置中清除</div>' : ''}`;

  renderGoalCard();
  renderCalendar();
  bindMonthToggle();

  setTimeout(() => {
    $$('#bars .bar-fill').forEach(b => { b.style.height = b.dataset.h + '%'; });
    $$('#subjectList .subject-fill').forEach(b => { b.style.width = b.dataset.w + '%'; });
  }, 60);
}

/* ---------------- 卡片详情 ---------------- */

function dRow(a, b, c, d) {
  return `<div class="detail-row"><span class="d-day">${a}</span><span class="d-v">${b}</span><span class="d-v">${c}</span><span class="d-strong">${d}</span></div>`;
}

function dHead(cols) {
  return `<div class="detail-row detail-head"><span>${cols[0]}</span><span class="d-v">${cols[1]}</span><span class="d-v">${cols[2]}</span><span class="d-strong">${cols[3]}</span></div>`;
}

function dTable(inner) {
  return `<div class="detail-table">${inner}</div>`;
}

const monthDay = k => { const d = parseKey(k); return `${d.getMonth() + 1}/${d.getDate()}`; };
const weekDay = k => DOW_CN[parseKey(k).getDay()];

/** 区间内每个分类的投入 */
function categoryTotals(keys) {
  const map = {};
  keys.forEach(k => {
    const rec = state.days[k];
    (rec ? rec.tasks : []).forEach(t => {
      const sec = taskSeconds(t);
      if (sec <= 0) return;
      const s = t.subject || '其他';
      map[s] = (map[s] || 0) + sec;
    });
  });
  return Object.keys(map).map(s => ({ s, sec: map[s] })).sort((a, b) => b.sec - a.sec);
}

/** 番茄记录扁平化 */
function pomoRecords(keys) {
  const out = [];
  keys.forEach(k => {
    dedupeFocusSessions(state.pomo.sessions[k] || []).forEach(s => out.push({ ...s, date: k }));
  });
  return out.sort((a, b) => b.start - a.start);
}

function openDetail(kind) {
  const range = statsRange;
  const keys = lastDays(range);
  const sums = keys.map(k => daySummary(state.days[k]));
  const totalActual = sums.reduce((a, s) => a + s.actual, 0);
  const totalPlanned = sums.reduce((a, s) => a + s.planned, 0);
  const doneCount = sums.reduce((a, s) => a + s.done, 0);
  const totalCount = sums.reduce((a, s) => a + s.total, 0);
  const skippedCount = sums.reduce((a, s) => a + s.skipped, 0);
  const rate = totalCount ? Math.round(doneCount / totalCount * 100) : 0;
  // 与总览卡同口径：分母用「有记录的日期」，不是区间天数
  const recordedDays = keys.filter(k => state.days[k]).length || 1;
  const avg = totalActual / recordedDays;
  const streak = calcStreak();

  const pomoRecs = pomoRecords(keys);
  const pomoMins = pomoRecs.reduce((a, s) => a + (s.minutes || 0), 0);
  const avgPomo = pomoRecs.length ? Math.round(pomoMins / pomoRecs.length) : 0;

  const activeDays = sums.filter(s => s.actual > 0).length;
  let bestIdx = 0;
  sums.forEach((s, i) => { if (s.actual > sums[bestIdx].actual) bestIdx = i; });
  const bestDay = sums.length && sums[bestIdx].actual > 0
    ? `${monthDay(keys[bestIdx])} · ${weekDay(keys[bestIdx])} · ${hText(sums[bestIdx].actual)}`
    : '——';

  let title = '', eyebrow = '', meta = '', body = '';

  if (kind === 'overview') {
    eyebrow = 'OVERVIEW · 总览';
    title = `近 ${range} 天数据`;
    meta = `有记录 ${recordedDays} 天 · 平均每天 ${hText(avg)}`;
    body = dTable(
      dHead(['项目', '数值', '', '占比'])
      + dRow('实际投入', '', '', hText(totalActual))
      + dRow('计划投入', '', '', hText(totalPlanned))
      + dRow('完成时段', `${doneCount} 个`, `跳过 ${skippedCount} 个`, `${rate}%`)
      + dRow('连续坚持', '', '', `${streak} 天`)
      + dRow('番茄专注', `${pomoRecs.length} 个`, `均 ${avgPomo} 分`, hText(pomoMins * 60))
      + dRow('活跃天数', `${activeDays} / ${range}`, '', `${Math.round(activeDays / range * 100)}%`)
    ) + `<div class="detail-note">计划完成率 = 已完成时段 ÷ 全部时段；活跃天数指当天有实际投入记录。</div>`;
  } else if (kind === 'daily') {
    eyebrow = 'DAILY · 每日';
    title = '每日投入明细';
    meta = `近 ${range} 天 · 共 ${hText(totalActual)}`;
    const rows = keys.slice().reverse().map((k, idx) => {
      const s = sums[range - 1 - idx];
      if (range === 7 || s.actual > 0) {
        return dRow(
          k === todayKey() ? `今天 · ${monthDay(k)}` : `${monthDay(k)} · ${weekDay(k)}`,
          hText(s.actual),
          `${s.done}/${s.total}`,
          hText(s.planned)
        );
      }
      return '';
    }).join('');
    body = dTable(dHead(['日期', '实际', '完成', '计划']) + rows)
      + `<div class="detail-note">「完成」为已完成时段数 ÷ 当天时段总数。</div>`;
  } else if (kind === 'category') {
    eyebrow = 'CATEGORY · 分类';
    title = '分类投入明细';
    meta = `近 ${range} 天 · 共 ${hText(totalActual)}`;
    const cats = categoryTotals(keys);
    const total = cats.reduce((a, x) => a + x.sec, 0) || 1;
    body = cats.length
      ? dTable(
        dHead(['分类', '时段', '占比', '时长'])
        + cats.map(c => {
          const n = keys.reduce((a, k) => a + ((state.days[k] || {}).tasks || [])
            .filter(t => (t.subject || '其他') === c.s && taskSeconds(t) > 0).length, 0);
          return dRow(
            `<i class="d-dot" style="background:${subjectColor(c.s)}"></i>${esc(c.s)}`,
            `${n} 个`,
            `${Math.round(c.sec / total * 100)}%`,
            hText(c.sec)
          );
        }).join('')
      )
      : `<div class="empty-state">这个区间还没有投入记录。<br>完成第一个时段后再来看。</div>`;
    if (cats.length) body += `<div class="detail-note">统计口径：仅计入实际投入大于 0 的时段。</div>`;
  } else if (kind === 'rhythm') {
    const hk = lastDays(30);
    const hs = hk.map(k => daySummary(state.days[k]));
    const hTotal = hs.reduce((a, s) => a + s.actual, 0);
    const hActive = hs.filter(s => s.actual > 0).length;
    eyebrow = 'RHYTHM · 节奏';
    title = '30 天节奏明细';
    meta = `活跃 ${hActive} / 30 天 · 累计 ${hText(hTotal)}`;
    const recent = hk.slice().reverse().filter(k => daySummary(state.days[k]).actual > 0).slice(0, 14);
    body = dTable(
      dHead(['最近记录', '实际', '完成', '计划'])
      + (recent.length ? recent.map(k => {
        const s = daySummary(state.days[k]);
        return dRow(`${monthDay(k)} · ${weekDay(k)}`, hText(s.actual), `${s.done}/${s.total}`, hText(s.planned));
      }).join('') : '')
    ) + (recent.length ? '' : `<div class="empty-state">最近 30 天还没有投入记录。</div>`)
      + `<div class="detail-note">热力格颜色越深，表示当天实际投入越多（按 30 天内最高值归一）。</div>`;
  } else if (kind === 'pomo' || kind === 'pomoWeek' || kind === 'pomoSummary') {
    const pk = kind === 'pomo' ? lastDays(range) : lastDays(7);
    const recs = pomoRecords(pk);
    const mins = recs.reduce((a, s) => a + (s.minutes || 0), 0);
    eyebrow = 'POMODORO · 番茄';
    title = kind === 'pomoSummary' ? '番茄数据明细' : (kind === 'pomo' ? `近 ${range} 天番茄` : '近 7 天番茄');
    meta = `${recs.length} 个 · 累计 ${hText(mins * 60)}${recs.length ? ` · 均 ${Math.round(mins / recs.length)} 分` : ''}`;
    const dayRows = pk.slice().reverse().map(k => {
      const list = state.pomo.sessions[k] || [];
      const m = list.reduce((a, s) => a + (s.minutes || 0), 0);
      if (!list.length && kind !== 'pomo') return '';
      return dRow(k === todayKey() ? `今天 · ${monthDay(k)}` : `${monthDay(k)} · ${weekDay(k)}`, `${list.length} 个`, hText(m * 60), '');
    }).join('');
    body = dTable(dHead(['日期', '个数', '时长', '']) + dayRows);
    if (recs.length) {
      body += `<div class="micro-label" style="margin:18px 0 8px">最近记录</div>` + dTable(
        dHead(['时间', '任务', '', '时长'])
        + recs.slice(0, 12).map(s => {
          const d = new Date(s.start);
          return dRow(
            `${monthDay(s.date)} ${pad(d.getHours())}:${pad(d.getMinutes())}`,
            esc(s.title || '自由专注'),
            '',
            `${s.minutes}′`
          );
        }).join('')
      );
    } else {
      body += `<div class="empty-state">还没有番茄记录。<br>去专注页开始第一个。</div>`;
    }
  } else if (kind === 'pomoLog') {
    const list = pomoTodayList().slice().sort((a, b) => b.start - a.start);
    eyebrow = 'TODAY · 今日';
    title = '今日番茄记录';
    meta = `${list.length} 个 · ${hText(pomoTodayMinutes() * 60)}`;
    body = list.length
      ? dTable(
        dHead(['时间', '任务', '', '时长'])
        + list.map(s => {
          const d = new Date(s.start);
          return dRow(`${pad(d.getHours())}:${pad(d.getMinutes())}`, esc(s.title || '自由专注'), '', `${s.minutes}′`);
        }).join('')
      )
      : `<div class="empty-state">今天还没有番茄。<br>点上面的按钮，开始第一段。</div>`;
  } else if (kind === 'insight') {
    eyebrow = 'INSIGHTS · 分析';
    title = '这些数字怎么来的';
    meta = '统计口径与本期结论';
    const prevActual = lastDays(range * 2).slice(0, range)
      .reduce((a, k) => a + daySummary(state.days[k]).actual, 0);
    const diff = prevActual > 0 ? Math.round((totalActual - prevActual) / prevActual * 100) : null;
    const cats = categoryTotals(keys);
    body = `<div class="report-list">
      <div class="report-row"><span>日均投入</span><b>${hText(avg)}</b></div>
      <div class="report-row"><span>投入最多分类</span><b>${cats[0] ? esc(cats[0].s) + ' · ' + hText(cats[0].sec) : '——'}</b></div>
      <div class="report-row"><span>更活跃的时段</span><b>${recSpanAvg()}</b></div>
      <div class="report-row"><span>与上一周期相比</span><b>${diff == null ? '——' : (diff >= 0 ? '+' : '') + diff + '%'}</b></div>
      <div class="report-row"><span>单日最高投入</span><b>${bestDay}</b></div>
      <div class="report-row"><span>番茄平均时长</span><b>${avgPomo ? avgPomo + ' 分钟' : '——'}</b></div>
    </div>
    <div class="detail-note">「上一周期」取紧邻的同等长度区间做对比；番茄平均时长只统计已完成并记录的番茄。</div>`;
  } else {
    return;
  }

  openSheet(`
    <div class="sheet-head">
      <div style="flex:1">
        <div class="sheet-eyebrow">${eyebrow}</div>
        <h2 class="sheet-title">${title}</h2>
        <div class="sheet-meta">${meta}</div>
      </div>
      <button class="sheet-close" aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button>
    </div>
    <div class="detail-wrap">${body}</div>`);
}

function bindDetailCards() {
  $$('.tap-card').forEach(el => {
    el.addEventListener('click', () => {
      const kind = el.dataset.detail;
      if (!kind) return;
      haptic('light');
      openDetail(kind);
    });
  });
}

function recSpanAvg() {
  let m = 0, a = 0, e = 0;
  Object.values(state.days).forEach(rec => {
    (rec.tasks || []).forEach(t => {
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

function calcStreak() {
  let count = 0;
  const today = new Date();
  // 数据只保留 120 天，再往前数没有意义
  for (let i = 0; i < 120; i++) {
    const k = dateKey(addDays(today, -i));
    const s = daySummary(state.days[k]);
    if (s.done > 0) count++;
    else if (i === 0) continue;
    else break;
  }
  return count;
}

/* ---------------- 设置 ---------------- */
let themeMedia = null;
let themeMediaListenerBound = false;

function bindSystemTheme() {
  if (themeMediaListenerBound || !window.matchMedia) return;
  try {
    themeMedia = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => { if (state.theme === 'system') applyTheme(); };
    if (themeMedia.addEventListener) themeMedia.addEventListener('change', onChange);
    else if (themeMedia.addListener) themeMedia.addListener(onChange);
    themeMediaListenerBound = true;
  } catch (e) { themeMedia = null; }
}

function applyTheme() {
  bindSystemTheme();
  const dark = state.theme === 'dark' || (state.theme === 'system' && !!(themeMedia && themeMedia.matches));
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.body.classList.toggle('motion', !!state.motion);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0f0f12' : '#f2f2f4');
  const n = N();
  if (n && n.setTheme) { try { n.setTheme(dark ? 'dark' : 'light'); } catch (e) {} }
}

function bindSettings() {
  $('#setReminder').checked = state.remind;
  $('#setAdvance').value = String(state.advance);
  $('#setTheme').value = state.theme;
  $('#setMotion').checked = state.motion;
  $('#setPomoPreset').value = String(state.pomo.preset);
  $('#setPomoAuto').checked = state.pomo.auto;
  $('#setPomoSound').checked = state.pomo.sound;
  $('#tplSummary').textContent = `${state.template.length} 个时段 · ${hText(state.template.reduce((a, t) => a + Math.max(0, t.end - t.start) * 60, 0))}`;

  $('#setReminder').addEventListener('change', e => {
    state.remind = e.target.checked;
    save(true); haptic('light');
    toast(state.remind ? '提醒已开启' : '提醒已关闭');
    checkPermissions();
  });
  $('#setAdvance').addEventListener('change', e => {
    state.advance = Number(e.target.value);
    save(true);
    toast(state.advance ? `提前 ${state.advance} 分钟提醒` : '已关闭提前提醒');
  });
  $('#setTheme').addEventListener('change', e => {
    state.theme = e.target.value;
    applyTheme(); save(true); haptic('light');
  });
  $('#setMotion').addEventListener('change', e => {
    state.motion = e.target.checked;
    applyTheme(); save(true); haptic('light');
  });
  $('#setPomoPreset').addEventListener('change', e => {
    setPomoPreset(Number(e.target.value));
  });
  $('#setPomoAuto').addEventListener('change', e => {
    state.pomo.auto = e.target.checked;
    save(true); haptic('light');
    toast(state.pomo.auto ? '结束后自动接续下一阶段' : '结束后等待手动开始');
  });
  $('#setPomoSound').addEventListener('change', e => {
    state.pomo.sound = e.target.checked;
    save(true); haptic('light');
    toast(state.pomo.sound ? '结束时响铃并震动' : '已关闭结束提示音');
  });
  $('#btnEditTemplate').addEventListener('click', () => openTemplateSheet());
  $('#btnNotifyPerm').addEventListener('click', () => {
    const n = N();
    if (n && n.requestNotificationPermission) n.requestNotificationPermission();
    else toast('请在系统设置中开启通知权限');
  });
  $('#btnExactPerm').addEventListener('click', () => {
    const n = N();
    if (n && n.openExactAlarmSettings) n.openExactAlarmSettings();
    else toast('浏览器预览中无法修改系统权限');
  });
  $('#btnUsagePerm').addEventListener('click', () => {
    const n = N();
    if (n && n.openUsageAccessSettings) n.openUsageAccessSettings();
    else toast('浏览器预览中无法修改系统权限');
  });
  $('#btnOverlayPerm').addEventListener('click', () => {
    const n = N();
    if (n && n.openOverlaySettings) n.openOverlaySettings();
    else toast('浏览器预览中无法修改系统权限');
  });
  $('#btnSyncNow').addEventListener('click', async e => {
    const cloud = window.ChronosCloud;
    if (!cloud || !cloud.enabled()) { toast('后端尚未配置，暂时无法同步'); return; }
    if (!cloud.hasSession()) { toast('请先登录同一个账号'); return; }
    const button = e.currentTarget;
    button.disabled = true;
    button.textContent = '同步中…';
    try {
      await cloud.syncNow();
      checkPermissions();
      const sync = cloud.getSyncStatus ? cloud.getSyncStatus() : {};
      toast(sync.status === 'idle' ? '同步完成' : '同步仍在后台继续，请查看状态');
    } catch (err) {
      checkPermissions();
      toast('同步失败，请查看状态提示');
    } finally {
      button.disabled = false;
      button.textContent = '立即同步';
    }
  });
  $('#btnFeedback').addEventListener('click', () => openFeedbackSheet());
  $('#btnCheckUpdate').addEventListener('click', async () => {
    if (!window.ChronosCloud || !window.ChronosCloud.enabled()) { toast('后端尚未配置，暂时无法检查更新'); return; }
    try {
      const result = await window.ChronosCloud.latest();
      if (result && result.release) toast('发现新版本 ' + result.release.version);
      else toast('当前已是最新版本');
    } catch (e) { toast('检查更新失败，请稍后重试'); }
  });
  $('#btnExport').addEventListener('click', () => {
    const snapshot = Object.assign({}, state, {
      user: state.user ? Object.assign({}, state.user, { avatarData: null }) : null
    });
    const data = JSON.stringify({ app: 'Chronos', version: 1, exportedAt: new Date().toISOString(), state: snapshot }, null, 2);
    const name = buildExportFilename();
    const n = N();
    if (n && n.exportFile) {
      n.exportFile(name, data);
      toast('选择保存位置…');
    } else {
      const blob = new Blob([data], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      toast('学习数据已导出为文件');
    }
  });
  $('#btnImport').addEventListener('click', () => {
    haptic('light');
    $('#importFile').click();
  });

  /* 同步事故后的一键回退：云端覆盖本机前留下的快照 */
  function readCloudBackups() {
    try {
      const list = JSON.parse(localStorage.getItem(BACKUPS_KEY) || '[]');
      return Array.isArray(list) ? list.filter(item => item && item.state) : [];
    } catch (e) { return []; }
  }
  const BACKUP_REASON_LABELS = {
    boot: '启动同步',
    login: '登录同步',
    poll: '后台同步',
    rebase: '冲突合并',
    cloud_overwrite: '云端覆盖'
  };
  function backupReasonLabel(reason) {
    return BACKUP_REASON_LABELS[String(reason || '')] || '同步快照';
  }
  function readCloudBackup() { return readCloudBackups()[0] || null; }
  function refreshCloudRestoreRow() {
    const row = $('#rowCloudRestore');
    if (!row) return;
    const backups = readCloudBackups();
    const bk = backups[0];
    if (!bk) { row.hidden = true; return; }
    row.hidden = false;
    const d = new Date(bk.at || Date.now());
    const sub = $('#cloudRestoreSub');
    if (sub) {
      const pad2 = n => String(n).padStart(2, '0');
      const when = `${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
      sub.textContent = `最近快照 · ${when} · 共 ${backups.length} 份可恢复`;
    }
    const list = $('#cloudBackupList');
    if (list) {
      list.hidden = false;
      const pad2 = n => String(n).padStart(2, '0');
      list.innerHTML = backups.map((item, index) => {
        const d = new Date(item.at || Date.now());
        const when = `${d.getMonth() + 1}/${d.getDate()} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
        return `<button class="backup-item" data-backup-index="${index}"><span>${when}</span><small>${esc(backupReasonLabel(item.reason))}</small><b>恢复</b></button>`;
      }).join('');
      list.querySelectorAll('[data-backup-index]').forEach(btn => btn.addEventListener('click', () => restoreCloudBackup(Number(btn.dataset.backupIndex))));
    }
  }
  function restoreCloudBackup(index) {
    haptic('light');
    const bk = readCloudBackups()[index];
    if (!bk) { toast('没有可恢复的快照'); return; }
    if (!confirm('恢复这份本机快照？恢复后会覆盖当前数据，并在下次登录时重新同步。')) return;
    try {
      state = normalizeState(bk.state);
      if (window.ChronosCloud && window.ChronosCloud.hasSession()) window.ChronosCloud.logout().catch(() => {});
      save(true);
      toast('已恢复 · 正在重新加载');
      setTimeout(() => { try { location.reload(); } catch (e) {} }, 650);
    } catch (e) { toast('恢复失败'); }
  }
  refreshCloudRestoreRow();
  $('#btnCloudRestore')?.addEventListener('click', () => restoreCloudBackup(0));
  $('#importFile').addEventListener('change', e => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      toast('文件太大，应该不是导出的数据');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const data = JSON.parse(String(reader.result));
        const ok = importState(data);
        if (ok) {
          toast('导入成功 · 正在重新加载');
          setTimeout(() => { try { location.reload(); } catch (err) {} }, 650);
        }
      } catch (err) {
        toast('导入失败：' + ((err && err.message) || '文件格式不对'));
      }
      e.target.value = '';
    };
    reader.onerror = () => {
      toast('读取文件失败');
      e.target.value = '';
    };
    reader.readAsText(file);
  });
  $('#btnDemo').addEventListener('click', () => {
    seedDemo(); toast('已填充近 7 天演示数据'); refreshStats(); renderHome();
  });
  $('#btnReset').addEventListener('click', () => {
    if (!confirm('确定清除全部记录吗？计划、统计和设置都会重置。')) return;
    localStorage.removeItem(STORE);
    localStorage.removeItem(STATE_META_KEY);
    localStorage.removeItem(LOCAL_REVISION_KEY);
    clearStateIndexedDb().catch(() => {});
    const n = N();
    if (n && n.clearState) { try { n.clearState(); } catch (e) {} }
    state = loadState();
    applyTheme();
    toast('已清除全部记录');
    // 整页重载：既保证 UI 回到初始值，也避免 bindSettings 重复绑定（双份 toast / 双份 save）
    setTimeout(() => { try { location.reload(); } catch (e) {} }, 160);
  });

  // 开关外观
  $$('.switch input').forEach(inp => {
    const sync = () => inp.closest('.switch').classList.toggle('on', inp.checked);
    inp.addEventListener('change', sync);
    sync();
  });
}

function seedDemo() {
  const names = [
    { title: '晨间规划', subject: '工作', start: 480, end: 540, note: '梳理今日待办 · 轻量热身' },
    { title: '深度工作 1', subject: '工作', start: 540, end: 720, note: '最重要的事 · 关闭通知' },
    { title: '读书时间', subject: '阅读', start: 840, end: 1020, note: '精读 + 笔记' },
    { title: '轻量复盘', subject: '学习', start: 1140, end: 1200, note: '整理笔记 · 查漏补缺' },
    { title: '运动', subject: '运动', start: 1200, end: 1260, note: '跑步 / 力量训练' },
    { title: '自由时段', subject: '其他', start: 1260, end: 1320, note: '灵活安排 · 放松大脑' }
  ];
  const ratios = [0.94, 0.88, 0.72, 0.98, 0.62, 0.8, 0.55];
  for (let i = 6; i >= 1; i--) {
    const k = dateKey(addDays(new Date(), -i));
    if (state.days[k]) continue;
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
    state.days[k] = { tasks, createdAt: Date.now() };

    const pm = state.pomo.sessions[k] || (state.pomo.sessions[k] = []);
    const cnt = Math.max(1, Math.round(r * 5));
    for (let j = 0; j < cnt; j++) {
      const src = names[j % names.length];
      const at = parseKey(k);
      at.setHours(9 + j, 0, 0, 0);
      pm.push({
        start: at.getTime(),
        end: at.getTime() + 25 * 60000,
        minutes: 25,
        taskId: 't' + ((j % names.length) + 1),
        title: src.title
      });
    }
    state.pomo.round = (state.pomo.round || 0) + cnt;
  }
  state.demo = true;
  save(true);
}

/* ---------------- 通知 / 权限 ---------------- */
function checkPermissions() {
  const n = N();
  // 浏览器没有 Native 对象，版本号也必须在提前返回前更新。
  const v = (n && n.appVersion ? n.appVersion() : '') || window.CHRONOS_APP_VERSION || '';
  if (v) $('#aboutVer').textContent = 'Version ' + v + ' · 个人版';
  const cloudHint = () => {
    const cloud = window.ChronosCloud;
    if (!cloud || !cloud.enabled()) return '云同步未配置';
    if (!cloud.hasSession()) return '未登录 · 数据仅保存在本机';
    const sync = cloud.getSyncStatus ? cloud.getSyncStatus() : {};
    const errors = {
      cloud_network: '网络不可用',
      cloud_timeout: '请求超时',
      unauthorized: '登录已失效，请重新登录',
      stale_revision: '正在合并多设备修改',
      replace_forbidden: '本地待同步数据需要重新整理',
      protocol_unsupported: '客户端版本过旧，请更新',
      schema_unsupported: '客户端版本过旧，请更新',
      account_scope_mismatch: '账号不一致，请重新登录',
      sync_conflict: '多设备同时修改，正在重试',
      server_not_configured: '服务端配置异常',
      cloud_request_failed: '服务端请求失败'
    };
    let label = '已同步';
    if (sync.status === 'pulling') label = '正在拉取云端数据';
    else if (sync.status === 'uploading') label = '正在上传本机数据';
    else if (sync.status === 'pending') label = `等待上传（${sync.pendingCount || 0} 条）`;
    else if (sync.status === 'retrying') label = `网络异常，${errors[sync.error] || '自动重试中'}`;
    else if (sync.status === 'recovery_required') label = '正在合并多设备修改';
    else if (sync.status === 'conflict') label = '存在同步冲突，请恢复本机快照';
    else if (sync.status === 'failed') label = '同步失败 · ' + (errors[sync.error] || '请稍后重试');
    return '已登录 · ' + label;
  };
  if (!n) {
    $('#notifyPermText').textContent = '浏览器预览模式';
    $('#btnNotifyPerm').textContent = '说明';
    $('#exactPermText').textContent = '打包为 APK 后生效';
    $('#btnExactPerm').textContent = '说明';
    $('#usagePermText').textContent = '打包为 APK 后生效';
    $('#btnUsagePerm').textContent = '说明';
    $('#overlayPermText').textContent = '打包为 APK 后生效';
    $('#btnOverlayPerm').textContent = '说明';
    $('#envHint').textContent = cloudHint() + ' · 浏览器预览';
    return;
  }
  let st = {};
  try { st = JSON.parse(n.permissionState ? n.permissionState() : '{}'); } catch (e) {}
  // 精确闹钟权限变了，排程方式会跟着变（精确 / 非精确）：强制重建一次
  if (lastExactState !== null && !!st.exact !== lastExactState) {
    lastSyncJson = '';
    syncNative();
  }
  lastExactState = !!st.exact;
  $('#notifyPermText').textContent = st.notify ? '已开启 · 到点会收到系统通知' : '未开启 · 提醒不会弹出';
  $('#btnNotifyPerm').textContent = st.notify ? '已开启' : '去开启';
  $('#btnNotifyPerm').classList.toggle('ok', !!st.notify);
  $('#exactPermText').textContent = st.exact ? '已允许 · 可准点提醒' : '关闭时提醒可能延迟几分钟';
  $('#btnExactPerm').textContent = st.exact ? '已允许' : '去开启';
  $('#btnExactPerm').classList.toggle('ok', !!st.exact);
  const exactRow = $('#rowExactPerm');
  if (exactRow) exactRow.hidden = !!st.exact;

  const usage = usageAccessGranted();
  $('#usagePermText').textContent = usage ? '已开启 · 极度沉浸可用' : '未开启 · 极度沉浸无法生效';
  $('#btnUsagePerm').textContent = usage ? '已开启' : '去开启';
  $('#btnUsagePerm').classList.toggle('ok', usage);

  const overlay = overlayGranted();
  $('#overlayPermText').textContent = overlay ? '已开启 · 无关应用会被盖住' : '未开启 · 切出去不会被拦截';
  $('#btnOverlayPerm').textContent = overlay ? '已开启' : '去开启';
  $('#btnOverlayPerm').classList.toggle('ok', overlay);

  if (guardPendingStart && usage && overlay) {
    guardPendingStart = false;
    syncGuard();
  }
  updateGuardRow();

  $('#envHint').textContent = cloudHint();
}

async function openFeedbackSheet() {
  const html = `<div class="sheet-head"><div style="flex:1"><div class="sheet-eyebrow">FEEDBACK · 反馈</div><h2 class="sheet-title">告诉我哪里可以更好</h2></div><button class="sheet-close" aria-label="关闭"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"><path d="M5 5l14 14M19 5L5 19"/></svg></button></div><div class="form"><div class="field"><label>反馈内容</label><textarea id="feedbackBody" maxlength="4000" rows="5" placeholder="遇到了什么问题，或者希望增加什么？"></textarea></div></div><div class="sheet-actions"><button class="btn btn-primary" id="feedbackSend">发送反馈</button></div>`;
  openSheet(html, panel => {
    $('#feedbackSend', panel).addEventListener('click', async () => {
      const body = $('#feedbackBody', panel).value.trim();
      if (!body) { toast('请先写下反馈'); return; }
      if (!window.ChronosCloud || !window.ChronosCloud.enabled()) { toast('后端尚未配置，反馈暂不可发送'); return; }
      try {
        await window.ChronosCloud.feedback(body);
        closeSheet();
        toast('反馈已发送，谢谢');
      } catch (e) { toast('发送失败，请稍后重试'); }
    });
  });
}

/* ---------------- 反馈 ---------------- */
let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 1900);
}
function haptic(type) {
  const n = N();
  if (n && n.haptic) { try { n.haptic(type || 'light'); } catch (e) {} }
}

/* ---------------- 标签页 ---------------- */
let tabIndex = 0;
function switchTab(i) {
  if (i === tabIndex) return;
  tabIndex = i;
  layoutPages();
  $$('.tab').forEach((t, idx) => t.classList.toggle('is-active', idx === i));
  $('#tabIndicator').style.transform = `translateX(${i * 100}%)`;
  if (i === 1) renderFocus();
  if (i === 2) renderStats();
  if (i === 3) { checkPermissions(); bindSettingsStatic(); }
}

function layoutPages() {
  $('#pages').style.transform = `translateX(${-tabIndex * window.innerWidth}px)`;
}

function bindSettingsStatic() {
  $('#tplSummary').textContent = `${state.template.length} 个时段 · ${hText(state.template.reduce((a, t) => a + Math.max(0, t.end - t.start) * 60, 0))}`;
  renderGoalSettings();
}

/* ---------------- 启动 ---------------- */
async function boot() {
  // 验证迁移路径完整性（首次运行或版本变化时）
  if (!localStorage.getItem('chronos.migration-validated') || localStorage.getItem('chronos.migration-validated') !== String(CURRENT_SCHEMA_VERSION)) {
    if (!validateMigrationPath()) {
      console.error('[Chronos] Migration path validation failed!');
      if (window.ChronosReport) {
        window.ChronosReport.report('migration_path_invalid', new Error('Migration path validation failed'));
      }
    }
    try { localStorage.setItem('chronos.migration-validated', String(CURRENT_SCHEMA_VERSION)); } catch (e) {}
  }
  
  // localStorage 失效时，从原生备份恢复
  try {
    if (!localStorage.getItem(STORE)) {
      const n = N();
      const backup = n && n.loadState ? n.loadState() : null;
      if (backup) localStorage.setItem(STORE, backup);
    }
  } catch (e) {}
  state = await loadStateAsync();
  settleStaleTimers(); // 前一天忘了停的计时先按 0 点结算
  ensureToday();
  tickPomo();          // 先把"启动前就已到点"的番茄结算掉，避免带着过期 endAt 去起守护
  initCloudSync();
  applyTheme();
  bindSettings();
  bindSettingsStatic();
  bindGuard();
  renderAccountUI();
  renderHome();        // 只画首屏；番茄页 / 统计页在 switchTab 时按需渲染
  checkPermissions();
  layoutPages();
  consumeNative();
  syncNative();
  syncGuard();

  // 番茄钟控件
  $('#pomoMain').addEventListener('click', () => {
    haptic('light');
    if (state.pomo.running) pomoPause();
    else pomoStart();
  });
  $('#pomoReset').addEventListener('click', () => {
    haptic('light');
    pomoReset();
    toast('已重置这一轮');
  });
  $('#pomoSkip').addEventListener('click', () => {
    haptic('light');
    pomoSkip();
  });
  $('#imPause').addEventListener('click', () => {
    haptic('light');
    if (state.pomo.running) pomoPause(); else pomoStart();
  });
  $('#imExit').addEventListener('click', () => {
    haptic('light');
    openPomoExit();
  });
  $('#pomoStay').addEventListener('click', () => closePomoExit());
  $('#pomoLeaveFull').addEventListener('click', () => {
    closePomoExit();
    closeImmerse();
    renderFocus();
    toast('已退出全屏 · 专注仍在继续');
  });
  $('#pomoEnd').addEventListener('click', () => {
    closePomoExit();
    finishPomoEarly();
  });
  $('#tcClose').addEventListener('click', () => {
    closeTaskComplete();
    closeSheet();
    renderHome();
    refreshStats();
  });
  $('#taskComplete').addEventListener('click', e => {
    if (!e.target.closest('.task-complete-card')) closeTaskComplete();
  });
  $$('#pomoPresets button').forEach(b => {
    b.addEventListener('click', () => setPomoPreset(Number(b.dataset.preset)));
  });
  $$('#pomoMode button').forEach(b => {
    b.addEventListener('click', () => {
      haptic('light');
      setPomoMode(b.dataset.mode);
    });
  });
  moveGlider($('#pomoMode'), $('#pomoModeGlider'), $('#pomoMode button.on'));

  // 统计区间切换
  $$('#rangeSeg button').forEach(b => {
    b.addEventListener('click', () => {
      if (statsRange === Number(b.dataset.range)) return;
      statsRange = Number(b.dataset.range);
      $$('#rangeSeg button').forEach(x => x.classList.toggle('on', x === b));
      haptic('light');
      moveGlider($('#rangeSeg'), $('#rangeGlider'), b);
      flashStatsPeriod();
      renderStats();
    });
  });
  moveGlider($('#rangeSeg'), $('#rangeGlider'), $('#rangeSeg button.on'));

  $$('.tab').forEach(tab => {
    tab.addEventListener('click', () => { haptic('light'); switchTab(Number(tab.dataset.tab)); });
  });
  $('#editPlanBtn').addEventListener('click', () => { haptic('light'); openPlanChooser(); });
  $('#sheetBackdrop').addEventListener('click', () => { haptic('light'); closeSheet(); });
  bindDetailCards();

  // 新功能入口
  $('#leftoverRow').addEventListener('click', () => { haptic('light'); openLeftoverSheet(); });
  $('#reviewBar').addEventListener('click', () => { haptic('light'); openReviewSheet(); });
  $('#btnWeekly').addEventListener('click', () => { haptic('light'); openWeeklyReport(); });
  $('#btnExam').addEventListener('click', () => { haptic('light'); openExamSheet(); });
  $('#btnGoal').addEventListener('click', () => { haptic('light'); openGoalSheet(); });
  $('#cbClose').addEventListener('click', () => { haptic('light'); closeCelebrate(); });
  $('#cbShare').addEventListener('click', () => { haptic('light'); shareCelebrate(); });
  $('#celebrate').addEventListener('click', e => {
    if (!e.target.closest('.cb-card')) closeCelebrate();
  });
  checkMilestones(true);

  $$('.scroll').forEach(sc => {
    sc.addEventListener('scroll', () => {
      const y = sc.scrollTop;
      $('#ambient').style.transform = `translate3d(0, ${-y * 0.05}px, 0)`;
    }, { passive: true });
  });

  window.addEventListener('resize', () => {
    layoutPages();
    moveGlider($('#pomoPresets'), $('#pomoPresetGlider'), $('#pomoPresets button.on'));
    moveGlider($('#rangeSeg'), $('#rangeGlider'), $('#rangeSeg button.on'));
  });
  window.addEventListener('orientationchange', () => setTimeout(layoutPages, 250));

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      if (window.ChronosCloud && window.ChronosCloud.syncNow) window.ChronosCloud.syncNow();
      settleStaleTimers();
      ensureToday();
      tickPomo();
      renderHome();
      refreshStats();
      checkPermissions();
      consumeNative();
      syncGuard();
      checkMilestones();
    }
  });

  window.__onNativeResume = () => {
    if (window.ChronosCloud && window.ChronosCloud.syncNow) window.ChronosCloud.syncNow();
    settleStaleTimers();
    ensureToday();
    tickPomo();
    renderHome();
    checkPermissions();
    consumeNative();
    syncGuard();
    checkMilestones();
  };
  window.__openTask = id => {
    const rec = todayRec();
    const t = rec && rec.tasks.find(x => x.id === id);
    switchTab(0);
    if (t) setTimeout(() => openTaskSheet(t), 200);
  };

  // 每秒刷新时钟与计时
  setInterval(() => {
    if (document.hidden) return;   // 后台不做 DOM 活儿，回到前台会整体重绘
    updateClocks();
    tickPomo();
    const rec = todayRec();
    if (!rec) return;
    const info = currentInfo(rec);
    const t = info.task;
    const heroTimer = $('#heroTimer');
    if (heroTimer && t) {
      if (t.focusStart) heroTimer.textContent = clockStr(taskSeconds(t));
    }
    const focusTime = $('#focusTime');
    if (focusTime && sheetTaskId) {
      const st = rec.tasks.find(x => x.id === sheetTaskId);
      if (st && st.focusStart) {
        focusTime.textContent = clockStr(taskSeconds(st));
        const sa = $('#sheetActual');
        if (sa) sa.textContent = Math.round(taskSeconds(st) / 60) + ' 分钟';
      }
    }
  }, 1000);

  // 每 15 秒检查跨时段 / 跨天
  let lastSig = '';
  let dayCursor = todayKey();
  setInterval(() => {
    const rec = todayRec();
    if (!rec) return;
    const info = currentInfo(rec);
    const sig = info.mode + ':' + (info.task ? info.task.id : '') + ':' + rec.tasks.filter(t => t.status === 'done').length;
    if (sig !== lastSig) {
      lastSig = sig;
      if (!sheetOpen) { renderHome(); }
    } else if (!sheetOpen) {
      const el = $('#nowCard');
      if (el && el.dataset.sig && el.dataset.sig.indexOf('active') === 0 && !(info.task && info.task.focusStart)) {
        renderNow();
      }
    }
    if (todayKey() !== dayCursor) {
      dayCursor = todayKey();
      settleStaleTimers();
      ensureToday();
      renderHome();
      refreshStats();
      checkMilestones(true);
    }
  }, 15000);
}

document.addEventListener('DOMContentLoaded', boot);

// 原生注入的安全区
window.__applyInsets = (top, bottom, ime) => {
  const root = document.documentElement;
  root.style.setProperty('--sat', (top || 0) + 'px');
  root.style.setProperty('--sab', (bottom || 0) + 'px');
  root.style.setProperty('--kb', (ime || 0) + 'px');
  document.body.classList.toggle('kb-open', (ime || 0) > 60);
};

// 安卓返回键：先回「今日」，已经在今日才退出
window.__backToHome = () => {
  if (tabIndex !== 0) { switchTab(0); return '1'; }
  return '0';
};
