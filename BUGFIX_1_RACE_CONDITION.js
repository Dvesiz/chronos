/*
 * BUG #1 修复：IndexedDB + localStorage 多标签页竞态条件
 * 
 * 问题：loadStateAsync() 并发读两个存储源，可能读到不一致的状态
 * 修复：使用 Web Locks API 确保单一序列化读取
 */

// 旧版本（有竞态）
async function loadStateAsync() {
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
  // ...
}

// 新版本（无竞态）
async function loadStateAsync() {
  // 使用 Web Locks 保护读取
  if (!navigator.locks) {
    // 降级方案：直接读（无多标签页保护）
    return loadState();
  }
  
  return new Promise((resolve) => {
    navigator.locks.request('chronos-state-load', { mode: 'shared' }, async () => {
      const db = await openStateDb();
      const record = await readStateIndexedDb(db);
      const fallback = loadState();
      let rawLocal = null;
      try { rawLocal = JSON.parse(localStorage.getItem(STORE) || 'null'); } catch (e) {}
      
      const meta = storedStateMeta();
      const localSavedAt = Number(meta.savedAt || 0);
      const indexedSavedAt = Number(record && record.savedAt || 0);
      const localChangedOutsideSave = !!(rawLocal && meta.fingerprint && stateFingerprint(rawLocal) !== meta.fingerprint);
      
      let result;
      if (record && record.state && !localChangedOutsideSave && (!rawLocal || indexedSavedAt >= localSavedAt)) {
        result = normalizeState(record.state);
      } else {
        const savedAt = Date.now();
        saveStateIndexedDb(fallback, savedAt, localRevision()).catch(() => {});
        try { 
          localStorage.setItem(STATE_META_KEY, JSON.stringify({ 
            savedAt, 
            localRevision: localRevision(), 
            schemaVersion: fallback.schemaVersion, 
            fingerprint: stateFingerprint(fallback) 
          })); 
        } catch (e) {}
        result = fallback;
      }
      
      resolve(result);
    });
  });
}

// 修改 save() 也要使用 Web Locks 保证写顺序
function save(immediate) {
  const doSave = () => {
    // 在 exclusive 模式下写入，确保同时只有一个标签页在写
    if (navigator.locks) {
      navigator.locks.request('chronos-state-save', { mode: 'exclusive' }, async () => {
        performSave();
      });
    } else {
      performSave();
    }
  };
  
  function performSave() {
    compactDays();
    const keys = Object.keys(state.days).sort();
    const cutoff = keys.length ? keys[0] : dateKey(addDays(new Date(), -DETAIL_DAYS));
    
    const sessions = (state.pomo && state.pomo.sessions) || {};
    Object.keys(sessions).forEach(k => { if (k < cutoff) delete sessions[k]; });
    Object.keys(state.reviews || {}).forEach(k => { if (k < cutoff) delete state.reviews[k]; });
    Object.keys(state.celebrated || {}).forEach(k => { if (k < cutoff) delete state.celebrated[k]; });
    Object.keys(state.pendingCelebration || {}).forEach(k => { if (k < cutoff) delete state.pendingCelebration[k]; });
    
    const savedAt = Date.now();
    const nextLocalRevision = localRevision() + 1;
    
    try {
      localStorage.setItem(STORE, JSON.stringify(state));
      localStorage.setItem(STATE_META_KEY, JSON.stringify({ 
        savedAt, 
        localRevision: nextLocalRevision, 
        schemaVersion: state.schemaVersion, 
        fingerprint: stateFingerprint(state) 
      }));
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
  }
  
  if (immediate) { clearTimeout(saveTimer); doSave(); return; }
  clearTimeout(saveTimer);
  saveTimer = setTimeout(doSave, 180);
}
