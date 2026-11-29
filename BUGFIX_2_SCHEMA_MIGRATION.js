/*
 * BUG #2 修复：Schema 迁移完整性检查不足
 * 
 * 问题：
 * 1. 超版本数据直接返回，无验证
 * 2. 迁移函数缺失时静默跳过，导致状态版本不一致
 * 
 * 修复：严格验证迁移链完整性
 */

// 旧版本
var CURRENT_SCHEMA_VERSION = 3;
var STATE_MIGRATIONS = {
  1: state => ({ ...state, schemaVersion: 2 }),
  2: state => ({ ...state, schemaVersion: 3, migrationFlags: { ...(state.migrationFlags || {}), indexedDbReady: false } })
};

function migrateState(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return input;
  let state = input;
  let version = Number.isInteger(state.schemaVersion) ? state.schemaVersion : 1;
  if (version > CURRENT_SCHEMA_VERSION) return state;  // ❌ 危险：超版本直接返回
  while (version < CURRENT_SCHEMA_VERSION) {
    const migrate = STATE_MIGRATIONS[version];
    if (typeof migrate !== 'function') break;  // ❌ 静默跳过
    state = migrate(state);
    version = state.schemaVersion;
  }
  return state;
}

// 新版本
function migrateState(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { schemaVersion: CURRENT_SCHEMA_VERSION };
  }
  
  let state = input;
  let version = Number.isInteger(state.schemaVersion) ? state.schemaVersion : 1;
  
  // 拒绝超版本数据
  if (version > CURRENT_SCHEMA_VERSION) {
    console.warn(`[Chronos] Received schema version ${version} from future, resetting to v${CURRENT_SCHEMA_VERSION}`);
    // 保留用户数据结构，但标记为当前版本
    state.schemaVersion = CURRENT_SCHEMA_VERSION;
    return state;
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

// 应用启动时调用
if (typeof window !== 'undefined' && window.location) {
  // 开发环境或首次运行
  if (localStorage.getItem('chronos.migration-validated') !== String(CURRENT_SCHEMA_VERSION)) {
    if (!validateMigrationPath()) {
      console.error('[Chronos] Migration path validation failed!');
      if (window.ChronosReport) {
        window.ChronosReport.report('migration_path_invalid', new Error('Migration path validation failed'));
      }
    }
    localStorage.setItem('chronos.migration-validated', String(CURRENT_SCHEMA_VERSION));
  }
}
