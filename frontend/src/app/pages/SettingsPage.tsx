import {
  Bell,
  Cloud,
  Download,
  ExternalLink,
  MessageSquare,
  Moon,
  RefreshCw,
  Shield,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import React, { useRef, useState } from 'react';
import { UserAvatar } from '@/app/components/Avatar';
import { Card, type GlassQuality, useGlassQuality } from '@/app/components/Glass';
import { TopBar } from '@/app/components/TopBar';
import { Switch } from '@/components/liquid-glass/controls/Switch';
import { GlassActionButton } from '@/components/liquid-glass/glass-action-button';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog';
import { GlassSelect } from '@/components/liquid-glass/glass-select';
import { GlassTabs } from '@/components/liquid-glass/glass-tabs';
import { N } from '@/core/native';
import { examDaysRemaining } from '@/core/stats';
import { buildExportFilename } from '@/core/storage';
import { useChronos } from '@/core/store';
import { hText } from '@/core/time';
import type { ThemeMode } from '@/core/types';

export const SettingsPage: React.FC = () => {
  const {
    state,
    effectiveTheme,
    permissions,
    syncStatus,
    backups,
    appVersion,
    setModal,
    setTheme,
    setMotion,
    setRemind,
    setAdvance,
    setPomoPreset,
    setPomoAuto,
    setPomoSound,
    importJsonState,
    seedDemoData,
    clearAllData,
    syncNow,
    showToast,
  } = useChronos();

  const { quality, effective: effectiveGlass, setQuality } = useGlassQuality();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [pendingImport, setPendingImport] = useState<unknown | null>(null);
  const n = N();
  const examDays = examDaysRemaining(state);

  const tplSec = state.template.reduce((a, t) => a + Math.max(0, t.end - t.start) * 60, 0);
  const cloudEnabled = !!window.ChronosCloud?.enabled?.();
  const syncLabel = !cloudEnabled
    ? '本地模式'
    : !state.user
      ? '未登录'
      : syncStatus?.status === 'uploading' || syncStatus?.status === 'pulling'
        ? '同步中…'
        : syncStatus?.status === 'conflict'
          ? `冲突 (${syncStatus.pendingCount})`
          : syncStatus?.pendingCount
            ? `待上传 ${syncStatus.pendingCount}`
            : '已同步';

  const syncBadgeClass =
    syncLabel === '已同步'
      ? 'bg-emerald-500/14 text-emerald-700 dark:text-emerald-300'
      : syncLabel.startsWith('冲突') || syncLabel.startsWith('待上传')
        ? 'bg-amber-500/14 text-amber-700 dark:text-amber-300'
        : 'bg-black/[0.06] text-neutral-600 dark:bg-white/[0.1] dark:text-neutral-300';

  const handleExport = async () => {
    const { user: _u, ...business } = state;
    const payload = JSON.stringify(
      { app: 'Chronos', version: appVersion, exportedAt: new Date().toISOString(), state: business },
      null,
      2
    );
    const filename = buildExportFilename();
    if (n?.exportFile) {
      n.exportFile(filename, payload);
      return;
    }
    const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    showToast(`已导出 ${filename}`);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      setPendingImport(parsed);
    } catch (err) {
      showToast(err instanceof Error ? err.message : '导入失败，请检查 JSON 文件格式');
    }
  };

  const handleCheckUpdate = async () => {
    if (!window.ChronosCloud?.latest) {
      showToast('当前为离线版本');
      return;
    }
    try {
      const res = await window.ChronosCloud.latest();
      const rel = res?.release;
      if (!rel) {
        showToast('暂无版本更新信息');
        return;
      }
      if (rel.version === appVersion) {
        showToast(`当前已是最新版本 v${appVersion}`);
      } else {
        showToast(`发现新版本 v${rel.version}`, rel.notes || '前往 GitHub Releases 下载');
      }
    } catch {
      showToast('检查更新失败，请稍后重试');
    }
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 pt-3 sm:px-6">
      <TopBar
        subtitle="偏好设置"
        right={
          <div className="rounded-full border border-black/[0.06] bg-white/55 px-3 py-1 text-[11px] font-semibold tracking-[0.14em] text-neutral-600 backdrop-blur-md dark:border-white/12 dark:bg-white/[0.07] dark:text-neutral-300">
            SETTINGS
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column */}
        <div className="space-y-4 lg:col-span-6">
          {/* Account & Avatar Hero Card */}
          <Card className="rounded-[30px] p-6">
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3.5">
                <button
                  type="button"
                  aria-label={state.user ? '点击更换头像' : '登录后设置头像'}
                  onClick={() => setModal({ type: state.user ? 'profile' : 'auth' })}
                  className="shrink-0 transition hover:scale-[1.04] active:scale-[0.96]"
                >
                  <UserAvatar user={state.user} size="lg" editable={!!state.user} />
                </button>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-base font-bold text-neutral-900 dark:text-white">
                      {state.user ? state.user.nickname || state.user.email : '本地优先模式'}
                    </h2>
                    <span
                      className={`inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${syncBadgeClass}`}
                    >
                      {syncLabel}
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-neutral-500 dark:text-neutral-400">
                    {state.user ? `${state.user.email} · 点击头像上传照片` : '登录邮箱后可上传头像并多设备同步'}
                  </p>
                </div>
              </div>

              {state.user ? (
                <GlassButton size="sm" onClick={() => setModal({ type: 'profile' })}>
                  管理账号
                </GlassButton>
              ) : (
                <GlassButton
                  material="tinted"
                  size="sm"
                  className="bg-[#E8521A] text-white"
                  onClick={() => setModal({ type: 'auth' })}
                >
                  邮箱登录
                </GlassButton>
              )}
            </div>

            {state.user && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-black/[0.06] pt-3.5 dark:border-white/[0.08]">
                <span className="text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                  {syncStatus?.lastSyncAt
                    ? `上次同步：${new Date(syncStatus.lastSyncAt).toLocaleTimeString()}`
                    : '等待首次同步'}
                </span>
                <GlassActionButton
                  pendingLabel="同步中"
                  successLabel="已同步"
                  resetAfter={1200}
                  onAction={syncNow}
                >
                  <span className="inline-flex items-center gap-1.5">
                    <RefreshCw className="size-3.5" />
                    立即同步
                  </span>
                </GlassActionButton>
              </div>
            )}
          </Card>

          {/* Reminders */}
          <Card className="rounded-[30px] p-6">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-bold tracking-[0.14em] text-[#E8521A] dark:text-[#FF632B]">
              <Bell className="size-3.5" />
              提醒与权限
            </div>

            <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              <div className="flex items-center justify-between gap-3 py-3.5">
                <div>
                  <div className="text-sm font-semibold text-neutral-900 dark:text-white">任务提醒</div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">到点通过系统通知提醒</div>
                </div>
                <Switch
                  checked={state.remind}
                  onChange={setRemind}
                  label=""
                  theme={effectiveTheme}
                  color="#E8521A"
                />
              </div>

              <div className="flex items-center justify-between gap-3 py-3.5">
                <div>
                  <div className="text-sm font-semibold text-neutral-900 dark:text-white">提前提醒</div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">开始前几分钟先给一个提示</div>
                </div>
                <div className="w-32">
                  <GlassSelect
                    label=""
                    className="w-full"
                    value={String(state.advance)}
                    onValueChange={(v) => setAdvance(Number(v ?? 5))}
                    options={[
                      { value: '0', label: '关闭' },
                      { value: '5', label: '5 分钟' },
                      { value: '10', label: '10 分钟' },
                      { value: '15', label: '15 分钟' },
                    ]}
                  />
                </div>
              </div>

              {permissions.isNative && (
                <>
                  <div className="flex items-center justify-between gap-3 py-3.5">
                    <div>
                      <div className="text-sm font-medium text-neutral-900 dark:text-white">通知权限</div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400">
                        {permissions.notifyGranted ? '已开启' : '未开启，无法弹出到点通知'}
                      </div>
                    </div>
                    <GlassButton
                      size="sm"
                      onClick={() =>
                        permissions.notifyGranted
                          ? n?.openNotificationSettings?.()
                          : n?.requestNotificationPermission?.()
                      }
                    >
                      {permissions.notifyGranted ? '已开启' : '去开启'}
                    </GlassButton>
                  </div>

                  <div className="flex items-center justify-between gap-3 py-3.5">
                    <div>
                      <div className="text-sm font-medium text-neutral-900 dark:text-white">精确闹钟</div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400">
                        {permissions.exactGranted ? '已允许准点触发' : '未授权，可能延迟几分钟'}
                      </div>
                    </div>
                    <GlassButton size="sm" onClick={() => n?.openExactAlarmSettings?.()}>
                      {permissions.exactGranted ? '已开启' : '去开启'}
                    </GlassButton>
                  </div>
                </>
              )}
            </div>
          </Card>

          {/* Pomodoro & Immersion */}
          <Card className="rounded-[30px] p-6">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-bold tracking-[0.14em] text-[#E8521A] dark:text-[#FF632B]">
              <Shield className="size-3.5" />
              番茄专注与守护
            </div>

            <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              <div className="flex items-center justify-between gap-3 py-3.5">
                <div>
                  <div className="text-sm font-semibold text-neutral-900 dark:text-white">默认番茄时长</div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">专注 / 休息的默认节奏</div>
                </div>
                <div className="w-32">
                  <GlassSelect
                    label=""
                    className="w-full"
                    value={String(state.pomo.preset)}
                    onValueChange={(v) => setPomoPreset(Number(v ?? 25))}
                    options={[
                      { value: '25', label: '25 / 5' },
                      { value: '50', label: '50 / 10' },
                      { value: '15', label: '15 / 3' },
                    ]}
                  />
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 py-3.5">
                <div>
                  <div className="text-sm font-semibold text-neutral-900 dark:text-white">自动接续</div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">结束后自动进入休息或下一轮</div>
                </div>
                <Switch
                  checked={state.pomo.auto}
                  onChange={setPomoAuto}
                  label=""
                  theme={effectiveTheme}
                  color="#E8521A"
                />
              </div>

              <div className="flex items-center justify-between gap-3 py-3.5">
                <div>
                  <div className="text-sm font-semibold text-neutral-900 dark:text-white">结束提示音</div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">阶段结束时响铃并震动</div>
                </div>
                <Switch
                  checked={state.pomo.sound}
                  onChange={setPomoSound}
                  label=""
                  theme={effectiveTheme}
                  color="#E8521A"
                />
              </div>

              {permissions.isNative && (
                <>
                  <div className="flex items-center justify-between gap-3 py-3.5">
                    <div>
                      <div className="text-sm font-medium text-neutral-900 dark:text-white">使用情况访问</div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400">
                        {permissions.usageGranted ? '已授权' : '极度沉浸需要识别前台应用'}
                      </div>
                    </div>
                    <GlassButton size="sm" onClick={() => n?.openUsageAccessSettings?.()}>
                      {permissions.usageGranted ? '已开启' : '去开启'}
                    </GlassButton>
                  </div>

                  <div className="flex items-center justify-between gap-3 py-3.5">
                    <div>
                      <div className="text-sm font-medium text-neutral-900 dark:text-white">悬浮窗权限</div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400">
                        {permissions.overlayGranted ? '已授权' : '极度沉浸靠悬浮层遮罩无关应用'}
                      </div>
                    </div>
                    <GlassButton size="sm" onClick={() => n?.openOverlaySettings?.()}>
                      {permissions.overlayGranted ? '已开启' : '去开启'}
                    </GlassButton>
                  </div>
                </>
              )}
            </div>
          </Card>
        </div>

        {/* Right Column */}
        <div className="space-y-4 lg:col-span-6">
          {/* Goals & Template */}
          <Card className="rounded-[30px] p-6">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-bold tracking-[0.14em] text-[#E8521A] dark:text-[#FF632B]">
              <Sparkles className="size-3.5" />
              目标与作息模板
            </div>

            <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              <div className="flex items-center justify-between gap-3 py-3.5">
                <div>
                  <div className="text-sm font-semibold text-neutral-900 dark:text-white">
                    考试 / 截止日倒计时
                  </div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">
                    {state.exam
                      ? `${state.exam.label} · ${state.exam.date}${
                          examDays !== null && examDays >= 0 ? `（还有 ${examDays} 天）` : '（已过）'
                        }`
                      : '未设置'}
                  </div>
                </div>
                <GlassButton size="sm" onClick={() => setModal({ type: 'exam' })}>
                  设置
                </GlassButton>
              </div>

              <div className="flex items-center justify-between gap-3 py-3.5">
                <div>
                  <div className="text-sm font-semibold text-neutral-900 dark:text-white">每周投入目标</div>
                  <div className="text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                    {state.goalWeekly ? `${state.goalWeekly} 小时 / 周` : '未设置'}
                  </div>
                </div>
                <GlassButton size="sm" onClick={() => setModal({ type: 'goal' })}>
                  设置
                </GlassButton>
              </div>

              <div className="flex items-center justify-between gap-3 py-3.5">
                <div>
                  <div className="text-sm font-semibold text-neutral-900 dark:text-white">每日固定模板</div>
                  <div className="text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                    {state.template.length} 个时段 · 共 {hText(tplSec)}
                  </div>
                </div>
                <GlassButton size="sm" onClick={() => setModal({ type: 'template' })}>
                  编辑
                </GlassButton>
              </div>
            </div>
          </Card>

          {/* Appearance & Motion */}
          <Card className="rounded-[30px] p-6">
            <div className="mb-2 flex items-center gap-2 text-[11px] font-bold tracking-[0.14em] text-[#E8521A] dark:text-[#FF632B]">
              {effectiveTheme === 'dark' ? <Moon className="size-3.5" /> : <Sun className="size-3.5" />}
              外观与 Liquid Glass 动效
            </div>

            <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
              <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div>
                  <div className="text-sm font-semibold text-neutral-900 dark:text-white">主题模式</div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">
                    跟随系统，或固定浅色 / 深色折射玻璃
                  </div>
                </div>
                <GlassTabs<ThemeMode>
                  key={`theme-${effectiveTheme}`}
                  aria-label="主题模式"
                  value={state.theme}
                  onValueChange={(v) => setTheme(v, true)}
                  size="sm"
                  options={[
                    { value: 'system', label: '跟随系统' },
                    { value: 'light', label: '浅色' },
                    { value: 'dark', label: '深色' },
                  ]}
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 py-3.5">
                <div>
                  <div className="text-sm font-semibold text-neutral-900 dark:text-white">玻璃特效</div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">
                    {quality === 'auto'
                      ? `自动（当前：${effectiveGlass === 'lite' ? '流畅' : '高画质'}）`
                      : quality === 'lite'
                        ? '多层磨砂高光玻璃，移动端省电流畅'
                        : 'WebGL2 实时光学折射玻璃'}
                  </div>
                </div>
                <GlassTabs<GlassQuality>
                  key={`glass-${effectiveTheme}`}
                  aria-label="玻璃特效"
                  value={quality}
                  onValueChange={setQuality}
                  size="sm"
                  options={[
                    { value: 'auto', label: '自动' },
                    { value: 'lite', label: '流畅' },
                    { value: 'high', label: '高画质' },
                  ]}
                />
              </div>

              <div className="flex items-center justify-between gap-3 py-3.5">
                <div>
                  <div className="text-sm font-semibold text-neutral-900 dark:text-white">灵动动效</div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">
                    页面过渡、主题波浪转场与打卡礼花
                  </div>
                </div>
                <Switch
                  checked={state.motion}
                  onChange={setMotion}
                  label=""
                  theme={effectiveTheme}
                  color="#E8521A"
                />
              </div>
            </div>
          </Card>

          {/* Data & Backups */}
          <Card className="space-y-3.5 rounded-[30px] p-6">
            <div className="flex items-center gap-2 text-[11px] font-bold tracking-[0.14em] text-[#E8521A] dark:text-[#FF632B]">
              <Cloud className="size-3.5" />
              数据管理与备份
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              hidden
              onChange={handleImportFile}
            />

            <div className="flex flex-wrap gap-2">
              <GlassButton size="sm" icon={<Download />} iconPosition="start" onClick={handleExport}>
                导出 JSON
              </GlassButton>
              <GlassButton
                size="sm"
                icon={<Upload />}
                iconPosition="start"
                onClick={() => fileInputRef.current?.click()}
              >
                导入 JSON
              </GlassButton>
              {backups.length > 0 && (
                <GlassButton size="sm" onClick={() => setModal({ type: 'backups' })}>
                  本地快照 ({backups.length})
                </GlassButton>
              )}
              <GlassButton size="sm" onClick={seedDemoData}>
                填充示例数据
              </GlassButton>
              <GlassButton
                size="sm"
                icon={<Trash2 />}
                iconPosition="start"
                className="text-rose-600 dark:text-rose-400"
                onClick={() => setConfirmClearOpen(true)}
              >
                清除全部记录
              </GlassButton>
            </div>
          </Card>

          {/* About */}
          <Card className="rounded-[30px] p-6">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-neutral-900 dark:text-white">时序 · Chronos</h2>
                <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                  让每一段时间，都有明确的方向 · Version {appVersion} · Liquid Glass
                </p>
                <p className="mt-1 text-[11px] text-neutral-500 dark:text-neutral-400">
                  {n ? 'Android 原生 + WebView · Schema v3' : '浏览器在线版 · 数据保存在本机或云端账号'}
                </p>
              </div>
              <span className="inline-flex shrink-0 items-center rounded-full bg-[#E8521A]/12 px-2.5 py-0.5 font-mono text-xs font-bold text-[#E8521A] dark:text-[#FF632B]">
                v{appVersion}
              </span>
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <GlassButton
                size="sm"
                icon={<MessageSquare />}
                iconPosition="start"
                onClick={() => setModal({ type: 'feedback' })}
              >
                反馈问题
              </GlassButton>
              <GlassButton
                size="sm"
                icon={<ExternalLink />}
                iconPosition="start"
                onClick={handleCheckUpdate}
              >
                检查更新
              </GlassButton>
            </div>
          </Card>
        </div>
      </div>

      {/* Liquid Glass Alert Confirm: Import JSON */}
      <GlassDialog alert open={pendingImport !== null} onOpenChange={(open) => !open && setPendingImport(null)}>
        <GlassDialogContent>
          <GlassDialogTitle>确认导入数据？</GlassDialogTitle>
          <GlassDialogDescription>
            导入会覆盖当前全部计划、统计与设置，系统已自动留存一份本地快照以便随时回退。
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose onClick={() => setPendingImport(null)}>取消</GlassDialogClose>
            <GlassDialogClose
              variant="solid"
              onClick={() => {
                if (pendingImport !== null) {
                  try {
                    importJsonState(pendingImport);
                  } catch (err) {
                    showToast(err instanceof Error ? err.message : '导入失败，请检查 JSON 文件格式');
                  }
                }
                setPendingImport(null);
              }}
            >
              确认导入
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Liquid Glass Alert Confirm: Clear All Data */}
      <GlassDialog alert open={confirmClearOpen} onOpenChange={setConfirmClearOpen}>
        <GlassDialogContent>
          <GlassDialogTitle>清除全部记录？</GlassDialogTitle>
          <GlassDialogDescription>
            将重置本机全部计划、统计与设置，清除前会自动保留一份本地恢复快照。
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose onClick={() => setConfirmClearOpen(false)}>取消</GlassDialogClose>
            <GlassDialogClose
              variant="destructive"
              onClick={() => {
                clearAllData();
                setConfirmClearOpen(false);
              }}
            >
              确认清除
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </div>
  );
};
