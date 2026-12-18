import React, { useEffect, useRef, useState } from 'react';
import {
  History as HistoryIcon,
  Loader2,
  ArrowRight,
  ShieldCheck,
  AlertTriangle,
  ShieldAlert,
  Trash2,
  CheckCircle2,
} from 'lucide-react';
import type { ScanHistoryRecord, FullScanReport } from '../types.ts';
import { formatEnglishDateTime } from '../utils/reportText.ts';
import { readApiJson } from '../utils/api.ts';

interface HistoryPageProps {
  onOpenReport: (report: FullScanReport) => void;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({ onOpenReport }) => {
  const [history, setHistory] = useState<ScanHistoryRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Delete all confirmation modal & feedback state
  const [modalOpen, setModalOpen] = useState<boolean>(false);
  const [deleting, setDeleting] = useState<boolean>(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletedBanner, setDeletedBanner] = useState<boolean>(false);

  const deleteTriggerRef = useRef<HTMLButtonElement>(null);
  const cancelBtnRef = useRef<HTMLButtonElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  const bannerTimerRef = useRef<number | null>(null);

  const fetchHistory = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/history');
      const data = await readApiJson<ScanHistoryRecord[] & { error?: string }>(res);
      if (!res.ok) throw new Error((data as any)?.error || 'Failed to load scan history.');
      setHistory(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setError(err.message || 'Error loading scan history.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHistory();
    return () => {
      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
    };
  }, []);

  const closeModal = (returnFocus: boolean = true) => {
    if (deleting) return;
    setModalOpen(false);
    setDeleteError(null);
    if (returnFocus) {
      window.requestAnimationFrame(() => {
        deleteTriggerRef.current?.focus();
      });
    }
  };

  // Focus starts on Cancel; Escape closes modal; Tab is trapped inside modal
  useEffect(() => {
    if (!modalOpen) return;

    window.requestAnimationFrame(() => {
      cancelBtnRef.current?.focus();
    });

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeModal(true);
        return;
      }

      if (e.key === 'Tab' && modalRef.current) {
        const focusable = Array.from(
          modalRef.current.querySelectorAll<HTMLElement>(
            'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
          )
        );
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];

        if (e.shiftKey) {
          if (document.activeElement === first || !modalRef.current.contains(document.activeElement)) {
            e.preventDefault();
            last.focus();
          }
        } else {
          if (document.activeElement === last || !modalRef.current.contains(document.activeElement)) {
            e.preventDefault();
            first.focus();
          }
        }
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [modalOpen, deleting]);

  const handleConfirmDeleteAll = async () => {
    if (deleting) return;
    setDeleting(true);
    setDeleteError(null);

    try {
      const res = await fetch('/api/history', {
        method: 'DELETE',
      });
      const data = await readApiJson<{ error?: string }>(res).catch(() => ({} as { error?: string }));

      if (!res.ok) {
        throw new Error(data.error || 'We could not delete your scan history. Please try again.');
      }

      setHistory([]);
      setModalOpen(false);
      setDeleteError(null);
      setDeletedBanner(true);

      if (bannerTimerRef.current !== null) {
        window.clearTimeout(bannerTimerRef.current);
      }
      bannerTimerRef.current = window.setTimeout(() => {
        setDeletedBanner(false);
      }, 3000);
    } catch (err: any) {
      // Keep existing data and keep modal open on failure
      setDeleteError(err?.message || 'We could not delete your scan history. Please try again.');
    } finally {
      setDeleting(false);
    }
  };

  const handleRowClick = (item: ScanHistoryRecord) => {
    try {
      const parsed: FullScanReport = JSON.parse(item.reportJson);
      onOpenReport(parsed);
    } catch (e) {
      console.error('Failed to parse scan report JSON', e);
    }
  };

  const getVerdictBadge = (verdict: string) => {
    switch (verdict) {
      case 'Safe':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-bold bg-[#34D399] text-[#0A0A0A] whitespace-nowrap shrink-0">
            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
            <span>Safe</span>
          </span>
        );
      case 'Suspicious':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-bold bg-[#CC5500] text-[#FFFFFF] whitespace-nowrap shrink-0">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>Suspicious</span>
          </span>
        );
      case 'Dangerous':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[13px] font-bold bg-[#DC143C] text-[#FFFFFF] whitespace-nowrap shrink-0">
            <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
            <span>Dangerous</span>
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-[14px] bg-[#0A0A0A] text-[#F5F5F5] whitespace-nowrap shrink-0">
            {verdict}
          </span>
        );
    }
  };

  const isEmpty = history.length === 0;

  return (
    <div className="py-10 lg:py-16 max-w-[1200px] mx-auto px-4 sm:px-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[rgba(255,255,255,0.08)]">
        <div>
          <h1 className="font-display text-[36px] sm:text-[48px] font-extrabold text-[#F5F5F5] tracking-[-0.04em] leading-[1.08]">
            Recent scan <span className="text-[#C6F10E]">history</span>
          </h1>
          <p className="mt-2.5 text-[18px] text-[#A3A3A3] leading-relaxed max-w-[70ch]">
            Select any row to reopen the full report or download a PDF copy.
          </p>
        </div>

        <div className="flex items-center gap-3 shrink-0 self-start sm:self-auto">
          {deletedBanner && (
            <span
              role="status"
              aria-live="polite"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#34D399]/12 text-[#34D399] text-[14px] font-medium"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>History deleted</span>
            </span>
          )}

          <button
            ref={deleteTriggerRef}
            type="button"
            disabled={loading || isEmpty || deleting}
            onClick={() => {
              setDeleteError(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-transparent border border-[#DC143C] text-[#F5F5F5] hover:bg-[#DC143C]/20 disabled:opacity-45 disabled:cursor-not-allowed disabled:hover:bg-transparent text-[14px] font-semibold whitespace-nowrap transition-colors cursor-pointer"
          >
            <Trash2 className="w-4 h-4 shrink-0 text-[#DC143C]" />
            <span>Delete all</span>
          </button>
        </div>
      </div>

      <div className="mt-8 bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] overflow-hidden">
        {loading ? (
          <div className="p-14 text-center">
            <Loader2 className="w-6 h-6 text-[#C6F10E] animate-spin mx-auto mb-3" />
            <p className="text-[15px] text-[#A3A3A3]">Loading saved scans...</p>
          </div>
        ) : error ? (
          <div className="p-10 text-center text-[16px] font-bold text-[#DC143C]">{error}</div>
        ) : isEmpty ? (
          <div className="p-14 text-center">
            <HistoryIcon className="w-8 h-8 text-[#A3A3A3]/50 mx-auto mb-3" />
            <p className="text-[18px] font-semibold text-[#F5F5F5]">No saved scans yet.</p>
            <p className="mt-2 text-[16px] text-[#A3A3A3] max-w-[60ch] mx-auto leading-relaxed">
              When you run a check on the Scan page, the summary and full report stay here so you can reopen them anytime.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop table (>= 1024px): fixed explicit column widths prevent badge/text overlap */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full min-w-[974px] table-fixed text-[14px] text-left">
                <thead className="bg-[#0A0A0A] border-b border-[rgba(255,255,255,0.08)] text-[#A3A3A3] font-mono uppercase tracking-wider">
                  <tr>
                    <th className="py-3.5 px-5 w-auto">Domain / Target URL</th>
                    <th className="py-3.5 px-4 text-center w-[124px] whitespace-nowrap">Risk Score</th>
                    <th className="py-3.5 px-4 w-[164px] whitespace-nowrap">Verdict</th>
                    <th className="py-3.5 px-4 w-[200px]">Scanned</th>
                    <th className="py-3.5 px-5 text-right w-[148px] whitespace-nowrap">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgba(255,255,255,0.08)] text-[#F5F5F5]">
                  {history.map((item) => (
                    <tr
                      key={item.id}
                      onClick={() => handleRowClick(item)}
                      className="hover:bg-[#1A1A1A] cursor-pointer transition-colors align-top"
                    >
                      <td className="py-4 px-5 font-mono font-medium whitespace-normal [overflow-wrap:anywhere] leading-relaxed">
                        <div className="text-[#F5F5F5] font-bold">{item.domain}</div>
                        <div className="text-[13px] text-[#A3A3A3] font-normal mt-0.5">{item.url}</div>
                      </td>
                      <td className="py-4 px-4 text-center whitespace-nowrap">
                        <span className="font-mono font-bold text-[#F5F5F5] text-[16px]">{item.score}</span>
                        <span className="text-[14px] text-[#A3A3A3] font-mono"> / 100</span>
                      </td>
                      <td className="py-4 px-4 whitespace-nowrap">{getVerdictBadge(item.verdict)}</td>
                      <td className="py-4 px-4 text-[#A3A3A3] font-mono text-[13px] whitespace-normal [overflow-wrap:anywhere] leading-relaxed">
                        {formatEnglishDateTime(item.scannedAt)}
                      </td>
                      <td className="py-4 px-5 text-right whitespace-nowrap">
                        <span className="inline-flex items-center text-[#C6F10E] font-semibold hover:underline">
                          View Report <ArrowRight className="w-4 h-4 ml-1.5 shrink-0" />
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile & tablet stacked rows (< 1024px): clean vertical stacking, zero badge/date overlap */}
            <div className="lg:hidden divide-y divide-[rgba(255,255,255,0.08)]">
              {history.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleRowClick(item)}
                  className="w-full text-left p-5 sm:p-6 space-y-2.5 hover:bg-[#1A1A1A] transition-colors cursor-pointer"
                >
                  <div className="font-mono font-bold text-[#F5F5F5] whitespace-normal [overflow-wrap:anywhere] leading-snug">
                    {item.domain}
                  </div>
                  <div className="font-mono text-[13px] text-[#A3A3A3] whitespace-normal [overflow-wrap:anywhere] leading-relaxed">
                    {item.url}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                    {getVerdictBadge(item.verdict)}
                    <span className="font-mono text-[14px] text-[#F5F5F5] font-bold">
                      {item.score} <span className="text-[#A3A3A3] font-normal">/ 100</span>
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-[13px]">
                    <span className="font-mono text-[#A3A3A3] whitespace-normal [overflow-wrap:anywhere]">
                      {formatEnglishDateTime(item.scannedAt)}
                    </span>
                    <span className="inline-flex items-center text-[#C6F10E] font-semibold whitespace-nowrap">
                      View Report <ArrowRight className="w-4 h-4 ml-1.5 shrink-0" />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Delete All Confirmation Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              closeModal(true);
            }
          }}
        >
          <div
            ref={modalRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-history-modal-title"
            aria-describedby="delete-history-modal-desc"
            className="w-full max-w-md bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] p-6 sm:p-7"
          >
            <h2
              id="delete-history-modal-title"
              className="font-display text-[22px] font-bold text-[#F5F5F5] tracking-[-0.03em]"
            >
              Delete all history?
            </h2>
            <p
              id="delete-history-modal-desc"
              className="mt-2.5 text-[16px] text-[#A3A3A3] leading-relaxed"
            >
              This removes all saved scans from your history list permanently. Abuse reports filed separately under Report a Site are not affected, and deleted history cannot be brought back.
            </p>

            {deleteError && (
              <div
                role="alert"
                className="mt-4 px-4 py-3 rounded-xl bg-[#DC143C] text-[#FFFFFF] text-[14px] font-semibold flex items-start gap-2.5"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{deleteError}</span>
              </div>
            )}

            <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-end gap-3">
              <button
                ref={cancelBtnRef}
                type="button"
                disabled={deleting}
                onClick={() => closeModal(true)}
                className="w-full sm:w-auto px-5 py-2.5 rounded-full bg-transparent border border-[rgba(255,255,255,0.2)] hover:bg-[rgba(255,255,255,0.06)] text-[#F5F5F5] font-semibold text-[14px] transition-colors cursor-pointer disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleting}
                onClick={handleConfirmDeleteAll}
                className="w-full sm:w-auto px-5 py-2.5 rounded-full bg-[#DC143C] hover:bg-[#B01030] text-[#FFFFFF] font-bold text-[14px] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
              >
                {deleting && <Loader2 className="w-4 h-4 animate-spin shrink-0" />}
                <span>Delete all</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
