import { Pause, Play, X } from 'lucide-react';
import React, { memo } from 'react';
import { usePomoNow } from '@/app/components/LiveTime';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog';
import { GlassSlideToConfirm } from '@/components/liquid-glass/glass-slide-to-confirm';
import { pomoElapsed, pomoIsCountUp, pomoRemain, pomoTotal } from '@/core/pomo';
import { useChronos } from '@/core/store';
import { clamp, clockStr, pad } from '@/core/time';
import type { PomoState } from '@/core/types';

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
  '做完这一段，你就有资格休息。',
];

const BREAK_LINES = [
  '站起来，走两步，看看远处。',
  '眼睛离开屏幕，喝口水。',
  '休息也是计划的一部分。',
  '别刷手机，那不算休息。',
];

function mmss(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  return `${pad(Math.floor(sec / 60))}:${pad(sec % 60)}`;
}

const ImmerseReadout: React.FC<{ pomo: PomoState }> = memo(({ pomo }) => {
  const now = usePomoNow(pomo.running);
  const countUp = pomoIsCountUp(pomo);
  const total = pomoTotal(pomo);
  const remain = pomoRemain(pomo, now);
  const elapsed = pomoElapsed(pomo, now);
  const pct = countUp
    ? ((elapsed % 1800) / 1800) * 100
    : total > 0
      ? clamp(((total - remain) / total) * 100, 0, 100)
      : 0;

  const lines = pomo.phase === 'break' ? BREAK_LINES : FOCUS_LINES;
  const line = lines[Math.floor(Math.max(0, elapsed) / 45) % lines.length];

  return (
    <div data-glass-skip="" className="w-full">
      <div className="mt-4 font-mono text-6xl font-extrabold tracking-tight tabular-nums text-white sm:text-7xl">
        {countUp ? clockStr(elapsed) : mmss(remain)}
      </div>

      <div className="mt-6 h-1.5 w-full overflow-hidden rounded-full bg-white/14">
        <div
          className={`h-full rounded-full transition-all duration-500 ${
            pomo.phase === 'break'
              ? 'bg-gradient-to-r from-emerald-500 to-teal-300'
              : 'bg-gradient-to-r from-[#E8521A] to-[#F59E0B]'
          }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <p className="mt-5 text-sm leading-relaxed text-white/78">{line}</p>
    </div>
  );
});
ImmerseReadout.displayName = 'ImmerseReadout';

export const ImmerseOverlay: React.FC = () => {
  const {
    state,
    immerseOpen,
    setImmerseOpen,
    pomoExitOpen,
    setPomoExitOpen,
    startPomodoro,
    pausePomodoro,
    finishPomodoroEarly,
  } = useChronos();

  const p = state.pomo;
  const countUp = pomoIsCountUp(p);

  return (
    <>
      {immerseOpen && (
        <div
          id="immerse"
          data-glass-tone="dark"
          className="open fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#090a0e]/94 p-6 text-white backdrop-blur-3xl"
        >
          {/* Ambient ember glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(232,82,26,0.26)_0%,rgba(180,83,9,0.10)_42%,transparent_72%)]"
          />

          {/* Explicit obsidian dark glass vessel so contrast stays crisp regardless of light/dark theme */}
          <div
            data-glass-tone="dark"
            className="relative z-10 flex w-full max-w-md flex-col items-center rounded-[36px] border border-white/14 bg-[#16171d]/82 p-8 text-center text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_32px_90px_rgba(0,0,0,0.65)] backdrop-blur-3xl"
          >
            <div className="text-[11px] font-bold tracking-[0.22em] text-[#FF8A5B]">
              {countUp ? 'FOCUS · 正计时' : p.phase === 'break' ? 'BREAK · 休息' : 'FOCUS · 专注'}
            </div>

            <ImmerseReadout pomo={p} />

            {p.taskTitle && (
              <div className="mt-4 rounded-full border border-white/12 bg-white/10 px-3.5 py-1 text-xs font-medium text-white/90">
                当前任务：{p.taskTitle}
              </div>
            )}

            <div className="mt-8 flex w-full items-center justify-center gap-3">
              {p.running ? (
                <GlassButton
                  material="tinted"
                  size="lg"
                  icon={<Pause />}
                  iconPosition="start"
                  className="min-w-[126px] bg-white/18 text-white"
                  onClick={pausePomodoro}
                >
                  暂停
                </GlassButton>
              ) : (
                <GlassButton
                  material="tinted"
                  size="lg"
                  icon={<Play />}
                  iconPosition="start"
                  className="min-w-[126px] bg-[#E8521A] text-white"
                  onClick={startPomodoro}
                >
                  继续
                </GlassButton>
              )}

              <GlassButton
                id="imExit"
                size="lg"
                icon={<X />}
                iconPosition="start"
                className="border-white/20 bg-white/10 text-white hover:bg-white/16"
                onClick={() => setPomoExitOpen(true)}
              >
                退出
              </GlassButton>
            </div>

            <div className="mt-6 w-full">
              <GlassSlideToConfirm
                size="md"
                fillClassName="bg-[#E8521A] text-white"
                pendingLabel="结算中"
                successLabel="已计入今日"
                resetAfter={600}
                onConfirm={() => {
                  finishPomodoroEarly();
                }}
              >
                滑动结束并计入今日投入
              </GlassSlideToConfirm>
            </div>
          </div>
        </div>
      )}

      <GlassDialog alert open={pomoExitOpen} onOpenChange={setPomoExitOpen}>
        <GlassDialogContent>
          <GlassDialogTitle>要怎么离开这一轮？</GlassDialogTitle>
          <GlassDialogDescription>已经专注的时间会保留在今天的投入里。</GlassDialogDescription>
          <GlassDialogFooter stack>
            <GlassDialogClose id="pomoStay" onClick={() => setPomoExitOpen(false)}>
              留在专注
            </GlassDialogClose>
            <GlassDialogClose
              onClick={() => {
                setPomoExitOpen(false);
                setImmerseOpen(false);
              }}
            >
              退出全屏（继续计时）
            </GlassDialogClose>
            <GlassDialogClose variant="solid" onClick={finishPomodoroEarly}>
              结束本次专注
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </>
  );
};
