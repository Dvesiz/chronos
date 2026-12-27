import React, { memo, useEffect, useState } from 'react';
import { taskSeconds } from '@/core/planner';
import { pomoElapsed, pomoIsCountUp, pomoRemain } from '@/core/pomo';
import { clockStr, pad } from '@/core/time';
import type { PomoState, TaskItem } from '@/core/types';

export function useNow(intervalMs: number, active: boolean): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, active]);

  return now;
}

export function usePomoNow(running: boolean): number {
  return useNow(1000, running);
}

export const LiveClock: React.FC<{ className?: string }> = memo(({ className }) => {
  const [text, setText] = useState(() => {
    const d = new Date();
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    const scheduleNext = () => {
      const d = new Date();
      setText(`${pad(d.getHours())}:${pad(d.getMinutes())}`);
      const msUntilNextMinute = 60000 - (d.getSeconds() * 1000 + d.getMilliseconds()) + 50;
      timer = setTimeout(scheduleNext, msUntilNextMinute);
    };
    scheduleNext();
    return () => {
      if (timer) clearTimeout(timer);
    };
  }, []);

  return (
    <span data-glass-skip="" className={className}>
      {text}
    </span>
  );
});
LiveClock.displayName = 'LiveClock';

export const LiveTaskTimer: React.FC<{
  task: TaskItem;
  format?: 'clock' | 'short';
  className?: string;
}> = memo(({ task, format = 'clock', className }) => {
  const active = !!task.focusStart;
  const now = useNow(1000, active);
  const sec = taskSeconds(task, now);
  const label = format === 'short' ? `${Math.max(1, Math.round(sec / 60))}′` : clockStr(sec);

  return (
    <span data-glass-skip="" className={className}>
      {label}
    </span>
  );
});
LiveTaskTimer.displayName = 'LiveTaskTimer';

function mmss(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  return `${pad(Math.floor(sec / 60))}:${pad(sec % 60)}`;
}

export const PomoReadout: React.FC<{
  pomo: PomoState;
  className?: string;
}> = memo(({ pomo, className }) => {
  const now = usePomoNow(pomo.running);
  const countUp = pomoIsCountUp(pomo);
  const text = countUp ? clockStr(pomoElapsed(pomo, now)) : mmss(pomoRemain(pomo, now));

  return (
    <span data-glass-skip="" className={className}>
      {text}
    </span>
  );
});
PomoReadout.displayName = 'PomoReadout';
