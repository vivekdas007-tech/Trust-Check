import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  ArrowRight,
  AlertCircle,
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Loader2,
} from 'lucide-react';
import type { FullScanReport, CheckStatus } from '../types.ts';
import { ScoreCard } from '../components/ScoreCard.tsx';
import { ReportDetails } from '../components/ReportDetails.tsx';
import {
  formatDuration,
  getThreatDatabaseSummary,
  limitWords,
} from '../utils/reportText.ts';
import { readApiJson } from '../utils/api.ts';

interface ScannerPageProps {
  initialReport?: FullScanReport | null;
  initialUrl?: string;
  autoScan?: boolean;
  onNavigateToReport: (domain: string) => void;
}

type StepKey =
  | 'url'
  | 'cert'
  | 'headers'
  | 'domain'
  | 'community'
  | 'reputation'
  | 'score';

interface StepDefinition {
  key: StepKey;
  label: string;
  activity: string;
}

const BASE_PRE_STEPS: StepDefinition[] = [
  {
    key: 'url',
    label: 'URL analysis',
    activity: 'Checking URL structure and lookalike patterns',
  },
  {
    key: 'cert',
    label: 'Certificate',
    activity: 'Reading the TLS certificate',
  },
  {
    key: 'headers',
    label: 'Redirects and headers',
    activity: 'Following redirects and checking security headers',
  },
  {
    key: 'domain',
    label: 'Domain age',
    activity: 'Looking up registration date via RDAP',
  },
  {
    key: 'community',
    label: 'Community reports',
    activity: 'Checking community abuse reports',
  },
  {
    key: 'score',
    label: 'Risk score',
    activity: 'Calculating risk score and verdict',
  },
];

const REPUTATION_STEP: StepDefinition = {
  key: 'reputation',
  label: 'Threat database check',
  activity: 'Checking external threat databases',
};

function hasExternalThreats(report: FullScanReport | null): boolean {
  return Boolean(
    report?.externalThreats?.googleSafeBrowsing || report?.externalThreats?.virusTotal
  );
}

function getStepsForReport(report: FullScanReport | null): StepDefinition[] {
  if (!hasExternalThreats(report)) {
    return BASE_PRE_STEPS;
  }
  return [
    ...BASE_PRE_STEPS.slice(0, 5),
    REPUTATION_STEP,
    BASE_PRE_STEPS[5],
  ];
}

