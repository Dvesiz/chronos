import { BarChart3, CalendarDays, Flame, SlidersHorizontal } from 'lucide-react';
import React from 'react';
import { GlassStyles } from '@/components/liquid-glass/glass-layer';
import { GlassTabs } from '@/components/liquid-glass/glass-tabs';
import { GlassToaster } from '@/components/liquid-glass/glass-toast';
import { haptic } from '@/core/native';
import { ChronosProvider, useChronos } from '@/core/store';
import { AmbientBackdrop } from './AmbientBackdrop';
import { GlassQualityProvider } from './components/Glass';
import { CelebrateOverlay } from './overlays/CelebrateOverlay';
import { CloudDialogs } from './overlays/CloudDialogs';
import { FeatureDialogs } from './overlays/FeatureDialogs';
import { ImmerseOverlay } from './overlays/ImmerseOverlay';
import { TaskDialogs } from './overlays/TaskDialogs';
import { FocusPage } from './pages/FocusPage';
import { SettingsPage } from './pages/SettingsPage';
import { StatsPage } from './pages/StatsPage';
import { TodayPage } from './pages/TodayPage';

const AppShell: React.FC = () => {
  const {
    state,
    effectiveTheme,
    tabIndex,
    setTabIndex,
    modal,
    immerseOpen,
    pomoExitOpen,
    celebrateOpen,
    taskCompleteTask,
  } = useChronos();

  const showTaskDialogs =
    modal.type === 'taskDetail' ||
    modal.type === 'taskEditor' ||
    modal.type === 'planChooser' ||
    modal.type === 'plan' ||
    modal.type === 'template';
  const showFeatureDialogs =
    modal.type === 'leftover' ||
    modal.type === 'review' ||
    modal.type === 'weekly' ||
    modal.type === 'goal' ||
    modal.type === 'exam' ||
    modal.type === 'statsDetail' ||
    modal.type === 'dayDetail';
  const showCloudDialogs =
    modal.type === 'auth' ||
    modal.type === 'profile' ||
    modal.type === 'feedback' ||
    modal.type === 'backups' ||
    modal.type === 'webWelcome';

  return (
    <div className="relative min-h-dvh w-full overflow-x-hidden text-neutral-900 dark:text-white">
      <AmbientBackdrop motion={state.motion} />

      <main className="safe-top safe-scroll-pad min-h-dvh w-full">
        <div key={tabIndex} className="chronos-page-enter">
          {tabIndex === 0 && <TodayPage />}
          {tabIndex === 1 && <FocusPage />}
          {tabIndex === 2 && <StatsPage />}
          {tabIndex === 3 && <SettingsPage />}
        </div>
      </main>

      {/* Single-layer Sculptural Floating Liquid Glass Dock */}
      <nav
        aria-label="主导航"
        data-glass-skip=""
        className="safe-bottom-dock fixed inset-x-0 z-30 flex justify-center px-4 pointer-events-none"
      >
        <div className="chronos-dock pointer-events-auto rounded-full p-1">
          <GlassTabs<string>
            key={effectiveTheme}
            aria-label="主导航标签"
            value={String(tabIndex)}
            onValueChange={(val) => {
              haptic('light');
              setTabIndex(Number(val));
            }}
            size="md"
            highlightClassName="bg-white shadow-[0_2px_10px_rgba(24,20,18,0.10)] dark:bg-[#2e303b] dark:shadow-[0_2px_12px_rgba(0,0,0,0.45)]"
            options={[
              {
                value: '0',
                label: '今日',
                icon: <CalendarDays className={`size-4 ${tabIndex === 0 ? 'text-[#E8521A] dark:text-[#FF632B]' : ''}`} />,
              },
              {
                value: '1',
                label: '番茄钟',
                icon: (
                  <span className="relative inline-flex">
                    <Flame className={`size-4 ${tabIndex === 1 ? 'text-[#E8521A] dark:text-[#FF632B]' : ''}`} />
                    {state.pomo.running && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-0.5 -right-1 size-1.5 animate-pulse rounded-full bg-[#E8521A] dark:bg-[#FF632B]"
                      />
                    )}
                  </span>
                ),
              },
              {
                value: '2',
                label: '统计',
                icon: <BarChart3 className={`size-4 ${tabIndex === 2 ? 'text-[#E8521A] dark:text-[#FF632B]' : ''}`} />,
              },
              {
                value: '3',
                label: '设置',
                icon: <SlidersHorizontal className={`size-4 ${tabIndex === 3 ? 'text-[#E8521A] dark:text-[#FF632B]' : ''}`} />,
              },
            ]}
          />
        </div>
      </nav>

      {(immerseOpen || pomoExitOpen) && <ImmerseOverlay />}
      {(celebrateOpen || taskCompleteTask) && <CelebrateOverlay />}
      {showTaskDialogs && <TaskDialogs />}
      {showFeatureDialogs && <FeatureDialogs />}
      {showCloudDialogs && <CloudDialogs />}
    </div>
  );
};

export const App: React.FC = () => {
  return (
    <>
      <GlassStyles />
      <GlassToaster side="top" align="end" labels={{ less: '收起', clear: '清空' }} />
      <ChronosProvider>
        <GlassQualityProvider>
          <AppShell />
        </GlassQualityProvider>
      </ChronosProvider>
    </>
  );
};

export default App;
