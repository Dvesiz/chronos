import { Maximize2, Pause, Play, RotateCcw, Shield, SkipForward } from 'lucide-react';
import React, { memo } from 'react';
import { Card } from '@/app/components/Glass';
import { usePomoNow } from '@/app/components/LiveTime';
import { TopBar } from '@/app/components/TopBar';
import { Switch } from '@/components/liquid-glass/controls/Switch';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { GlassCounter } from '@/components/liquid-glass/glass-counter';
import { GlassTabs } from '@/components/liquid-glass/glass-tabs';
import {
  pomoElapsed,
  pomoIsCountUp,
  pomoLinkedTask,
  pomoMode,
  pomoRemain,
  pomoTodayList,
  pomoTodayMinutes,
  pomoTotal,
  pomoWeekCount,
} from '@/core/pomo';
import { lastDays, monthDayLabel } from '@/core/stats';
import { useChronos } from '@/core/store';
import { clamp, clockStr, hText, pad } from '@/core/time';
import type { PomoMode, PomoState } from '@/core/types';

function mmss(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  return `${pad(Math.floor(sec / 60))}:${pad(sec % 60)}`;
}

const DIAL_TICKS = Array.from({ length: 60 }, (_, i) => {
  const angle = (i * 6 * Math.PI) / 180;
  const isMajor = i % 5 === 0;
  const rOuter = 96;
  const rInner = isMajor ? 89.5 : 92.5;
  return {
    i,
    isMajor,
    x1: 100 + rInner * Math.sin(angle),
    y1: 100 - rInner * Math.cos(angle),
    x2: 100 + rOuter * Math.sin(angle),
    y2: 100 - rOuter * Math.cos(angle),
  };
});

const PomoRingDisplay: React.FC<{ pomo: PomoState }> = memo(({ pomo }) => {
  const now = usePomoNow(pomo.running);
  const countUp = pomoIsCountUp(pomo);
  const total = pomoTotal(pomo);
  const remain = pomoRemain(pomo, now);
  const elapsed = pomoElapsed(pomo, now);

  const ringCirc = 2 * Math.PI * 80;
  const ringOffset = countUp
    ? ringCirc * (1 - (elapsed % 1800) / 1800)
    : total > 0
      ? ringCirc * clamp(remain / total, 0, 1)
      : ringCirc;

  const isBreak = pomo.phase === 'break';
  const badgeLabel = countUp ? '正计时' : isBreak ? '休息' : '专注';

  return (
    <div data-glass-skip="" className="relative flex size-56 items-center justify-center sm:size-64">
      <svg viewBox="0 0 200 200" className="size-full" aria-hidden="true">
        <defs>
          <linearGradient id="pomoArcFocus" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#E8521A" />
            <stop offset="100%" stopColor="#F59E0B" />
          </linearGradient>
          <linearGradient id="pomoArcBreak" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#059669" />
            <stop offset="100%" stopColor="#34D399" />
          </linearGradient>
        </defs>

        {/* Precision chronometer ticks */}
        {DIAL_TICKS.map((t) => (
          <line
            key={t.i}
            x1={t.x1}
            y1={t.y1}
            x2={t.x2}
            y2={t.y2}
            strokeWidth={t.isMajor ? 1.5 : 0.85}
            strokeLinecap="round"
            className={
              t.isMajor
                ? 'stroke-black/22 dark:stroke-white/25'
                : 'stroke-black/10 dark:stroke-white/10'
            }
          />
        ))}

        <g transform="rotate(-90 100 100)">
          <circle
            cx="100"
            cy="100"
            r="80"
            fill="none"
            className="stroke-black/[0.06] dark:stroke-white/[0.08]"
            strokeWidth="7.5"
          />
          <circle
            cx="100"
            cy="100"
            r="80"
            fill="none"
            stroke={isBreak ? 'url(#pomoArcBreak)' : 'url(#pomoArcFocus)'}
            strokeWidth="7.5"
            strokeLinecap="round"
            strokeDasharray={ringCirc}
            strokeDashoffset={ringOffset}
            className="transition-all duration-500"
          />
        </g>
      </svg>

      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span
          className={`inline-flex items-center gap-1.5 rounded-full px-3 py-0.5 text-[11px] font-semibold text-white shadow-sm ${
            isBreak ? 'bg-emerald-600' : 'bg-[#E8521A]'
          }`}
        >
          {pomo.running && <span className="size-1.5 animate-pulse rounded-full bg-white" />}
          {badgeLabel}
        </span>
        <div className="mt-2 font-mono text-4xl font-extrabold tracking-tight tabular-nums text-neutral-900 sm:text-[44px] dark:text-white">
          {countUp ? clockStr(elapsed) : mmss(remain)}
        </div>
        <div className="mt-1.5 text-xs text-neutral-500 dark:text-neutral-400">
          {pomo.running
            ? countUp
              ? '正在累计当前专注'
              : isBreak
                ? '让大脑喘口气'
                : '保持专注 · 不切应用'
            : '准备好就开始'}
        </div>
      </div>
    </div>
  );
});
PomoRingDisplay.displayName = 'PomoRingDisplay';

