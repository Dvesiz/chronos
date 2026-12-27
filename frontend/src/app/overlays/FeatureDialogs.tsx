import { Share2 } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { Checkbox } from '@/components/liquid-glass/controls/Checkbox';
import { RangeSlider } from '@/components/liquid-glass/controls/RangeSlider';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { GlassCounter } from '@/components/liquid-glass/glass-counter';
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog';
import { GlassInput } from '@/components/liquid-glass/glass-input';
import { shareText } from '@/core/native';
import { dayLabel, leftoversFromState, taskDur, taskSeconds } from '@/core/planner';
import {
  calcStreak,
  categoryTotals,
  daySummary,
  isCheckedIn,
  lastDays,
  monthDayLabel,
  pomoRecords,
  recSpanAvg,
  weekDayLabel,
  weeklyText,
} from '@/core/stats';
import { useChronos } from '@/core/store';
import { DOW_CN, hText, pad, parseKey, todayKey } from '@/core/time';

export const FeatureDialogs: React.FC = () => {
  const {
    state,
    effectiveTheme,
    statsRange,
    modal,
    closeModal,
    carryLeftovers,
    dropAllLeftovers,
    saveReview,
    saveGoalWeekly,
    saveExamGoal,
    clearExamGoal,
    showToast,
  } = useChronos();

  const k = todayKey();
  const leftovers = leftoversFromState(state, k);
  const [selectedLeftovers, setSelectedLeftovers] = useState<Record<string, boolean>>({});
  const [reviewText, setReviewText] = useState('');
  const [goalHours, setGoalHours] = useState(20);
  const [examLabel, setExamLabel] = useState('考研');
  const [examDate, setExamDate] = useState('2026-12-26');

  useEffect(() => {
    if (modal.type === 'leftover') {
      const init: Record<string, boolean> = {};
      leftoversFromState(state, k).forEach(({ task }) => {
        init[task.id] = true;
      });
      setSelectedLeftovers(init);
    } else if (modal.type === 'review') {
      const cur = state.reviews[k] as unknown as string | { text?: string } | undefined;
      setReviewText(typeof cur === 'string' ? cur : cur?.text || '');
    } else if (modal.type === 'goal') {
      setGoalHours(state.goalWeekly || 20);
    } else if (modal.type === 'exam') {
      setExamLabel(state.exam?.label || '考研');
      setExamDate(state.exam?.date || '2026-12-26');
    }
  }, [k, modal, state]);

  const weeklyReport = modal.type === 'weekly' ? weeklyText(state) : '';

  const renderStatsDetailBody = (kind: string) => {
    const keys = lastDays(statsRange);
    const sums = keys.map((day) => daySummary(state.days[day], state.summary?.[day]));
    const totalActual = sums.reduce((a, s) => a + s.actual, 0);
    const totalPlanned = sums.reduce((a, s) => a + s.planned, 0);
    const doneCount = sums.reduce((a, s) => a + s.done, 0);
    const totalCount = sums.reduce((a, s) => a + s.total, 0);
    const rate = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;

    if (kind === 'overview') {
      return (
        <div className="space-y-2 text-sm">
          <div className="flex justify-between rounded-xl bg-black/5 px-3 py-2 dark:bg-white/8">
            <span>实际投入</span>
            <b>{hText(totalActual)}</b>
          </div>
          <div className="flex justify-between rounded-xl bg-black/5 px-3 py-2 dark:bg-white/8">
            <span>计划投入</span>
            <b>{hText(totalPlanned)}</b>
          </div>
          <div className="flex justify-between rounded-xl bg-black/5 px-3 py-2 dark:bg-white/8">
            <span>完成时段</span>
            <b>
              {doneCount}/{totalCount}（{rate}%）
            </b>
          </div>
          <div className="flex justify-between rounded-xl bg-black/5 px-3 py-2 dark:bg-white/8">
            <span>连续坚持</span>
            <b>{calcStreak(state)} 天</b>
          </div>
        </div>
      );
    }

    if (kind === 'daily') {
      return (
        <div className="space-y-1.5 text-xs">
          {keys
            .slice()
            .reverse()
            .map((day, idx) => {
              const s = sums[keys.length - 1 - idx];
              if (statsRange === 30 && s.actual <= 0) return null;
              return (
                <div
                  key={day}
                  className="flex items-center justify-between rounded-xl bg-black/5 px-3 py-2 dark:bg-white/8"
                >
                  <span>
                    {day === k ? `今天 · ${monthDayLabel(day)}` : `${monthDayLabel(day)} · ${weekDayLabel(day)}`}
                  </span>
                  <span className="font-mono">
                    {hText(s.actual)} · {s.done}/{s.total}
                  </span>
                </div>
              );
            })}
        </div>
      );
    }

    if (kind === 'category') {
      const cats = categoryTotals(state, keys);
      const tot = cats.reduce((a, c) => a + c.sec, 0) || 1;
      return cats.length ? (
        <div className="space-y-1.5 text-xs">
          {cats.map((c) => (
            <div
              key={c.s}
              className="flex items-center justify-between rounded-xl bg-black/5 px-3 py-2 dark:bg-white/8"
            >
              <span>{c.s}</span>
              <span className="font-mono">
                {Math.round((c.sec / tot) * 100)}% · {hText(c.sec)}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="py-4 text-center text-xs opacity-65">这个区间还没有投入记录</p>
      );
    }

    if (kind === 'pomo' || kind === 'pomoWeek' || kind === 'pomoSummary' || kind === 'pomoLog') {
      const pk = kind === 'pomoLog' ? [k] : lastDays(7);
      const recs = pomoRecords(state, pk);
      return recs.length ? (
        <div className="space-y-1.5 text-xs">
          {recs.slice(0, 15).map((s) => {
            const d = new Date(s.start);
            return (
              <div
                key={s.sessionId}
                className="flex items-center justify-between rounded-xl bg-black/5 px-3 py-2 dark:bg-white/8"
              >
                <span className="truncate">{s.title || '自由专注'}</span>
                <span className="shrink-0 font-mono">
                  {monthDayLabel(s.date)} {pad(d.getHours())}:{pad(d.getMinutes())} · {s.minutes || 0}′
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="py-4 text-center text-xs opacity-65">还没有番茄记录</p>
      );
    }

    return (
      <div className="space-y-2 text-sm">
        <div className="flex justify-between rounded-xl bg-black/5 px-3 py-2 dark:bg-white/8">
          <span>活跃时段偏好</span>
          <b>{recSpanAvg(state)}</b>
        </div>
        <div className="flex justify-between rounded-xl bg-black/5 px-3 py-2 dark:bg-white/8">
          <span>近 {statsRange} 天总计</span>
          <b>{hText(totalActual)}</b>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Leftovers Dialog */}
      <GlassDialog open={modal.type === 'leftover'} onOpenChange={(open) => !open && closeModal()}>
        <GlassDialogContent>
          <GlassDialogTitle>近 3 天还没做完的任务</GlassDialogTitle>
          <GlassDialogDescription>
            排进今天会自动接在今天空档里，不会覆盖已有安排。
          </GlassDialogDescription>

          <div className="max-h-64 min-h-0 space-y-2 overflow-y-auto pr-1">
            {leftovers.map(({ date, task }) => (
              <div
                key={task.id}
                className="flex items-center justify-between gap-2 rounded-2xl bg-black/5 px-3 py-2 dark:bg-white/8"
              >
                <Checkbox
                  checked={!!selectedLeftovers[task.id]}
                  onChange={(checked) =>
                    setSelectedLeftovers((prev) => ({ ...prev, [task.id]: checked }))
                  }
                  label={`${task.title}（${dayLabel(date, k)} · ${Math.round(taskDur(task))} 分钟）`}
                  theme={effectiveTheme}
                  color="#FF5A1F"
                  size="sm"
                />
              </div>
            ))}
          </div>

          <GlassDialogFooter>
            <GlassDialogClose
              variant="destructive"
              onClick={() => {
                dropAllLeftovers(leftovers);
                closeModal();
              }}
            >
              都不补了
            </GlassDialogClose>
            <GlassDialogClose
              variant="solid"
              onClick={() => {
                const picked = leftovers.filter(({ task }) => selectedLeftovers[task.id]);
                if (picked.length) carryLeftovers(picked);
                closeModal();
              }}
            >
              排进今天
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Review Dialog */}
      <GlassDialog open={modal.type === 'review'} onOpenChange={(open) => !open && closeModal()}>
        <GlassDialogContent>
          <GlassDialogTitle>今天的一句话复盘</GlassDialogTitle>
          <GlassDialogDescription>写给明天的自己 · 最多 140 字</GlassDialogDescription>
          <div className="space-y-1.5">
            <textarea
              rows={4}
              maxLength={140}
              value={reviewText}
              onChange={(e) => setReviewText(e.target.value)}
              onKeyDown={(e) => {
                if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                  e.preventDefault();
                  const txt = reviewText.trim();
                  if (!txt) {
                    showToast('写一句再保存');
                    return;
                  }
                  saveReview(k, txt);
                  closeModal();
                }
              }}
              placeholder="例如：上午专注效率最高，晚上把难题拆小后推进很快。"
              className="w-full resize-none rounded-2xl border border-black/10 bg-white/60 p-3 text-sm text-neutral-900 outline-none focus:border-[#E8521A]/60 dark:border-white/15 dark:bg-white/10 dark:text-white"
            />
            <div className="text-right font-mono text-[11px] opacity-55">{reviewText.length} / 140</div>
          </div>
          <GlassDialogFooter>
            <GlassDialogClose onClick={closeModal}>取消</GlassDialogClose>
            <GlassButton
              material="tinted"
              size="lg"
              className="flex-1 bg-[#E8521A] text-white"
              onClick={() => {
                const txt = reviewText.trim();
                if (!txt) {
                  showToast('写一句再保存');
                  return;
                }
                saveReview(k, txt);
                closeModal();
              }}
            >
              保存复盘
            </GlassButton>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Weekly Report */}
      <GlassDialog open={modal.type === 'weekly'} onOpenChange={(open) => !open && closeModal()}>
        <GlassDialogContent>
          <GlassDialogTitle>这一周 · 周报</GlassDialogTitle>
          <GlassDialogDescription>最近 7 天本地生成，可直接分享</GlassDialogDescription>
          <pre className="max-h-72 min-h-0 overflow-y-auto whitespace-pre-wrap rounded-2xl bg-black/5 p-3.5 font-sans text-xs leading-relaxed dark:bg-white/8">
            {weeklyReport}
          </pre>
          <GlassDialogFooter>
            <GlassDialogClose onClick={closeModal}>关闭</GlassDialogClose>
            <GlassButton
              material="tinted"
              size="md"
              icon={<Share2 />}
              iconPosition="start"
              className="bg-[#FF5A1F] text-white"
              onClick={() => {
                const res = shareText(weeklyReport, '时序 · 本周周报');
                if (res === 'clipboard') showToast('周报已复制到剪贴板');
              }}
            >
              分享这周
            </GlassButton>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Weekly Goal Dialog */}
      <GlassDialog open={modal.type === 'goal'} onOpenChange={(open) => !open && closeModal()}>
        <GlassDialogContent>
          <GlassDialogTitle>设定每周投入目标</GlassDialogTitle>
          <GlassDialogDescription>拖动滑块调整每周希望达到的总专注小时数</GlassDialogDescription>

          <div className="my-2 space-y-3">
            <div className="flex items-baseline justify-center gap-1 text-3xl font-extrabold text-[#FF5A1F]">
              <GlassCounter value={goalHours} follow />
              <span className="text-sm font-medium opacity-75">小时 / 周</span>
            </div>
            <RangeSlider
              value={goalHours}
              onChange={setGoalHours}
              min={0}
              max={70}
              step={1}
              label="每周目标小时"
              theme={effectiveTheme}
              color="#FF5A1F"
              showValue={false}
            />
          </div>

          <GlassDialogFooter>
            <GlassDialogClose onClick={closeModal}>取消</GlassDialogClose>
            <GlassDialogClose
              variant="solid"
              onClick={() => {
                saveGoalWeekly(goalHours);
                closeModal();
              }}
            >
              保存目标
            </GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Exam Countdown Dialog */}
      <GlassDialog open={modal.type === 'exam'} onOpenChange={(open) => !open && closeModal()}>
        <GlassDialogContent>
          <GlassDialogTitle>目标日倒计时</GlassDialogTitle>
          <GlassDialogDescription>在今日首页和桌面小组件展示距离目标日的天数</GlassDialogDescription>

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium opacity-75">目标名称</label>
              <GlassInput
                className="w-full"
                value={examLabel}
                onValueChange={setExamLabel}
                placeholder="例如：考研 / 答辩 / 期末考"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium opacity-75">目标日期</label>
              <input
                type="date"
                value={examDate}
                onChange={(e) => setExamDate(e.target.value)}
                className="h-10 w-full rounded-2xl border border-black/10 bg-white/60 px-3 text-sm text-neutral-900 outline-none dark:border-white/15 dark:bg-white/10 dark:text-white"
              />
            </div>
          </div>

          <GlassDialogFooter>
            {state.exam && (
              <GlassDialogClose
                variant="destructive"
                onClick={() => {
                  clearExamGoal();
                  closeModal();
                }}
              >
                清除倒计时
              </GlassDialogClose>
            )}
            <GlassDialogClose onClick={closeModal}>取消</GlassDialogClose>
            <GlassButton
              material="tinted"
              size="lg"
              className="flex-1 bg-[#E8521A] text-white"
              onClick={() => {
                if (!examDate) {
                  showToast('请选择目标日期');
                  return;
                }
                saveExamGoal(examLabel.trim() || '目标日', examDate);
                closeModal();
              }}
            >
              保存
            </GlassButton>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Stats Drill-down Detail */}
      <GlassDialog open={modal.type === 'statsDetail'} onOpenChange={(open) => !open && closeModal()}>
        <GlassDialogContent>
          <GlassDialogTitle>数据明细</GlassDialogTitle>
          <GlassDialogDescription>近 {statsRange} 天实际记录</GlassDialogDescription>
          <div className="max-h-72 min-h-0 overflow-y-auto pr-1">
            {modal.type === 'statsDetail' && renderStatsDetailBody(modal.kind)}
          </div>
          <GlassDialogFooter>
            <GlassDialogClose onClick={closeModal}>关闭</GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Calendar Day Detail */}
      <GlassDialog open={modal.type === 'dayDetail'} onOpenChange={(open) => !open && closeModal()}>
        <GlassDialogContent>
          {modal.type === 'dayDetail' &&
            (() => {
              const rec = state.days[modal.dateK];
              const s = daySummary(rec, state.summary?.[modal.dateK]);
              const d = parseKey(modal.dateK);
              const checked = isCheckedIn(state, modal.dateK);
              const rv = state.reviews[modal.dateK] as unknown as string | { text?: string } | undefined;
              const rvText = typeof rv === 'string' ? rv : rv?.text || '';
              return (
                <>
                  <GlassDialogTitle>
                    {d.getMonth() + 1} 月 {d.getDate()} 日 · {DOW_CN[d.getDay()]}
                  </GlassDialogTitle>
                  <GlassDialogDescription>
                    {checked ? '已打卡 · ' : ''}实际 {hText(s.actual)} · 完成 {s.done}/{s.total}
                  </GlassDialogDescription>
                  {rvText && (
                    <div className="rounded-2xl bg-black/5 px-3.5 py-2.5 text-xs italic dark:bg-white/8">
                      “{rvText}”
                    </div>
                  )}
                  <div className="max-h-56 min-h-0 space-y-1.5 overflow-y-auto pr-1 text-xs">
                    {(rec?.tasks || []).map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between rounded-xl bg-black/5 px-3 py-2 dark:bg-white/8"
                      >
                        <span className="truncate font-medium">{t.title}</span>
                        <span className="font-mono opacity-70">{hText(taskSeconds(t))}</span>
                      </div>
                    ))}
                  </div>
                  <GlassDialogFooter>
                    <GlassDialogClose onClick={closeModal}>关闭</GlassDialogClose>
                  </GlassDialogFooter>
                </>
              );
            })()}
        </GlassDialogContent>
      </GlassDialog>
    </>
  );
};
