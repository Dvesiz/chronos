import { Check, Laptop, Smartphone, Trash2, Upload } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { AVATAR_PRESETS, processAvatarFile, UserAvatar } from '@/app/components/Avatar';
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
import { GlassInput } from '@/components/liquid-glass/glass-input';
import { backupReasonLabel } from '@/core/storage';
import { useChronos } from '@/core/store';
import type { SyncDeviceInfo } from '@/core/types';

export const CloudDialogs: React.FC = () => {
  const {
    state,
    modal,
    closeModal,
    backups,
    restoreBackupAt,
    setCloudUser,
    loadWebDemoData,
    showToast,
  } = useChronos();

  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);

  const [nickname, setNickname] = useState('');
  const [avatarIndex, setAvatarIndex] = useState(0);
  const [avatarData, setAvatarData] = useState('');
  const [avatarProcessing, setAvatarProcessing] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [devices, setDevices] = useState<SyncDeviceInfo[]>([]);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [feedbackBody, setFeedbackBody] = useState('');

  // Only initialize draft fields when modal type transitions to avoid wiping unsaved edits on background sync.
  const prevModalTypeRef = useRef<string>('none');
  useEffect(() => {
    const entering = modal.type !== prevModalTypeRef.current;
    prevModalTypeRef.current = modal.type;
    if (!entering) return;

    if (modal.type === 'auth') {
      setCode('');
      setCodeSent(false);
      setResendCooldown(0);
    } else if (modal.type === 'profile') {
      setNickname(state.user?.nickname || '');
      setAvatarIndex(typeof state.user?.avatar === 'number' ? state.user.avatar : 0);
      setAvatarData(state.user?.avatarData || '');
      if (window.ChronosCloud?.devices) {
        window.ChronosCloud.devices()
          .then((res) => setDevices(res?.devices || []))
          .catch(() => setDevices([]));
      }
    } else if (modal.type === 'feedback') {
      setFeedbackBody('');
    }
  }, [modal.type, state.user]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((v) => Math.max(0, v - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  const savedAvatarIdx = typeof state.user?.avatar === 'number' ? state.user.avatar : 0;
  const savedAvatarData = state.user?.avatarData || '';
  const savedNickname = state.user?.nickname || '';
  const profileDirty =
    !!state.user &&
    (nickname.trim() !== savedNickname ||
      avatarIndex !== savedAvatarIdx ||
      avatarData !== savedAvatarData);

  const handleSendCode = async () => {
    if (!window.ChronosCloud) {
      showToast('当前为离线版本，暂不支持邮箱登录');
      throw new Error('cloud_unavailable');
    }
    const target = email.trim();
    if (!target || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) {
      showToast('请输入有效的邮箱地址');
      throw new Error('validation_error');
    }
    await window.ChronosCloud.sendCode(target);
    setCodeSent(true);
    setResendCooldown(60);
    showToast('验证码已发送，请查收邮箱');
  };

  const handleVerify = async () => {
    if (!window.ChronosCloud) {
      showToast('当前为离线版本，暂不支持邮箱登录');
      throw new Error('cloud_unavailable');
    }
    const targetEmail = email.trim();
    const targetCode = code.trim();
    if (!targetEmail || !targetCode) {
      showToast('请填写邮箱和 6 位验证码');
      throw new Error('validation_error');
    }
    const res = await window.ChronosCloud.verify(targetEmail, targetCode);
    setCloudUser(res.user);
    closeModal();
    showToast('登录成功 · 正在同步云端数据');
  };

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarProcessing(true);
    try {
      const encoded = await processAvatarFile(file);
      setAvatarData(encoded);
      showToast('头像已处理，点击「保存资料」即可生效');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '头像处理失败，请重试');
    } finally {
      setAvatarProcessing(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!state.user) return;
    if (!window.ChronosCloud?.updateProfile) {
      showToast('云端服务暂不可用');
      return;
    }
    setProfileSaving(true);
    try {
      const res = await window.ChronosCloud.updateProfile({
        nickname: nickname.trim(),
        avatar: avatarIndex,
        avatarData,
      });
      setCloudUser(res.user);
      showToast('个人资料与头像已保存');
    } catch (err) {
      showToast(err instanceof Error ? err.message : '保存资料失败，请检查网络');
    } finally {
      setProfileSaving(false);
    }
  };

  const handleLogout = async () => {
    try {
      await window.ChronosCloud?.logout?.();
    } catch {
      // ignore network errors on logout
    }
    setCloudUser(null);
    closeModal();
    showToast('已退出登录（本地数据已保留）');
  };

  const handleRevoke = async (deviceId: string) => {
    try {
      await window.ChronosCloud?.revokeDevice?.(deviceId);
      setDevices((prev) =>
        prev.map((d) => (d.device_id === deviceId ? { ...d, status: 'revoked' } : d))
      );
      showToast('已吊销该设备同步凭证');
    } catch {
      showToast('吊销失败，请稍后重试');
    }
  };

  const handleSendFeedback = async () => {
    const body = feedbackBody.trim();
    if (!body) {
      showToast('请先输入反馈内容');
      throw new Error('validation_error');
    }
    if (!window.ChronosCloud?.feedback) {
      showToast('当前为离线版本，暂无法提交反馈');
      throw new Error('cloud_unavailable');
    }
    await window.ChronosCloud.feedback(body);
    closeModal();
    showToast('感谢反馈，我们已经收到');
  };

  return (
    <>
      {/* Email OTP Auth Dialog */}
      <GlassDialog open={modal.type === 'auth'} onOpenChange={(open) => !open && closeModal()}>
        <GlassDialogContent>
          <div className="text-[11px] font-bold tracking-[0.16em] text-[#E8521A] dark:text-[#FF632B]">
            ACCOUNT · 云端同步
          </div>
          <GlassDialogTitle>邮箱验证码登录</GlassDialogTitle>
          <GlassDialogDescription>
            可选功能：登录后可在 Android 与网页端实时同步计划、专注与统计数据。
          </GlassDialogDescription>

          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              void handleVerify().catch((err) => {
                if (err?.message !== 'validation_error' && err?.message !== 'cloud_unavailable') {
                  showToast('验证码不正确或已过期');
                }
              });
            }}
          >
            <GlassInput
              className="w-full"
              type="email"
              placeholder="name@example.com"
              value={email}
              onValueChange={setEmail}
            />

            <div className="flex items-center gap-2">
              <GlassInput
                className="flex-1"
                placeholder="6 位数字验证码"
                inputMode="numeric"
                maxLength={6}
                value={code}
                onValueChange={setCode}
              />
              <GlassActionButton
                disabled={resendCooldown > 0}
                pendingLabel="发送中"
                successLabel={resendCooldown > 0 ? `${resendCooldown}s` : '已发送'}
                resetAfter={1200}
                onAction={handleSendCode}
                onActionError={(err) => {
                  const msg = err instanceof Error ? err.message : '';
                  if (msg !== 'validation_error' && msg !== 'cloud_unavailable') {
                    showToast('验证码发送失败，请稍后再试');
                  }
                }}
              >
                {resendCooldown > 0 ? `${resendCooldown}s 后重发` : codeSent ? '重新发送' : '获取验证码'}
              </GlassActionButton>
            </div>

            <GlassDialogFooter>
              <GlassDialogClose onClick={closeModal}>取消</GlassDialogClose>
              <GlassActionButton
                type="submit"
                material="tinted"
                className="bg-[#E8521A] text-white"
                pendingLabel="验证中"
                successLabel="已登录"
                onAction={handleVerify}
                onActionError={(err) => {
                  const msg = err instanceof Error ? err.message : '';
                  if (msg !== 'validation_error' && msg !== 'cloud_unavailable') {
                    showToast('验证码不正确或已过期');
                  }
                }}
              >
                登录并同步
              </GlassActionButton>
            </GlassDialogFooter>
          </form>
        </GlassDialogContent>
      </GlassDialog>

      {/* Account Profile, Avatar Upload & Devices */}
      <GlassDialog open={modal.type === 'profile'} onOpenChange={(open) => !open && closeModal()}>
        <GlassDialogContent>
          <div className="flex items-center justify-between gap-2">
            <GlassDialogTitle>账号与个人资料</GlassDialogTitle>
            {profileDirty && (
              <span className="rounded-full bg-[#E8521A]/15 px-2.5 py-0.5 text-[11px] font-semibold text-[#E8521A] dark:text-[#FF632B]">
                未保存
              </span>
            )}
          </div>
          <GlassDialogDescription>{state.user?.email}</GlassDialogDescription>

          <div className="space-y-4">
            {/* Avatar Editor */}
            <div className="flex flex-col items-center gap-3 rounded-[24px] bg-black/[0.04] p-4 dark:bg-white/[0.06]">
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                aria-label="选择头像图片"
                hidden
                onChange={handleAvatarFileChange}
              />

              <button
                type="button"
                aria-label="点击上传头像"
                onClick={() => avatarInputRef.current?.click()}
                className="group relative rounded-[24px] transition hover:scale-[1.03] active:scale-[0.97]"
              >
                <UserAvatar
                  user={state.user}
                  avatarIndexOverride={avatarIndex}
                  avatarDataOverride={avatarData}
                  size="xl"
                  editable
                />
              </button>

              <div className="flex flex-wrap items-center justify-center gap-2">
                <GlassButton
                  size="sm"
                  icon={<Upload />}
                  iconPosition="start"
                  disabled={avatarProcessing}
                  onClick={() => avatarInputRef.current?.click()}
                >
                  {avatarProcessing ? '处理中…' : '上传照片'}
                </GlassButton>
                {avatarData && (
                  <GlassButton
                    size="sm"
                    icon={<Trash2 />}
                    iconPosition="start"
                    className="text-rose-600 dark:text-rose-400"
                    onClick={() => setAvatarData('')}
                  >
                    移除照片
                  </GlassButton>
                )}
              </div>

              {/* Preset Color Swatches */}
              <div className="w-full pt-1">
                <div className="mb-2 text-center text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  或选择内置渐变徽章
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {AVATAR_PRESETS.map((preset) => {
                    const selected = !avatarData && avatarIndex === preset.id;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        aria-label={`预设头像 ${preset.label}`}
                        title={preset.label}
                        onClick={() => {
                          setAvatarData('');
                          setAvatarIndex(preset.id);
                        }}
                        className={`relative flex size-7 items-center justify-center rounded-[10px] transition hover:scale-110 active:scale-95 ${
                          selected
                            ? 'ring-2 ring-[#E8521A] ring-offset-2 ring-offset-transparent'
                            : 'ring-1 ring-black/10 dark:ring-white/20'
                        }`}
                        style={{ background: preset.gradient }}
                      >
                        {selected && <Check className="size-3.5 text-white drop-shadow" />}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Nickname */}
            <div>
              <label className="mb-1.5 block text-xs font-medium opacity-75">昵称</label>
              <GlassInput
                className="w-full"
                value={nickname}
                maxLength={32}
                onValueChange={setNickname}
                placeholder="设置你的昵称"
              />
            </div>

            {/* Devices */}
            <div>
              <div className="mb-1.5 text-xs font-semibold opacity-75">
                已连接设备（{devices.length}）
              </div>
              <div className="max-h-36 min-h-0 space-y-1.5 overflow-y-auto pr-1 text-xs">
                {devices.length === 0 ? (
                  <p className="py-2 opacity-60">暂无设备游标记录</p>
                ) : (
                  devices.map((d) => (
                    <div
                      key={d.device_id}
                      className="flex items-center justify-between gap-2 rounded-xl bg-black/5 px-3 py-2 dark:bg-white/8"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {d.app_version ? (
                          <Smartphone className="size-3.5 shrink-0" />
                        ) : (
                          <Laptop className="size-3.5 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate font-mono text-[11px]">{d.device_id.slice(0, 14)}…</div>
                          <div className="text-[10px] opacity-60">
                            {d.status === 'revoked'
                              ? '已吊销'
                              : d.status === 'dormant'
                                ? '休眠'
                                : '活跃'}{' '}
                            · seq {d.acknowledged_seq}
                          </div>
                        </div>
                      </div>
                      {d.status !== 'revoked' && (
                        <GlassButton size="sm" onClick={() => handleRevoke(d.device_id)}>
                          吊销
                        </GlassButton>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>

          <GlassDialogFooter>
            <GlassDialogClose variant="destructive" onClick={handleLogout}>
              退出登录
            </GlassDialogClose>
            <GlassButton
              material="tinted"
              disabled={profileSaving || avatarProcessing}
              className="bg-[#E8521A] text-white"
              onClick={handleSaveProfile}
            >
              {profileSaving ? '保存中…' : '保存资料'}
            </GlassButton>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Feedback */}
      <GlassDialog open={modal.type === 'feedback'} onOpenChange={(open) => !open && closeModal()}>
        <GlassDialogContent>
          <GlassDialogTitle>问题反馈与建议</GlassDialogTitle>
          <GlassDialogDescription>遇到异常或有产品建议都可以直接留言</GlassDialogDescription>
          <div className="space-y-1.5">
            <textarea
              rows={4}
              maxLength={4000}
              value={feedbackBody}
              onChange={(e) => setFeedbackBody(e.target.value)}
              placeholder="请描述遇到的问题或建议…"
              className="w-full resize-none rounded-2xl border border-black/10 bg-white/60 p-3 text-sm text-neutral-900 outline-none focus:border-[#E8521A]/60 dark:border-white/15 dark:bg-white/10 dark:text-white"
            />
            <div className="text-right font-mono text-[11px] opacity-55">
              {feedbackBody.length} / 4000
            </div>
          </div>
          <GlassDialogFooter>
            <GlassDialogClose onClick={closeModal}>取消</GlassDialogClose>
            <GlassActionButton
              material="tinted"
              className="bg-[#E8521A] text-white"
              pendingLabel="提交中"
              successLabel="已收到"
              onAction={handleSendFeedback}
              onActionError={(err) => {
                const msg = err instanceof Error ? err.message : '';
                if (msg !== 'validation_error' && msg !== 'cloud_unavailable') {
                  showToast('提交失败，请检查网络连接');
                }
              }}
            >
              提交反馈
            </GlassActionButton>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Local Backups */}
      <GlassDialog open={modal.type === 'backups'} onOpenChange={(open) => !open && closeModal()}>
        <GlassDialogContent>
          <GlassDialogTitle>本地恢复快照</GlassDialogTitle>
          <GlassDialogDescription>
            云端同步或导入覆盖前自动保留在本机的最近 5 份快照
          </GlassDialogDescription>
          <div className="max-h-60 min-h-0 space-y-2 overflow-y-auto pr-1 text-xs">
            {backups.map((item, idx) => (
              <div
                key={`${item.at}-${idx}`}
                className="flex items-center justify-between gap-2 rounded-2xl bg-black/5 px-3 py-2.5 dark:bg-white/8"
              >
                <div>
                  <div className="font-semibold">{backupReasonLabel(item.reason)}</div>
                  <div className="opacity-65">{new Date(item.at).toLocaleString()}</div>
                </div>
                <GlassButton
                  size="sm"
                  onClick={() => {
                    restoreBackupAt(idx);
                    closeModal();
                  }}
                >
                  恢复此快照
                </GlassButton>
              </div>
            ))}
          </div>
          <GlassDialogFooter>
            <GlassDialogClose onClick={closeModal}>关闭</GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Web Demo Welcome */}
      <GlassDialog open={modal.type === 'webWelcome'} onOpenChange={(open) => !open && closeModal()}>
        <GlassDialogContent>
          <div className="text-[11px] font-bold tracking-[0.16em] text-[#E8521A] dark:text-[#FF632B]">
            CHRONOS · LIQUID GLASS
          </div>
          <GlassDialogTitle>欢迎使用 · 时序</GlassDialogTitle>
          <GlassDialogDescription>
            计划、专注、复盘都在本机即时运行，登录邮箱即可多设备同步。初次体验可以先加载一组示例数据。
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose
              onClick={() => {
                try {
                  localStorage.setItem('chronos.web.demo-seen.v1', '1');
                } catch {
                  // ignore
                }
                closeModal();
              }}
            >
              从空白开始
            </GlassDialogClose>
            <GlassDialogClose variant="solid" onClick={loadWebDemoData}>
              加载体验数据
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </>
  );
};
