import {
  Check,
  Clock,
  Pause,
  Pencil,
  Play,
  Plus,
  SkipForward,
  Sparkles,
} from 'lucide-react';
import React from 'react';
import { Card } from '@/app/components/Glass';
import { LiveTaskTimer } from '@/app/components/LiveTime';
import { TopBar } from '@/app/components/TopBar';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
} from '@/components/liquid-glass/glass-button-group';
import { GlassCounter } from '@/components/liquid-glass/glass-counter';
import {
  currentInfo,
  dayActualSeconds,
  leftoversFromState,
  orderTodayTasks,
  taskDur,
} from '@/core/planner';
import { examDaysRemaining } from '@/core/stats';
import { useChronos } from '@/core/store';
import { clamp, DOW, hText, hm, humanSec, subjectColor, todayKey } from '@/core/time';
import type { TaskItem } from '@/core/types';

export const TodayPage: React.FC = () => {
  const {
    state,
    setModal,
    startTask,
    pauseTask,
    completeTask,
    undoTask,
    delayTask,
    openCelebrateNow,
  } = useChronos();

  const k = todayKey();
  const rec = state.days[k];
  const tasks = rec?.tasks || [];
  const ordered = orderTodayTasks(tasks);
  const doneCount = tasks.filter((t) => t.status === 'done').length;
  const skippedCount = tasks.filter((t) => t.status === 'skipped').length;
  const totalCount = tasks.length;
  const pct = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;

  const plannedSec = tasks.reduce((a, t) => a + taskDur(t) * 60, 0);
  const actualSec = dayActualSeconds(rec);

  const info = currentInfo(rec);
  const heroTask = info.task;
  const examDays = examDaysRemaining(state);
  const leftoverList = leftoversFromState(state, k);
  const leftoverMins = leftoverList.reduce(
    (a, { task }) => a + Math.max(15, Math.round(taskDur(task))),
    0
  );

  const now = new Date();
  const reviewEntry = state.reviews[k] as unknown as string | { text?: string } | undefined;
  const reviewText = typeof reviewEntry === 'string' ? reviewEntry : reviewEntry?.text || '';
  const showReviewBar = !!reviewText || now.getHours() >= 19;

  const ringCirc = 2 * Math.PI * 48;
  const ringOffset = ringCirc * (1 - pct / 100);

  const renderTaskCard = (t: TaskItem) => {
    const isNow = heroTask && heroTask.id === t.id && (info.mode === 'active' || info.mode === 'doing');
    const sec = (t.focusAcc || 0) + (t.pomoAcc || 0);
    const durSec = taskDur(t) * 60;
    const progress = durSec ? clamp((sec / durSec) * 100, 0, 100) : 0;
    const isDone = t.status === 'done';
    const isSkipped = t.status === 'skipped';
    const isDoing = !!t.focusStart;

    return (
      <div
        key={t.id}
        role="button"
        tabIndex={0}
        className={`group relative cursor-pointer rounded-[22px] border p-3.5 transition-all duration-200 active:scale-[0.992] ${
          isDoing
            ? 'border-[#E8521A]/35 bg-[#E8521A]/[0.06] dark:border-[#FF632B]/40 dark:bg-[#FF632B]/[0.10]'
            : 'border-black/[0.06] bg-white/55 hover:border-black/[0.12] hover:bg-white/75 dark:border-white/[0.09] dark:bg-white/[0.045] dark:hover:border-white/[0.16] dark:hover:bg-white/[0.08]'
        } ${isSkipped ? 'opacity-55' : ''}`}
        onClick={() => setModal({ type: 'taskDetail', taskId: t.id, dateK: k })}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setModal({ type: 'taskDetail', taskId: t.id, dateK: k });
          }
        }}
      >
        <div className="flex items-center gap-3">
          {/* Direct 1-tap complete/undo check button */}
          <button
            type="button"
            aria-label={isDone ? `恢复 ${t.title}` : `完成 ${t.title}`}
            onClick={(e) => {
              e.stopPropagation();
              if (isDone) undoTask(t, k);
              else completeTask(t, k);
            }}
            className={`flex size-6 shrink-0 items-center justify-center rounded-full border transition-all active:scale-90 ${
              isDone
                ? 'border-emerald-500 bg-emerald-500 text-white shadow-sm'
                : 'border-black/20 bg-white/70 text-transparent hover:border-[#E8521A] dark:border-white/25 dark:bg-white/5 dark:hover:border-[#FF632B]'
            }`}
          >
            <Check className="size-3.5 stroke-[2.5]" />
          </button>

          {/* Time column */}
          <div className="flex w-12 shrink-0 flex-col items-end font-mono text-[11px] leading-tight tabular-nums">
            <span className="font-semibold text-neutral-900 dark:text-white">{hm(t.start)}</span>
            <span className="text-[10px] text-neutral-500 dark:text-neutral-400">{hm(t.end)}</span>
          </div>

          <div
            className="h-8 w-[3px] shrink-0 rounded-full opacity-90"
            style={{ backgroundColor: subjectColor(t.subject) }}
          />

          {/* Main copy */}
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h3
                className={`truncate text-[15px] font-semibold ${
                  isDone
                    ? 'text-neutral-400 line-through dark:text-neutral-500'
                    : 'text-neutral-900 dark:text-white'
                }`}
              >
                {t.title}
              </h3>
              {isDoing && (
                <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#E8521A] px-2 py-0.5 text-[10px] font-semibold text-white">
                  <span className="size-1 animate-pulse rounded-full bg-white" />
                  专注中
                </span>
              )}
              {isSkipped && (
                <span className="shrink-0 rounded-full bg-neutral-500/15 px-2 py-0.5 text-[10px] text-neutral-500 dark:text-neutral-400">
                  已跳过
                </span>
              )}
            </div>

            <div className="mt-0.5 flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <span className="truncate">
                {t.subject ? `${t.subject}${t.note ? ` · ${t.note}` : ''}` : t.note || '未填写备注'}
              </span>
              {(sec > 0 || isDoing) && (
                <LiveTaskTimer
                  task={t}
                  format={isDoing ? 'clock' : 'short'}
                  className="shrink-0 rounded-full bg-black/[0.06] px-2 py-0.2 font-mono text-[10px] font-semibold tabular-nums text-neutral-700 dark:bg-white/[0.1] dark:text-neutral-200"
                />
              )}
            </div>

            {(isNow || sec > 0) && (
              <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-black/[0.06] dark:bg-white/[0.08]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#E8521A] to-[#F59E0B] transition-all duration-500"
                  style={{ width: `${Math.max(progress, isDoing ? 6 : 0)}%` }}
                />
              </div>
            )}
          </div>

          {/* Direct 1-tap play/pause button */}
          {!isSkipped && (
            <button
              type="button"
              aria-label={isDoing ? `暂停 ${t.title}` : `开始专注 ${t.title}`}
              onClick={(e) => {
                e.stopPropagation();
                if (isDoing) pauseTask(t, k);
                else startTask(t, k);
              }}
              className={`flex size-8 shrink-0 items-center justify-center rounded-full transition-all active:scale-90 ${
                isDoing
                  ? 'bg-amber-500 text-white shadow-sm shadow-amber-500/30'
                  : 'bg-black/[0.05] text-neutral-700 hover:bg-[#E8521A] hover:text-white dark:bg-white/[0.09] dark:text-neutral-200 dark:hover:bg-[#FF632B]'
              }`}
            >
              {isDoing ? <Pause className="size-3.5" /> : <Play className="size-3.5 translate-x-[0.5px]" />}
            </button>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 pt-3 sm:px-6">
      <TopBar
        subtitle="今日"
        right={
          <div className="flex items-center gap-2 rounded-full border border-black/[0.06] bg-white/55 px-3 py-1 text-[11px] font-semibold tracking-wider text-neutral-600 backdrop-blur-md dark:border-white/12 dark:bg-white/[0.07] dark:text-neutral-300">
            <span>{DOW[now.getDay()]}</span>
            <span className="size-1 rounded-full bg-[#E8521A]" />
            <span className="tabular-nums">
              {now.getMonth() + 1} 月 {now.getDate()} 日
            </span>
          </div>
        }
      />

      {/* Main Responsive Editorial Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* Left Column: Progress + Active Hero + Countdown */}
        <div className="space-y-4 lg:col-span-5">
          <Card className="rounded-[30px] p-6">
            <div className="flex items-center gap-6">
              <div className="relative flex size-28 shrink-0 items-center justify-center sm:size-32">
                <svg viewBox="0 0 112 112" className="size-full -rotate-90" aria-hidden="true">
                  <defs>
                    <linearGradient id="todayRingGrad" x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor="#E8521A" />
                      <stop offset="100%" stopColor="#F59E0B" />
                    </linearGradient>
                  </defs>
                  <circle
                    cx="56"
                    cy="56"
                    r="48"
                    fill="none"
                    className="stroke-black/[0.07] dark:stroke-white/[0.09]"
                    strokeWidth="8.5"
                  />
                  <circle
                    cx="56"
                    cy="56"
                    r="48"
                    fill="none"
                    stroke="url(#todayRingGrad)"
                    strokeWidth="8.5"
                    strokeLinecap="round"
                    strokeDasharray={ringCirc}
                    strokeDashoffset={ringOffset}
                    className="transition-all duration-700"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center">
                  <div className="text-2xl font-bold tabular-nums text-neutral-900 dark:text-white">
                    <GlassCounter value={doneCount} follow />
                    <span className="text-sm font-normal text-neutral-400 dark:text-neutral-500">
                      /{totalCount}
                    </span>
                  </div>
                  <span className="text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                    已完成
                  </span>
                </div>
              </div>

              <div className="min-w-0 flex-1">
                <div className="text-[10px] font-bold tracking-[0.16em] text-[#E8521A] dark:text-[#FF632B]">
                  TODAY&apos;S PROGRESS
                </div>
                <div className="mt-1 flex items-baseline gap-1 text-5xl font-extrabold tracking-tight tabular-nums text-neutral-900 dark:text-white">
                  <GlassCounter value={pct} follow />
                  <span className="text-lg font-semibold text-neutral-400 dark:text-neutral-500">%</span>
                </div>
                <p className="mt-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                  {skippedCount > 0 ? `完成率（已跳过 ${skippedCount} 项）` : '今日计划完成率'}
                </p>

                <div className="mt-3.5 grid grid-cols-2 gap-2">
                  <div className="rounded-2xl border border-black/[0.05] bg-black/[0.03] px-3 py-2 dark:border-white/[0.07] dark:bg-white/[0.05]">
                    <span className="block text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                      计划
                    </span>
                    <b className="font-mono text-xs font-bold tabular-nums text-neutral-900 dark:text-white">
                      {hText(plannedSec)}
                    </b>
                  </div>
                  <div className="rounded-2xl border border-black/[0.05] bg-black/[0.03] px-3 py-2 dark:border-white/[0.07] dark:bg-white/[0.05]">
                    <span className="block text-[10px] font-medium text-neutral-500 dark:text-neutral-400">
                      实际
                    </span>
                    <b className="font-mono text-xs font-bold tabular-nums text-neutral-900 dark:text-white">
                      {hText(actualSec)}
                    </b>
                  </div>
                </div>
              </div>
            </div>
          </Card>

          {/* Now / Next Hero Card */}
          <Card className="rounded-[30px] p-6">
            {heroTask ? (
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-bold tracking-[0.16em] text-[#E8521A] dark:text-[#FF632B]">
                        {info.mode === 'doing' && (
                          <span className="size-1.5 animate-pulse rounded-full bg-[#E8521A]" />
                        )}
                        {info.mode === 'doing'
                          ? 'FOCUSING NOW'
                          : info.mode === 'active'
                            ? 'CURRENT SLOT'
                            : `NEXT IN ${info.inMinutes ?? 0} MIN`}
                      </span>
                      {heroTask.subject && (
                        <span className="rounded-full bg-black/[0.05] px-2 py-0.5 text-[10px] font-semibold text-neutral-600 dark:bg-white/[0.1] dark:text-neutral-200">
                          {heroTask.subject}
                        </span>
                      )}
                    </div>
                    <h2 className="mt-1.5 truncate text-xl font-bold tracking-tight text-neutral-900 dark:text-white">
                      {heroTask.title}
                    </h2>
                    <p className="mt-0.5 font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                      {hm(heroTask.start)} — {hm(heroTask.end)}
                      {heroTask.note ? ` · ${heroTask.note}` : ''}
                    </p>
                  </div>

                  <LiveTaskTimer
                    task={heroTask}
                    format="clock"
                    className="shrink-0 rounded-2xl border border-black/[0.06] bg-black/[0.04] px-3 py-1.5 font-mono text-sm font-bold tabular-nums text-neutral-900 dark:border-white/[0.1] dark:bg-white/[0.08] dark:text-white"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  {heroTask.focusStart ? (
                    <GlassButton
                      material="tinted"
                      size="md"
                      icon={<Pause />}
                      iconPosition="start"
                      className="bg-amber-500 text-white"
                      onClick={() => pauseTask(heroTask, k)}
                    >
                      暂停计时
                    </GlassButton>
                  ) : (
                    <GlassButton
                      material="tinted"
                      size="md"
                      icon={<Play />}
                      iconPosition="start"
                      className="bg-[#E8521A] text-white"
                      onClick={() => startTask(heroTask, k)}
                    >
                      {heroTask.status === 'done' ? '继续补时' : '开始专注'}
                    </GlassButton>
                  )}

                  <GlassButtonGroup size="md">
                    <GlassButtonGroupItem onClick={() => completeTask(heroTask, k)}>
                      <Check className="size-4" />
                      完成
                    </GlassButtonGroupItem>
                    <GlassButtonGroupSeparator />
                    <GlassButtonGroupItem onClick={() => delayTask(heroTask, 10, false, k)}>
                      <SkipForward className="size-4" />
                      +10分
                    </GlassButtonGroupItem>
                  </GlassButtonGroup>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="text-[10px] font-bold tracking-[0.16em] text-neutral-400 dark:text-neutral-500">
                    {totalCount > 0 && doneCount > 0 && doneCount + skippedCount === totalCount
                      ? 'COMPLETE'
                      : 'STANDBY'}
                  </div>
                  <h2 className="mt-1 text-lg font-bold tracking-tight text-neutral-900 dark:text-white">
                    {totalCount > 0 && doneCount > 0 && doneCount + skippedCount === totalCount
                      ? '今日计划已全部走完'
                      : '当前没有正在进行的时段'}
                  </h2>
                  <p className="mt-0.5 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
                    {totalCount > 0 && doneCount > 0 && doneCount + skippedCount === totalCount
                      ? '点亮今日打卡，或去番茄钟开启一段自由专注。'
                      : '点右侧「加一项」立即规划，或在番茄钟直接开始。'}
                  </p>
                </div>

                {totalCount > 0 && doneCount > 0 && doneCount + skippedCount === totalCount ? (
                  <GlassButton
                    material="tinted"
                    size="md"
                    icon={<Sparkles />}
                    className="bg-[#E8521A] text-white"
                    onClick={openCelebrateNow}
                  >
                    今日打卡
                  </GlassButton>
                ) : (
                  <GlassButton
                    size="md"
                    icon={<Plus />}
                    onClick={() =>
                      setModal({
                        type: 'taskEditor',
                        mode: 'task',
                        dateK: k,
                        itemId: null,
                        isNewTask: true,
                        returnTo: 'close',
                      })
                    }
                  >
                    加一项
                  </GlassButton>
                )}
              </div>
            )}
          </Card>

          {/* Exam Countdown Banner */}
          {state.exam && examDays !== null && (
            <Card
              className="cursor-pointer rounded-[26px] p-5 transition-transform active:scale-[0.99]"
              onClick={() => setModal({ type: 'exam' })}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-[10px] font-bold tracking-[0.16em] text-[#E8521A] dark:text-[#FF632B]">
                    COUNTDOWN
                  </div>
                  <div className="mt-0.5 text-base font-bold text-neutral-900 dark:text-white">
                    距 {state.exam.label}
                  </div>
                  <div className="font-mono text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                    {state.exam.date}
                    {examDays < 0 ? ' · 已过' : ''}
                  </div>
                </div>
                <div className="flex items-baseline gap-1 text-4xl font-extrabold tabular-nums text-[#E8521A] dark:text-[#FF632B]">
                  <GlassCounter value={Math.max(0, examDays)} follow />
                  <span className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">天</span>
                </div>
              </div>
            </Card>
          )}
        </div>

        {/* Right Column: Schedule Timeline + Leftovers + Review */}
        <div className="space-y-4 lg:col-span-7">
          <Card className="rounded-[30px] p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-white">
                  今日安排
                </h2>
                <p className="mt-0.5 text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
                  {totalCount} 个时段 · {hText(plannedSec)} 计划
                  {state.celebrated[k] ? ' · 今日已打卡' : ''}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <GlassButton
                  size="sm"
                  icon={<Plus />}
                  iconPosition="start"
                  onClick={() =>
                    setModal({
                      type: 'taskEditor',
                      mode: 'task',
                      dateK: k,
                      itemId: null,
                      isNewTask: true,
                      returnTo: 'close',
                    })
                  }
                >
                  加一项
                </GlassButton>
                <GlassButton
                  size="sm"
                  icon={<Pencil />}
                  iconPosition="start"
                  onClick={() => setModal({ type: 'planChooser' })}
                >
                  编辑计划
                </GlassButton>
              </div>
            </div>

            {leftoverList.length > 0 && (
              <div className="mt-4">
                <button
                  type="button"
                  onClick={() => setModal({ type: 'leftover' })}
                  className="flex w-full items-center justify-between rounded-2xl border border-amber-500/25 bg-amber-500/[0.08] px-4 py-2.5 text-left text-xs font-medium text-amber-800 transition hover:bg-amber-500/[0.13] dark:text-amber-300"
                >
                  <span className="inline-flex items-center gap-2">
                    <Clock className="size-3.5 shrink-0" />
                    {leftoverList.length} 项近 3 天遗留任务 · {humanSec(leftoverMins * 60)}
                  </span>
                  <span className="font-semibold">处理 →</span>
                </button>
              </div>
            )}

            <div className="mt-4 space-y-2.5">
              {ordered.length === 0 ? (
                <div className="rounded-[22px] border border-dashed border-black/12 bg-black/[0.02] px-6 py-12 text-center dark:border-white/14 dark:bg-white/[0.02]">
                  <p className="text-sm font-medium text-neutral-600 dark:text-neutral-300">
                    今天还没有安排
                  </p>
                  <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                    点右上角「加一项」立即创建，或用「编辑计划」配置固定作息模板。
                  </p>
                </div>
              ) : (
                ordered.map(renderTaskCard)
              )}
            </div>

            {showReviewBar && (
              <div className="mt-5 border-t border-black/[0.06] pt-4 dark:border-white/[0.08]">
                <button
                  type="button"
                  onClick={() => setModal({ type: 'review' })}
                  className="flex w-full items-center justify-between rounded-2xl border border-black/[0.05] bg-black/[0.03] px-4 py-3.5 text-left transition hover:bg-black/[0.06] dark:border-white/[0.08] dark:bg-white/[0.05] dark:hover:bg-white/[0.09]"
                >
                  <div className="min-w-0 pr-3">
                    <span className="block text-[10px] font-bold tracking-[0.14em] text-[#E8521A] dark:text-[#FF632B]">
                      今日复盘
                    </span>
                    <span className="mt-0.5 block truncate text-sm text-neutral-800 dark:text-neutral-200">
                      {reviewText || '今天最值钱的一段是什么？写一句给明天的自己'}
                    </span>
                  </div>
                  <span className="shrink-0 text-xs font-semibold text-[#E8521A] dark:text-[#FF632B]">
                    {reviewText ? '修改' : '写一句 →'}
                  </span>
                </button>
              </div>
            )}

            <p className="mt-4 text-[11px] text-neutral-500 dark:text-neutral-400">
              点击圆圈直接完成，点击播放键直接计时，点击卡片查看详情。
            </p>
          </Card>
        </div>
      </div>
    </div>
  );
};
