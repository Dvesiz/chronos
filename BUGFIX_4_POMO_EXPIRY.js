/*
 * BUG #4 修复：番茄钟过期检查
 * 
 * 问题：
 * 当用户在某个时刻启动番茄钟，之后手机休眠或APP被杀死，
 * 再次打开时可能过了很久，但代码没有检查 endAt 是否已过期，
 * 导致计时显示错误（已过期的番茄仍在倒计时）
 * 
 * 修复：在恢复计时前检查过期状态
 */

// 旧版本
function resumeFocus(taskId) {
  const pomo = state.pomo;
  if (pomo.running) return;
  pomo.running = true;
  if (!pomo.endAt) pomo.endAt = Date.now() + pomo.remain * 1000;
  renderFocus();
  save();
}

// 新版本：加入过期检查
function resumeFocus(taskId) {
  const pomo = state.pomo;
  
  if (pomo.running) return;
  
  // 检查上个番茄是否已过期
  if (pomo.endAt && pomo.endAt < Date.now()) {
    // 番茄已过期，自动完成
    console.log('[Chronos] Pomodoro已过期，自动结束');
    finishPomo();
    return;
  }
  
  // 检查 remain 有效性
  if (!Number.isFinite(pomo.remain) || pomo.remain <= 0) {
    // remain 无效，重置为预设值
    pomo.remain = Math.max(1, pomo.preset * 60);
  }
  
  pomo.running = true;
  
  // 若 endAt 不存在或已清除，重新计算
  if (!pomo.endAt || pomo.endAt <= Date.now()) {
    pomo.endAt = Date.now() + pomo.remain * 1000;
  }
  
  renderFocus();
  save();
}

// 新增：定期检查番茄是否已过期
function checkPomoExpiry() {
  const pomo = state.pomo;
  
  if (!pomo.running || !pomo.endAt) return;
  
  if (pomo.endAt < Date.now()) {
    console.log('[Chronos] Pomodoro已过期，自动结束');
    finishPomo();
    return true;
  }
  
  return false;
}

// 在渲染每个页面前检查
function renderHome() {
  checkPomoExpiry();
  // ... 原有逻辑
}

function renderFocus() {
  checkPomoExpiry();
  // ... 原有逻辑
}

// 修改 finishPomo 确保清理彻底
function finishPomo() {
  const pomo = state.pomo;
  const prevPhase = pomo.phase;
  const prevTaskId = pomo.taskId;
  
  // 清理状态
  pomo.running = false;
  pomo.endAt = null;
  pomo.remain = pomo.preset * 60;
  
  // 切换到休息或回到聚焦
  if (prevPhase === 'focus') {
    pomo.phase = 'break';
    pomo.remain = 5 * 60; // 默认休息 5 分钟
  } else {
    pomo.phase = 'focus';
    pomo.remain = pomo.preset * 60;
  }
  
  // 记录完成的番茄
  if (prevPhase === 'focus') {
    const dateK = todayKey();
    const rec = state.days[dateK];
    if (rec) {
      const session = {
        sessionId: newSessionId(),
        startAt: pomo.sessionStartAt || Date.now() - pomo.preset * 60000,
        endAt: Date.now(),
        duration: Math.max(0, Date.now() - (pomo.sessionStartAt || Date.now() - pomo.preset * 60000))
      };
      
      if (!rec.partialFocus) rec.partialFocus = [];
      rec.partialFocus.push(session);
      
      // 累计到任务上
      if (prevTaskId && rec.tasks) {
        const task = rec.tasks.find(t => t.id === prevTaskId);
        if (task) {
          task.pomoCount = (task.pomoCount || 0) + 1;
          task.pomoAcc = (task.pomoAcc || 0) + session.duration;
        }
      }
    }
  }
  
  pomo.sessionStartAt = null;
  
  renderFocus();
  save();
}

// 应用恢复时检查
window.addEventListener('resume', () => {
  checkPomoExpiry();
});

// Android 原生端恢复时
if (N()) {
  // 重写 onStateReady，在加载状态后检查
  const original = onStateReady;
  onStateReady = function() {
    checkPomoExpiry();
    if (original) original.call(this);
  };
}
