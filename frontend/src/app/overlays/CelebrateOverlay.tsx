import { Check, Share2, Sparkles } from 'lucide-react';
import React, { useMemo } from 'react';
import { Card } from '@/app/components/Glass';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogIcon,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog';
import { shareText } from '@/core/native';
import { dayActualSeconds, taskSeconds } from '@/core/planner';
import { calcStreak, celebratedCount, lastDays } from '@/core/stats';
import { useChronos } from '@/core/store';
import { hText, todayKey } from '@/core/time';

const CONFETTI_COLORS = [
  '#ff5a1f',
  '#ffb26b',
  '#3478f6',
  '#7b52dd',
  '#1fae6e',
  '#f59e0b',
  '#f43f75',
  '#1a9ec0',
];

export const CelebrateOverlay: React.FC = () => {
  const {
    state,
    taskCompleteTask,
    closeTaskComplete,
    celebrateOpen,
    closeCelebrate,
    showToast,
  } = useChronos();

  const k = todayKey();
  const rec = state.days[k];
  const tasks = rec?.tasks || [];
  const done = tasks.filter((t) => t.status === 'done').length;
  const actual = dayActualSeconds(rec);
  const streak = calcStreak(state);
  const weekChecks = celebratedCount(state, lastDays(7));

  const confetti = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => ({
        x: `${((i * 37) % 98) + 1}%`,
        color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
        w: `${4 + (i % 5)}px`,
        h: `${8 + (i % 7)}px`,
        delay: `${((i % 9) * 0.05).toFixed(2)}s`,
        dur: `${(1.8 + (i % 5) * 0.25).toFixed(2)}s`,
      })),
    []
  );

  const handleShareCelebrate = () => {
    const text = `时序 · 今日打卡\n${k}\n完成 ${done}/${tasks.length} 个时段 · 专注 ${hText(actual)} · 连续 ${streak} 天`;
    const res = shareText(text, '时序 · 今日打卡');
    if (res === 'clipboard') showToast('内容已复制，可粘贴分享');
    else if (res === 'unsupported') showToast('当前环境不支持调起分享');
  };

  return (
    <>
      <GlassDialog open={!!taskCompleteTask} onOpenChange={(open) => !open && closeTaskComplete()}>
        <GlassDialogContent>
          <GlassDialogIcon className="bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
            <Check />
          </GlassDialogIcon>
          <GlassDialogTitle>
            「{taskCompleteTask?.title || '这一段'}」完成了
          </GlassDialogTitle>
          <GlassDialogDescription>
            {taskCompleteTask && taskSeconds(taskCompleteTask) > 0
              ? `本次累计专注 ${Math.round(taskSeconds(taskCompleteTask) / 60)} 分钟。`
              : '未计时 · 已记录为完成。'}{' '}
            把这一小步记下来，继续下一段。
          </GlassDialogDescription>
          <GlassDialogFooter>
            <GlassDialogClose variant="solid" onClick={closeTaskComplete}>
              继续
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {celebrateOpen && (
        <div
          id="celebrate"
          className="open fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-5 backdrop-blur-xl"
          onClick={(e) => {
            if (e.target === e.currentTarget) closeCelebrate();
          }}
        >
          {state.motion && (
            <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
              {confetti.map((c, idx) => (
                <span
                  key={idx}
                  className="confetti-piece absolute top-0 rounded-sm"
                  style={
                    {
                      left: c.x,
                      width: c.w,
                      height: c.h,
                      backgroundColor: c.color,
                      '--delay': c.delay,
                      '--d': c.dur,
                    } as React.CSSProperties
                  }
                />
              ))}
            </div>
          )}

          <Card
            tint={0.78}
            blur={10}
            className="relative z-10 w-full max-w-sm rounded-[36px] p-7 text-center"
          >
            <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-[#FF5A1F] text-white shadow-lg shadow-[#FF5A1F]/35">
              <Sparkles className="size-8" />
            </div>

            <div className="mt-4 text-[11px] font-bold tracking-[0.18em] text-[#FF5A1F]">
              CHECK-IN · {k.replace(/-/g, '.')}
            </div>
            <h2 className="mt-1 text-2xl font-extrabold text-neutral-900 dark:text-white">
              今天的目标，完成了。
            </h2>

            <div className="mt-5 grid grid-cols-3 gap-2.5">
              <div className="rounded-2xl bg-black/6 p-3 dark:bg-white/10">
                <b className="block text-lg font-extrabold text-neutral-900 dark:text-white">
                  {done}/{tasks.length}
                </b>
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400">完成时段</span>
              </div>
              <div className="rounded-2xl bg-black/6 p-3 dark:bg-white/10">
                <b className="block text-lg font-extrabold text-neutral-900 dark:text-white">
                  {hText(actual)}
                </b>
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400">专注时长</span>
              </div>
              <div className="rounded-2xl bg-black/6 p-3 dark:bg-white/10">
                <b className="block text-lg font-extrabold text-[#FF5A1F]">{streak}</b>
                <span className="text-[11px] text-neutral-500 dark:text-neutral-400">连续天数</span>
              </div>
            </div>

            <p className="mt-4 text-xs text-neutral-600 dark:text-neutral-300">
              {weekChecks > 1 ? `本周第 ${weekChecks} 次打卡 · 保持住这个节奏` : '今天这一步，算数。'}
            </p>

            <div className="mt-6 flex items-center justify-center gap-3">
              <GlassButton
                material="tinted"
                size="md"
                icon={<Share2 />}
                iconPosition="start"
                className="bg-[#FF5A1F] text-white"
                onClick={handleShareCelebrate}
              >
                分享今天
              </GlassButton>
              <GlassButton id="cbClose" size="md" onClick={closeCelebrate}>
                收下
              </GlassButton>
            </div>
          </Card>
        </div>
      )}
    </>
  );
};
