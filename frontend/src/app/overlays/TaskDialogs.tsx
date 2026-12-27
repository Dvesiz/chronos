import {
  Check,
  Clock,
  Pause,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Scissors,
  SkipForward,
  Trash2,
} from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { LiveTaskTimer } from '@/app/components/LiveTime';
import { Switch } from '@/components/liquid-glass/controls/Switch';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { GlassButtonGroup, GlassButtonGroupItem, GlassButtonGroupSeparator } from '@/components/liquid-glass/glass-button-group';
import {
  GlassDialog,
  GlassDialogClose,
  GlassDialogContent,
  GlassDialogDescription,
  GlassDialogFooter,
  GlassDialogTitle,
} from '@/components/liquid-glass/glass-dialog';
import { GlassInput } from '@/components/liquid-glass/glass-input';
import { GlassSelect } from '@/components/liquid-glass/glass-select';
import { planTargetKey, taskDur } from '@/core/planner';
import { useChronos } from '@/core/store';
import { hm, STATUS_TEXT, SUBJECTS, todayKey, toMinutes } from '@/core/time';
import type { TaskItem, TemplateItem } from '@/core/types';

const QUICK_DURATIONS = [30, 45, 60, 90, 120];

export const TaskDialogs: React.FC = () => {
  const {
    state,
    effectiveTheme,
    modal,
    setModal,
    closeModal,
    startTask,
    pauseTask,
    completeTask,
    undoTask,
    delayTask,
    shortenTask,
    skipTask,
    splitTask,
    deleteTask,
    saveTaskItem,
    writeTaskToTemplate,
    ensurePlanForDate,
    resetPlanFromTemplate,
    saveTemplateItem,
    deleteTemplateItem,
    restoreDefaultTemplate,
  } = useChronos();

  // Editor form state
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('学习');
  const [startStr, setStartStr] = useState('09:00');
  const [endStr, setEndStr] = useState('10:00');
  const [note, setNote] = useState('');
  const [reminder, setReminder] = useState(true);

  const prevEditorKeyRef = useRef<string>('');
  useEffect(() => {
    if (modal.type !== 'taskEditor') {
      prevEditorKeyRef.current = '';
      return;
    }
    const key = `${modal.mode}:${modal.dateK}:${modal.itemId || 'new'}:${modal.isNewTask ? '1' : '0'}`;
    if (prevEditorKeyRef.current === key) return;
    prevEditorKeyRef.current = key;
    if (modal.mode === 'template') {
      const existing = modal.itemId ? state.template.find((x) => x.id === modal.itemId) : null;
      setTitle(existing?.title || '');
      setSubject(existing?.subject || '学习');
      setStartStr(hm(existing?.start ?? 540));
      setEndStr(hm(existing?.end ?? 600));
      setNote(existing?.note || '');
      setReminder(existing ? existing.reminder !== false : true);
    } else {
      const rec = state.days[modal.dateK];
      const existing = modal.itemId ? rec?.tasks.find((x) => x.id === modal.itemId) : null;
      setTitle(existing?.title || '');
      setSubject(existing?.subject || '学习');
      setStartStr(hm(existing?.start ?? 540));
      setEndStr(hm(existing?.end ?? 600));
      setNote(existing?.note || '');
      setReminder(existing ? existing.reminder !== false : true);
    }
  }, [modal, state.days, state.template]);

  const detailTask =
    modal.type === 'taskDetail'
      ? state.days[modal.dateK]?.tasks.find((x) => x.id === modal.taskId) || null
      : null;

  const subjectOptions = Object.keys(SUBJECTS).map((s) => ({ value: s, label: s }));
  const startMins = toMinutes(startStr, 540);
  const endMins = toMinutes(endStr, startMins + 60);
  const currentDuration = endMins > startMins ? endMins - startMins : 30;

  const returnFromEditor = (savedItemId?: string) => {
    if (modal.type !== 'taskEditor') {
      closeModal();
      return;
    }
    const target = modal.returnTo;
    if (target === 'template' || (!target && modal.mode === 'template')) {
      setModal({ type: 'template' });
    } else if (target === 'taskDetail' && (savedItemId || modal.itemId)) {
      setModal({ type: 'taskDetail', taskId: savedItemId || modal.itemId!, dateK: modal.dateK });
    } else if (target === 'plan') {
      setModal({ type: 'plan', dateK: modal.dateK });
    } else if (target === 'close' || modal.isNewTask) {
      closeModal();
    } else if (modal.dateK === todayKey() && modal.itemId) {
      setModal({ type: 'taskDetail', taskId: savedItemId || modal.itemId, dateK: modal.dateK });
    } else {
      setModal({ type: 'plan', dateK: modal.dateK });
    }
  };

  const applyQuickDuration = (mins: number) => {
    const nextEnd = Math.min(1439, startMins + mins);
    setEndStr(hm(nextEnd));
  };

  const handleSaveEditor = (e: React.FormEvent) => {
    e.preventDefault();
    if (modal.type !== 'taskEditor') return;
    const cleanTitle = title.trim() || '学习时段';
    const s = toMinutes(startStr, 540);
    let end = toMinutes(endStr, s + 60);
    if (end <= s) end = Math.min(1439, s + 30);

    if (modal.mode === 'template') {
      const item: TemplateItem = {
        id: modal.itemId || 't' + Date.now().toString(36),
        title: cleanTitle,
        subject,
        start: s,
        end,
        note: note.trim(),
        reminder,
        advance: state.advance,
        flex: true,
      };
      saveTemplateItem(item);
      returnFromEditor(item.id);
      return;
    }

    const existing = modal.itemId
      ? state.days[modal.dateK]?.tasks.find((x) => x.id === modal.itemId)
      : null;
    const item: TaskItem = existing
      ? {
          ...existing,
          title: cleanTitle,
          subject,
          start: s,
          end,
          note: note.trim(),
          reminder,
          modified: true,
        }
      : {
          id: `${modal.dateK}:m${Date.now().toString(36)}`,
          templateId: null,
          title: cleanTitle,
          subject,
          start: s,
          end,
          note: note.trim(),
          reminder,
          advance: state.advance,
          flex: true,
          status: 'todo',
          actual: 0,
          focusAcc: 0,
          focusStart: null,
          pomoAcc: 0,
          pomoCount: 0,
          modified: true,
          parent: null,
          date: modal.dateK,
        };
    saveTaskItem(modal.dateK, item, !!modal.isNewTask);
    returnFromEditor(item.id);
  };

  return (
    <>
      {/* Task Detail Dialog */}
      <GlassDialog
        open={modal.type === 'taskDetail' && !!detailTask}
        onOpenChange={(open) => !open && closeModal()}
      >
        <GlassDialogContent>
          {detailTask && modal.type === 'taskDetail' && (
            <>
              <div className="flex items-center gap-2">
                <span className="rounded-full bg-[#E8521A]/14 px-2.5 py-0.5 text-[11px] font-semibold text-[#E8521A] dark:text-[#FF632B]">
                  {detailTask.subject || '学习'}
                </span>
                <span className="text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                  {STATUS_TEXT[detailTask.status] || '待开始'}
                </span>
              </div>
              <GlassDialogTitle>{detailTask.title}</GlassDialogTitle>
              <GlassDialogDescription>
                {hm(detailTask.start)} — {hm(detailTask.end)}（{Math.round(taskDur(detailTask))} 分钟）
                {detailTask.note ? ` · ${detailTask.note}` : ''}
              </GlassDialogDescription>

              <div className="flex items-center justify-between rounded-[22px] bg-black/[0.045] px-4 py-3.5 dark:bg-white/[0.07]">
                <div>
                  <span className="block text-[11px] font-medium text-neutral-500 dark:text-neutral-400">
                    已记录专注
                  </span>
                  <LiveTaskTimer
                    task={detailTask}
                    format="clock"
                    className="font-mono text-2xl font-extrabold tabular-nums text-neutral-900 dark:text-white"
                  />
                </div>
                {detailTask.focusStart ? (
                  <GlassButton
                    material="tinted"
                    className="bg-amber-500 text-white"
                    icon={<Pause />}
                    iconPosition="start"
                    onClick={() => pauseTask(detailTask, modal.dateK)}
                  >
                    暂停
                  </GlassButton>
                ) : (
                  <GlassButton
                    material="tinted"
                    className="bg-[#E8521A] text-white"
                    icon={<Play />}
                    iconPosition="start"
                    onClick={() => startTask(detailTask, modal.dateK)}
                  >
                    {detailTask.status === 'done' ? '继续补时' : '开始计时'}
                  </GlassButton>
                )}
              </div>

              {/* Time adjustment strip */}
              <div className="space-y-2.5">
                <GlassButtonGroup size="sm" className="w-full">
                  <GlassButtonGroupItem
                    className="flex-1"
                    onClick={() => delayTask(detailTask, 10, false, modal.dateK)}
                  >
                    <Clock className="size-3.5" />
                    延后 10分
                  </GlassButtonGroupItem>
                  <GlassButtonGroupSeparator />
                  <GlassButtonGroupItem
                    className="flex-1"
                    onClick={() => shortenTask(detailTask, 15, modal.dateK)}
                  >
                    缩短 15分
                  </GlassButtonGroupItem>
                  <GlassButtonGroupSeparator />
                  <GlassButtonGroupItem
                    className="flex-1"
                    onClick={() => splitTask(detailTask, modal.dateK)}
                  >
                    <Scissors className="size-3.5" />
                    拆分
                  </GlassButtonGroupItem>
                </GlassButtonGroup>

                {/* Status & management actions */}
                <div className="grid grid-cols-2 gap-2">
                  {detailTask.status !== 'done' ? (
                    <GlassButton
                      material="tinted"
                      size="sm"
                      icon={<Check />}
                      iconPosition="start"
                      className="w-full bg-emerald-600 text-white"
                      onClick={() => completeTask(detailTask, modal.dateK)}
                    >
                      标记完成
                    </GlassButton>
                  ) : (
                    <GlassButton
                      size="sm"
                      icon={<RotateCcw />}
                      iconPosition="start"
                      className="w-full"
                      onClick={() => undoTask(detailTask, modal.dateK)}
                    >
                      恢复待开始
                    </GlassButton>
                  )}
                  <GlassButton
                    size="sm"
                    icon={<SkipForward />}
                    iconPosition="start"
                    className="w-full"
                    onClick={() => skipTask(detailTask, modal.dateK)}
                  >
                    {detailTask.status === 'skipped' ? '取消跳过' : '跳过'}
                  </GlassButton>
                  <GlassButton
                    size="sm"
                    icon={<Pencil />}
                    iconPosition="start"
                    className="w-full"
                    onClick={() =>
                      setModal({
                        type: 'taskEditor',
                        mode: 'task',
                        dateK: modal.dateK,
                        itemId: detailTask.id,
                        returnTo: 'taskDetail',
                      })
                    }
                  >
                    编辑内容
                  </GlassButton>
                  <GlassButton size="sm" className="w-full" onClick={() => writeTaskToTemplate(detailTask)}>
                    写入模板
                  </GlassButton>
                </div>
              </div>

              <GlassDialogFooter>
                <GlassDialogClose
                  variant="destructive"
                  onClick={() => {
                    deleteTask(detailTask.id, modal.dateK);
                    closeModal();
                  }}
                >
                  删除
                </GlassDialogClose>
                <GlassDialogClose onClick={closeModal}>关闭</GlassDialogClose>
              </GlassDialogFooter>
            </>
          )}
        </GlassDialogContent>
      </GlassDialog>

      {/* Task / Template Editor Dialog */}
      <GlassDialog
        open={modal.type === 'taskEditor'}
        onOpenChange={(open) => !open && closeModal()}
      >
        <GlassDialogContent>
          <GlassDialogTitle>
            {modal.type === 'taskEditor' && modal.mode === 'template'
              ? modal.itemId
                ? '编辑模板时段'
                : '新增模板时段'
              : modal.type === 'taskEditor' && modal.isNewTask
                ? '新增计划时段'
                : '编辑计划时段'}
          </GlassDialogTitle>
          <form onSubmit={handleSaveEditor} className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium opacity-75">名称</label>
              <GlassInput
                className="w-full"
                placeholder="例如：深度工作 / 刷题 / 英语阅读"
                value={title}
                onValueChange={setTitle}
                required
              />
            </div>

            <GlassSelect
              label="分类"
              className="w-full"
              value={subject}
              onValueChange={(v) => setSubject(v || '学习')}
              options={subjectOptions}
            />

            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1 block text-xs font-medium opacity-75">开始时间</label>
                  <input
                    type="time"
                    value={startStr}
                    onChange={(e) => setStartStr(e.target.value)}
                    className="h-10 w-full rounded-2xl border border-black/10 bg-white/60 px-3 font-mono text-sm tabular-nums text-neutral-900 outline-none focus:border-[#E8521A]/60 dark:border-white/15 dark:bg-white/10 dark:text-white"
                  />
                </div>
                <div>
                  <label className="mb-1 flex items-center justify-between text-xs font-medium opacity-75">
                    <span>结束时间</span>
                    <span className="font-mono font-semibold tabular-nums text-[#E8521A] dark:text-[#FF632B]">
                      {`共 ${currentDuration} 分`}
                    </span>
                  </label>
                  <input
                    type="time"
                    value={endStr}
                    onChange={(e) => setEndStr(e.target.value)}
                    className="h-10 w-full rounded-2xl border border-black/10 bg-white/60 px-3 font-mono text-sm tabular-nums text-neutral-900 outline-none focus:border-[#E8521A]/60 dark:border-white/15 dark:bg-white/10 dark:text-white"
                  />
                </div>
              </div>

              {/* 1-tap quick duration chips */}
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_DURATIONS.map((mins) => {
                  const active = currentDuration === mins;
                  return (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => applyQuickDuration(mins)}
                      className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition active:scale-95 ${
                        active
                          ? 'bg-[#E8521A] text-white shadow-sm'
                          : 'bg-black/[0.06] text-neutral-600 hover:bg-black/[0.1] dark:bg-white/[0.08] dark:text-neutral-300 dark:hover:bg-white/[0.14]'
                      }`}
                    >
                      {mins} 分
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium opacity-75">备注</label>
              <GlassInput
                className="w-full"
                placeholder="可选：具体目标或材料"
                value={note}
                onValueChange={setNote}
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <span className="text-sm font-medium">到点提醒</span>
              <Switch
                checked={reminder}
                onChange={setReminder}
                label=""
                theme={effectiveTheme}
                color="#E8521A"
              />
            </div>

            <GlassDialogFooter className="pt-2 pb-1">
              <GlassButton
                size="lg"
                className="flex-1 bg-current/10"
                onClick={() => returnFromEditor()}
              >
                取消
              </GlassButton>
              <GlassButton
                type="submit"
                material="tinted"
                size="lg"
                className="flex-1 bg-[#E8521A] text-white"
              >
                保存
              </GlassButton>
            </GlassDialogFooter>
          </form>
        </GlassDialogContent>
      </GlassDialog>

      {/* Plan Chooser */}
      <GlassDialog open={modal.type === 'planChooser'} onOpenChange={(open) => !open && closeModal()}>
        <GlassDialogContent>
          <GlassDialogTitle>编辑哪一天的计划？</GlassDialogTitle>
          <GlassDialogDescription>
            临时改动选今日或明日；每天固定的作息请改「每日模板」。
          </GlassDialogDescription>
          <div className="space-y-2">
            <GlassButton
              className="w-full justify-between"
              onClick={() => {
                const dk = planTargetKey(0);
                ensurePlanForDate(dk);
                setModal({ type: 'plan', dateK: dk });
              }}
            >
              <span>今天（{planTargetKey(0)}）</span>
              <span className="text-xs opacity-60">临时调整 →</span>
            </GlassButton>
            <GlassButton
              className="w-full justify-between"
              onClick={() => {
                const dk = planTargetKey(1);
                ensurePlanForDate(dk);
                setModal({ type: 'plan', dateK: dk });
              }}
            >
              <span>明天（{planTargetKey(1)}）</span>
              <span className="text-xs opacity-60">提前排好 →</span>
            </GlassButton>
            <GlassButton
              className="w-full justify-between"
              onClick={() => setModal({ type: 'template' })}
            >
              <span>每日固定模板</span>
              <span className="text-xs opacity-60">{state.template.length} 项 →</span>
            </GlassButton>
          </div>
          <GlassDialogFooter>
            <GlassDialogClose onClick={closeModal}>关闭</GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>

      {/* Day Plan Manager */}
      <GlassDialog open={modal.type === 'plan'} onOpenChange={(open) => !open && closeModal()}>
        <GlassDialogContent>
          {modal.type === 'plan' && (
            <>
              <GlassDialogTitle>
                {modal.dateK === todayKey() ? '今日计划' : `计划 · ${modal.dateK}`}
              </GlassDialogTitle>
              <GlassDialogDescription>
                点击时段编辑，或新增 / 按模板重置这一天的安排。
              </GlassDialogDescription>

              <div className="max-h-72 min-h-0 space-y-2 overflow-y-auto pr-1">
                {(state.days[modal.dateK]?.tasks || [])
                  .slice()
                  .sort((a, b) => a.start - b.start)
                  .map((t) => (
                    <div
                      key={t.id}
                      className="flex items-center justify-between gap-2 rounded-2xl bg-black/5 px-3 py-2.5 dark:bg-white/8"
                    >
                      <button
                        type="button"
                        className="min-w-0 flex-1 text-left"
                        onClick={() =>
                          setModal({
                            type: 'taskEditor',
                            mode: 'task',
                            dateK: modal.dateK,
                            itemId: t.id,
                            returnTo: 'plan',
                          })
                        }
                      >
                        <div className="truncate text-sm font-semibold">{t.title}</div>
                        <div className="text-xs opacity-65">
                          {hm(t.start)} — {hm(t.end)} · {t.subject}
                        </div>
                      </button>
                      <GlassButton
                        size="sm"
                        aria-label="删除时段"
                        icon={<Trash2 />}
                        onClick={() => deleteTask(t.id, modal.dateK)}
                      />
                    </div>
                  ))}
              </div>

              <div className="flex flex-wrap gap-2">
                <GlassButton
                  size="sm"
                  icon={<Plus />}
                  iconPosition="start"
                  onClick={() =>
                    setModal({
                      type: 'taskEditor',
                      mode: 'task',
                      dateK: modal.dateK,
                      itemId: null,
                      isNewTask: true,
                      returnTo: 'plan',
                    })
                  }
                >
                  新增时段
                </GlassButton>
                <GlassButton
                  size="sm"
                  icon={<RotateCcw />}
                  iconPosition="start"
                  onClick={() => resetPlanFromTemplate(modal.dateK)}
                >
                  按模板重排
                </GlassButton>
              </div>

              <GlassDialogFooter>
                <GlassDialogClose onClick={closeModal}>完成</GlassDialogClose>
              </GlassDialogFooter>
            </>
          )}
        </GlassDialogContent>
      </GlassDialog>

      {/* Daily Template Manager */}
      <GlassDialog open={modal.type === 'template'} onOpenChange={(open) => !open && closeModal()}>
        <GlassDialogContent>
          <GlassDialogTitle>每日固定模板</GlassDialogTitle>
          <GlassDialogDescription>
            每天初次打开 App 会按这份模板生成当天的计划时间轴。
          </GlassDialogDescription>

          <div className="max-h-72 min-h-0 space-y-2 overflow-y-auto pr-1">
            {state.template
              .slice()
              .sort((a, b) => a.start - b.start)
              .map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-2 rounded-2xl bg-black/5 px-3 py-2.5 dark:bg-white/8"
                >
                  <button
                    type="button"
                    className="min-w-0 flex-1 text-left"
                    onClick={() =>
                      setModal({
                        type: 'taskEditor',
                        mode: 'template',
                        dateK: todayKey(),
                        itemId: t.id,
                        returnTo: 'template',
                      })
                    }
                  >
                    <div className="truncate text-sm font-semibold">{t.title}</div>
                    <div className="text-xs opacity-65">
                      {hm(t.start)} — {hm(t.end)} · {t.subject}
                    </div>
                  </button>
                  <GlassButton
                    size="sm"
                    aria-label="移除模板项"
                    icon={<Trash2 />}
                    onClick={() => deleteTemplateItem(t.id)}
                  />
                </div>
              ))}
          </div>

          <div className="flex flex-wrap gap-2">
            <GlassButton
              size="sm"
              icon={<Plus />}
              iconPosition="start"
              onClick={() =>
                setModal({
                  type: 'taskEditor',
                  mode: 'template',
                  dateK: todayKey(),
                  itemId: null,
                  returnTo: 'template',
                })
              }
            >
              添加模板项
            </GlassButton>
            <GlassButton size="sm" onClick={restoreDefaultTemplate}>
              恢复推荐作息
            </GlassButton>
          </div>

          <GlassDialogFooter>
            <GlassDialogClose onClick={closeModal}>完成</GlassDialogClose>
          </GlassDialogFooter>
        </GlassDialogContent>
      </GlassDialog>
    </>
  );
};