function getRealStepResult(
  key: StepKey,
  report: FullScanReport
): { status: CheckStatus; finding: string } {
  switch (key) {
    case 'url': {
      const { urlAnalysis } = report;
      if (urlAnalysis.brandLookalike) {
        return {
          status: urlAnalysis.status,
          finding: `Lookalike: ${urlAnalysis.brandLookalike.matchedBrand}`,
        };
      }
      if (urlAnalysis.flags.length > 0) {
        return {
          status: urlAnalysis.status,
          finding: limitWords(urlAnalysis.flags[0], 10),
        };
      }
      return {
        status: urlAnalysis.status,
        finding: `Clean hostname (${urlAnalysis.urlLength} chars)`,
      };
    }
    case 'cert': {
      const { certificate } = report;
      if (!certificate.hasTls) {
        const tlsLookupFailed = Boolean(
          certificate.error &&
            /timed out|timeout|etimedout|eai_again|enotfound|econnreset/i.test(certificate.error)
        );
        return {
          status: certificate.status,
          finding: tlsLookupFailed ? 'TLS certificate unavailable' : 'TLS certificate missing',
        };
      }
      if (certificate.isExpired) {
        const expiredAgo =
          certificate.daysRemaining !== null
            ? formatDuration(
                Math.abs(certificate.daysRemaining),
                certificate.validTo,
                report.scannedAt
              )
            : null;
        return {
          status: certificate.status,
          finding: expiredAgo
            ? `TLS certificate expired ${expiredAgo} ago`
            : 'Expired TLS certificate',
        };
      }
      if (certificate.selfSigned) {
        return { status: certificate.status, finding: 'Self-signed certificate' };
      }
      if (!certificate.hostnameMatch) {
        return { status: certificate.status, finding: 'Certificate hostname mismatch' };
      }
      if (!certificate.isTrustedChain) {
        return { status: certificate.status, finding: 'Untrusted CA chain' };
      }
      if (certificate.daysRemaining !== null) {
        const leftText = formatDuration(
          certificate.daysRemaining,
          report.scannedAt,
          certificate.validTo
        );
        return {
          status: certificate.status,
          finding: `Valid CA certificate (${leftText} left)`,
        };
      }
      return { status: certificate.status, finding: 'Valid TLS certificate' };
    }
    case 'headers': {
      const { securityHeaders } = report;
      if (securityHeaders.redirectChain.length === 0) {
        return {
          status: securityHeaders.status,
          finding: 'Security headers unavailable',
        };
      }
      const headersList = [
        securityHeaders.headers.hsts,
        securityHeaders.headers.csp,
        securityHeaders.headers.xFrameOptions,
        securityHeaders.headers.xContentTypeOptions,
        securityHeaders.headers.referrerPolicy,
      ];
      const presentCount = headersList.filter((h) => h.present).length;
      const redirectHops = securityHeaders.redirectChain.filter((h) => Boolean(h.to)).length;
      if (redirectHops > 0) {
        return {
          status: securityHeaders.status,
          finding: `${redirectHops} ${redirectHops === 1 ? 'hop' : 'hops'}, ${presentCount}/5 headers`,
        };
      }
      return {
        status: securityHeaders.status,
        finding: `${presentCount}/5 security headers present`,
      };
    }
    case 'domain': {
      const { domainInfo } = report;
      if (domainInfo.ageDays !== null) {
        const ageText = formatDuration(domainInfo.ageDays, domainInfo.createdDate, report.scannedAt);
        return {
          status: domainInfo.status,
          finding: `Registered ${ageText} ago${domainInfo.isYoungDomain ? ' (young domain)' : ''}`,
        };
      }
      const rdapFailed = Boolean(
        domainInfo.lookupFailed ??
          domainInfo.flags.some((f) => /could not be retrieved|failed|timed out/i.test(f))
      );
      return {
        status: domainInfo.status,
        finding: rdapFailed ? 'Domain age unavailable' : 'Domain age missing',
      };
    }
    case 'community': {
      const { communityReputation } = report;
      return {
        status: communityReputation.status,
        finding: `${communityReputation.reportCount} abuse ${
          communityReputation.reportCount === 1 ? 'report' : 'reports'
        } found`,
      };
    }
    case 'reputation': {
      const ext = report.externalThreats;
      const gsb = ext?.googleSafeBrowsing;
      const vt = ext?.virusTotal;
      const isDanger = Boolean(gsb?.hasThreat || (vt && vt.positives >= 3));
      const isWarn = Boolean(!isDanger && vt && vt.positives > 0);
      const parts: string[] = [];
      if (gsb) {
        parts.push(`Safe Browsing: ${gsb.hasThreat ? 'Threat' : 'Clean'}`);
      }
      if (vt) {
        parts.push(getThreatDatabaseSummary(vt.positives));
      }
      return {
        status: isDanger ? 'fail' : isWarn ? 'warn' : 'pass',
        finding: parts.join(' | ') || 'Checked',
      };
    }
    case 'score': {
      const status: CheckStatus =
        report.verdict === 'Safe'
          ? 'pass'
          : report.verdict === 'Suspicious'
          ? 'warn'
          : 'fail';
      return {
        status,
        finding: `Score: ${report.riskScore}/100 (${report.verdict})`,
      };
    }
  }
}

/**
 * Generates uneven per-check durations totaling `targetSum` ms,
 * with every slot strictly >= `minPerStep` ms.
 */
