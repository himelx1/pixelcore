import React, { useEffect } from 'react';
import { PixelCoreEmblem } from './Icons';

interface SplashViewProps {
  onContinue: () => void;
}

export const SplashView: React.FC<SplashViewProps> = ({ onContinue }) => {
  useEffect(() => {
    const timer = window.setTimeout(onContinue, 950);
    return () => window.clearTimeout(timer);
  }, [onContinue]);

  return (
    <div
      onClick={onContinue}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') onContinue();
      }}
      className="h-full w-full bg-[#0d0e11] flex flex-col items-center justify-between py-14 px-6 cursor-pointer select-none"
    >
      <div />
      <div className="flex flex-col items-center gap-4">
        <PixelCoreEmblem className="w-16 h-16" />
        <h1 className="text-2xl font-bold tracking-tight text-[#f2f4f7]">PixelCore</h1>
      </div>
      <div className="text-xs font-medium tracking-[0.22em] uppercase text-[#6f7785]">
        Eight
      </div>
    </div>
  );
};
