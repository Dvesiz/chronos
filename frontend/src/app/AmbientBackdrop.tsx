import React from 'react';

interface AmbientBackdropProps {
  motion?: boolean;
}

export const AmbientBackdrop: React.FC<AmbientBackdropProps> = () => {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-[#f4f3ef] transition-colors duration-500 dark:bg-[#0a0b0f]"
    >
      {/* Subtle architectural hairline grid for Liquid Glass edge refraction */}
      <div className="chronos-grid-bg absolute inset-0 opacity-45 dark:opacity-55" />

      {/* Warm porcelain-vermilion zenith glow */}
      <div className="absolute -top-44 -left-32 h-[560px] w-[600px] rounded-full bg-[radial-gradient(circle,rgba(232,82,26,0.16)_0%,rgba(245,158,11,0.09)_42%,transparent_72%)] dark:bg-[radial-gradient(circle,rgba(232,82,26,0.20)_0%,rgba(180,83,9,0.08)_46%,transparent_72%)]" />

      {/* Sculptural champagne / titanium horizon light field */}
      <div className="absolute top-[18%] -right-40 h-[580px] w-[600px] rounded-full bg-[radial-gradient(circle,rgba(214,199,180,0.34)_0%,rgba(235,227,214,0.16)_48%,transparent_74%)] dark:bg-[radial-gradient(circle,rgba(71,85,105,0.22)_0%,rgba(30,41,59,0.10)_50%,transparent_74%)]" />

      {/* Soft grounded amber-slate base glow */}
      <div className="absolute -bottom-48 left-[14%] h-[520px] w-[680px] rounded-full bg-[radial-gradient(circle,rgba(245,158,11,0.11)_0%,rgba(217,210,200,0.16)_48%,transparent_75%)] dark:bg-[radial-gradient(circle,rgba(120,53,15,0.14)_0%,rgba(39,39,42,0.14)_52%,transparent_76%)]" />

      {/* Delicate tactile grain overlay */}
      <div className="chronos-grain absolute inset-0 opacity-35 dark:opacity-25" />
    </div>
  );
};
