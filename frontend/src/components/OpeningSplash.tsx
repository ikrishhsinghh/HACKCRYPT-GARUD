import React, { useEffect, useState } from 'react';

interface OpeningSplashProps {
  onComplete: () => void;
}

const STAGES = [
  'Initializing hospital workspace',
  'Synchronizing authorized operations',
  'Loading predictive readiness',
  'Ready',
];

export const OpeningSplash: React.FC<OpeningSplashProps> = ({ onComplete }) => {
  const [stageIdx, setStageIdx] = useState(0);
  const [progressPct, setProgressPct] = useState(0);
  const [fadingContent, setFadingContent] = useState(false);
  const [curtainExit, setCurtainExit] = useState(false);

  useEffect(() => {
    const start = performance.now();
    const duration = 3950;
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const t = Math.min(1, elapsed / duration);
      // Smooth ease-out curve for crisp natural progression
      const eased = 1 - Math.pow(1 - t, 2.4);
      setProgressPct(Math.round(eased * 100));
      if (t < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);

    const t1 = window.setTimeout(() => setStageIdx(1), 1150);
    const t2 = window.setTimeout(() => setStageIdx(2), 2350);
    const t3 = window.setTimeout(() => setStageIdx(3), 3550);
    const tFade = window.setTimeout(() => setFadingContent(true), 3920);
    const tCurtain = window.setTimeout(() => setCurtainExit(true), 4060);
    const tDone = window.setTimeout(() => onComplete(), 4860);

    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
      window.clearTimeout(tFade);
      window.clearTimeout(tCurtain);
      window.clearTimeout(tDone);
    };
  }, [onComplete]);

  const handleSkip = () => {
    setFadingContent(true);
    setCurtainExit(true);
    window.setTimeout(() => onComplete(), 720);
  };

  return (
    <div
      role="status"
      aria-label="MedSync by GARUD opening animation"
      className={`fixed inset-0 z-[200] flex flex-col items-center justify-between bg-[#091523] text-white px-6 py-8 sm:px-10 sm:py-10 overflow-hidden ${
        curtainExit ? 'ms-splash-curtain-exit pointer-events-none' : ''
      }`}
      style={{
        boxShadow: curtainExit ? '0 24px 60px rgba(4, 10, 18, 0.55)' : undefined,
      }}
    >
      {/* Atmospheric Navy-Teal Radial Light Field */}
      <div
        aria-hidden="true"
        className="ms-splash-atmos pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(ellipse 68% 58% at 50% 44%, rgba(23, 107, 135, 0.30) 0%, rgba(16, 36, 58, 0.18) 42%, rgba(7, 16, 26, 0.96) 80%)',
        }}
      />

      {/* Ultra-subtle architectural grid hairlines */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.045]"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.45) 1px, transparent 1px)',
          backgroundSize: '84px 84px',
          maskImage: 'radial-gradient(circle at 50% 48%, black 12%, transparent 72%)',
          WebkitMaskImage: 'radial-gradient(circle at 50% 48%, black 12%, transparent 72%)',
        }}
      />

      {/* Drawn Precision Clinical ECG Horizon Line */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 160"
        preserveAspectRatio="none"
        className="pointer-events-none absolute left-0 right-0 top-[44%] -translate-y-1/2 w-full h-[140px] sm:h-[160px]"
      >
        <defs>
          <linearGradient id="msEcgGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#176B87" stopOpacity="0" />
            <stop offset="18%" stopColor="#168C83" stopOpacity="0.9" />
            <stop offset="50%" stopColor="#8CD0CC" stopOpacity="1" />
            <stop offset="82%" stopColor="#168C83" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#176B87" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d="M0,84 L380,84 L415,84 L432,68 L448,96 L468,26 L490,136 L512,62 L528,84 L620,84 L820,84 L910,84 L928,68 L944,94 L962,34 L982,128 L1002,66 L1018,84 L1060,84 L1440,84"
          fill="none"
          stroke="url(#msEcgGrad)"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="ms-splash-ecg"
        />
      </svg>

      {/* Main Content Wrapper (gracefully dissolves just before shutter lifts) */}
      <div
        className={`relative z-10 flex h-full w-full max-w-6xl flex-col items-center justify-between transition-all duration-400 ease-out ${
          fadingContent ? 'opacity-0 -translate-y-2' : 'opacity-100 translate-y-0'
        }`}
      >
        {/* Top Masthead Rule */}
        <div
          style={{ ['--ms-delay' as any]: '0.25s' }}
          className="ms-splash-text w-full flex items-center justify-between border-b border-white/[0.12] pb-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/60"
        >
          <span>Blount Memorial Foundation Hospital</span>
          <span className="hidden sm:inline">Authorized Hospital Platform</span>
        </div>

        {/* Center Brand Reveal */}
        <div className="flex flex-col items-center text-center my-auto py-8">
          {/* Dual Concentric Precision Rings + Untouched MedSync White Emblem */}
          <div className="relative flex h-[136px] w-[136px] sm:h-[152px] sm:w-[152px] items-center justify-center">
            <svg
              aria-hidden="true"
              viewBox="0 0 140 140"
              className="ms-splash-orbit absolute inset-0 h-full w-full"
            >
              <circle
                cx="70"
                cy="70"
                r="67"
                fill="none"
                stroke="rgba(140, 208, 204, 0.28)"
                strokeWidth="1"
                strokeDasharray="3 7"
              />
            </svg>
            <svg
              aria-hidden="true"
              viewBox="0 0 140 140"
              className="absolute inset-0 h-full w-full -rotate-90"
            >
              <circle
                cx="70"
                cy="70"
                r="60"
                fill="none"
                stroke="rgba(255,255,255,0.1)"
                strokeWidth="1.25"
              />
              <circle
                cx="70"
                cy="70"
                r="60"
                fill="none"
                stroke="#8CD0CC"
                strokeWidth="2"
                strokeLinecap="round"
                className="ms-splash-ring"
              />
            </svg>
            <img
              src="/assets/medsync-logo-white.png"
              alt="MedSync"
              className="ms-splash-logo h-[74px] w-[74px] sm:h-[84px] sm:w-[84px] object-contain"
            />
          </div>

          {/* Masked Wordmark Slide-Up */}
          <div className="mt-7 overflow-hidden px-2">
            <h1
              style={{ ['--ms-delay' as any]: '0.58s' }}
              className="ms-splash-mask text-[42px] sm:text-[54px] font-bold leading-[1.02] tracking-[-0.035em] text-white"
            >
              MedSync
            </h1>
          </div>

          {/* Tracking-Expansion Byline */}
          <div className="mt-3.5 flex items-center gap-3.5">
            <span
              className="ms-rule-draw h-px w-9 bg-[#8CD0CC]"
              style={{ ['--ms-delay' as any]: '1.0s' }}
            />
            <span
              style={{ ['--ms-delay' as any]: '1.0s' }}
              className="ms-splash-track text-[12px] font-semibold uppercase text-[#9EE0DC]"
            >
              By GARUD
            </span>
            <span
              className="ms-rule-draw h-px w-9 bg-[#8CD0CC]"
              style={{ ['--ms-delay' as any]: '1.0s' }}
            />
          </div>

          {/* Masked Tagline */}
          <div className="mt-5 overflow-hidden px-2">
            <p
              style={{ ['--ms-delay' as any]: '1.42s' }}
              className="ms-splash-mask text-[16px] sm:text-[18.5px] font-semibold tracking-[-0.01em] text-white/95"
            >
              Smarter Resources. Better Hospital Operations.
            </p>
          </div>
          <p
            style={{ ['--ms-delay' as any]: '1.78s' }}
            className="ms-splash-text mt-1.5 text-[13px] font-medium text-white/60"
          >
            Blount Memorial Foundation Hospital
          </p>

          {/* Precision Progress Line + Live Percentage */}
          <div
            style={{ ['--ms-delay' as any]: '0.4s' }}
            className="ms-splash-text mt-11 w-[260px] sm:w-[320px]"
          >
            <div className="flex items-center justify-between text-[11px] font-semibold text-white/65 mb-2">
              <span className="truncate pr-2">{STAGES[stageIdx]}</span>
              <span className="tabular-nums text-[#9EE0DC]">{String(progressPct).padStart(2, '0')}%</span>
            </div>
            <div className="h-[2px] w-full bg-white/15 overflow-hidden rounded-full">
              <div className="ms-splash-progress h-full w-full bg-gradient-to-r from-[#168C83] via-[#8CD0CC] to-white" />
            </div>
          </div>
        </div>

        {/* Bottom Institutional Lockup + Skip */}
        <div
          style={{ ['--ms-delay' as any]: '2.05s' }}
          className="ms-splash-text w-full flex items-center justify-between gap-4 border-t border-white/[0.12] pt-4"
        >
          <div className="flex items-center gap-3.5">
            <img
              src="/assets/blount-logo-white.png"
              alt="Blount Memorial Foundation Hospital"
              className="h-7 w-7 object-contain shrink-0"
            />
            <div className="h-5 w-px bg-white/20" />
            <img
              src="/assets/garud-logo.png"
              alt="GARUD"
              className="h-7 w-7 object-contain shrink-0"
            />
            <span className="hidden sm:inline text-[12px] font-medium text-white/60">
              Developed by GARUD
            </span>
          </div>

          <button
            type="button"
            onClick={handleSkip}
            className="rounded-[4px] border border-white/20 bg-white/[0.04] px-3.5 py-1.5 text-[11.5px] font-semibold text-white/80 hover:border-white/55 hover:bg-white/[0.1] hover:text-white"
          >
            Skip Intro
          </button>
        </div>
      </div>

      {/* Bottom accent seam visible as shutter curtain lifts */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 inset-x-0 h-[2px] bg-gradient-to-r from-[#10243A] via-[#168C83] to-[#10243A]"
      />
    </div>
  );
};
