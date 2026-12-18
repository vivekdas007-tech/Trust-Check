import type { ExternalThreatResult } from './types.js';

const VT_TIMEOUT_MS = 15_000;
const VT_FRESHNESS_WINDOW_SEC = 24 * 60 * 60; // 24 hours

function extractVtStats(stats: unknown): { positives: number; total: number } | null {
  if (!stats || typeof stats !== 'object') return null;
  const s = stats as Record<string, unknown>;
  const malicious = typeof s.malicious === 'number' ? s.malicious : 0;
  const suspicious = typeof s.suspicious === 'number' ? s.suspicious : 0;
  const harmless = typeof s.harmless === 'number' ? s.harmless : 0;
  const undetected = typeof s.undetected === 'number' ? s.undetected : 0;
  const positives = malicious + suspicious;
  const total = malicious + suspicious + harmless + undetected;
  if (total <= 0) return null;
  return { positives, total };
}

function normalizeThreatLabel(rawResult: string): string {
  const lower = rawResult.trim().toLowerCase();
  if (!lower || lower === 'clean' || lower === 'unrated') return '';
  if (lower.includes('phish')) return 'Phishing';
  if (lower.includes('ransom')) return 'Ransomware';
  if (lower.includes('trojan')) return 'Trojan';
  if (lower.includes('spyware')) return 'Spyware';
  if (lower.includes('malware')) return 'Malware';
  if (lower.includes('scam') || lower.includes('fraud')) return 'Scam';
  if (lower.includes('spam')) return 'Spam';
  if (lower.includes('unwanted') || lower.includes('pup') || lower.includes('adware')) {
    return 'Unwanted Software';
  }
  if (lower === 'malicious' || lower === 'malicious site') return 'Malicious';
  if (lower === 'suspicious' || lower === 'suspicious site') return 'Suspicious';
  return rawResult.trim().charAt(0).toUpperCase() + rawResult.trim().slice(1);
}

