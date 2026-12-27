import React from 'react';
import { useChronos } from '@/core/store';
import { UserAvatar } from './Avatar';
import { LiveClock } from './LiveTime';

interface TopBarProps {
  subtitle?: string;
  right?: React.ReactNode;
}

export const TopBar: React.FC<TopBarProps> = ({ subtitle, right }) => {
  const { state, syncStatus, setModal } = useChronos();

  const isCloudEnabled = !!window.ChronosCloud?.enabled?.();
  const dotColor = !state.user
    ? ''
    : syncStatus?.status === 'conflict'
      ? 'bg-amber-500'
      : syncStatus?.pendingCount
        ? 'bg-amber-400'
        : isCloudEnabled
          ? 'bg-emerald-500'
          : 'bg-neutral-400';

  return (
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden="true"
          className="flex size-8 shrink-0 items-center justify-center rounded-[11px] bg-[#E8521A] shadow-[inset_0_1px_0_rgba(255,255,255,0.4),0_6px_16px_rgba(232,82,26,0.28)]"
        >
          <svg viewBox="0 0 24 24" className="size-[18px]">
            <circle
              cx="12"
              cy="12"
              r="6.4"
              fill="none"
              stroke="#fff"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeDasharray="29.7 9.9"
            />
            <circle cx="12" cy="12" r="1.9" fill="#fff" />
          </svg>
        </span>

        <div className="flex min-w-0 items-center gap-2">
          <span className="truncate text-[13px] font-bold tracking-[0.08em] text-neutral-900 dark:text-white">
            时序 · CHRONOS
          </span>
          {subtitle && (
            <span className="hidden text-[11px] font-medium text-neutral-500 sm:inline dark:text-neutral-400">
              / {subtitle}
            </span>
          )}
        </div>

        <LiveClock className="ml-0.5 rounded-full border border-black/[0.06] bg-white/55 px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-neutral-700 backdrop-blur-md dark:border-white/12 dark:bg-white/[0.07] dark:text-neutral-200" />
      </div>

      <div className="flex flex-wrap items-center gap-2.5">
        {right}
        <button
          type="button"
          aria-label={state.user ? '管理账号与头像' : '登录账号'}
          onClick={() => setModal({ type: state.user ? 'profile' : 'auth' })}
          className="relative flex items-center gap-2 rounded-full border border-black/[0.07] bg-white/60 p-0.5 pr-0.5 transition hover:scale-[1.03] active:scale-[0.97] backdrop-blur-md dark:border-white/14 dark:bg-white/[0.08]"
        >
          <UserAvatar user={state.user} size="sm" className="rounded-full" />
          {state.user && (
            <span
              aria-hidden="true"
              className={`absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full ring-2 ring-[#f4f3ef] dark:ring-[#0a0b0f] ${dotColor}`}
            />
          )}
        </button>
      </div>
    </header>
  );
};
