import {
  ArrowRight,
  BarChart3,
  CalendarDays,
  Cloud,
  Download,
  Flame,
  Moon,
  ShieldCheck,
  Sun,
  UserCheck,
} from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { AmbientBackdrop } from '@/app/AmbientBackdrop';
import {
  GlassAccordion,
  GlassAccordionContent,
  GlassAccordionItem,
  GlassAccordionTrigger,
} from '@/components/liquid-glass/glass-accordion';
import { GlassButton } from '@/components/liquid-glass/glass-button';
import { GlassCard } from '@/components/liquid-glass/glass-card';
import { GlassStyles } from '@/components/liquid-glass/glass-layer';
import { sweepPage } from '@/components/liquid-glass/glass-sweep';
import { GlassTabs } from '@/components/liquid-glass/glass-tabs';

const APK_URL = 'https://github.com/Dvesiz/chronos/releases/download/v2.7.18/Chronos-2.7.18.apk';

type ScreenKey = 'home' | 'focus' | 'stats' | 'dark';

const SCREENS: Record<ScreenKey, { label: string; title: string; desc: string; img: string }> = {
  home: {
    label: '今日计划',
    title: '按模板展开今日时间轴',
    desc: '一眼看清当前时段、剩余时间、每日进度环与昨日遗留任务，行内一键勾选完成或开始计时。',
    img: './img/home.png',
  },
  focus: {
    label: '番茄专注',
    title: '倒计时与正计时自由切换',
    desc: '60 刻度精密计时表盘，绑定当前时段自动累计，全屏深色沉浸与极度沉浸守护稳住心流。',
    img: './img/focus.png',
  },
  stats: {
    label: '数据统计',
    title: '7 / 30 天趋势与热力图',
    desc: '统一的朱砂橙-琥珀视觉语言，按分类统计投入占比、打卡月历、周目标进度与一键生成周报。',
    img: './img/stats.png',
  },
  dark: {
    label: '暗色模式',
    title: '全天光线自适应的折射玻璃',
    desc: '暖白瓷与曜石炭双氛围自由切换，夜晚使用柔和护眼，同时保留真实物理折射边缘。',
    img: './img/dark.png',
  },
};