function extractVtThreatCategories(results: unknown, threatNames?: unknown): string[] {
  const counts = new Map<string, number>();

  if (Array.isArray(threatNames)) {
    for (const item of threatNames) {
      if (typeof item !== 'string') continue;
      const label = normalizeThreatLabel(item);
      if (!label) continue;
      counts.set(label, (counts.get(label) || 0) + 3);
    }
  }

  if (results && typeof results === 'object') {
    for (const val of Object.values(results as Record<string, unknown>)) {
      if (!val || typeof val !== 'object') continue;
      const entry = val as Record<string, unknown>;
      if (entry.category !== 'malicious' && entry.category !== 'suspicious') continue;
      const rawResult = typeof entry.result === 'string' ? entry.result : String(entry.category);
      const label = normalizeThreatLabel(rawResult);
      if (!label) continue;
      counts.set(label, (counts.get(label) || 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([label]) => label);
}

const IMPORTANT_VENDORS = [
  'google safebrowsing',
  'bitdefender',
  'kaspersky',
  'eset',
  'fortinet',
  'sophos',
  'avira',
  'netcraft',
  'phishtank',
  'malwarebytes',
  'g-data',
  'check point',
  'microsoft',
];

export interface VtVendorFinding {
  name: string;
  category: 'malicious' | 'suspicious' | 'clean';
  result: string;
}

function formatVendorResult(rawResult: string | null | undefined, category: string): string {
  const cleaned = typeof rawResult === 'string' ? rawResult.trim() : '';
  if (!cleaned || cleaned.toLowerCase() === 'clean' || cleaned.toLowerCase() === 'unrated') {
    return category === 'malicious' ? 'Malicious' : category === 'suspicious' ? 'Suspicious' : 'Clean';
  }
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
}

function extractVtVendors(results: unknown): VtVendorFinding[] {
  if (!results || typeof results !== 'object') return [];

  const flagged: VtVendorFinding[] = [];
  const safeAll: VtVendorFinding[] = [];

  for (const [key, val] of Object.entries(results as Record<string, unknown>)) {
    if (!val || typeof val !== 'object') continue;
    const entry = val as Record<string, unknown>;
    const name =
      typeof entry.engine_name === 'string' && entry.engine_name.trim()
        ? entry.engine_name.trim()
        : key;
    const cat = typeof entry.category === 'string' ? entry.category : '';
    const rawRes = typeof entry.result === 'string' ? entry.result : null;

    if (cat === 'malicious' || cat === 'suspicious') {
      flagged.push({
        name,
        category: cat,
        result: formatVendorResult(rawRes, cat),
      });
    } else if (cat === 'harmless' || cat === 'undetected') {
      safeAll.push({
        name,
        category: 'clean',
        result: 'Clean',
      });
    }
  }

  if (flagged.length > 0) {
    flagged.sort((a, b) => {
      if (a.category !== b.category) {
        return a.category === 'malicious' ? -1 : 1;
      }
      return a.name.localeCompare(b.name);
    });
    return flagged.slice(0, 9);
  }

  // All safe: pick up to 6 important security vendors first
  const importantMatches: VtVendorFinding[] = [];
  const pickedNames = new Set<string>();

  for (const target of IMPORTANT_VENDORS) {
    const match = safeAll.find((v) => v.name.toLowerCase() === target);
    if (match && !pickedNames.has(match.name.toLowerCase())) {
      importantMatches.push(match);
      pickedNames.add(match.name.toLowerCase());
      if (importantMatches.length >= 6) break;
    }
  }

  if (importantMatches.length < 6) {
    for (const v of safeAll) {
      if (!pickedNames.has(v.name.toLowerCase())) {
        importantMatches.push(v);
        pickedNames.add(v.name.toLowerCase());
        if (importantMatches.length >= 6) break;
      }
    }
  }

  return importantMatches;
}

export async function checkOptionalThreatApis(targetUrl: string): Promise<ExternalThreatResult | undefined> {
  const gsbKey = (process.env.GOOGLE_SAFE_BROWSING_KEY || process.env.GOOGLE_SAFE_BROWSING_API_KEY)?.trim();
  const vtKey = (process.env.VIRUSTOTAL_KEY || process.env.VIRUSTOTAL_API_KEY)?.trim();

  if (!gsbKey && !vtKey) {
    return undefined; // Neither key provided; silently omit
  }

  const result: ExternalThreatResult = {};

  if (gsbKey) {
    try {
      const res = await fetch(`https://safebrowsing.googleapis.com/v4/threatMatches:find?key=${gsbKey}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          client: { clientId: 'trustcheck', clientVersion: '1.0' },
          threatInfo: {
            threatTypes: ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE', 'POTENTIALLY_HARMFUL_APPLICATION'],
            platformTypes: ['ANY_PLATFORM'],
            threatEntryTypes: ['URL'],
            threatEntries: [{ url: targetUrl }],
          },
        }),
        signal: AbortSignal.timeout(5000),
      });

      if (res.ok) {
        const data = await res.json();
        const matches = data.matches || [];
        result.googleSafeBrowsing = {
          checked: true,
          hasThreat: matches.length > 0,
          threats: matches.map((m: any) => m.threatType),
        };
      }
    } catch {
      // Ignore API failure silently
    }
  }

  if (vtKey) {
    try {
      const urlId = Buffer.from(targetUrl)
        .toString('base64')
        .replace(/=/g, '')
        .replace(/\+/g, '-')
        .replace(/\//g, '_');

      const deadline = Date.now() + VT_TIMEOUT_MS;
      const remainingMs = () => Math.max(500, deadline - Date.now());
      let usedExistingReport = false;

      // 1. Check for an existing, recent (< 24h) completed report first
      try {
        const lookupRes = await fetch(
          `https://www.virustotal.com/api/v3/urls/${encodeURIComponent(urlId)}`,
          {
            headers: { 'x-apikey': vtKey },
            signal: AbortSignal.timeout(Math.min(5000, remainingMs())),
          }
        );

        if (lookupRes.ok) {
          const lookupData = await lookupRes.json();
          const urlAttrs = lookupData?.data?.attributes;
          const lastAnalysisDate =
            typeof urlAttrs?.last_analysis_date === 'number' ? urlAttrs.last_analysis_date : 0;
          const nowSec = Math.floor(Date.now() / 1000);
          const ageSec = nowSec - lastAnalysisDate;
          const existingStats = extractVtStats(urlAttrs?.last_analysis_stats);

          if (lastAnalysisDate > 0 && ageSec <= VT_FRESHNESS_WINDOW_SEC && existingStats) {
            usedExistingReport = true;
            const guiId =
              typeof lookupData?.data?.id === 'string' && lookupData.data.id.trim()
                ? lookupData.data.id.trim()
                : urlId;
            const threatCategories = extractVtThreatCategories(
              urlAttrs?.last_analysis_results,
              urlAttrs?.threat_names
            );
            const vendors = extractVtVendors(urlAttrs?.last_analysis_results);
            result.virusTotal = {
              checked: true,
              positives: existingStats.positives,
              total: existingStats.total,
              permalink: `https://www.virustotal.com/gui/url/${guiId}`,
              ...(threatCategories.length > 0 ? { threatCategories } : {}),
              ...(vendors.length > 0 ? { vendors } : {}),
            };
            console.log(
              `[VirusTotal] Using existing report for ${targetUrl} (status: completed, age: ${Math.max(
                0,
                Math.round(ageSec / 60)
              )}m, flagged: ${existingStats.positives}/${existingStats.total})`
            );
          } else if (lastAnalysisDate > 0 && ageSec > VT_FRESHNESS_WINDOW_SEC) {
            console.log(
              `[VirusTotal] Existing report for ${targetUrl} is stale (age: ${Math.round(
                ageSec / 3600
              )}h > 24h); submitting fresh scan`
            );
          } else {
            console.log(
              `[VirusTotal] Existing report for ${targetUrl} has no completed analysis stats; submitting fresh scan`
            );
          }
        } else {
          console.log(
            `[VirusTotal] No existing report for ${targetUrl} (HTTP ${lookupRes.status}); submitting fresh scan`
          );
        }
      } catch (lookupErr: any) {
        console.warn(
          `[VirusTotal] Existing report lookup error for ${targetUrl}: ${
            lookupErr?.message || 'unknown error'
          }; attempting fresh scan`
        );
      }

      // 2. Submit a new scan only if no fresh existing report was found
      if (!usedExistingReport && Date.now() < deadline) {
        const submitRes = await fetch('https://www.virustotal.com/api/v3/urls', {
          method: 'POST',
          headers: {
            'x-apikey': vtKey,
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: new URLSearchParams({ url: targetUrl }).toString(),
          signal: AbortSignal.timeout(Math.min(5000, remainingMs())),
        });

        if (!submitRes.ok) {
          console.warn(
            `[VirusTotal] Fresh scan submission failed for ${targetUrl} (HTTP ${submitRes.status}); treating as unavailable`
          );
        } else {
          const submitData = await submitRes.json();
          const analysisId = submitData?.data?.id;

          if (typeof analysisId !== 'string' || analysisId.length === 0) {
            console.warn(
              `[VirusTotal] Fresh scan submission returned no analysis id for ${targetUrl}; treating as unavailable`
            );
          } else {
            let completed = false;
            let lastStatus = 'unknown';

            // 3. Poll until status is strictly "completed" — never read partial in-progress stats
            while (Date.now() < deadline) {
              const pollRes = await fetch(
                `https://www.virustotal.com/api/v3/analyses/${encodeURIComponent(analysisId)}`,
                {
                  headers: { 'x-apikey': vtKey },
                  signal: AbortSignal.timeout(Math.min(5000, remainingMs())),
                }
              );

              if (!pollRes.ok) {
                console.warn(
                  `[VirusTotal] Fresh scan poll failed for ${targetUrl} (HTTP ${pollRes.status}); treating as unavailable`
                );
                break;
              }

              const pollData = await pollRes.json();
              const attrs = pollData?.data?.attributes;
              if (typeof attrs?.status === 'string') {
                lastStatus = attrs.status;
              }

              if (attrs?.status === 'completed') {
                completed = true;
                const freshStats = extractVtStats(attrs?.stats);
                if (freshStats) {
                  const guiId =
                    typeof pollData?.meta?.url_info?.id === 'string' &&
                    pollData.meta.url_info.id.trim()
                      ? pollData.meta.url_info.id.trim()
                      : urlId;
                  const threatCategories = extractVtThreatCategories(
                    attrs?.results,
                    attrs?.threat_names
                  );
                  const vendors = extractVtVendors(attrs?.results);
                  result.virusTotal = {
                    checked: true,
                    positives: freshStats.positives,
                    total: freshStats.total,
                    permalink: `https://www.virustotal.com/gui/url/${guiId}`,
                    ...(threatCategories.length > 0 ? { threatCategories } : {}),
                    ...(vendors.length > 0 ? { vendors } : {}),
                  };
                  console.log(
                    `[VirusTotal] Fresh scan completed for ${targetUrl} (status: completed, flagged: ${freshStats.positives}/${freshStats.total})`
                  );
                } else {
                  console.warn(
                    `[VirusTotal] Fresh scan completed for ${targetUrl} without valid stats; treating as unavailable`
                  );
                }
                break;
              }

              const sleepMs = Math.min(1500, deadline - Date.now());
              if (sleepMs <= 0) break;
              await new Promise((resolve) => setTimeout(resolve, sleepMs));
            }

            if (!completed) {
              console.warn(
                `[VirusTotal] Fresh scan timed out for ${targetUrl} (last status: ${lastStatus}); treating as unavailable`
              );
            }
          }
        }
      }
    } catch (vtErr: any) {
      console.warn(
        `[VirusTotal] Check unavailable for ${targetUrl}: ${vtErr?.message || 'request failed'}`
      );
    }
  }

  return Object.keys(result).length > 0 ? result : undefined;
}
