import React, { useEffect, useRef, useState } from 'react';
import { DOCK_ITEMS, Dock } from './Dock.tsx';
import { cn } from '../lib/utils.ts';

export type PageId =
  | 'home'
  | 'scan'
  | 'report'
  | 'history'
  | 'community'
  | 'community-detail'
  | 'blog'
  | 'blog-detail'
  | 'admin';

interface NavbarProps {
  currentPage: PageId;
  onNavigate: (page: PageId) => void;
}

export const Navbar: React.FC<NavbarProps> = ({ currentPage, onNavigate }) => {
  const [isMobile, setIsMobile] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(max-width: 767px)').matches;
  });
  const [mobileMenuOpen, setMobileMenuOpen] = useState<boolean>(false);

  const headerRef = useRef<HTMLElement>(null);
  const toggleBtnRef = useRef<HTMLButtonElement>(null);
  const firstMenuItemRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const update = () => {
      setIsMobile(mq.matches);
      if (!mq.matches) {
        setMobileMenuOpen(false);
      }
    };
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const closeMenu = (returnFocus: boolean) => {
    setMobileMenuOpen(false);
    if (returnFocus) {
      window.requestAnimationFrame(() => {
        toggleBtnRef.current?.focus();
      });
    }
  };

  useEffect(() => {
    if (!mobileMenuOpen) return;

    window.requestAnimationFrame(() => {
      firstMenuItemRef.current?.focus();
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu(true);
      }
    };

    const handleOutsidePointer = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node | null;
      if (headerRef.current && target && !headerRef.current.contains(target)) {
        closeMenu(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleOutsidePointer);
    document.addEventListener('touchstart', handleOutsidePointer);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleOutsidePointer);
      document.removeEventListener('touchstart', handleOutsidePointer);
    };
  }, [mobileMenuOpen]);

  const isNavActive = (id: PageId) => {
    if (currentPage === id) return true;
    if (id === 'community' && currentPage === 'community-detail') return true;
    if (id === 'blog' && currentPage === 'blog-detail') return true;
    return false;
  };

  const handleSelectPage = (page: PageId) => {
    setMobileMenuOpen(false);
    onNavigate(page);
  };

  return (
    <>
      <header
        ref={headerRef}
        className="bg-[#0A0A0A] border-b border-[rgba(255,255,255,0.08)] sticky top-0 z-40 overflow-visible"
      >
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 overflow-visible">
          <div className="flex items-center justify-between gap-4 h-16 overflow-visible">
            {/* Brand: inline --lime shield SVG + bold TrustCheck */}
            <button
              type="button"
              className="flex items-center gap-2.5 cursor-pointer select-none shrink-0 rounded-full py-1 px-1 text-left"
              onClick={() => handleSelectPage('home')}
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
                className="shrink-0"
              >
                <path
                  d="M12 2.5L4.5 5.8V11.6C4.5 16.55 7.7 21.08 12 22.4C16.3 21.08 19.5 16.55 19.5 11.6V5.8L12 2.5Z"
                  stroke="#C6F10E"
                  strokeWidth="2"
                  strokeLinejoin="round"
                />
                <path
                  d="M9 12.2L11.1 14.3L15.4 10"
                  stroke="#C6F10E"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span className="font-display font-extrabold text-[18px] text-[#F5F5F5] tracking-[-0.04em]">
                TrustCheck
              </span>
            </button>

            {/* Mobile Hamburger Button (< 768px only) */}
            {isMobile ? (
              <div className="md:hidden flex items-center">
                <button
                  ref={toggleBtnRef}
                  type="button"
                  aria-expanded={mobileMenuOpen}
                  aria-controls="mobile-nav-menu"
                  aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
                  onClick={() => {
                    if (mobileMenuOpen) {
                      closeMenu(true);
                    } else {
                      setMobileMenuOpen(true);
                    }
                  }}
                  className="w-10 h-10 rounded-xl flex items-center justify-center text-[#F5F5F5] hover:bg-[#131313] transition-colors cursor-pointer"
                >
                  <span
                    aria-hidden="true"
                    className="relative w-5 h-5 flex items-center justify-center"
                  >
                    <span
                      className={`absolute block w-5 h-[2px] bg-current rounded-full transition-all duration-[220ms] ease-out motion-reduce:transition-none ${
                        mobileMenuOpen ? 'translate-y-0 rotate-45' : '-translate-y-[6px] rotate-0'
                      }`}
                    />
                    <span
                      className={`absolute block w-5 h-[2px] bg-current rounded-full transition-all duration-[220ms] ease-out motion-reduce:transition-none ${
                        mobileMenuOpen ? 'opacity-0 scale-x-0' : 'opacity-100 scale-x-100'
                      }`}
                    />
                    <span
                      className={`absolute block w-5 h-[2px] bg-current rounded-full transition-all duration-[220ms] ease-out motion-reduce:transition-none ${
                        mobileMenuOpen ? 'translate-y-0 -rotate-45' : 'translate-y-[6px] rotate-0'
                      }`}
                    />
                  </span>
                </button>
              </div>
            ) : (
              /* Desktop & Tablet Dock (>= 768px only) */
              <div className="hidden md:flex items-center overflow-visible">
                <Dock
                  currentPage={currentPage}
                  onNavigate={onNavigate}
                  magnification={1.5}
                  distance={110}
                  iconSize={38}
                  gap={6}
                  borderRadius={12}
                />
              </div>
            )}
          </div>
        </div>

        {/* Mobile Dropdown Menu Overlay */}
        {isMobile && mobileMenuOpen && (
          <nav
            id="mobile-nav-menu"
            aria-label="Mobile navigation"
            className="md:hidden absolute top-full left-0 right-0 z-50 bg-[#131313] border-b border-[rgba(255,255,255,0.08)] shadow-2xl animate-dropdown-enter"
          >
            <div className="max-w-[1200px] mx-auto px-4 py-3 flex flex-col gap-1">
              {DOCK_ITEMS.map((item, idx) => {
                const active = isNavActive(item.id);
                const IconComponent = item.icon;
                return (
                  <React.Fragment key={item.id}>
                    {item.separatorBefore && (
                      <div
                        aria-hidden="true"
                        className="my-1.5 h-px bg-[rgba(255,255,255,0.08)]"
                      />
                    )}
                    <button
                      ref={idx === 0 ? firstMenuItemRef : undefined}
                      type="button"
                      onClick={() => handleSelectPage(item.id)}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'w-full flex items-center gap-3 px-4 py-3 rounded-xl text-[15px] font-medium transition-colors cursor-pointer text-left',
                        active
                          ? 'bg-[#0A0A0A] text-[#C6F10E]'
                          : 'text-[#A3A3A3] hover:bg-[#1A1A1A] hover:text-[#F5F5F5]'
                      )}
                    >
                      <IconComponent className="w-[18px] h-[18px] shrink-0" />
                      <span>{item.label}</span>
                    </button>
                  </React.Fragment>
                );
              })}
            </div>
          </nav>
        )}
      </header>

      {/* Click-outside backdrop below navbar while mobile menu is open */}
      {isMobile && mobileMenuOpen && (
        <div
          aria-hidden="true"
          onClick={() => closeMenu(false)}
          className="md:hidden fixed inset-x-0 top-16 bottom-0 z-30 bg-black/55"
        />
      )}
    </>
  );
};
