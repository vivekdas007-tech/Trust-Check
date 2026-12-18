import React from 'react';
import type { PageId } from './Navbar.tsx';

interface FooterProps {
  onNavigate: (page: PageId) => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  const links: Array<{ id: PageId; label: string }> = [
    { id: 'home', label: 'Home' },
    { id: 'scan', label: 'Scan' },
    { id: 'report', label: 'Report a Site' },
    { id: 'history', label: 'History' },
    { id: 'community', label: 'Community' },
    { id: 'blog', label: 'Articles' },
  ];

  return (
    <footer className="bg-[#0A0A0A] border-t border-[rgba(255,255,255,0.08)] mt-auto py-10 text-[14px] text-[#A3A3A3]">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <p className="font-display font-bold text-[16px] text-[#F5F5F5] tracking-[-0.02em]">
              TrustCheck
            </p>
            <p className="mt-1.5 max-w-[70ch] leading-relaxed text-[14px] text-[#A3A3A3]">
              Live security checks for web addresses, TLS certificates, HTTP response headers, RDAP domain age, and community abuse reports.
            </p>
          </div>

          <div className="flex flex-wrap gap-x-5 gap-y-2 text-[14px] text-[#A3A3A3]">
            {links.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => {
                  onNavigate(link.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className="hover:text-[#F5F5F5] transition-colors cursor-pointer"
              >
                {link.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-8 pt-6 border-t border-[rgba(255,255,255,0.08)] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-[14px] text-[#A3A3A3]">
          <span>&copy; {new Date().getFullYear()} TrustCheck.</span>
          <span>Results reflect public records and live server checks, not a guarantee of safety.</span>
        </div>
      </div>
    </footer>
  );
};
