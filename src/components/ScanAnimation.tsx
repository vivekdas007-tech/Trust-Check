import React, { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, Circle, Loader2 } from 'lucide-react';

export const SCAN_STEPS = [
  'URL analysis',
  'Certificate',
  'Security headers',
  'Domain age',
  'Community reports',
] as const;

interface Blip {
  x: number;
  y: number;
  angle: number;
  r: number;
}

interface ScanAnimationProps {
  url: string;
  currentStep: number;
  progress: number;
  holdingLastStep?: boolean;
}

export const ScanAnimation: React.FC<ScanAnimationProps> = ({
  url,
  currentStep,
  progress,
  holdingLastStep = false,
}) => {
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [sweepAngle, setSweepAngle] = useState(0);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setPrefersReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  // Deterministic yet varied radar blips per target URL
  const blips = useMemo<Blip[]>(() => {
    const seed = Array.from(url).reduce((acc, ch, i) => acc + ch.charCodeAt(0) * (i + 1), 17);
    const angles = [38, 128, 218, 304].map((base, idx) => (base + ((seed * (idx + 3)) % 45)) % 360);
    const radii = [34, 58, 76, 46];
    return angles.map((deg, idx) => {
      const rad = ((deg - 90) * Math.PI) / 180;
      const dist = radii[idx];
      return {
        x: 100 + Math.cos(rad) * dist,
        y: 100 + Math.sin(rad) * dist,
        angle: deg,
        r: idx % 2 === 0 ? 4 : 3.2,
      };
    });
  }, [url]);

  // Keep blip fade synced cleanly to the 1.8s sweep rotation cycle
  useEffect(() => {
    if (prefersReducedMotion) return;
    let rafId = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const elapsed = (now - start) % 1800;
      setSweepAngle((elapsed / 1800) * 360);
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [prefersReducedMotion]);

  const getBlipOpacity = (blipAngle: number) => {
    if (prefersReducedMotion) return 0.7;
    const delta = (sweepAngle - blipAngle + 360) % 360;
    if (delta <= 95) {
      return Math.max(0.15, 1 - delta / 95);
    }
    return 0.12;
  };

  return (
    <div className="mt-6 bg-[var(--blue)] rounded-[12px] p-6 sm:p-8 text-white">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
        {/* Left: Clean geometric SVG Radar */}
        <div className="flex flex-col items-center justify-center text-center">
          <div className="w-[200px] h-[200px] flex items-center justify-center">
            <svg
              viewBox="0 0 200 200"
              className="w-[200px] h-[200px]"
              aria-hidden="true"
            >
              {/* Concentric circles */}
              <circle cx="100" cy="100" r="88" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="1.5" />
              <circle cx="100" cy="100" r="60" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="1.5" />
              <circle cx="100" cy="100" r="32" fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth="1.5" />

              {/* Crosshair lines */}
              <line x1="100" y1="12" x2="100" y2="188" stroke="rgba(255,255,255,0.25)" strokeWidth="1.2" />
              <line x1="12" y1="100" x2="188" y2="100" stroke="rgba(255,255,255,0.25)" strokeWidth="1.2" />

              {/* Blip dots */}
              {blips.map((blip, idx) => (
                <circle
                  key={idx}
                  cx={blip.x}
                  cy={blip.y}
                  r={blip.r}
                  fill="#FF6500"
                  opacity={getBlipOpacity(blip.angle)}
                />
              ))}

              {/* Sweep arm + 2 faint trailing lines */}
              {!prefersReducedMotion ? (
                <g className="radar-sweep-group">
                  <line x1="100" y1="100" x2="72" y2="17" stroke="rgba(255, 101, 0, 0.22)" strokeWidth="1.5" strokeLinecap="round" />
                  <line x1="100" y1="100" x2="86" y2="14" stroke="rgba(255, 101, 0, 0.45)" strokeWidth="2" strokeLinecap="round" />
                  <line x1="100" y1="100" x2="100" y2="12" stroke="#FF6500" strokeWidth="2.5" strokeLinecap="round" />
                </g>
              ) : (
                <line x1="100" y1="100" x2="162" y2="38" stroke="#FF6500" strokeWidth="2.5" strokeLinecap="round" />
              )}

              {/* Center dot */}
              <circle cx="100" cy="100" r="4" fill="#FFFFFF" />
            </svg>
          </div>

          <div className="mt-4 w-full max-w-sm">
            <div className="text-[14px] font-semibold text-white/80 mb-1">
              Inspecting target
            </div>
            <div className="text-[16px] font-mono font-semibold text-white break-all bg-[var(--navy)] rounded-[10px] px-3 py-2">
              {url}
            </div>
          </div>
        </div>

        {/* Right: 5-step checklist + slim progress bar */}
        <div className="space-y-4">
          <div className="bg-[var(--navy)] rounded-[12px] p-4 space-y-3">
            {SCAN_STEPS.map((label, idx) => {
              const isDone = idx < currentStep;
              const isActive = idx === currentStep;

              return (
                <div
                  key={label}
                  className="flex items-center justify-between gap-3 text-[16px]"
                >
                  <div className="flex items-center gap-3">
                    {isDone ? (
                      <CheckCircle2 className="w-5 h-5 text-[var(--safe)] shrink-0" />
                    ) : isActive ? (
                      <Loader2
                        className={`w-5 h-5 text-white shrink-0 ${
                          prefersReducedMotion ? '' : 'animate-spin'
                        }`}
                      />
                    ) : (
                      <Circle className="w-5 h-5 text-[var(--muted)]/50 shrink-0" />
                    )}
                    <span
                      className={
                        isDone || isActive
                          ? 'font-semibold text-[var(--text)]'
                          : 'text-[var(--muted)]'
                      }
                    >
                      {label}
                    </span>
                  </div>

                  <span className="text-[14px] font-mono">
                    {isDone ? (
                      <span className="text-[var(--safe)] font-semibold">Done</span>
                    ) : isActive ? (
                      <span
                        className={`text-white ${
                          holdingLastStep && !prefersReducedMotion ? 'animate-pulse' : ''
                        }`}
                      >
                        Checking...
                      </span>
                    ) : (
                      <span className="text-[var(--muted)]">Pending</span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Slim 4px orange progress bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[14px] font-mono text-white/90">
              <span>Scan progress</span>
              <span>{Math.min(100, Math.round(progress))}%</span>
            </div>
            <div className="h-1 w-full bg-white/20 rounded-full overflow-hidden">
              <div
                className="h-full bg-[var(--orange)] transition-[width] duration-150 ease-out"
                style={{ width: `${Math.min(100, Math.max(4, progress))}%` }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
