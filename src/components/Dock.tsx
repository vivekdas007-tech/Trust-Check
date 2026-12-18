import React, { useEffect, useRef, useState } from 'react';
import {
  motion,
  useMotionValue,
  useSpring,
  useTransform,
  AnimatePresence,
  useReducedMotion,
  type MotionValue,
} from 'motion/react';
import {
  Home,
  Search,
  Flag,
  History,
  Users,
  BookOpen,
} from 'lucide-react';
import { cn } from '../lib/utils.ts';
import type { PageId } from './Navbar.tsx';

export interface DockItemConfig {
  id: PageId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  separatorBefore?: boolean;
}

export const DOCK_ITEMS: DockItemConfig[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'scan', label: 'Scan', icon: Search },
  { id: 'report', label: 'Report a Site', icon: Flag },
  { id: 'history', label: 'History', icon: History },
  { id: 'community', label: 'Community', icon: Users, separatorBefore: true },
  { id: 'blog', label: 'Articles', icon: BookOpen },
];

export interface DockProps {
  currentPage: PageId;
  onNavigate: (page: PageId) => void;
  magnification?: number;
  distance?: number;
  iconSize?: number;
  gap?: number;
  borderRadius?: number;
  className?: string;
}

interface DockIconProps {
  item: DockItemConfig;
  isActive: boolean;
  onNavigate: (page: PageId) => void;
  mouseX: MotionValue<number>;
  magnification: number;
  distance: number;
  iconSize: number;
  borderRadius: number;
  disableMagnification: boolean;
}

