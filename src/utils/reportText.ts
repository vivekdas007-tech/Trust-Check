import type { FullScanReport, ScoreReason } from '../types.ts';

const ENGLISH_MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const IST_TIME_ZONE = 'Asia/Kolkata';

const istPartsFormatter = new Intl.DateTimeFormat('en-US', {
  timeZone: IST_TIME_ZONE,
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: '2-digit',
  hour12: false,
});

/**
 * Parses timestamps consistently as UTC when timezone offset/Z is omitted
 * (for example SQLite CURRENT_TIMESTAMP "YYYY-MM-DD HH:MM:SS").
 */
export function parseUtcTimestamp(input: string | null | undefined): Date | null {
  if (!input) return null;
  const raw = input.trim();
  if (!raw) return null;

  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    const d = new Date(`${raw}T00:00:00Z`);
    return isNaN(d.getTime()) ? null : d;
  }

  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(raw)) {
    const d = new Date(`${raw.replace(' ', 'T')}Z`);
    return isNaN(d.getTime()) ? null : d;
  }

  const d = new Date(raw);
  return isNaN(d.getTime()) ? null : d;
}

function getIstParts(date: Date): {
  day: number;
  monthIndex: number;
  year: number;
  hour24: number;
  minute: string;
} {
  const parts = istPartsFormatter.formatToParts(date);
  const lookup: Record<string, string> = {};
  for (const part of parts) {
    if (part.type !== 'literal') {
      lookup[part.type] = part.value;
    }
  }

  const year = parseInt(lookup.year || '0', 10);
  const monthIndex = Math.max(0, Math.min(11, parseInt(lookup.month || '1', 10) - 1));
  const day = parseInt(lookup.day || '1', 10);
  const rawHour = parseInt(lookup.hour || '0', 10);
  const hour24 = rawHour === 24 ? 0 : rawHour;
  const minute = (lookup.minute || '00').padStart(2, '0');

  return { day, monthIndex, year, hour24, minute };
}

/**
 * Trims a string only for ultra-compact step chips outside the full report.
 */
export function limitWords(input: string, maxWords: number = 12): string {
  const cleaned = input.trim().replace(/\s+/g, ' ');
  if (!cleaned) return '';
  const words = cleaned.split(' ');
  if (words.length <= maxWords) {
    return cleaned;
  }
  const sliced = words.slice(0, maxWords).join(' ').replace(/[,;:\-]+$/, '');
  return sliced.endsWith('.') ? sliced : `${sliced}...`;
}

/**
 * Fixed English date format in IST: "3 December 2026" (never uses browser locale).
 */
export function formatEnglishDate(iso: string | null | undefined): string {
  if (!iso) return 'N/A';
  const d = parseUtcTimestamp(iso);
  if (!d) return iso;
  const { day, monthIndex, year } = getIstParts(d);
  return `${day} ${ENGLISH_MONTHS[monthIndex]} ${year}`;
}

/**
 * Fixed English date & time format in IST: "3 December 2026, 4:25 PM IST" (never uses browser locale).
 */
