import React, { useState } from 'react';
import {
  ShieldCheck,
  AlertTriangle,
  ShieldAlert,
  Download,
  Loader2,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import type { FullScanReport } from '../types.ts';
import { SeverityBadge } from './SeverityBadge.tsx';
import { generateScanReportPdf } from '../utils/pdfReport.ts';
import {
  formatEnglishDateTime,
  getReasonDescription,
  getReasonGuidance,
  getReasonTitle,
  getVerdictExplanation,
} from '../utils/reportText.ts';

interface ScoreCardProps {
  report: FullScanReport;
}

export const ScoreCard: React.FC<ScoreCardProps> = ({ report }) => {
  const { riskScore: score, verdict, reasons, url, scannedAt } = report;
  const [preparingPdf, setPreparingPdf] = useState<boolean>(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  const getVerdictTheme = () => {
    switch (verdict) {
      case 'Safe':
        return {
          solidClass: 'bg-[#34D399] text-[#0A0A0A]',
          barColor: 'bg-[#34D399]',
          icon: <ShieldCheck className="w-5 h-5 shrink-0" />,
        };
      case 'Suspicious':
        return {
          solidClass: 'bg-[#CC5500] text-[#FFFFFF]',
          barColor: 'bg-[#CC5500]',
          icon: <AlertTriangle className="w-5 h-5 shrink-0" />,
        };
      case 'Dangerous':
        return {
          solidClass: 'bg-[#DC143C] text-[#FFFFFF]',
          barColor: 'bg-[#DC143C]',
          icon: <ShieldAlert className="w-5 h-5 shrink-0" />,
        };
    }
  };

  const handleDownloadPdf = async () => {
    if (preparingPdf) return;
    setPreparingPdf(true);
    setPdfError(null);

    try {
      await new Promise((resolve) => window.setTimeout(resolve, 40));
      generateScanReportPdf(report);
    } catch {
      setPdfError('We could not build the PDF report. Please try downloading it again.');
    } finally {
      setPreparingPdf(false);
    }
  };

  const theme = getVerdictTheme();
  const formattedDate = formatEnglishDateTime(scannedAt);

  return (
    <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px]">
      {/* Top Verdict Panel */}
      <div className="p-6 sm:p-8 border-b border-[rgba(255,255,255,0.08)]">
        {/* Top Row: Solid Verdict Block + Download Report Button */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3.5">
            <div
              className={`inline-flex items-center gap-2.5 px-4 py-2.5 rounded-full font-display font-bold text-[16px] tracking-[-0.02em] ${theme.solidClass}`}
            >
              {theme.icon}
              <span>Verdict: {verdict}</span>
            </div>
            <div className="font-mono text-[15px] text-[#F5F5F5]">
              <span className="text-[#A3A3A3]">Risk score: </span>
              <span className="text-[20px] font-extrabold text-[#F5F5F5]">{score}</span>
              <span className="text-[#A3A3A3]"> / 100</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleDownloadPdf}
            disabled={preparingPdf}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#C6F10E] hover:bg-[#D4FF26] disabled:bg-[#262626] disabled:text-[#A3A3A3] text-[#0A0A0A] font-bold text-[14px] transition-colors shrink-0 cursor-pointer disabled:cursor-not-allowed self-start sm:self-auto"
          >
            {preparingPdf ? (
              <>
                <Loader2 className="w-4 h-4 shrink-0 animate-spin motion-reduce:animate-none" />
                <span>Preparing...</span>
              </>
            ) : (
              <>
                <Download className="w-4 h-4 shrink-0" />
                <span>Download report</span>
              </>
            )}
          </button>
        </div>

        <p className="mt-4 text-[16px] text-[#A3A3A3] leading-relaxed max-w-[70ch]">
          {getVerdictExplanation(report)}
        </p>

        {pdfError && (
          <div
            role="alert"
            className="mt-4 px-4 py-3 rounded-xl bg-[#DC143C] text-[#FFFFFF] text-[14px] font-semibold flex items-center gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{pdfError}</span>
          </div>
        )}

        {/* Label: Value Metadata */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3 text-[14px] font-mono">
          <div className="px-4 py-3 bg-[#0A0A0A] rounded-xl min-w-0 whitespace-normal [overflow-wrap:anywhere] leading-relaxed">
            <span className="text-[#A3A3A3]">URL: </span>
            <span className="text-[#F5F5F5]">{url}</span>
          </div>
          <div className="px-4 py-3 bg-[#0A0A0A] rounded-xl min-w-0 whitespace-normal [overflow-wrap:anywhere] leading-relaxed">
            <span className="text-[#A3A3A3]">Scanned: </span>
            <span className="text-[#F5F5F5]">{formattedDate}</span>
          </div>
        </div>

        {/* Linear Risk Meter */}
        <div className="mt-5 pt-5 border-t border-[rgba(255,255,255,0.08)]">
          <div className="flex justify-between text-[13px] font-mono text-[#A3A3A3] mb-2">
            <span>0 Safe</span>
            <span>30 Suspicious</span>
            <span>70 Dangerous</span>
            <span>100</span>
          </div>
          <div className="h-2.5 w-full bg-[#0A0A0A] rounded-full overflow-hidden flex">
            <div
              className={`h-full ${theme.barColor} transition-all duration-300`}
              style={{ width: `${Math.max(2, score)}%` }}
            />
          </div>
        </div>
      </div>

      {/* Score Impact Reasons */}
      <div className="p-6 sm:p-8">
        <h3 className="text-[15px] font-bold text-[#F5F5F5] uppercase tracking-wider mb-4 font-mono">
          Score drivers ({reasons.length})
        </h3>

        {reasons.length === 0 ? (
          <div className="p-4 rounded-xl bg-[#0A0A0A] border border-[#34D399]/35 text-[16px] text-[#F5F5F5] flex items-start gap-2.5 leading-relaxed">
            <CheckCircle2 className="w-5 h-5 text-[#34D399] shrink-0 mt-0.5" />
            <span>
              No score penalties were triggered during this scan. The link passed our URL, certificate, domain age, and community checks.
            </span>
          </div>
        ) : (
          <div className="divide-y divide-[rgba(255,255,255,0.08)] rounded-xl bg-[#0A0A0A]">
            {reasons.map((r, i) => (
              <div
                key={i}
                className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4 hover:bg-[#131313] transition-colors"
              >
                <div className="space-y-1.5 min-w-0 max-w-[70ch] whitespace-normal [overflow-wrap:anywhere]">
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge severity={r.severity} />
                    <span className="text-[13px] font-semibold text-[#A3A3A3] uppercase tracking-wide font-mono">
                      [{r.category}]
                    </span>
                    <span className="text-[16px] font-semibold text-[#F5F5F5]">
                      {getReasonTitle(r)}
                    </span>
                  </div>
                  <p className="text-[15px] text-[#F5F5F5]/90 leading-relaxed">
                    {getReasonDescription(r, report)}
                  </p>
                  <p className="text-[15px] text-[#A3A3A3] leading-relaxed">
                    {getReasonGuidance(r)}
                  </p>
                </div>
                <div className="shrink-0 text-left sm:text-right">
                  <span className="inline-block px-3 py-1 bg-[#131313] text-[#F5F5F5] text-[13px] font-mono font-semibold rounded-full">
                    +{r.scoreImpact} pts
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
