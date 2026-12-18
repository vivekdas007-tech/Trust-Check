import React, { useEffect, useRef } from 'react';

export const InteractiveBackground: React.FC = () => {
  const spotlightRef = useRef<HTMLDivElement>(null);
  const isVisibleRef = useRef<boolean>(false);
  const targetPosRef = useRef<{ x: number; y: number }>({ x: -1000, y: -1000 });
  const rafIdRef = useRef<number | null>(null);

  useEffect(() => {
    const el = spotlightRef.current;
    if (!el) return;

    const hasHover = window.matchMedia('(hover: hover) and (pointer: fine)').matches;
    if (!hasHover) return;

    const onFrame = () => {
      if (el) {
        el.style.setProperty('--mx', `${targetPosRef.current.x}px`);
        el.style.setProperty('--my', `${targetPosRef.current.y}px`);
      }
      rafIdRef.current = null;
    };

    const handleMouseMove = (e: MouseEvent) => {
      targetPosRef.current.x = e.clientX;
      targetPosRef.current.y = e.clientY;

      if (!isVisibleRef.current) {
        isVisibleRef.current = true;
        el.style.opacity = 'var(--reveal-brightness, 0.55)';
      }

      if (rafIdRef.current === null) {
        rafIdRef.current = requestAnimationFrame(onFrame);
      }
    };

    const handleMouseEnter = (e: MouseEvent) => {
      targetPosRef.current.x = e.clientX;
      targetPosRef.current.y = e.clientY;
      isVisibleRef.current = true;
      el.style.opacity = 'var(--reveal-brightness, 0.55)';
      if (rafIdRef.current === null) {
        rafIdRef.current = requestAnimationFrame(onFrame);
      }
    };

    const handleMouseLeave = (e: MouseEvent) => {
      if (
        !e.relatedTarget ||
        e.clientY <= 0 ||
        e.clientX <= 0 ||
        e.clientX >= window.innerWidth ||
        e.clientY >= window.innerHeight
      ) {
        isVisibleRef.current = false;
        el.style.opacity = '0';
      }
    };

    const handleWindowBlur = () => {
      isVisibleRef.current = false;
      el.style.opacity = '0';
    };

    window.addEventListener('mousemove', handleMouseMove, { passive: true });
    document.addEventListener('mouseenter', handleMouseEnter);
    document.addEventListener('mouseleave', handleMouseLeave);
    window.addEventListener('blur', handleWindowBlur);

    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseenter', handleMouseEnter);
      document.removeEventListener('mouseleave', handleMouseLeave);
      window.removeEventListener('blur', handleWindowBlur);
      if (rafIdRef.current !== null) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  return (
    <div
      className="fixed inset-0 pointer-events-none select-none overflow-hidden z-0"
      aria-hidden="true"
      style={{
        '--reveal-radius': '110px',
        '--reveal-feather': '45px',
        '--reveal-brightness': '0.55',
      } as React.CSSProperties}
    >
      {/* Base page color */}
      <div className="absolute inset-0 bg-[#0A0A0A]" />

      {/* Layer 1: Dull pattern in monochrome white at ~6% opacity */}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: 'url(/assets/matrix-bg.jpg)',
          backgroundRepeat: 'repeat',
          backgroundSize: '600px 600px',
          filter: 'grayscale(1) brightness(1.8) contrast(1.2)',
          opacity: 0.06,
        }}
      />

      {/* Layer 2: Hover revealed pattern in --lime (#C6F10E) at ~55% brightness */}
      <div
        ref={spotlightRef}
        className="interactive-bg-spotlight absolute inset-0 opacity-0 transition-opacity duration-300 ease-out"
        style={{
          backgroundImage: 'url(/assets/matrix-bg.jpg)',
          backgroundRepeat: 'repeat',
          backgroundSize: '600px 600px',
          filter: 'sepia(1) hue-rotate(32deg) saturate(4.5) brightness(calc(1.0 * var(--reveal-brightness, 0.55)))',
          maskImage:
            'radial-gradient(circle var(--reveal-radius, 110px) at var(--mx, -1000px) var(--my, -1000px), black 0%, black calc(var(--reveal-radius, 110px) - var(--reveal-feather, 45px)), transparent var(--reveal-radius, 110px))',
          WebkitMaskImage:
            'radial-gradient(circle var(--reveal-radius, 110px) at var(--mx, -1000px) var(--my, -1000px), black 0%, black calc(var(--reveal-radius, 110px) - var(--reveal-feather, 45px)), transparent var(--reveal-radius, 110px))',
        }}
      />
    </div>
  );
};