export function formatEnglishDateTime(iso: string | null | undefined): string {
  if (!iso) return 'N/A';
  const d = parseUtcTimestamp(iso);
  if (!d) return iso;
  const { day, monthIndex, year, hour24, minute } = getIstParts(d);
  const period = hour24 >= 12 ? 'PM' : 'AM';
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${day} ${ENGLISH_MONTHS[monthIndex]} ${year}, ${hour12}:${minute} ${period} IST`;
}

/**
 * Returns YYYY-MM-DD in IST for report export filenames.
 */
export function formatIstFileDate(iso: string | null | undefined): string {
  const d = parseUtcTimestamp(iso) || new Date();
  const { day, monthIndex, year } = getIstParts(d);
  const mm = String(monthIndex + 1).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  return `${year}-${mm}-${dd}`;
}

/**
 * Formats a duration in days:
 * - Under 365 days: "83 days" ("1 day" singular)
 * - 365 days or more: "2 years 34 days" (or "2 years" / "1 year" when no leftover days)
 * - Calculates by calendar years and leftover days when exact start and end dates are known.
 */
export function formatDuration(
  days: number | null | undefined,
  startDate?: string | null,
  endDate?: string | null
): string {
  if (startDate) {
    const start = parseUtcTimestamp(startDate);
    const end = endDate ? parseUtcTimestamp(endDate) : new Date();
    if (start && end) {
      const sY = start.getUTCFullYear();
      const sM = start.getUTCMonth();
      const sD = start.getUTCDate();

      const eY = end.getUTCFullYear();
      const eM = end.getUTCMonth();
      const eD = end.getUTCDate();

      const startDay = Date.UTC(sY, sM, sD);
      const endDay = Date.UTC(eY, eM, eD);

      if (endDay <= startDay) {
        return '0 days';
      }

      let years = eY - sY;
      const daysInTargetMonth = new Date(Date.UTC(eY, sM + 1, 0)).getUTCDate();
      let anniversary = Date.UTC(eY, sM, Math.min(sD, daysInTargetMonth));

      if (endDay < anniversary) {
        years -= 1;
        const daysInPrevMonth = new Date(Date.UTC(eY - 1, sM + 1, 0)).getUTCDate();
        anniversary = Date.UTC(eY - 1, sM, Math.min(sD, daysInPrevMonth));
      }

      if (years <= 0) {
        const totalDays = Math.max(0, Math.round((endDay - startDay) / 86400000));
        return `${totalDays} ${totalDays === 1 ? 'day' : 'days'}`;
      }

      const remainingDays = Math.max(0, Math.round((endDay - anniversary) / 86400000));
      const yearLabel = `${years} ${years === 1 ? 'year' : 'years'}`;
      if (remainingDays === 0) {
        return yearLabel;
      }
      const dayLabel = `${remainingDays} ${remainingDays === 1 ? 'day' : 'days'}`;
      return `${yearLabel} ${dayLabel}`;
    }
  }

  if (days === null || days === undefined || isNaN(days)) return 'Unavailable';
  const safeDays = Math.max(0, Math.floor(days));
  if (safeDays < 365) {
    return `${safeDays} ${safeDays === 1 ? 'day' : 'days'}`;
  }
  const years = Math.floor(safeDays / 365);
  const remainingDays = safeDays % 365;
  const yearLabel = `${years} ${years === 1 ? 'year' : 'years'}`;
  if (remainingDays === 0) {
    return yearLabel;
  }
  return `${yearLabel} ${remainingDays} ${remainingDays === 1 ? 'day' : 'days'}`;
}

export function formatDomainAge(
  ageDays: number | null,
  createdDate?: string | null,
  referenceDate?: string | null
): string {
  return formatDuration(ageDays, createdDate, referenceDate);
}

export function getVerdictExplanation(report: FullScanReport): string {
  switch (report.verdict) {
    case 'Safe':
      return 'No serious warning signs turned up during these checks. Treat a low score as a helpful clue rather than proof, and check twice before entering passwords or payment details.';
    case 'Suspicious':
      return 'This scan picked up warning signs or missing server protections. Review the flagged items below carefully before entering personal or financial information.';
    case 'Dangerous':
      return 'This site triggered serious warning signs such as brand lookalikes, an invalid certificate, a newly created domain, or community abuse reports. Avoid signing in, downloading files, or paying on this page.';
  }
}

export function getThreatDatabaseSummary(positives: number): string {
  if (positives >= 10) {
    return 'This URL has been widely flagged as malicious by security vendors on VirusTotal.';
  }
  if (positives >= 3) {
    return 'This URL has been flagged by multiple security vendors on VirusTotal.';
  }
  if (positives > 0) {
    return 'This URL has been flagged by a small number of security vendors on VirusTotal. Treat with caution.';
  }
  return 'No known threats found on VirusTotal for this URL.';
}

export function getReasonTitle(reason: ScoreReason): string {
  if (reason.title === 'VirusTotal Antivirus Engine Detections') {
    return 'Threat Database Check';
  }
  return reason.title;
}

export function getReasonDescription(reason: ScoreReason, report: FullScanReport): string {
  if (reason.title === 'Expired TLS Certificate' && report.certificate.validTo) {
    return `Certificate expired on ${formatEnglishDate(report.certificate.validTo)}. Secure communications cannot be guaranteed.`;
  }
  if (reason.title === 'Certificate Imminent Expiration' && report.certificate.daysRemaining !== null) {
    const remainingText = formatDuration(
      Math.max(0, report.certificate.daysRemaining),
      report.scannedAt,
      report.certificate.validTo
    );
    return `Certificate will expire in only ${remainingText}.`;
  }
  if (reason.title === 'Newly Registered Domain (< 30 days)' && report.domainInfo.ageDays !== null) {
    const ageText = formatDuration(
      report.domainInfo.ageDays,
      report.domainInfo.createdDate,
      report.scannedAt
    );
    return `Domain was registered ${ageText} ago. Very new domains are frequently used for short-lived phishing campaigns.`;
  }
  if (reason.title === 'Recent Domain Registration (< 90 days)' && report.domainInfo.ageDays !== null) {
    const ageText = formatDuration(
      report.domainInfo.ageDays,
      report.domainInfo.createdDate,
      report.scannedAt
    );
    return `Domain is ${ageText} old, giving it limited public history.`;
  }
  if (
    reason.title === 'Threat Database Check' ||
    reason.title === 'VirusTotal Antivirus Engine Detections'
  ) {
    if (report.externalThreats?.virusTotal) {
      return getThreatDatabaseSummary(report.externalThreats.virusTotal.positives);
    }
    return 'This URL has been flagged by security vendors on VirusTotal. Treat with caution.';
  }
  return reason.description;
}

export function getReasonGuidance(reason: ScoreReason): string {
  switch (reason.title) {
    case 'Deceptive Brand Impersonation':
      return 'A well-known brand name sits inside a subdomain or prefixed host controlled by someone else. Do not sign in or pay here, and visit the real brand site from your own bookmark.';
    case 'Brand Typosquatting Match':
      return 'The domain spelling is very close to a recognized brand, which is a common way to catch people who misread a link. Check every letter in the address bar before trusting the page.';
    case 'Raw IP Address Host':
      return 'Public websites normally use a registered domain name rather than a bare numeric IP address. Do not enter login details or payment information on a site hosted directly on an IP.';
    case 'Host Obfuscation "@" Character':
      return 'Browsers read everything before an "@" symbol as user info, so the real destination comes after it. Check the domain at the end of the address carefully before opening it.';
    case 'Internationalized Homoglyph / Punycode':
      return 'Punycode (xn--) encodes non-ASCII letters that can visually copy familiar Latin characters. Check the exact address carefully to make sure it is the site you intended to visit.';
    case 'Security-Sensitive Lure Keywords':
      return 'Words such as login, verify, or billing appear in links sent with fake account alerts. Open the service independently through your own bookmark instead of following an unexpected link.';
    case 'Excessive Subdomain Nesting':
      return 'Chaining several subdomains can push the real root domain out of view on smaller screens. Look at the domain right before the first slash to see who controls the site.';
    case 'Non-Standard Service Port':
      return 'Regular web traffic runs on port 80 or port 443, while unusual ports often point to test services or unverified hosts. Only proceed if you expected that specific port.';
    case 'Excessive URL Length':
      return 'Very long links are sometimes used to hide tracking payloads or distract from the host name. Inspect the root domain near the front of the address before trusting the destination.';
    case 'No TLS / HTTPS Service':
      return 'Without TLS encryption on port 443, traffic between your browser and this server is sent in plain text. Never submit passwords, messages, or card details on an unencrypted page.';
    case 'Expired TLS Certificate':
      return 'The site did not renew its certificate on time, so browsers cannot verify that the server is currently maintained or authentic. Leave the page unless you know why it expired.';
    case 'Self-Signed Certificate':
      return 'Anyone can sign their own certificate without proving who owns the domain. Avoid login forms and payment fields on any public website serving a self-signed certificate.';
    case 'Certificate Hostname Mismatch':
      return 'The certificate was issued for a different domain than the one you entered, which signals a misconfiguration or an intercepted connection. Close the page if the mismatch is unexpected.';
    case 'Untrusted Certificate Chain':
      return 'This certificate does not link back to a root authority trusted by public browsers. Treat the connection as unverified and keep sensitive details to yourself.';
    case 'Certificate Imminent Expiration':
      return 'The certificate expires within seven days, which can happen when upkeep lapses or a temporary host is used. Check back carefully before relying on this site for sensitive accounts.';
    case 'No HTTPS Enforcement':
      return 'Requests sent over plain HTTP do not automatically switch to encrypted HTTPS. Make sure the address bar starts with https before entering any personal data.';
    case 'Missing HSTS Header':
      return 'Without HSTS, a first visit over HTTP can leave room for someone on the network to downgrade the connection. Verify the https prefix in your browser rather than relying on an automatic upgrade.';
    case 'Missing Content Security Policy (CSP)':
      return 'The server does not restrict which scripts your browser can load and run on the page. Many normal sites skip CSP, though having it reduces the impact if malicious code is injected.';
    case 'Missing Clickjacking Defense (X-Frame-Options)':
      return 'This server does not prevent other sites from embedding its pages inside a hidden frame. Be careful interacting with buttons here if you arrived through an unfamiliar embedded page.';
    case 'Missing MIME-Type Sniffing Defense':
      return 'Without X-Content-Type-Options set to nosniff, a browser might misread the type of a downloaded or embedded file. This is a server configuration detail rather than something you need to fix locally.';
    case 'Newly Registered Domain (< 30 days)':
      return 'Fake pages are often registered shortly before an attack because new domains have no history yet. Be careful with any login form, download, or checkout page on a domain this young.';
    case 'Recent Domain Registration (< 90 days)':
      return 'A domain created within the past three months has a short public track record. Look for independent proof of who runs the site before sharing personal details.';
    case 'Multiple Abuse Reports in Threat Database':
      return 'Several visitors have logged abuse reports against this domain in TrustCheck. Avoid signing in, downloading files, or sending money on this site.';
    case 'Community Abuse Reports Present':
      return 'More than one visitor reported suspicious activity on this domain. Read the report categories and notes below before trusting anything on the page.';
    case 'Single User Incident Report':
      return 'One visitor submitted an abuse report for this domain. Verify the organization through a separate official channel before entering personal data.';
    case 'Google Safe Browsing Blacklist Match':
      return 'Google Safe Browsing flagged this link as unsafe due to phishing or malware indicators. Close the page and do not run downloads or enter credentials.';
    case 'Threat Database Check':
    case 'VirusTotal Antivirus Engine Detections':
      return 'Security vendors checked on VirusTotal flagged this URL for potential malicious or deceptive activity. Stay away from this link and avoid entering account details.';
    default:
      return 'This check noticed an anomaly that raises overall risk for visitors. Review the technical details below before sharing personal information.';
  }
}

/**
 * All section descriptions stay <= 130 characters so they always fit within 2 lines on desktop.
 */
export function getUrlSectionExplanation(report: FullScanReport): string {
  const { urlAnalysis } = report;
  if (urlAnalysis.brandLookalike) {
    return `Checked host, subdomains, and keywords. Domain mimics ${urlAnalysis.brandLookalike.matchedBrand}, which signals possible impersonation.`;
  }
  if (urlAnalysis.isIpHost) {
    return 'Checked host format, port, and keywords. Link points to a raw IP instead of a domain name, so treat it carefully.';
  }
  if (urlAnalysis.flags.length > 0) {
    const count = urlAnalysis.flags.length;
    return `Checked structure, port, encoding, and keywords. Found ${count} warning${count === 1 ? '' : 's'}. Inspect the domain carefully.`;
  }
  return 'Checked structure, subdomains, port, encoding, and keywords for phishing tricks. Nothing deceptive found in this address.';
}

export function getCertSectionExplanation(report: FullScanReport): string {
  const { certificate } = report;
  if (!certificate.hasTls) {
    return 'Checked port 443 for a TLS certificate, and none answered. Traffic is unencrypted and server identity is unverified.';
  }
  const issues: string[] = [];
  if (certificate.isExpired) issues.push('expired');
  if (certificate.selfSigned) issues.push('self-signed');
  if (!certificate.hostnameMatch) issues.push('hostname mismatch');
  if (!certificate.isTrustedChain && !certificate.selfSigned) issues.push('untrusted chain');

  if (issues.length > 0) {
    return `Read server certificate: ${issues.join(', ')}. Identity is unverified, so avoid passwords or payments here.`;
  }
  if (certificate.isShortLived && certificate.daysRemaining !== null) {
    const remainingText = formatDuration(
      Math.max(0, certificate.daysRemaining),
      report.scannedAt,
      certificate.validTo
    );
    return `Certificate is trusted and matches this host, though it expires in ${remainingText}. Check site upkeep.`;
  }
  return 'Read TLS certificate from port 443. It is valid, matches this host, and chains to a trusted Certificate Authority.';
}

export function getHeadersSectionExplanation(report: FullScanReport): string {
  const { securityHeaders } = report;
  if (securityHeaders.redirectChain.length === 0) {
    return 'Could not connect to inspect HTTP security headers or redirects. Verify that the server is reachable.';
  }
  const presentCount = [
    securityHeaders.headers.hsts,
    securityHeaders.headers.csp,
    securityHeaders.headers.xFrameOptions,
    securityHeaders.headers.xContentTypeOptions,
    securityHeaders.headers.referrerPolicy,
  ].filter((h) => h.present).length;

  const redirectHops = securityHeaders.redirectChain.filter((hop) => Boolean(hop.to)).length;

  if (!securityHeaders.redirectsToHttps && !securityHeaders.finalUrl.startsWith('https://')) {
    return `Plain HTTP did not upgrade to HTTPS, and ${presentCount} of 5 defensive headers are set. Session protection is weak.`;
  }
  if (presentCount === 5) {
    return 'Followed redirects to HTTPS and found all 5 defensive security headers present on the server response.';
  }
  const hopPrefix =
    redirectHops > 0
      ? `Followed ${redirectHops} ${redirectHops === 1 ? 'redirect' : 'redirects'} to HTTPS, and `
      : 'Checked HTTPS redirects, and ';
  return `${hopPrefix}${presentCount} of 5 security headers are set. Missing headers reduce script and framing defense.`;
}

export function getDomainSectionExplanation(report: FullScanReport): string {
  const { domainInfo } = report;
  if (domainInfo.ageDays === null) {
    return 'Queried public RDAP registries, though no creation date was returned. Domain history cannot be verified here.';
  }
  const ageText = formatDomainAge(domainInfo.ageDays, domainInfo.createdDate, report.scannedAt);
  if (domainInfo.isYoungDomain) {
    return `Registered ${ageText} ago via RDAP. Very new domains carry higher risk, so verify before entering details.`;
  }
  if (domainInfo.ageDays < 90) {
    return `Registered ${ageText} ago via RDAP, under three months old. Confirm who operates this site before trusting it.`;
  }
  return `Queried RDAP registries: registered ${ageText} ago. Age adds context, though it never proves a site is safe.`;
}

export function getCommunityScoreImpact(report: FullScanReport): number {
  if (typeof report.communityReputation.scoreImpact === 'number') {
    return report.communityReputation.scoreImpact;
  }
  const driver = report.reasons.find((r) => r.category === 'Community');
  if (driver) {
    return driver.scoreImpact;
  }
  const count = report.communityReputation.reportCount;
  if (count >= 10) return 35;
  if (count >= 5) return 22;
  if (count >= 2) return 12;
  if (count === 1) return 5;
  return 0;
}

export function getCommunitySectionExplanation(report: FullScanReport): string {
  const { communityReputation } = report;
  const count = communityReputation.reportCount;
  const impact = getCommunityScoreImpact(report);
  const reportLabel = `${count} community ${count === 1 ? 'report' : 'reports'}`;
  const pointLabel = `${impact} ${impact === 1 ? 'point' : 'points'}`;

  if (count === 0) {
    return `${reportLabel}, contributing ${pointLabel} to the risk score. Checked our local database and found no visitor abuse reports for this domain.`;
  }
  if (count >= 10) {
    return `${reportLabel}, contributing ${pointLabel} to the risk score (capped at 35 points). Review the categories and notes before trusting it.`;
  }
  return `${reportLabel}, contributing ${pointLabel} to the risk score. Review the categories and notes before trusting it.`;
}

export function getExternalSectionExplanation(report: FullScanReport): string {
  const ext = report.externalThreats;
  if (!ext) return '';
  const hasThreat = Boolean(
    ext.googleSafeBrowsing?.hasThreat || (ext.virusTotal && ext.virusTotal.positives > 0)
  );
  if (hasThreat) {
    return 'Checked VirusTotal threat intelligence and found active security warnings for this link. Avoid opening it or entering details.';
  }
  return 'Checked VirusTotal threat intelligence and found no known threats listed right now.';
}

export function getVirusTotalReportUrl(report: FullScanReport): string | null {
  const vt = report.externalThreats?.virusTotal;
  if (!vt) return null;
  if (vt.permalink && /^https?:\/\//i.test(vt.permalink)) {
    return vt.permalink;
  }
  try {
    const bytes = new TextEncoder().encode(report.url);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 =
      typeof btoa === 'function'
        ? btoa(binary)
        : Buffer.from(report.url).toString('base64');
    const urlId = base64.replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
    return `https://www.virustotal.com/gui/url/${urlId}`;
  } catch {
    return null;
  }
}

