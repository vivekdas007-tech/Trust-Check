import React from 'react';
import type { FullScanReport } from '../types.ts';
import { StatusIndicator } from './StatusIndicator.tsx';
import {
  Check,
  X,
  Shield,
  Lock,
  Globe,
  Server,
  Users,
  ExternalLink,
  Flag,
} from 'lucide-react';
import {
  buildAllReportSections,
  type BuiltReportSection,
  type CellIconKind,
  type ReportFieldCell,
} from '../utils/reportSections.ts';
import { getVirusTotalReportUrl } from '../utils/reportText.ts';

interface ReportDetailsProps {
  report: FullScanReport;
  onNavigateToReportForm?: (domain: string) => void;
  staggerAnimate?: boolean;
}

function getSectionIcon(key: BuiltReportSection['key']): React.ReactNode {
  switch (key) {
    case 'url':
      return <Globe className="w-5 h-5 text-[#C6F10E] shrink-0" />;
    case 'certificate':
      return <Lock className="w-5 h-5 text-[#C6F10E] shrink-0" />;
    case 'headers':
      return <Server className="w-5 h-5 text-[#C6F10E] shrink-0" />;
    case 'domain':
      return <Globe className="w-5 h-5 text-[#C6F10E] shrink-0" />;
    case 'community':
      return <Users className="w-5 h-5 text-[#C6F10E] shrink-0" />;
    case 'reputation':
      return <Shield className="w-5 h-5 text-[#C6F10E] shrink-0" />;
  }
}

function renderCellIcon(icon?: CellIconKind): React.ReactNode {
  if (!icon) return null;
  if (icon === 'check') {
    return <Check className="w-4 h-4 text-[#34D399] shrink-0 mt-[3px]" aria-hidden="true" />;
  }
  if (icon === 'warn') {
    return <X className="w-4 h-4 text-[#CC5500] shrink-0 mt-[3px]" aria-hidden="true" />;
  }
  return <X className="w-4 h-4 text-[#DC143C] shrink-0 mt-[3px]" aria-hidden="true" />;
}

const FieldCellView: React.FC<{ cell: ReportFieldCell }> = ({ cell }) => {
  const isMultiline = cell.value.includes('\n');

  return (
    <div
      className={`min-w-0 bg-[rgba(255,255,255,0.03)] rounded-[12px] px-4 py-3.5 ${
        cell.fullRow ? 'col-span-full' : ''
      }`}
    >
      <div className="text-[14px] text-[#A3A3A3] leading-snug">{cell.label}</div>
      <div
        className={`mt-1.5 flex items-start gap-2 text-[#F5F5F5] font-medium leading-snug min-w-0 ${
          cell.mono ? 'font-mono text-[15px]' : 'text-[16px]'
        }`}
      >
        {renderCellIcon(cell.icon)}
        {cell.href ? (
          <a
            href={cell.href}
            target="_blank"
            rel="noreferrer"
            className="min-w-0 inline-flex items-center gap-1.5 text-[#C6F10E] hover:underline whitespace-normal [overflow-wrap:anywhere]"
          >
            <span className="min-w-0 [overflow-wrap:anywhere]">{cell.value}</span>
            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
          </a>
        ) : (
          <span
            className={`min-w-0 flex-1 text-[#F5F5F5] [overflow-wrap:anywhere] ${
              isMultiline ? 'whitespace-pre-line leading-relaxed' : 'whitespace-normal'
            }`}
          >
            {cell.value}
          </span>
        )}
      </div>
    </div>
  );
};

export const ReportDetails: React.FC<ReportDetailsProps> = ({
  report,
  onNavigateToReportForm,
  staggerAnimate = false,
}) => {
  const sections = buildAllReportSections(report);
  const vtReportUrl = getVirusTotalReportUrl(report);
  const animClass = staggerAnimate ? 'animate-report-in' : '';
  const animStyle = (stepIndex: number): React.CSSProperties | undefined =>
    staggerAnimate ? { animationDelay: `${stepIndex * 60}ms` } : undefined;

  return (
    <div className="space-y-5 mt-5">
      {sections.map((section, idx) => {
        const hasHeaderAction =
          (section.key === 'community' && Boolean(onNavigateToReportForm)) ||
          (section.key === 'reputation' && Boolean(vtReportUrl));

        return (
          <section
            key={section.key}
            className={`bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] p-5 sm:p-6 ${animClass}`}
            style={animStyle(idx + 1)}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-[rgba(255,255,255,0.08)]">
              <div className="flex flex-wrap items-center gap-3">
                {getSectionIcon(section.key)}
                <h3 className="text-[18px] font-bold text-[#F5F5F5]">{section.title}</h3>
                {hasHeaderAction && section.status && (
                  <StatusIndicator status={section.status} />
                )}
              </div>
              {section.key === 'community' && onNavigateToReportForm ? (
                <button
                  type="button"
                  onClick={() => onNavigateToReportForm(report.domain)}
                  className="self-start sm:self-auto inline-flex items-center gap-2 text-[14px] font-bold text-[#0A0A0A] bg-[#FFFFFF] hover:bg-[#E5E5E5] px-5 py-2.5 rounded-full transition-colors cursor-pointer shrink-0"
                >
                  <Flag className="w-4 h-4 shrink-0" />
                  <span>Report this domain</span>
                </button>
              ) : section.key === 'reputation' && vtReportUrl ? (
                <a
                  href={vtReportUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="self-start sm:self-auto inline-flex items-center gap-2 text-[14px] font-bold text-[#0A0A0A] bg-[#FFFFFF] hover:bg-[#E5E5E5] px-5 py-2.5 rounded-full transition-colors cursor-pointer shrink-0"
                >
                  <span>View VirusTotal report</span>
                  <ExternalLink className="w-4 h-4 shrink-0" />
                </a>
              ) : (
                section.status && <StatusIndicator status={section.status} />
              )}
            </div>

          <p className="mt-4 text-[16px] text-[#A3A3A3] leading-relaxed max-w-[78ch]">
            {section.explanation}
          </p>

          <div className="mt-5 space-y-6">
            {section.groups.map((group, gIdx) => (
              <div key={group.title || `group-${gIdx}`}>
                {group.title && (
                  <h4 className="mb-3 text-[13px] font-semibold text-[#A3A3A3] uppercase tracking-wider font-mono">
                    {group.title}
                  </h4>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {group.shortCells.map((cell) => (
                    <FieldCellView key={cell.id} cell={cell} />
                  ))}
                  {group.fullCells.map((cell) => (
                    <FieldCellView key={cell.id} cell={cell} />
                  ))}
                </div>
              </div>
            ))}
          </div>
          </section>
        );
      })}
    </div>
  );
};
