import { Calendar, ChevronLeft, ChevronRight, FileText, Flame, Sparkles, Target } from 'lucide-react';
import React, { useMemo, useState } from 'react';
import {
  GlassAccordion,
  GlassAccordionContent,
  GlassAccordionItem,
  GlassAccordionTrigger,
} from '@/components/liquid-glass/glass-accordion';
import { Card } from '@/app/components/Glass';
import { TopBar } from '@/app/components/TopBar';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { GlassCounter } from '@/components/liquid-glass/glass-counter';
import { GlassTabs } from '@/components/liquid-glass/glass-tabs';
import {
  aggregateFocusHeatmap,
  calcStreak,
  categoryTotals,
  daySummary,
  isCheckedIn,
  lastDays,
  milestoneList,
  monthDayLabel,
  pomoRecords,
  recSpanAvg,
} from '@/core/stats';
import { useChronos } from '@/core/store';
import { dateKey, hText, pad, subjectColor, todayKey } from '@/core/time';

export const StatsPage: React.FC = () => {
  const { state, effectiveTheme, statsRange, setStatsRange, setModal } = useChronos();
  const [calMonth, setCalMonth] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d;
  });

  const keys = useMemo(() => lastDays(statsRange), [statsRange]);
  const sums = useMemo(
    () => keys.map((k) => daySummary(state.days[k], state.summary?.[k])),
    [keys, state.days, state.summary]
  );

  const totalActual = sums.reduce((a, s) => a + s.actual, 0);
  const totalPlanned = sums.reduce((a, s) => a + s.planned, 0);
  const doneCount = sums.reduce((a, s) => a + s.done, 0);
  const totalCount = sums.reduce((a, s) => a + s.total, 0);
  const rate = totalCount ? Math.round((doneCount / totalCount) * 100) : 0;
  const recordedDays = keys.filter((k) => state.days[k] || state.summary?.[k]).length || 1;
  const avgSec = totalActual / recordedDays;
  const streak = calcStreak(state);

  const maxDailySec = Math.max(1, ...sums.map((s) => s.actual));
  const cats = useMemo(() => categoryTotals(state, keys), [state, keys]);
  const catTotal = cats.reduce((a, x) => a + x.sec, 0) || 1;

  const weekKeys = useMemo(() => lastDays(7), []);
  const weekActualHours =
    weekKeys.reduce((a, k) => a + daySummary(state.days[k], state.summary?.[k]).actual, 0) / 3600;
  const goal = state.goalWeekly || 0;
  const goalPct = goal ? Math.min(100, Math.round((weekActualHours / goal) * 100)) : 0;
  const ms = useMemo(() => milestoneList(state), [state]);
  const reachedMs = ms.filter((m) => m.reached);
  const nextMs = ms.find((m) => !m.reached);

  const heatmapKeys = useMemo(() => lastDays(30), []);
  const heatmapGrid = useMemo(() => {
    const map: Record<string, (typeof state.pomo.sessions)[string]> = {};
    heatmapKeys.forEach((k) => {
      map[k] = state.pomo.sessions[k] || [];
    });
    return aggregateFocusHeatmap(map);
  }, [heatmapKeys, state.pomo.sessions]);
  const heatmapMax = Math.max(1, ...heatmapGrid.flat());

  // Insights
  const prevActual = useMemo(
    () =>
      lastDays(statsRange * 2)
        .slice(0, statsRange)
        .reduce((a, k) => a + daySummary(state.days[k], state.summary?.[k]).actual, 0),
    [state.days, state.summary, statsRange]
  );
  const deltaPct = prevActual > 0 ? Math.round(((totalActual - prevActual) / prevActual) * 100) : null;
  const pomoRecs = useMemo(() => pomoRecords(state, keys), [state, keys]);
  const avgPomo = pomoRecs.length
    ? Math.round(pomoRecs.reduce((a, s) => a + (s.minutes || 0), 0) / pomoRecs.length)
    : 0;

  // Calendar math
  const now = useMemo(() => new Date(), [calMonth]);
  const calYear = calMonth.getFullYear();
  const calMon = calMonth.getMonth();
  const daysInMonth = new Date(calYear, calMon + 1, 0).getDate();
  const startDow = (new Date(calYear, calMon, 1).getDay() + 6) % 7;
  const isCurrentMonth = calYear === now.getFullYear() && calMon === now.getMonth();

  const calDays = useMemo(() => {
    const arr: Array<{ day: number; key: string; actual: number; checked: boolean; future: boolean }> = [];
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(calYear, calMon, d);
      const k = dateKey(dt);
      const s = daySummary(state.days[k], state.summary?.[k]);
      arr.push({
        day: d,
        key: k,
        actual: s.actual,
        checked: isCheckedIn(state, k),
        future: dt.getTime() > now.getTime() && k !== todayKey(),
      });
    }
    return arr;
  }, [calMon, calYear, daysInMonth, now, state]);

  const calMax = Math.max(1, ...calDays.map((d) => d.actual));
  const calChecks = calDays.filter((d) => d.checked).length;
  const calSec = calDays.reduce((a, d) => a + d.actual, 0);

  const dowLabels = ['一', '二', '三', '四', '五', '六', '日'];

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 pt-3 sm:px-6">
      <TopBar
        subtitle="数据统计"
        right={
          <div className="flex flex-wrap items-center gap-2">
            <GlassTabs<string>
              key={`range-${effectiveTheme}`}
              aria-label="统计时间范围"
              value={String(statsRange)}
              onValueChange={(v) => setStatsRange(Number(v) === 30 ? 30 : 7)}
              size="sm"
              options={[
                { value: '7', label: '近 7 天' },
                { value: '30', label: '近 30 天' },
              ]}
            />
            <GlassButton
              size="sm"
              icon={<FileText />}
              iconPosition="start"
              onClick={() => setModal({ type: 'weekly' })}
            >
              本周周报
            </GlassButton>
          </div>
        }
      />

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        {/* Overview Hero */}
        <Card
          className="cursor-pointer rounded-[30px] p-6 transition-transform active:scale-[0.99] lg:col-span-6"
          onClick={() => setModal({ type: 'statsDetail', kind: 'overview' })}
        >
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold tracking-[0.16em] text-[#E8521A] dark:text-[#FF632B]">
                OVERVIEW · LAST {statsRange} DAYS
              </div>
              <h2 className="mt-0.5 text-lg font-bold tracking-tight text-neutral-900 dark:text-white">
                周期投入概览
              </h2>
            </div>
            <span className="inline-flex shrink-0 items-center rounded-full bg-[#E8521A] px-3 py-1 text-xs font-semibold tabular-nums whitespace-nowrap text-white shadow-sm">
              {rate}% 完成
            </span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-2xl border border-black/[0.05] bg-black/[0.03] p-3 dark:border-white/[0.07] dark:bg-white/[0.05]">
              <div className="font-mono text-xl font-extrabold tabular-nums text-neutral-900 dark:text-white">
                {hText(totalActual)}
              </div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">实际投入</div>
            </div>
            <div className="rounded-2xl border border-black/[0.05] bg-black/[0.03] p-3 dark:border-white/[0.07] dark:bg-white/[0.05]">
              <div className="font-mono text-xl font-extrabold tabular-nums text-neutral-900 dark:text-white">
                {hText(avgSec)}
              </div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">日均投入</div>
            </div>
            <div className="rounded-2xl border border-black/[0.05] bg-black/[0.03] p-3 dark:border-white/[0.07] dark:bg-white/[0.05]">
              <div className="font-mono text-xl font-extrabold tabular-nums text-neutral-900 dark:text-white">
                <GlassCounter value={doneCount} follow />
                <span className="text-xs font-normal text-neutral-400">/{totalCount}</span>
              </div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">完成时段</div>
            </div>
            <div className="rounded-2xl border border-black/[0.05] bg-black/[0.03] p-3 dark:border-white/[0.07] dark:bg-white/[0.05]">
              <div className="font-mono text-xl font-extrabold tabular-nums text-[#E8521A] dark:text-[#FF632B]">
                <GlassCounter value={streak} follow />
                <span className="ml-0.5 font-sans text-xs font-medium">天</span>
              </div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">连续坚持</div>
            </div>
          </div>
          <p className="mt-3 text-xs tabular-nums text-neutral-500 dark:text-neutral-400">
            计划总计 {hText(totalPlanned)} · 点击卡片查看详细表格
          </p>
        </Card>

        {/* Weekly Goal & Milestones */}
        <Card className="rounded-[30px] p-6 lg:col-span-6">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[10px] font-bold tracking-[0.16em] text-[#E8521A] dark:text-[#FF632B]">
                WEEKLY GOAL
              </div>
              <h2 className="mt-0.5 text-lg font-bold tracking-tight text-neutral-900 dark:text-white">
                本周目标与里程碑
              </h2>
            </div>
            <GlassButton
              size="sm"
              icon={<Target />}
              iconPosition="start"
              onClick={() => setModal({ type: 'goal' })}
            >
              {goal ? '修改' : '设定目标'}
            </GlassButton>
          </div>

          {goal ? (
            <div className="mt-4">
              <div className="flex items-baseline justify-between">
                <div>
                  <span className="font-mono text-3xl font-extrabold tabular-nums text-neutral-900 dark:text-white">
                    {weekActualHours.toFixed(1)}
                  </span>
                  <span className="ml-1.5 text-xs text-neutral-500 dark:text-neutral-400">
                    / {goal} 小时
                  </span>
                </div>
                <span className="font-mono text-sm font-bold tabular-nums text-[#E8521A] dark:text-[#FF632B]">
                  {goalPct}%
                </span>
              </div>
              <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-black/[0.07] dark:bg-white/[0.1]">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#E8521A] to-[#F59E0B] transition-all duration-700"
                  style={{ width: `${goalPct}%` }}
                />
              </div>
            </div>
          ) : (
            <p className="mt-3 text-xs leading-relaxed text-neutral-500 dark:text-neutral-400">
              设一个本周投入目标（比如 25 小时），周末回看时比「感觉挺努力」具体得多。
            </p>
          )}

          <div className="mt-4 flex flex-wrap gap-1.5">
            {ms.map((m) => (
              <span
                key={m.id}
                className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                  m.reached
                    ? 'bg-[#E8521A]/14 text-[#E8521A] ring-1 ring-[#E8521A]/30 dark:text-[#FF632B]'
                    : 'bg-black/[0.045] text-neutral-500 dark:bg-white/[0.07] dark:text-neutral-400'
                }`}
              >
                {m.reached ? '✓ ' : ''}
                {m.label}
              </span>
            ))}
          </div>
          <p className="mt-3 text-[11px] tabular-nums text-neutral-500 dark:text-neutral-400">
            {reachedMs.length} / {ms.length} 已达成
            {nextMs ? ` · 下一个：${nextMs.label}（${nextMs.progress}%）` : ' · 全部达成'}
          </p>
        </Card>

        {/* Daily Bars (Unified Chronos Vermilion-Amber Palette) */}
        <Card
          className="cursor-pointer rounded-[30px] p-6 transition-transform active:scale-[0.99] lg:col-span-7"
          onClick={() => setModal({ type: 'statsDetail', kind: 'daily' })}
        >
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] font-bold tracking-[0.16em] text-neutral-400 dark:text-neutral-500">
                LAST {statsRange} DAYS
              </div>
              <h2 className="mt-0.5 text-lg font-bold tracking-tight text-neutral-900 dark:text-white">
                每日投入时长
              </h2>
            </div>
            <span className="text-xs text-neutral-500 dark:text-neutral-400">单位：小时</span>
          </div>

          <div className="mt-5 flex h-44 items-end gap-1.5 sm:gap-2">
            {keys.map((k, idx) => {
              const sec = sums[idx].actual;
              const isLast = idx === keys.length - 1;
              const pct = sec ? Math.max(10, Math.round((sec / maxDailySec) * 100)) : 4;
              const showLabel = statsRange === 7 || idx % 5 === 0 || isLast;
              return (
                <div key={k} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                  {statsRange === 7 && sec > 0 && (
                    <span className="font-mono text-[10px] font-semibold tabular-nums text-neutral-600 dark:text-neutral-300">
                      {(sec / 3600).toFixed(1)}
                    </span>
                  )}
                  <div
                    className="w-full rounded-t-lg transition-all duration-500"
                    style={{
                      height: `${pct}%`,
                      background: sec
                        ? isLast
                          ? 'linear-gradient(180deg, #E8521A 0%, #F59E0B 100%)'
                          : 'linear-gradient(180deg, rgba(232,82,26,0.74) 0%, rgba(245,158,11,0.50) 100%)'
                        : 'rgba(128,128,140,0.14)',
                    }}
                  />
                  <span
                    className={`h-4 text-[10px] tabular-nums ${
                      isLast
                        ? 'font-semibold text-[#E8521A] dark:text-[#FF632B]'
                        : 'text-neutral-500 dark:text-neutral-400'
                    }`}
                  >
                    {showLabel ? (isLast ? '今天' : monthDayLabel(k).replace('月', '/').replace('日', '')) : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </Card>

        {/* Category Breakdown */}
        <Card
          className="cursor-pointer rounded-[30px] p-6 transition-transform active:scale-[0.99] lg:col-span-5"
          onClick={() => setModal({ type: 'statsDetail', kind: 'category' })}
        >
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] font-bold tracking-[0.16em] text-neutral-400 dark:text-neutral-500">
                BY CATEGORY
              </div>
              <h2 className="mt-0.5 text-lg font-bold tracking-tight text-neutral-900 dark:text-white">
                分类分布
              </h2>
            </div>
            <span className="font-mono text-xs font-semibold tabular-nums text-neutral-700 dark:text-neutral-200">
              {hText(totalActual)}
            </span>
          </div>

          <div className="mt-4 space-y-3">
            {cats.length === 0 ? (
              <p className="py-10 text-center text-xs text-neutral-500 dark:text-neutral-400">
                当前周期还没有实际专注记录
              </p>
            ) : (
              cats.map((c) => {
                const pct = Math.round((c.sec / catTotal) * 100);
                return (
                  <div key={c.s} className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-2 font-medium text-neutral-800 dark:text-neutral-200">
                        <span
                          className="size-2.5 rounded-full"
                          style={{ backgroundColor: subjectColor(c.s) }}
                        />
                        {c.s}
                      </span>
                      <span className="font-mono tabular-nums text-neutral-600 dark:text-neutral-300">
                        {hText(c.sec)} · {pct}%
                      </span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-black/[0.07] dark:bg-white/[0.09]">
                      <div
                        className="h-full rounded-full transition-all duration-500"
                        style={{ width: `${pct}%`, backgroundColor: subjectColor(c.s) }}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </Card>

        {/* Focus Heatmap 7x24 */}
        <Card
          className="cursor-pointer rounded-[30px] p-6 transition-transform active:scale-[0.99] lg:col-span-7"
          onClick={() => setModal({ type: 'statsDetail', kind: 'rhythm' })}
        >
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] font-bold tracking-[0.16em] text-[#E8521A] dark:text-[#FF632B]">
                FOCUS RHYTHM · LAST 30 DAYS
              </div>
              <h2 className="mt-0.5 text-lg font-bold tracking-tight text-neutral-900 dark:text-white">
                专注时段热力图
              </h2>
            </div>
            <Flame className="size-4 text-[#E8521A] dark:text-[#FF632B]" />
          </div>
          <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
            颜色越深，代表过去 30 天该时段专注越多
          </p>

          <div className="mt-4 overflow-x-auto">
            <div className="min-w-[460px] space-y-1">
              <div className="grid grid-cols-[28px_repeat(24,minmax(0,1fr))] gap-1 font-mono text-[9px] text-neutral-500 dark:text-neutral-400">
                <span />
                {Array.from({ length: 24 }, (_, h) => (
                  <span key={h} className="text-center">
                    {h % 3 === 0 ? pad(h) : ''}
                  </span>
                ))}
              </div>
              {heatmapGrid.map((row, dow) => (
                <div key={dow} className="grid grid-cols-[28px_repeat(24,minmax(0,1fr))] items-center gap-1">
                  <span className="text-[10px] text-neutral-500 dark:text-neutral-400">
                    周{dowLabels[dow]}
                  </span>
                  {row.map((sec, hour) => {
                    const ratio = sec ? Math.max(0.2, sec / heatmapMax) : 0;
                    return (
                      <span
                        key={hour}
                        title={`周${dowLabels[dow]} ${hour}:00 · ${hText(sec)}`}
                        className="aspect-square rounded-[4px]"
                        style={{
                          backgroundColor: ratio
                            ? `rgba(232, 82, 26, ${ratio.toFixed(2)})`
                            : 'rgba(128, 128, 140, 0.12)',
                        }}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        </Card>

        {/* Insights Card */}
        <Card
          className="cursor-pointer rounded-[30px] p-6 transition-transform active:scale-[0.99] lg:col-span-5"
          onClick={() => setModal({ type: 'statsDetail', kind: 'insight' })}
        >
          <div className="flex items-center justify-between">
            <div>
              <div className="text-[10px] font-bold tracking-[0.16em] text-neutral-400 dark:text-neutral-500">
                INSIGHTS
              </div>
              <h2 className="mt-0.5 text-lg font-bold tracking-tight text-neutral-900 dark:text-white">
                复盘洞察
              </h2>
            </div>
            <Sparkles className="size-4 text-[#E8521A] dark:text-[#FF632B]" />
          </div>

          <div className="mt-4 divide-y divide-black/[0.06] rounded-[20px] border border-black/[0.05] bg-black/[0.025] px-4 text-sm dark:divide-white/[0.07] dark:border-white/[0.07] dark:bg-white/[0.04]">
            <div className="flex items-center justify-between py-3">
              <span className="text-neutral-500 dark:text-neutral-400">最活跃时段</span>
              <b className="font-mono text-xs font-bold tabular-nums text-neutral-900 dark:text-white">
                {recSpanAvg(state)}
              </b>
            </div>
            <div className="flex items-center justify-between py-3">
              <span className="text-neutral-500 dark:text-neutral-400">较上一周期</span>
              <b className="font-mono text-xs font-bold tabular-nums text-neutral-900 dark:text-white">
                {deltaPct === null ? '——' : `${deltaPct >= 0 ? '+' : ''}${deltaPct}%`}
              </b>
            </div>
            <div className="flex items-center justify-between py-3">
              <span className="text-neutral-500 dark:text-neutral-400">番茄平均时长</span>
              <b className="font-mono text-xs font-bold tabular-nums text-neutral-900 dark:text-white">
                {avgPomo ? `${avgPomo} 分钟` : '——'}
              </b>
            </div>
            <div className="flex items-center justify-between py-3">
              <span className="text-neutral-500 dark:text-neutral-400">最多投入分类</span>
              <b className="text-xs font-bold text-neutral-900 dark:text-white">
                {cats[0] ? `${cats[0].s} · ${hText(cats[0].sec)}` : '——'}
              </b>
            </div>
          </div>
        </Card>

        {/* Monthly Check-in Calendar in Liquid Glass Accordion */}
        <div className="lg:col-span-12">
          <GlassAccordion variant="tiles" defaultValue={['calendar']}>
            <GlassAccordionItem value="calendar">
              <GlassAccordionTrigger>
                <span className="flex items-center gap-2 text-base font-bold">
                  <Calendar className="size-4 text-[#E8521A] dark:text-[#FF632B]" />
                  按月回顾 · {calYear} 年 {calMon + 1} 月打卡日历（本月打卡 {calChecks} 天 · 投入{' '}
                  {hText(calSec)}）
                </span>
              </GlassAccordionTrigger>
              <GlassAccordionContent>
                <div className="space-y-4 pt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-semibold tabular-nums text-neutral-800 dark:text-neutral-200">
                      {calYear} 年 {calMon + 1} 月
                    </span>
                    <div className="flex items-center gap-2">
                      <GlassButton
                        size="sm"
                        aria-label="上个月"
                        icon={<ChevronLeft />}
                        onClick={() =>
                          setCalMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))
                        }
                      />
                      <GlassButton
                        size="sm"
                        aria-label="下个月"
                        disabled={isCurrentMonth}
                        icon={<ChevronRight />}
                        onClick={() =>
                          setCalMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))
                        }
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-7 gap-1.5 text-center text-xs font-medium text-neutral-500 dark:text-neutral-400">
                    {dowLabels.map((d) => (
                      <span key={d}>{d}</span>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-1.5">
                    {Array.from({ length: startDow }, (_, i) => (
                      <span key={`empty-${i}`} className="h-10" />
                    ))}
                    {calDays.map((item) => {
                      const intensity = item.actual ? Math.max(0.2, item.actual / calMax) : 0;
                      const isToday = item.key === todayKey();
                      return (
                        <button
                          key={item.key}
                          type="button"
                          onClick={() => setModal({ type: 'dayDetail', dateK: item.key })}
                          className={`relative flex h-10 flex-col items-center justify-center rounded-xl font-mono text-xs font-semibold tabular-nums transition ${
                            isToday ? 'ring-2 ring-[#E8521A]' : ''
                          } ${item.future ? 'opacity-35' : 'hover:scale-105'}`}
                          style={{
                            backgroundColor: intensity
                              ? `rgba(232, 82, 26, ${(0.12 + intensity * 0.44).toFixed(2)})`
                              : 'rgba(128, 128, 140, 0.08)',
                          }}
                        >
                          <span className="text-neutral-900 dark:text-white">{item.day}</span>
                          {item.checked && (
                            <span className="absolute bottom-1 size-1.5 rounded-full bg-[#E8521A]" />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </GlassAccordionContent>
            </GlassAccordionItem>
          </GlassAccordion>
        </div>
      </div>
    </div>
  );
};