export const SiteApp: React.FC = () => {
  const [dark, setDark] = useState(false);
  const [activeScreen, setActiveScreen] = useState<ScreenKey>('home');

  useEffect(() => {
    const root = document.documentElement;
    const eff = dark ? 'dark' : 'light';
    root.dataset.theme = eff;
    root.classList.toggle('dark', dark);
    root.style.colorScheme = eff;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0a0b0f' : '#f4f3ef');
  }, [dark]);

  const toggleTheme = (ev: React.MouseEvent) => {
    const apply = () => setDark((prev) => !prev);
    try {
      const started = sweepPage({
        at: { x: ev.clientX, y: ev.clientY },
        from: 'center',
        work: Promise.resolve(),
        change: apply,
      });
      if (!started) apply();
    } catch {
      apply();
    }
  };

  const screen = SCREENS[activeScreen];

  return (
    <>
      <GlassStyles />
      <div className="relative min-h-dvh w-full overflow-x-hidden text-neutral-900 dark:text-white">
        <AmbientBackdrop motion />

        {/* Single-layer Floating Liquid Glass Navbar */}
        <header className="sticky top-4 z-30 mx-auto max-w-6xl px-4 sm:px-6">
          <div className="chronos-dock flex flex-wrap items-center justify-between gap-3 rounded-full px-4 py-2 sm:px-5">
            <a href="#top" className="flex items-center gap-2.5">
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
              <span className="text-[13px] font-bold tracking-[0.08em]">
                时序 <small className="font-medium opacity-55">· CHRONOS</small>
              </span>
            </a>

            <nav aria-label="主导航" className="hidden items-center gap-6 text-[13px] font-medium md:flex">
              <a href="#loop" className="text-neutral-600 transition hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white">
                使用方式
              </a>
              <a href="#features" className="text-neutral-600 transition hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white">
                产品界面
              </a>
              <a href="#privacy" className="text-neutral-600 transition hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white">
                数据与备份
              </a>
              <a href="#faq" className="text-neutral-600 transition hover:text-neutral-900 dark:text-neutral-300 dark:hover:text-white">
                常见问题
              </a>
            </nav>

            <div className="flex items-center gap-2">
              <GlassButton
                size="sm"
                aria-label="切换主题"
                icon={dark ? <Sun /> : <Moon />}
                onClick={toggleTheme}
              />
              <GlassButton asChild size="sm">
                <a href="app/">在线体验</a>
              </GlassButton>
              <GlassButton
                asChild
                material="tinted"
                size="sm"
                className="bg-[#E8521A] text-white shadow-sm shadow-[#E8521A]/25"
              >
                <a href={APK_URL}>下载 APK</a>
              </GlassButton>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-6xl space-y-24 px-4 pt-12 pb-20 sm:px-6 sm:pt-16">
          {/* Hero */}
          <section id="top" className="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
            <div className="space-y-6 lg:col-span-5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="inline-flex items-center rounded-full bg-[#E8521A] px-2.5 py-0.5 font-mono text-[11px] font-bold text-white shadow-sm">
                  v2.7.18
                </span>
                <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400">
                  Liquid Glass · React 19 · 本地优先
                </span>
              </div>

              <h1 className="text-4xl leading-[1.12] font-extrabold tracking-tight text-neutral-900 sm:text-5xl dark:text-white">
                把计划排进一天，
                <br />
                让每段专注清晰可见。
              </h1>

              <p className="max-w-lg text-[15px] leading-relaxed text-neutral-600 dark:text-neutral-300">
                用每日模板排好作息，行内一键勾选或直接开始计时；支持头像上传、自定义渐变徽章与多设备实时云同步。不登录也能完整使用。
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <GlassButton
                  asChild
                  material="tinted"
                  size="lg"
                  icon={<ArrowRight />}
                  iconPosition="end"
                  className="bg-[#E8521A] text-white shadow-lg shadow-[#E8521A]/25"
                >
                  <a href="app/">打开在线体验</a>
                </GlassButton>

                <GlassButton asChild size="lg" icon={<Download />} iconPosition="start">
                  <a href={APK_URL}>下载 Android v2.7.18</a>
                </GlassButton>
              </div>

              <div className="flex flex-wrap gap-2 text-[11px] font-medium text-neutral-600 dark:text-neutral-400">
                <span className="rounded-full border border-black/[0.06] bg-white/55 px-3 py-1 backdrop-blur-md dark:border-white/10 dark:bg-white/[0.06]">
                  无需注册即可使用
                </span>
                <span className="rounded-full border border-black/[0.06] bg-white/55 px-3 py-1 backdrop-blur-md dark:border-white/10 dark:bg-white/[0.06]">
                  Android 8.0+
                </span>
                <span className="rounded-full border border-black/[0.06] bg-white/55 px-3 py-1 backdrop-blur-md dark:border-white/10 dark:bg-white/[0.06]">
                  MIT 开源
                </span>
              </div>
            </div>

            <div className="lg:col-span-7">
              <GlassCard className="overflow-hidden rounded-[34px] p-3">
                <img
                  src="./img/home.png"
                  alt="Chronos 今日页面：当天计划时间轴、正在进行的任务与进度"
                  className="w-full rounded-[24px] border border-black/[0.06] object-cover shadow-xl dark:border-white/10"
                />
              </GlassCard>
            </div>
          </section>

          {/* 3-Step Loop */}
          <section id="loop" className="space-y-6">
            <div>
              <div className="text-[11px] font-bold tracking-[0.18em] text-[#E8521A] dark:text-[#FF632B]">
                PLAN → FOCUS → REVIEW
              </div>
              <h2 className="mt-1.5 text-3xl font-extrabold tracking-tight">从计划到复盘</h2>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <GlassCard className="space-y-3 rounded-[28px] p-6">
                <span className="flex size-10 items-center justify-center rounded-2xl bg-[#E8521A]/12 text-[#E8521A] dark:bg-[#FF632B]/18 dark:text-[#FF632B]">
                  <CalendarDays className="size-5" />
                </span>
                <h3 className="text-lg font-bold tracking-tight">1. 按模板安排今天</h3>
                <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
                  把固定学习或深度工作存进模板，每天自动展开时间轴。支持快捷时长标签、延后、缩短、拆分或一键跳过。
                </p>
              </GlassCard>

              <GlassCard className="space-y-3 rounded-[28px] p-6">
                <span className="flex size-10 items-center justify-center rounded-2xl bg-[#E8521A]/12 text-[#E8521A] dark:bg-[#FF632B]/18 dark:text-[#FF632B]">
                  <Flame className="size-5" />
                </span>
                <h3 className="text-lg font-bold tracking-tight">2. 记录每段专注时间</h3>
                <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
                  60 刻度番茄表盘支持倒计时与正计时自由切换。Android 端提供极度沉浸悬浮窗守护与精确到分钟的提醒。
                </p>
              </GlassCard>

              <GlassCard className="space-y-3 rounded-[28px] p-6">
                <span className="flex size-10 items-center justify-center rounded-2xl bg-[#E8521A]/12 text-[#E8521A] dark:bg-[#FF632B]/18 dark:text-[#FF632B]">
                  <BarChart3 className="size-5" />
                </span>
                <h3 className="text-lg font-bold tracking-tight">3. 查看投入和完成情况</h3>
                <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
                  7/30 天柱状图、时段热力图、打卡月历和一键生成周报，让长期坚持有据可查。
                </p>
              </GlassCard>
            </div>
          </section>

          {/* Interactive Screen Showcase */}
          <section id="features" className="space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <div className="text-[11px] font-bold tracking-[0.18em] text-[#E8521A] dark:text-[#FF632B]">
                  INTERFACE
                </div>
                <h2 className="mt-1.5 text-3xl font-extrabold tracking-tight">产品界面</h2>
              </div>

              <GlassTabs<ScreenKey>
                key={dark ? 'dark' : 'light'}
                aria-label="产品界面截图切换"
                value={activeScreen}
                onValueChange={setActiveScreen}
                highlightClassName="bg-white shadow-sm dark:bg-[#2e303b]"
                options={[
                  { value: 'home', label: '今日计划' },
                  { value: 'focus', label: '番茄专注' },
                  { value: 'stats', label: '数据统计' },
                  { value: 'dark', label: '暗色模式' },
                ]}
              />
            </div>

            <GlassCard className="grid grid-cols-1 items-center gap-8 rounded-[34px] p-6 lg:grid-cols-12 lg:p-8">
              <div className="space-y-4 lg:col-span-4">
                <span className="inline-flex items-center rounded-full bg-[#E8521A]/12 px-3 py-1 text-xs font-semibold text-[#E8521A] dark:bg-[#FF632B]/18 dark:text-[#FF632B]">
                  {screen.label}
                </span>
                <h3 className="text-2xl font-bold tracking-tight">{screen.title}</h3>
                <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
                  {screen.desc}
                </p>
                <div className="pt-1">
                  <GlassButton
                    asChild
                    material="tinted"
                    className="bg-[#E8521A] text-white shadow-md shadow-[#E8521A]/20"
                  >
                    <a href="app/">立即在线试用</a>
                  </GlassButton>
                </div>
              </div>
              <div className="lg:col-span-8">
                <img
                  src={screen.img}
                  alt={screen.title}
                  className="w-full rounded-[22px] border border-black/[0.07] shadow-2xl dark:border-white/10"
                />
              </div>
            </GlassCard>
          </section>

          {/* Privacy, Sync & Account */}
          <section id="privacy" className="space-y-6">
            <div>
              <div className="text-[11px] font-bold tracking-[0.18em] text-[#E8521A] dark:text-[#FF632B]">
                LOCAL FIRST &amp; SYNC
              </div>
              <h2 className="mt-1.5 text-3xl font-extrabold tracking-tight">数据默认保存在本机</h2>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
              <GlassCard className="space-y-2.5 rounded-[26px] p-6">
                <ShieldCheck className="size-5 text-[#E8521A] dark:text-[#FF632B]" />
                <h3 className="text-base font-bold">IndexedDB 主存储</h3>
                <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
                  业务状态存于浏览器 IndexedDB（`chronos-state-v1`）并保留 localStorage 与 Android 原生备份。
                </p>
              </GlassCard>
              <GlassCard className="space-y-2.5 rounded-[26px] p-6">
                <Cloud className="size-5 text-[#E8521A] dark:text-[#FF632B]" />
                <h3 className="text-base font-bold">多设备云同步协议 v2</h3>
                <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
                  邮箱验证码登录后跨端实时同步，支持 revision 门禁、幂等账本与删除墓碑，同时支持自托管 Node + SQLite。
                </p>
              </GlassCard>
              <GlassCard className="space-y-2.5 rounded-[26px] p-6">
                <UserCheck className="size-5 text-[#E8521A] dark:text-[#FF632B]" />
                <h3 className="text-base font-bold">个人头像与快照备份</h3>
                <p className="text-sm leading-relaxed text-neutral-600 dark:text-neutral-300">
                  支持本地裁剪压缩上传头像或选用 8 款渐变徽章；导入导出 JSON 覆盖前自动留存 5 份恢复快照。
                </p>
              </GlassCard>
            </div>
          </section>

          {/* FAQ */}
          <section id="faq" className="space-y-5">
            <h2 className="text-3xl font-extrabold tracking-tight">常见问题</h2>
            <GlassAccordion variant="tiles" defaultValue={['q1']}>
              <GlassAccordionItem value="q1">
                <GlassAccordionTrigger>需要安装才能体验吗？</GlassAccordionTrigger>
                <GlassAccordionContent>
                  打开 <a href="app/" className="font-semibold text-[#E8521A] underline dark:text-[#FF632B]">在线体验版</a> 即可使用完整的计划、番茄钟和统计功能。桌面小组件、精确闹钟提醒与极度沉浸需要 Android APK。
                </GlassAccordionContent>
              </GlassAccordionItem>
              <GlassAccordionItem value="q2">
                <GlassAccordionTrigger>与原版 Chronos 数据互通吗？</GlassAccordionTrigger>
                <GlassAccordionContent>
                  100% 互通。新版完全沿用 Schema v3、相同的 IndexedDB 库名、JSON 备份格式以及云同步协议 v2。
                </GlassAccordionContent>
              </GlassAccordionItem>
              <GlassAccordionItem value="q3">
                <GlassAccordionTrigger>换手机或清理浏览器前如何保留数据？</GlassAccordionTrigger>
                <GlassAccordionContent>
                  在设置页选择「导出 JSON」即可保存全部数据，或登录同一邮箱开启多设备云同步。
                </GlassAccordionContent>
              </GlassAccordionItem>
            </GlassAccordion>
          </section>

          {/* Bottom CTA */}
          <GlassCard className="flex flex-wrap items-center justify-between gap-6 rounded-[34px] p-8 sm:p-10">
            <div>
              <h2 className="text-2xl font-extrabold tracking-tight">下载时序 Chronos</h2>
              <p className="mt-1.5 text-sm text-neutral-600 dark:text-neutral-300">
                Android 8.0+ · 版本 2.7.18 · MIT 开源 · Liquid Glass Edition
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <GlassButton
                asChild
                material="tinted"
                size="lg"
                className="bg-[#E8521A] text-white shadow-lg shadow-[#E8521A]/25"
              >
                <a href={APK_URL}>下载 Android</a>
              </GlassButton>
              <GlassButton asChild size="lg">
                <a href="app/">打开在线体验</a>
              </GlassButton>
            </div>
          </GlassCard>
        </main>

        <footer className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 border-t border-black/[0.08] px-4 py-8 text-xs text-neutral-600 sm:px-6 dark:border-white/[0.08] dark:text-neutral-400">
          <div className="flex items-center gap-2">
            <img src="./logo.svg" width={22} height={22} alt="" />
            <b className="tracking-wider">时序 · CHRONOS</b>
          </div>
          <div className="flex items-center gap-5">
            <a href="app/" className="transition hover:text-neutral-900 dark:hover:text-white">
              在线体验
            </a>
            <a
              href="https://github.com/Dvesiz/chronos/releases"
              className="transition hover:text-neutral-900 dark:hover:text-white"
            >
              所有版本
            </a>
            <a
              href="https://github.com/Dvesiz/chronos"
              className="transition hover:text-neutral-900 dark:hover:text-white"
            >
              GitHub
            </a>
          </div>
          <span>© {new Date().getFullYear()} Dvesiz · MIT License</span>
        </footer>
      </div>
    </>
  );
};

export default SiteApp;
