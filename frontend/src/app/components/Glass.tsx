import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import { GlassCard, type GlassCardProps } from '@/components/liquid-glass/glass-card';

export type GlassQuality = 'auto' | 'high' | 'lite';
export type EffectiveGlassQuality = 'high' | 'lite';

const GLASS_QUALITY_KEY = 'chronos.ui.glass-quality.v1';

function readStoredQuality(): GlassQuality {
  try {
    const v = localStorage.getItem(GLASS_QUALITY_KEY);
    if (v === 'auto' || v === 'high' || v === 'lite') return v;
  } catch {
    // ignore
  }
  return 'auto';
}

export function resolveGlassQuality(quality: GlassQuality): EffectiveGlassQuality {
  if (quality === 'high' || quality === 'lite') return quality;
  if (typeof window !== 'undefined') {
    if (window.Native) return 'lite';
    if (window.matchMedia?.('(pointer: coarse)').matches) return 'lite';
  }
  return 'high';
}

interface GlassQualityContextValue {
  quality: GlassQuality;
  effective: EffectiveGlassQuality;
  setQuality: (next: GlassQuality) => void;
}

const GlassQualityContext = createContext<GlassQualityContextValue>({
  quality: 'auto',
  effective: 'high',
  setQuality: () => {},
});

export const GlassQualityProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [quality, setQualityState] = useState<GlassQuality>(() => readStoredQuality());
  const effective = useMemo(() => resolveGlassQuality(quality), [quality]);

  const setQuality = useCallback((next: GlassQuality) => {
    setQualityState(next);
    try {
      localStorage.setItem(GLASS_QUALITY_KEY, next);
    } catch {
      // ignore
    }
  }, []);

  const value = useMemo(() => ({ quality, effective, setQuality }), [quality, effective, setQuality]);
  return <GlassQualityContext.Provider value={value}>{children}</GlassQualityContext.Provider>;
};

export function useGlassQuality(): GlassQualityContextValue {
  return useContext(GlassQualityContext);
}

export const Card: React.FC<GlassCardProps> = ({
  live: _ignoreLive,
  material,
  tint,
  blur,
  optics,
  className = '',
  children,
  ...rest
}) => {
  const { effective } = useGlassQuality();

  if (effective === 'high') {
    return (
      <GlassCard
        material={material}
        tint={tint}
        blur={blur}
        optics={optics}
        className={className}
        {...rest}
      >
        {children}
      </GlassCard>
    );
  }

  const corners = /(^|\s)!?rounded-/.test(className) ? '' : 'rounded-[28px]';
  return (
    <div
      className={`glass-surface-lite relative ${corners} ${className}`}
      {...rest}
    >
      {children}
    </div>
  );
};