export const FocusPage: React.FC = () => {
  const {
    state,
    effectiveTheme,
    permissions,
    setModal,
    setImmerseOpen,
    setPomoMode,
    setPomoPreset,
    setGuardEnabled,
    startPomodoro,
    pausePomodoro,
    resetPomodoro,
    skipPomodoro,
    finishPomodoroEarly,
  } = useChronos();

  const p = state.pomo;
  const mode = pomoMode(p);
  const countUp = pomoIsCountUp(p);
  const elapsedAtRender = pomoElapsed(p);
  const linked = pomoLinkedTask(state);
  const todayList = pomoTodayList(state);
  const todayMins = pomoTodayMinutes(state);
  const weekCount = pomoWeekCount(state);

  const weekKeys = lastDays(7);
  const weekCounts = weekKeys.map((k) => (state.pomo.sessions[k] || []).length);
  const weekMax = Math.max(1, ...weekCounts);

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 pt-3 sm:px-6">
      <TopBar
        subtitle="番茄专注"
        right={
          <div className="rounded-full border border-black/[0.06] bg-white/55 px-3 py-1 text-[11px] font-semibold tracking-[0.14em] text-neutral-600 backdrop-blur-md dark:border-white/12 dark:bg-white/[0.07] dark:text-neutral-300">
            FOCUS
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Main Precision Chronometer Glass Stage */}
        <Card className="rounded-[32px] p-6 lg:col-span-7">
          <div className="flex flex-col items-center space-y-5">
            <div className="flex flex-wrap items-center justify-center gap-3">
              <GlassTabs<PomoMode>
                key={`mode-${effectiveTheme}`}
                aria-label="番茄计时方向"
                value={mode}
                onValueChange={(v) => setPomoMode(v)}
                options={[
                  { value: 'down', label: '倒计时' },
                  { value: 'up', label: '正计时' },
                ]}
              />

              {!countUp && (
                <GlassTabs<string>
                  key={`preset-${effectiveTheme}`}
                  aria-label="番茄时长预设"
                  value={String(p.preset)}
                  onValueChange={(v) => setPomoPreset(Number(v))}
                  options={[
                    { value: '25', label: '25 / 5' },
                    { value: '50', label: '50 / 10' },
                    { value: '15', label: '15 / 3' },
                  ]}
                />
              )}
            </div>

            <PomoRingDisplay pomo={p} />

            {/* Round indicators */}
            <div className="flex items-center gap-2">
              {Array.from({ length: 4 }, (_, i) => {
                const filled = i < p.round % 4 || (p.round > 0 && p.round % 4 === 0 && i === 3);
                return (
                  <span
                    key={i}
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      filled
                        ? 'w-5 bg-[#E8521A] dark:bg-[#FF632B]'
                        : 'w-2 bg-black/14 dark:bg-white/18'
                    }`}
                  />
                );
              })}
              <span className="ml-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
                第 {(p.round || 0) + 1} 轮
              </span>
            </div>

            {/* Linked task chip */}
            <div className="text-center text-xs">
              {linked ? (
                <span className="inline-flex items-center gap-2 rounded-full border border-black/[0.06] bg-black/[0.04] px-3.5 py-1 font-medium text-neutral-800 dark:border-white/10 dark:bg-white/[0.08] dark:text-neutral-100">
                  <span className="size-1.5 rounded-full bg-[#E8521A]" />
                  当前关联：{linked.title}
                </span>
              ) : (
                <span className="text-neutral-500 dark:text-neutral-400">自由专注 · 未绑定日程时段</span>
              )}
            </div>

            {/* Extreme Immersion Switch */}
            <div className="flex w-full max-w-md items-center justify-between gap-3 rounded-[22px] border border-black/[0.05] bg-black/[0.03] px-4 py-3 dark:border-white/[0.08] dark:bg-white/[0.05]">
              <div className="flex items-center gap-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-[#E8521A]/12 text-[#E8521A] dark:bg-[#FF632B]/18 dark:text-[#FF632B]">
                  <Shield className="size-4" />
                </span>
                <div>
                  <div className="text-sm font-semibold text-neutral-900 dark:text-white">极度沉浸</div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">
                    {permissions.isNative && (!permissions.usageGranted || !permissions.overlayGranted)
                      ? '需先在设置页授予使用情况与悬浮窗权限'
                      : permissions.guardRunning
                        ? '正在后台守护当前专注'
                        : '番茄钟与任务计时期间自动屏蔽无关应用'}
                  </div>
                </div>
              </div>
              <Switch
                checked={p.guard}
                onChange={setGuardEnabled}
                label=""
                theme={effectiveTheme}
                color="#E8521A"
                size="md"
              />
            </div>

            {/* Controls */}
            <div className="flex flex-wrap items-center justify-center gap-3">
              {p.running ? (
                <>
                  <GlassButton
                    material="tinted"
                    size="lg"
                    icon={<Pause />}
                    iconPosition="start"
                    className="min-w-[132px] bg-amber-500 text-white"
                    onClick={pausePomodoro}
                  >
                    暂停
                  </GlassButton>
                  <GlassButton
                    size="lg"
                    icon={<Maximize2 />}
                    iconPosition="start"
                    onClick={() => setImmerseOpen(true)}
                  >
                    全屏沉浸
                  </GlassButton>
                </>
              ) : (
                <GlassButton
                  material="tinted"
                  size="lg"
                  icon={<Play />}
                  iconPosition="start"
                  className="min-w-[148px] bg-[#E8521A] text-white shadow-lg shadow-[#E8521A]/25"
                  onClick={startPomodoro}
                >
                  {elapsedAtRender > 1 ? '继续专注' : '开始专注'}
                </GlassButton>
              )}

              <GlassButton
                size="lg"
                icon={<RotateCcw />}
                iconPosition="start"
                onClick={resetPomodoro}
              >
                重置
              </GlassButton>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <GlassButton size="sm" icon={<SkipForward />} iconPosition="start" onClick={skipPomodoro}>
                {countUp ? '结束并计入今日' : '跳过这一阶段'}
              </GlassButton>
              {!countUp && elapsedAtRender > 5 && (
                <GlassButton size="sm" onClick={finishPomodoroEarly}>
                  提前结束
                </GlassButton>
              )}
            </div>
          </div>
        </Card>

        {/* Side Summary Cards */}
        <div className="space-y-4 lg:col-span-5">
          <Card
            className="cursor-pointer rounded-[28px] p-5 transition-transform active:scale-[0.99]"
            onClick={() => setModal({ type: 'statsDetail', kind: 'pomoSummary' })}
          >
            <div className="text-[10px] font-bold tracking-[0.16em] text-[#E8521A] dark:text-[#FF632B]">
              SUMMARY
            </div>
            <h2 className="mt-0.5 text-base font-bold text-neutral-900 dark:text-white">专注概览</h2>
            <div className="mt-4 grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl border border-black/[0.05] bg-black/[0.03] p-3 dark:border-white/[0.07] dark:bg-white/[0.05]">
                <div className="text-2xl font-extrabold tabular-nums text-neutral-900 dark:text-white">
                  <GlassCounter value={todayList.length} follow />
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">今日番茄</div>
              </div>
              <div className="rounded-2xl border border-black/[0.05] bg-black/[0.03] p-3 dark:border-white/[0.07] dark:bg-white/[0.05]">
                <div className="text-2xl font-extrabold tabular-nums text-neutral-900 dark:text-white">
                  {hText(todayMins * 60)}
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">今日专注</div>
              </div>
              <div className="rounded-2xl border border-black/[0.05] bg-black/[0.03] p-3 dark:border-white/[0.07] dark:bg-white/[0.05]">
                <div className="text-2xl font-extrabold tabular-nums text-neutral-900 dark:text-white">
                  <GlassCounter value={weekCount} follow />
                </div>
                <div className="text-[11px] text-neutral-500 dark:text-neutral-400">近 7 天</div>
              </div>
            </div>
          </Card>

          <Card
            className="cursor-pointer rounded-[28px] p-5 transition-transform active:scale-[0.99]"
            onClick={() => setModal({ type: 'statsDetail', kind: 'pomoLog' })}
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold tracking-[0.16em] text-neutral-400 dark:text-neutral-500">
                  TODAY
                </div>
                <h2 className="text-base font-bold text-neutral-900 dark:text-white">今日番茄</h2>
              </div>
              <span className="rounded-full bg-[#E8521A]/12 px-2.5 py-0.5 text-[11px] font-semibold tabular-nums text-[#E8521A] dark:text-[#FF632B]">
                {todayList.length} 个
              </span>
            </div>
            <div className="mt-3 space-y-2">
              {todayList.length === 0 ? (
                <p className="py-4 text-center text-xs text-neutral-500 dark:text-neutral-400">
                  今天还没有完成的番茄，开始第一段专注吧。
                </p>
              ) : (
                todayList
                  .slice()
                  .reverse()
                  .slice(0, 4)
                  .map((s) => {
                    const d = new Date(s.start);
                    return (
                      <div
                        key={s.sessionId}
                        className="flex items-center justify-between rounded-2xl border border-black/[0.04] bg-black/[0.03] px-3.5 py-2.5 text-xs dark:border-white/[0.07] dark:bg-white/[0.05]"
                      >
                        <span className="truncate font-medium text-neutral-800 dark:text-neutral-200">
                          {s.title || '自由专注'}
                        </span>
                        <span className="shrink-0 font-mono tabular-nums text-neutral-500 dark:text-neutral-400">
                          {pad(d.getHours())}:{pad(d.getMinutes())} · {s.minutes || 0}′
                        </span>
                      </div>
                    );
                  })
              )}
            </div>
          </Card>

          <Card
            className="cursor-pointer rounded-[28px] p-5 transition-transform active:scale-[0.99]"
            onClick={() => setModal({ type: 'statsDetail', kind: 'pomoWeek' })}
          >
            <div className="flex items-center justify-between">
              <div>
                <div className="text-[10px] font-bold tracking-[0.16em] text-neutral-400 dark:text-neutral-500">
                  LAST 7 DAYS
                </div>
                <h2 className="text-base font-bold text-neutral-900 dark:text-white">本周番茄数</h2>
              </div>
              <span className="text-xs text-neutral-500 dark:text-neutral-400">个 / 天</span>
            </div>
            <div className="mt-4 flex h-28 items-end gap-2">
              {weekKeys.map((k, idx) => {
                const cnt = weekCounts[idx];
                const isLast = idx === weekKeys.length - 1;
                const h = cnt ? Math.max(16, Math.round((cnt / weekMax) * 100)) : 6;
                return (
                  <div key={k} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                    <span className="font-mono text-[10px] font-semibold tabular-nums text-neutral-600 dark:text-neutral-300">
                      {cnt || ''}
                    </span>
                    <div
                      className="w-full max-w-7 rounded-t-lg transition-all duration-500"
                      style={{
                        height: `${h}%`,
                        background: cnt
                          ? isLast
                            ? 'linear-gradient(180deg, #E8521A 0%, #F59E0B 100%)'
                            : 'linear-gradient(180deg, rgba(232,82,26,0.72) 0%, rgba(245,158,11,0.52) 100%)'
                          : 'rgba(128,128,140,0.16)',
                      }}
                    />
                    <span
                      className={`text-[10px] tabular-nums ${
                        isLast
                          ? 'font-semibold text-[#E8521A] dark:text-[#FF632B]'
                          : 'text-neutral-500 dark:text-neutral-400'
                      }`}
                    >
                      {isLast ? '今天' : monthDayLabel(k).replace('月', '/').replace('日', '')}
                    </span>
                  </div>
                );
              })}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
};