const DockIcon: React.FC<DockIconProps> = ({
  item,
  isActive,
  onNavigate,
  mouseX,
  magnification,
  distance,
  iconSize,
  borderRadius,
  disableMagnification,
}) => {
  const ref = useRef<HTMLButtonElement>(null);
  const [hovered, setHovered] = useState(false);

  const maxSize = disableMagnification ? iconSize : Math.round(iconSize * magnification);

  const distanceCalc = useTransform(mouseX, (val: number) => {
    const bounds = ref.current?.getBoundingClientRect() ?? { x: 0, width: 0 };
    return val - bounds.x - bounds.width / 2;
  });

  const sizeTransform = useTransform(
    distanceCalc,
    [-distance, 0, distance],
    [iconSize, maxSize, iconSize]
  );

  const size = useSpring(sizeTransform, {
    mass: 0.1,
    stiffness: 150,
    damping: 12,
  });

  const IconComponent = item.icon;

  return (
    <div className="relative flex items-start justify-center overflow-visible">
      <motion.button
        ref={ref}
        type="button"
        onClick={() => onNavigate(item.id)}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onFocus={() => setHovered(true)}
        onBlur={() => setHovered(false)}
        aria-label={item.label}
        aria-current={isActive ? 'page' : undefined}
        style={{
          width: disableMagnification ? iconSize : size,
          height: disableMagnification ? iconSize : size,
          borderRadius: `${borderRadius}px`,
        }}
        className={cn(
          'relative flex items-center justify-center transition-colors cursor-pointer select-none',
          isActive
            ? 'bg-[#131313] text-[#C6F10E]'
            : 'bg-transparent text-[#A3A3A3] hover:bg-[#131313] hover:text-[#F5F5F5]'
        )}
      >
        <IconComponent className="w-[48%] h-[48%] shrink-0" />
      </motion.button>

      <AnimatePresence>
        {hovered && (
          <motion.div
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.14 }}
            role="tooltip"
            className="pointer-events-none absolute top-full mt-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-lg bg-[#131313] border border-[rgba(255,255,255,0.08)] text-[#FFFFFF] text-[14px] font-medium whitespace-nowrap z-50"
          >
            <span
              aria-hidden="true"
              className="absolute -top-[5px] left-1/2 -translate-x-1/2 w-2 h-2 rotate-45 bg-[#131313] border-t border-l border-[rgba(255,255,255,0.08)]"
            />
            <span className="relative z-10">{item.label}</span>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export const Dock: React.FC<DockProps> = ({
  currentPage,
  onNavigate,
  magnification = 1.5,
  distance = 110,
  iconSize = 38,
  gap = 6,
  borderRadius = 12,
  className,
}) => {
  const mouseX = useMotionValue(Infinity);
  const prefersReducedMotion = useReducedMotion();
  const [isCompact, setIsCompact] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const isNarrow = window.matchMedia('(max-width: 767px)').matches;
    const isTouchOnly = window.matchMedia('(hover: none)').matches;
    return isNarrow || isTouchOnly;
  });

  useEffect(() => {
    const narrowQuery = window.matchMedia('(max-width: 767px)');
    const touchQuery = window.matchMedia('(hover: none)');

    const updateMode = () => {
      setIsCompact(narrowQuery.matches || touchQuery.matches);
    };

    updateMode();
    narrowQuery.addEventListener('change', updateMode);
    touchQuery.addEventListener('change', updateMode);

    return () => {
      narrowQuery.removeEventListener('change', updateMode);
      touchQuery.removeEventListener('change', updateMode);
    };
  }, []);

  const isNavActive = (id: PageId) => {
    if (currentPage === id) return true;
    if (id === 'community' && currentPage === 'community-detail') return true;
    if (id === 'blog' && currentPage === 'blog-detail') return true;
    return false;
  };

  if (isCompact) {
    return (
      <nav
        aria-label="Primary navigation"
        className={cn('min-w-0 flex-1 flex items-center', className)}
      >
        <div
          style={{ gap: `${gap}px` }}
          className="dock-scroll-area ml-auto flex items-center flex-nowrap overflow-x-auto max-w-full bg-transparent border-0 px-1 py-1"
        >
          {DOCK_ITEMS.map((item) => {
            const active = isNavActive(item.id);
            const IconComponent = item.icon;
            return (
              <React.Fragment key={item.id}>
                {item.separatorBefore && (
                  <div
                    aria-hidden="true"
                    className="w-px h-7 bg-[rgba(255,255,255,0.08)] mx-1 shrink-0"
                  />
                )}
                <button
                  type="button"
                  onClick={() => onNavigate(item.id)}
                  aria-label={item.label}
                  aria-current={active ? 'page' : undefined}
                  style={{ borderRadius: `${borderRadius}px` }}
                  className={cn(
                    'shrink-0 flex items-center gap-1.5 px-2.5 py-2 transition-colors cursor-pointer select-none',
                    active
                      ? 'bg-[#131313] text-[#C6F10E]'
                      : 'bg-transparent text-[#A3A3A3] hover:bg-[#131313] hover:text-[#F5F5F5]'
                  )}
                >
                  <IconComponent className="w-[18px] h-[18px] shrink-0" />
                  <span className="text-[14px] leading-none whitespace-nowrap font-medium">
                    {item.label}
                  </span>
                </button>
              </React.Fragment>
            );
          })}
        </div>
      </nav>
    );
  }

  return (
    <nav
      aria-label="Primary navigation"
      className={cn('relative z-40 flex items-center overflow-visible shrink-0', className)}
    >
      <div
        onMouseMove={(e) => {
          if (!prefersReducedMotion) {
            mouseX.set(e.clientX);
          }
        }}
        onMouseLeave={() => mouseX.set(Infinity)}
        style={{
          gap: `${gap}px`,
          height: `${iconSize}px`,
        }}
        className="flex items-start overflow-visible bg-transparent border-0 p-0"
      >
        {DOCK_ITEMS.map((item) => (
          <React.Fragment key={item.id}>
            {item.separatorBefore && (
              <div
                aria-hidden="true"
                className="w-px h-6 bg-[rgba(255,255,255,0.08)] self-center mx-1 shrink-0"
              />
            )}
            <DockIcon
              item={item}
              isActive={isNavActive(item.id)}
              onNavigate={onNavigate}
              mouseX={mouseX}
              magnification={magnification}
              distance={distance}
              iconSize={iconSize}
              borderRadius={borderRadius}
              disableMagnification={Boolean(prefersReducedMotion)}
            />
          </React.Fragment>
        ))}
      </div>
    </nav>
  );
};
