import React, { useEffect, useRef, useState } from 'react';
import { Send, CheckCircle2, AlertCircle, Loader2, ArrowRight } from 'lucide-react';
import { Dropdown } from '../components/Dropdown.tsx';
import { readApiJson } from '../utils/api.ts';

const MAX_NOTE_HEIGHT_PX = 320;

interface ReportPageProps {
  initialDomain?: string;
  onNavigateToScan: (url?: string) => void;
}

export const ReportPage: React.FC<ReportPageProps> = ({
  initialDomain,
  onNavigateToScan,
}) => {
  const [url, setUrl] = useState<string>(initialDomain ? `https://${initialDomain}` : '');
  const [lastSubmittedUrl, setLastSubmittedUrl] = useState<string>('');
  const [category, setCategory] = useState<string>('Phishing');
  const [loading, setLoading] = useState<boolean>(false);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const noteRef = useRef<HTMLTextAreaElement>(null);
  const noteCounterRef = useRef<HTMLSpanElement>(null);

  const resetNoteField = () => {
    if (noteRef.current) {
      noteRef.current.value = '';
      noteRef.current.style.height = 'auto';
      noteRef.current.style.overflowY = 'hidden';
    }
    if (noteCounterRef.current) {
      noteCounterRef.current.textContent = '0 / 500';
    }
  };

  const adjustNoteHeight = () => {
    const el = noteRef.current;
    if (!el) return;

    el.style.height = 'auto';
    const borderOffset = Math.max(0, el.offsetHeight - el.clientHeight);
    const neededHeight = el.scrollHeight + borderOffset;

    if (neededHeight > MAX_NOTE_HEIGHT_PX) {
      el.style.height = `${MAX_NOTE_HEIGHT_PX}px`;
      el.style.overflowY = 'auto';
    } else {
      el.style.height = `${neededHeight}px`;
      el.style.overflowY = 'hidden';
    }
  };

  const handleNoteInput = () => {
    const el = noteRef.current;
    if (!el) return;
    if (noteCounterRef.current) {
      noteCounterRef.current.textContent = `${el.value.length} / 500`;
    }
    adjustNoteHeight();
  };

  useEffect(() => {
    if (!successMessage) {
      adjustNoteHeight();
    }
  }, [successMessage]);

  const categories = [
    { id: 'Phishing', desc: 'Fake login pages, password theft, or brand impersonation' },
    { id: 'Fake payment link', desc: 'Fraudulent checkout forms, bogus invoices, or crypto scams' },
    { id: 'Fake job portal', desc: 'Advance-fee job offers or identity-theft hiring pages' },
    { id: 'Malware', desc: 'Direct trojan downloads or harmful installers' },
    { id: 'Other', desc: 'Suspicious behavior that does not fit the categories above' },
  ];

  const categoryOptions = categories.map((c) => ({
    value: c.id,
    label: `${c.id}: ${c.desc}`,
  }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) {
      setErrorMessage('Please enter the Target URL first.');
      return;
    }

    setLoading(true);
    setSuccessMessage(null);
    setErrorMessage(null);

    try {
      const submitted = url.trim();
      const noteValue = (noteRef.current?.value || '').trim();
      const res = await fetch('/api/reports', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          url: submitted,
          category,
          note: noteValue || undefined,
        }),
      });

      const data = await readApiJson<{ error?: string }>(res);

      if (!res.ok) {
        throw new Error(data.error || 'We could not save your report. Please try again.');
      }

      setLastSubmittedUrl(submitted);
      setSuccessMessage(
        'Your report for this Target URL is now saved in our database and will count toward future scans.'
      );
      setUrl('');
      resetNoteField();
    } catch (err: any) {
      setErrorMessage(err.message || 'Could not reach the server to save your report.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="py-10 lg:py-16 max-w-[1200px] mx-auto px-4 sm:px-6">
      <div className="text-center max-w-[860px] mx-auto mb-10">
        <h1 className="font-display text-[36px] sm:text-[48px] font-extrabold text-[#F5F5F5] tracking-[-0.04em] leading-[1.08]">
          Report a <span className="text-[#C6F10E]">suspicious</span> site
        </h1>
        <p className="mt-3 text-[18px] text-[#A3A3A3] leading-relaxed max-w-[860px] mx-auto">
          Report a phishing page, fake payment link, or scam domain. Your report is added to the community data used in future TrustCheck scans.
        </p>
      </div>

      <div className="max-w-2xl mx-auto">
        <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] p-6 sm:p-8">
          {successMessage ? (
            <div className="py-6 text-center space-y-5">
              <div className="w-12 h-12 bg-[#34D399]/12 rounded-full flex items-center justify-center mx-auto text-[#34D399]">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-display text-[22px] font-bold text-[#F5F5F5]">
                  Report saved
                </h3>
                <p className="mt-2 text-[16px] text-[#A3A3A3] max-w-[55ch] mx-auto leading-relaxed">
                  {successMessage}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSuccessMessage(null)}
                  className="px-6 py-3 text-[14px] font-bold text-[#0A0A0A] bg-[#FFFFFF] hover:bg-[#E5E5E5] rounded-full transition-colors cursor-pointer"
                >
                  Submit Another Report
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateToScan(lastSubmittedUrl || undefined)}
                  className="inline-flex items-center gap-2 px-6 py-3 text-[14px] font-bold text-[#0A0A0A] bg-[#C6F10E] hover:bg-[#D4FF26] rounded-full transition-colors cursor-pointer"
                >
                  <ArrowRight className="w-4 h-4 shrink-0" />
                  <span>Scan Reported URL</span>
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-5 text-[14px]">
              {errorMessage && (
                <div className="p-4 bg-[#DC143C] rounded-xl text-[#FFFFFF] font-semibold flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-[#FFFFFF] shrink-0 mt-0.5" />
                  <span>{errorMessage}</span>
                </div>
              )}

              {/* URL Field */}
              <div>
                <label
                  htmlFor="report-target-url"
                  className="block font-semibold text-[#F5F5F5] mb-1.5"
                >
                  Target URL <span className="text-[#DC143C] font-bold">*</span>
                </label>
                <input
                  id="report-target-url"
                  type="text"
                  aria-label="Target URL"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://example-login-alert.com"
                  className="w-full px-4 py-3 bg-[#0A0A0A] border border-transparent focus:border-[#C6F10E] rounded-xl font-mono text-[14px] text-[#F5F5F5] placeholder-[#A3A3A3]/70 transition-colors"
                  required
                />
              </div>

              {/* Category */}
              <div>
                <label
                  id="report-category-label"
                  className="block font-semibold text-[#F5F5F5] mb-1.5"
                >
                  Threat type <span className="text-[#DC143C] font-bold">*</span>
                </label>
                <Dropdown
                  ariaLabelledBy="report-category-label"
                  nested
                  value={category}
                  options={categoryOptions}
                  onChange={setCategory}
                />
              </div>

              {/* Note */}
              <div>
                <label
                  htmlFor="report-incident-note"
                  className="block font-semibold text-[#F5F5F5] mb-1.5"
                >
                  Incident summary <span className="text-[#A3A3A3] font-normal">(Optional)</span>
                </label>
                <textarea
                  id="report-incident-note"
                  aria-label="Incident summary"
                  ref={noteRef}
                  defaultValue=""
                  onInput={handleNoteInput}
                  maxLength={500}
                  rows={3}
                  placeholder="For example: a text message claimed a missed delivery and asked for card details."
                  className="w-full px-4 py-3 bg-[#0A0A0A] border border-transparent focus:border-[#C6F10E] rounded-xl text-[14px] text-[#F5F5F5] placeholder-[#A3A3A3]/70 leading-relaxed resize-none overflow-hidden max-h-[320px] transition-colors"
                />
                <div className="flex justify-between text-[14px] text-[#A3A3A3] mt-1 font-mono">
                  <span>Up to 500 characters</span>
                  <span ref={noteCounterRef}>0 / 500</span>
                </div>
              </div>

              {/* Policy notice */}
              <div className="p-4 bg-[#0A0A0A] rounded-xl text-[14px] text-[#A3A3A3] leading-relaxed">
                <strong className="text-[#F5F5F5]">Reporting limits:</strong> We allow one report per IP address for each domain within 24 hours so no single source can flood the database. Your IP address is hashed before anything is saved.
              </div>

              {/* Submit */}
              <div className="pt-2">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full flex items-center justify-center gap-2 px-6 py-3.5 bg-[#C6F10E] hover:bg-[#D4FF26] disabled:opacity-50 text-[#0A0A0A] font-bold rounded-full text-[15px] transition-colors cursor-pointer"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin shrink-0" />
                      <span>Saving report...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4 shrink-0" />
                      <span>Submit Threat Intelligence Report</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