function buildUnevenSchedule(count: number, targetSum: number, minPerStep: number): number[] {
  const weights = Array.from({ length: count }, () => 0.65 + Math.random() * 1.15);
  const weightSum = weights.reduce((acc, w) => acc + w, 0);
  const variableBudget = Math.max(0, targetSum - count * minPerStep);
  const durations = weights.map((w) => minPerStep + Math.round((w / weightSum) * variableBudget));
  const currentTotal = durations.reduce((acc, d) => acc + d, 0);
  if (durations.length > 0) {
    durations[durations.length - 1] += targetSum - currentTotal;
  }
  return durations;
}

type PanelPhase = 'idle' | 'scanning' | 'hold' | 'fading' | 'error';

export const ScannerPage: React.FC<ScannerPageProps> = ({
  initialReport,
  initialUrl,
  autoScan,
  onNavigateToReport,
}) => {
  const [urlInput, setUrlInput] = useState<string>(initialUrl || '');
  const [panelPhase, setPanelPhase] = useState<PanelPhase>('idle');
  const [activeScanUrl, setActiveScanUrl] = useState<string>('');
  const [completedCount, setCompletedCount] = useState<number>(0);
  const [pendingReport, setPendingReport] = useState<FullScanReport | null>(null);
  const [report, setReport] = useState<FullScanReport | null>(initialReport || null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  const isScanningRef = useRef<boolean>(false);
  const runIdRef = useRef<number>(0);
  const pendingReportRef = useRef<FullScanReport | null>(null);
  const intervalRef = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const fadeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setPrefersReducedMotion(mq.matches);
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, []);

  const clearTimers = () => {
    if (intervalRef.current !== null) {
      window.clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    if (fadeTimerRef.current !== null) {
      window.clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => clearTimers();
  }, []);

  useEffect(() => {
    if (initialReport) {
      setReport(initialReport);
      setUrlInput(initialReport.url);
      setErrorMessage(null);
      setPanelPhase('idle');
    }
  }, [initialReport]);

  useEffect(() => {
    if (initialUrl && autoScan) {
      setUrlInput(initialUrl);
      handleScan(initialUrl);
    }
  }, [initialUrl, autoScan]);

  const handleScan = async (targetToScan?: string) => {
    if (isScanningRef.current) return;

    const rawTarget = (targetToScan ?? urlInput).trim();
    if (!rawTarget) {
      setErrorMessage('Please enter a web address or domain name to scan.');
      setActiveScanUrl('');
      setPanelPhase('error');
      return;
    }

    clearTimers();
    isScanningRef.current = true;
    const thisRunId = ++runIdRef.current;

    pendingReportRef.current = null;
    const scanStart = performance.now();

    // Random whole-second scan pacing between 10 and 20 seconds
    const totalSeconds = Math.floor(Math.random() * 11) + 10;
    const totalTargetMs = totalSeconds * 1000;
    const targetEndAt = scanStart + totalTargetMs;

    const MIN_STEP_MS = 800;
    const baseBudgetMs = Math.round(totalTargetMs * 0.72);
    const baseDurations = buildUnevenSchedule(5, baseBudgetMs, MIN_STEP_MS);

    let currentStepIdx = 0;
    let currentStepStart = scanStart;
    let tailDurations: number[] | null = null;

    setActiveScanUrl(rawTarget);
    setPendingReport(null);
    setReport(null);
    setErrorMessage(null);
    setCompletedCount(0);
    setPanelPhase('scanning');

    const reducedNow = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    intervalRef.current = window.setInterval(() => {
      if (runIdRef.current !== thisRunId) return;

      const resolved = pendingReportRef.current;
      // Hold active check until real backend data arrives
      if (!resolved) return;

      const now = performance.now();
      const steps = getStepsForReport(resolved);
      const totalSteps = steps.length;

      // Compute tail durations (reputation [if present] + risk score) once step 5 finishes
      if (currentStepIdx >= 5 && tailDurations === null) {
        const tailCount = totalSteps - 5;
        const remainingBudget = Math.max(tailCount * MIN_STEP_MS, targetEndAt - now);
        tailDurations = buildUnevenSchedule(tailCount, remainingBudget, MIN_STEP_MS);
      }

      const remainingAfterCurrent = totalSteps - 1 - currentStepIdx;
      const maxAllowedCurrent =
        currentStepIdx < 5 && now + remainingAfterCurrent * MIN_STEP_MS > targetEndAt
          ? MIN_STEP_MS
          : undefined;

      const plannedForCurrent =
        currentStepIdx < 5
          ? maxAllowedCurrent ?? baseDurations[currentStepIdx]
          : tailDurations![currentStepIdx - 5];

      if (now - currentStepStart >= plannedForCurrent) {
        const nextCompleted = currentStepIdx + 1;
        setCompletedCount(nextCompleted);

        if (nextCompleted >= totalSteps) {
          if (intervalRef.current !== null) {
            window.clearInterval(intervalRef.current);
            intervalRef.current = null;
          }

          setPanelPhase('hold');
          const holdMs = 300;
          const fadeMs = reducedNow ? 0 : 200;

          holdTimerRef.current = window.setTimeout(() => {
            if (runIdRef.current !== thisRunId) return;
            if (fadeMs === 0) {
              setReport(resolved);
              setUrlInput(resolved.url);
              setPanelPhase('idle');
              isScanningRef.current = false;
              return;
            }
            setPanelPhase('fading');
            fadeTimerRef.current = window.setTimeout(() => {
              if (runIdRef.current !== thisRunId) return;
              setReport(resolved);
              setUrlInput(resolved.url);
              setPanelPhase('idle');
              isScanningRef.current = false;
            }, fadeMs);
          }, holdMs);
        } else {
          currentStepIdx = nextCompleted;
          currentStepStart = now;
        }
      }
    }, 50);

    try {
      const response = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: rawTarget }),
      });

      const data = await readApiJson<FullScanReport & { error?: string }>(response);
      if (runIdRef.current !== thisRunId) return;

      if (!response.ok) {
        throw new Error(data.error || 'Could not scan that URL.');
      }

      pendingReportRef.current = data;
      setPendingReport(data);
    } catch (err: any) {
      if (runIdRef.current !== thisRunId) return;
      clearTimers();
      isScanningRef.current = false;
      setErrorMessage(err?.message || 'Network error while running security checks.');
      setPanelPhase('error');
    }
  };

  const sampleTargets = [
    { label: 'example.com', url: 'https://example.com' },
    { label: 'expired.badssl.com', url: 'https://expired.badssl.com' },
    { label: 'self-signed.badssl.com', url: 'https://self-signed.badssl.com' },
    { label: 'neverssl.com', url: 'http://neverssl.com' },
  ];

  const isScanning =
    panelPhase === 'scanning' || panelPhase === 'hold' || panelPhase === 'fading';
  const showPanel = panelPhase !== 'idle';
  const steps = getStepsForReport(pendingReport);
  const visibleStepCount = Math.min(steps.length, completedCount + 1);
  const visibleSteps = steps.slice(0, visibleStepCount);

  return (
    <div className="py-10 lg:py-16 max-w-[1200px] mx-auto px-4 sm:px-6">
      {/* Page Title & Subtitle */}
      <div className="text-center max-w-[860px] mx-auto mb-10">
        <h1 className="font-display text-[36px] sm:text-[48px] font-extrabold text-[#F5F5F5] tracking-[-0.04em] leading-[1.08]">
          <span className="text-[#C6F10E]">Scan</span> any URL before you trust it
        </h1>
        <p className="mt-3 text-[18px] text-[#A3A3A3] leading-relaxed max-w-[860px] mx-auto">
          Paste a domain or full link. We check its address structure, HTTPS certificate, security headers, domain age, and community reports.
        </p>
      </div>

      {/* URL Input Pill */}
      <div className="max-w-4xl mx-auto">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleScan();
          }}
          className="h-[56px] p-1.5 rounded-full bg-[#131313] border border-[rgba(255,255,255,0.08)] focus-within:border-[#C6F10E] flex items-center gap-2 transition-colors"
        >
          <div className="pl-3.5 flex items-center pointer-events-none text-[#A3A3A3]">
            <Search className="w-4 h-4" />
          </div>
          <input
            type="text"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://example.com or domain.tld"
            aria-label="Target URL"
            className="flex-1 min-w-0 h-full px-2 bg-transparent text-[15px] text-[#F5F5F5] placeholder-[#A3A3A3] font-mono border-0"
            disabled={isScanning}
          />
          <button
            type="submit"
            disabled={isScanning}
            className="h-full inline-flex items-center justify-center gap-2 px-6 bg-[#C6F10E] hover:bg-[#D4FF26] disabled:bg-[#262626] disabled:text-[#A3A3A3] text-[#0A0A0A] font-bold text-[15px] rounded-full transition-colors cursor-pointer shrink-0 disabled:cursor-not-allowed"
          >
            {isScanning ? (
              <Loader2 className="w-4 h-4 shrink-0 animate-spin motion-reduce:animate-none" />
            ) : (
              <ArrowRight className="w-4 h-4 shrink-0" />
            )}
            <span>{isScanning ? 'Scanning' : 'Scan'}</span>
          </button>
        </form>

        {/* Quick Test Targets */}
        <div className="mt-4 flex flex-wrap items-center gap-2.5 text-[14px] text-[#A3A3A3]">
          <span className="font-medium text-[#F5F5F5] mr-1">Sample targets:</span>
          {sampleTargets.map((sample) => (
            <button
              key={sample.url}
              type="button"
              onClick={() => {
                if (isScanning) return;
                setUrlInput(sample.url);
                handleScan(sample.url);
              }}
              disabled={isScanning}
              className="px-3.5 py-1.5 bg-[#131313] hover:bg-[#1A1A1A] disabled:opacity-50 text-[#F5F5F5] rounded-full border border-[rgba(255,255,255,0.08)] transition-colors font-mono text-[14px] cursor-pointer disabled:cursor-not-allowed"
            >
              {sample.label}
            </button>
          ))}
        </div>

        {/* Disclaimer */}
        <div className="mt-5 px-5 py-3.5 bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] text-[14px] text-[#A3A3A3] flex items-start gap-3">
          <AlertCircle className="w-4 h-4 text-[#C6F10E] shrink-0 mt-0.5" />
          <p className="leading-relaxed max-w-[70ch]">
            <span className="font-semibold text-[#F5F5F5]">Note:</span> These results reflect public records and live server responses at the time of your scan. A low risk score is a useful clue, not a guarantee that a site is safe.
          </p>
        </div>

        {/* One-Check-at-a-Time Scanning Panel */}
        {showPanel && (
          <div
            className={`mt-6 bg-[#131313] border ${
              panelPhase === 'error'
                ? 'border-[#DC143C]'
                : 'border-[rgba(255,255,255,0.08)]'
            } rounded-[24px] p-6 ${
              prefersReducedMotion ? '' : 'transition-opacity duration-200'
            } ${panelPhase === 'fading' ? 'opacity-0' : 'opacity-100'}`}
          >
            {panelPhase === 'error' ? (
              <div className="flex items-start gap-3.5">
                <ShieldAlert className="w-5 h-5 text-[#DC143C] shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-display text-[18px] font-bold text-[#DC143C]">
                      Scan Failed
                    </h3>
                    {activeScanUrl && (
                      <span className="text-[14px] font-mono text-[#A3A3A3] break-all">
                        ({activeScanUrl})
                      </span>
                    )}
                  </div>
                  <p className="mt-1.5 text-[15px] text-[#F5F5F5] leading-relaxed">
                    {errorMessage}
                  </p>
                </div>
              </div>
            ) : (
              <>
                {/* Header row: Monospace URL on left, small "Scanning" label on right */}
                <div className="flex items-start justify-between gap-4 pb-4 border-b border-[rgba(255,255,255,0.08)]">
                  <div className="font-mono text-[14px] sm:text-[15px] text-[#F5F5F5] min-w-0 flex-1 whitespace-normal [overflow-wrap:anywhere] leading-snug">
                    {activeScanUrl}
                  </div>
                  <span className="text-[13px] font-semibold text-[#C6F10E] uppercase tracking-wider shrink-0">
                    Scanning
                  </span>
                </div>

                {/* Visible Checks (grow one row at a time) */}
                <ul className="mt-4 space-y-2">
                  {visibleSteps.map((step, idx) => {
                    const isDone = pendingReport !== null && idx < completedCount;
                    const realResult =
                      isDone && pendingReport
                        ? getRealStepResult(step.key, pendingReport)
                        : null;

                    return (
                      <li
                        key={step.key}
                        className={`rounded-xl px-4 py-3 ${
                          isDone ? 'bg-[#0A0A0A]' : 'bg-[rgba(255,255,255,0.04)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <div className="text-[15px] font-bold text-[#F5F5F5]">
                              {step.label}
                            </div>
                            <div className="mt-0.5 text-[14px] leading-snug">
                              {isDone && realResult ? (
                                <span className="text-[#A3A3A3] font-mono">
                                  {realResult.finding}
                                </span>
                              ) : (
                                <span className="text-[#A3A3A3]">
                                  {step.activity}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Right-side status mark or lime spinner */}
                          <div className="shrink-0 flex items-center justify-center">
                            {isDone && realResult ? (
                              realResult.status === 'pass' ? (
                                <CheckCircle2
                                  className="w-5 h-5 text-[#34D399]"
                                  aria-label="Pass"
                                />
                              ) : realResult.status === 'warn' ? (
                                <XCircle
                                  className="w-5 h-5 text-[#CC5500]"
                                  aria-label="Warning"
                                />
                              ) : (
                                <XCircle
                                  className="w-5 h-5 text-[#DC143C]"
                                  aria-label="Critical"
                                />
                              )
                            ) : prefersReducedMotion ? (
                              <span
                                aria-label="In progress"
                                className="block w-4 h-4 rounded-full border-2 border-[#C6F10E]"
                              />
                            ) : (
                              <span
                                aria-label="In progress"
                                className="block w-4 h-4 rounded-full border-2 border-[#C6F10E]/25 border-t-[#C6F10E] animate-spin"
                              />
                            )}
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </div>
        )}

        {/* Report View (Staggered 60ms entrance per section) */}
        {report && !showPanel && (
          <div key={report.id} className="mt-6">
            <div
              className="animate-report-in"
              style={{ animationDelay: '0ms' }}
            >
              <ScoreCard report={report} />
            </div>
            <ReportDetails
              report={report}
              onNavigateToReportForm={onNavigateToReport}
              staggerAnimate
            />
          </div>
        )}

        {/* Empty State */}
        {!report && !showPanel && (
          <div className="mt-8 py-14 px-6 bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] text-center">
            <div className="w-12 h-12 bg-[#0A0A0A] rounded-full flex items-center justify-center mx-auto text-[#C6F10E] mb-4">
              <Search className="w-5 h-5" />
            </div>
            <h3 className="font-display text-[20px] font-bold text-[#F5F5F5]">Ready to scan</h3>
            <p className="mt-2 text-[16px] text-[#A3A3A3] max-w-[60ch] mx-auto leading-relaxed">
              Enter any domain or web address above to inspect its link structure, TLS certificate, headers, and registration history. When the checks finish, you can review the full report and download it as a PDF.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