export function getThreatCriticalBreachesText(report: FullScanReport): string {
  const ext = report.externalThreats;
  const vt = ext?.virusTotal;
  const gsb = ext?.googleSafeBrowsing;

  const breachNames: string[] = [];
  if (vt?.threatCategories?.length) {
    for (const cat of vt.threatCategories) {
      if (!breachNames.includes(cat)) breachNames.push(cat);
    }
  }
  if (gsb?.hasThreat && gsb.threats.length > 0) {
    for (const t of gsb.threats) {
      const formatted = t
        .toLowerCase()
        .replace(/_/g, ' ')
        .replace(/\b\w/g, (ch) => ch.toUpperCase());
      if (!breachNames.includes(formatted)) breachNames.push(formatted);
    }
  }

  const trimmed = breachNames.slice(0, 4);
  if (trimmed.length > 0) {
    return trimmed.join(', ');
  }

  if (vt && vt.positives >= 3) {
    return 'Malicious, Phishing / Malware';
  }
  if (vt && vt.positives > 0) {
    return 'Suspicious';
  }
  return 'None detected';
}

export function getThreatUserDoGuidance(report: FullScanReport): string {
  const ext = report.externalThreats;
  const hasThreatFlag = Boolean(
    ext?.googleSafeBrowsing?.hasThreat ||
      (ext?.virusTotal && ext.virusTotal.positives > 0) ||
      report.verdict !== 'Safe'
  );

  if (hasThreatFlag) {
    return [
      '• Open the official site via a trusted bookmark instead.',
      '• Change your password and enable 2FA if you signed in.',
      '• Run a security scan if you downloaded any file.',
    ].join('\n');
  }

  return [
    '• Verify the exact domain spelling before signing in.',
    '• Keep two-factor authentication (2FA) enabled.',
    '• Check the certificate and domain age sections above.',
  ].join('\n');
}

export function getThreatUserDontGuidance(report: FullScanReport): string {
  const ext = report.externalThreats;
  const hasThreatFlag = Boolean(
    ext?.googleSafeBrowsing?.hasThreat ||
      (ext?.virusTotal && ext.virusTotal.positives > 0) ||
      report.verdict !== 'Safe'
  );

  if (hasThreatFlag) {
    return [
      '• Do not enter passwords, OTPs, or payment details.',
      '• Do not download or open any files from this link.',
      '• Do not bypass browser security warnings.',
    ].join('\n');
  }

  return [
    '• Do not assume a clean check guarantees safety.',
    '• Do not reuse passwords across different sites.',
    '• Do not download unexpected files or installers.',
  ].join('\n');
}
