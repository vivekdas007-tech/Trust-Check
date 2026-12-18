import type {
  UrlAnalysisResult,
  CertValidationResult,
  HeaderAuditResult,
  DomainInfoResult,
  CommunityReputationResult,
  ExternalThreatResult,
  ScoreReason,
  Verdict,
} from './types.js';
import { formatDuration, formatEnglishDate } from './dateFormat.js';

/**
 * ============================================================================
 * TRUSTCHECK RISK SCORING ENGINE
 * ============================================================================
 * 
 * Objective:
 * Calculates an aggregate Risk Score from 0 to 100 based on deterministic,
 * weighted security rules evaluated across 5 core dimensions:
 * 
 * 1. URL Analysis (brand impersonation, IP hosts, homoglyphs, phishing lures)
 * 2. TLS/SSL Certificate Validation (authenticity, expiration, SAN match)
 * 3. HTTP Security Headers & Redirection (HSTS, CSP, XFO, XCTO, HTTP->HTTPS)
 * 4. Domain Age & Registration via RDAP (infant domains < 30 days)
 * 5. Community Threat Intelligence (verified user abuse reports)
 * 6. (Optional) Upstream threat feeds (Google Safe Browsing, VirusTotal)
 * 
 * Verdict Classification:
 * - 0  to 29 : SAFE        (Standard, trusted web properties)
 * - 30 to 69 : SUSPICIOUS  (Anomalies, missing defenses, or moderate risk indicators)
 * - 70 to 100: DANGEROUS   (Critical compromises, active scams, or invalid identity)
 * ============================================================================
 */

export interface ScoringOutput {
  score: number;
  verdict: Verdict;
  reasons: ScoreReason[];
}

export function getCommunityReportPenalty(reportCount: number): number {
  if (reportCount >= 10) return 35;
  if (reportCount >= 5) return 22;
  if (reportCount >= 2) return 12;
  if (reportCount === 1) return 5;
  return 0;
}

export function getVirusTotalPenalty(positives: number): number {
  if (positives >= 10) return 80;
  if (positives >= 5) return 65;
  if (positives >= 3) return 50;
  if (positives === 2) return 30;
  if (positives === 1) return 15;
  return 0;
}

function getThreatDatabaseSummaryText(positives: number): string {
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

export function calculateRiskScore(
  urlAnalysis: UrlAnalysisResult,
  cert: CertValidationResult,
  headers: HeaderAuditResult,
  domainInfo: DomainInfoResult,
  community: CommunityReputationResult,
  external?: ExternalThreatResult
): ScoringOutput {
  let score = 0;
  const reasons: ScoreReason[] = [];

  // ==========================================================================
  // RULE SET 1: URL STRUCTURE & BRAND INTEGRITY
  // ==========================================================================
  if (urlAnalysis.brandLookalike) {
    const isSubdomain = urlAnalysis.brandLookalike.type === 'subdomain_deception';
    const impact = 65;
    score += impact;
    reasons.push({
      title: isSubdomain ? 'Deceptive Brand Impersonation' : 'Brand Typosquatting Match',
      description: `Domain mimics "${urlAnalysis.brandLookalike.matchedBrand}" using ${
        isSubdomain ? 'misleading host prefixing' : `an edit-distance of ${urlAnalysis.brandLookalike.distance}`
      }.`,
      severity: 'High',
      category: 'URL',
      scoreImpact: impact,
    });
  }

  if (urlAnalysis.isIpHost) {
    const impact = 40;
    score += impact;
    reasons.push({
      title: 'Raw IP Address Host',
      description: 'Site is served directly from an IP address rather than a registered domain name.',
      severity: 'High',
      category: 'URL',
      scoreImpact: impact,
    });
  }

  if (urlAnalysis.hasAtSymbol) {
    const impact = 45;
    score += impact;
    reasons.push({
      title: 'Host Obfuscation "@" Character',
      description: 'The URL contains an "@" symbol, which browsers interpret as userinfo, obscuring the true destination.',
      severity: 'High',
      category: 'URL',
      scoreImpact: impact,
    });
  }

  if (urlAnalysis.hasPunycode) {
    const impact = 35;
    score += impact;
    reasons.push({
      title: 'Internationalized Homoglyph / Punycode',
      description: 'Domain utilizes Punycode (xn--) or non-ASCII characters, frequently deployed in visually identical spoof attacks.',
      severity: 'Medium',
      category: 'URL',
      scoreImpact: impact,
    });
  }

  if (urlAnalysis.suspiciousKeywords.length > 0) {
    const impact = Math.min(25, urlAnalysis.suspiciousKeywords.length * 10);
    score += impact;
    reasons.push({
      title: 'Security-Sensitive Lure Keywords',
      description: `URL contains sensitive authentication or account keywords (${urlAnalysis.suspiciousKeywords.slice(0, 4).join(', ')}).`,
      severity: 'Medium',
      category: 'URL',
      scoreImpact: impact,
    });
  }

  if (urlAnalysis.excessiveSubdomains) {
    const impact = 15;
    score += impact;
    reasons.push({
      title: 'Excessive Subdomain Nesting',
      description: `Domain has ${urlAnalysis.subdomainCount} subdomains, which is common in evasive CDN redirection tricks.`,
      severity: 'Medium',
      category: 'URL',
      scoreImpact: impact,
    });
  }

  if (urlAnalysis.nonStandardPort !== null) {
    const impact = 20;
    score += impact;
    reasons.push({
      title: 'Non-Standard Service Port',
      description: `Connection targets port ${urlAnalysis.nonStandardPort} rather than standard HTTP (80) or HTTPS (443).`,
      severity: 'Medium',
      category: 'URL',
      scoreImpact: impact,
    });
  }

  if (urlAnalysis.excessiveLength) {
    const impact = 10;
    score += impact;
    reasons.push({
      title: 'Excessive URL Length',
      description: `URL is ${urlAnalysis.urlLength} characters long, often indicating payload stuffing or evasion techniques.`,
      severity: 'Low',
      category: 'URL',
      scoreImpact: impact,
    });
  }

  // ==========================================================================
  // RULE SET 2: CERTIFICATE VALIDATION (TLS / SSL)
  // ==========================================================================
  if (!cert.hasTls) {
    const impact = 35;
    score += impact;
    reasons.push({
      title: 'No TLS / HTTPS Service',
      description: 'The host does not support encrypted TLS connections on port 443, so data is transmitted in cleartext.',
      severity: 'Medium',
      category: 'Certificate',
      scoreImpact: impact,
    });
  } else {
    if (cert.isExpired) {
      const impact = 50;
      score += impact;
      reasons.push({
        title: 'Expired TLS Certificate',
        description: `Certificate expired on ${formatEnglishDate(cert.validTo)}. Secure communications cannot be guaranteed.`,
        severity: 'High',
        category: 'Certificate',
        scoreImpact: impact,
      });
    }

    if (cert.selfSigned) {
      const impact = 55;
      score += impact;
      reasons.push({
        title: 'Self-Signed Certificate',
        description: 'Certificate was not signed by a recognized Certificate Authority and is vulnerable to Man-in-the-Middle eavesdropping.',
        severity: 'High',
        category: 'Certificate',
        scoreImpact: impact,
      });
    }

    if (!cert.hostnameMatch) {
      const impact = 60;
      score += impact;
      reasons.push({
        title: 'Certificate Hostname Mismatch',
        description: 'The certificate Subject Alternative Names do not match the requested hostname.',
        severity: 'High',
        category: 'Certificate',
        scoreImpact: impact,
      });
    }

    if (!cert.isTrustedChain && !cert.selfSigned) {
      const impact = 45;
      score += impact;
      reasons.push({
        title: 'Untrusted Certificate Chain',
        description: `Certificate chain could not be verified against public CA trust stores (${cert.error || 'untrusted leaf'}).`,
        severity: 'High',
        category: 'Certificate',
        scoreImpact: impact,
      });
    }

    if (cert.isShortLived && !cert.isExpired) {
      const impact = 15;
      score += impact;
      reasons.push({
        title: 'Certificate Imminent Expiration',
        description: `Certificate will expire in only ${formatDuration(cert.daysRemaining)}.`,
        severity: 'Low',
        category: 'Certificate',
        scoreImpact: impact,
      });
    }
  }

  // ==========================================================================
  // RULE SET 3: SECURITY HEADERS & ENFORCEMENT
  // ==========================================================================
  if (!headers.redirectsToHttps && !headers.finalUrl.startsWith('https://')) {
    const impact = 25;
    score += impact;
    reasons.push({
      title: 'No HTTPS Enforcement',
      description: 'Server accepts plain unencrypted HTTP requests without enforcing an automated redirect to HTTPS.',
      severity: 'Medium',
      category: 'Headers',
      scoreImpact: impact,
    });
  }

  if (headers.finalUrl.startsWith('https://') && !headers.headers.hsts.present) {
    const impact = 10;
    score += impact;
    reasons.push({
      title: 'Missing HSTS Header',
      description: 'HTTP Strict Transport Security is absent, allowing potential SSL-stripping downgrades on first visit.',
      severity: 'Low',
      category: 'Headers',
      scoreImpact: impact,
    });
  }

  if (!headers.headers.csp.present) {
    const impact = 8;
    score += impact;
    reasons.push({
      title: 'Missing Content Security Policy (CSP)',
      description: 'Site lacks CSP defense headers to control script sources and prevent cross-site scripting (XSS).',
      severity: 'Low',
      category: 'Headers',
      scoreImpact: impact,
    });
  }

  if (!headers.headers.xFrameOptions.present && (!headers.headers.csp.value || !headers.headers.csp.value.includes('frame-ancestors'))) {
    const impact = 7;
    score += impact;
    reasons.push({
      title: 'Missing Clickjacking Defense (X-Frame-Options)',
      description: 'Server does not declare X-Frame-Options or frame-ancestors, permitting framing in malicious overlays.',
      severity: 'Low',
      category: 'Headers',
      scoreImpact: impact,
    });
  }

  if (!headers.headers.xContentTypeOptions.present) {
    const impact = 5;
    score += impact;
    reasons.push({
      title: 'Missing MIME-Type Sniffing Defense',
      description: 'X-Content-Type-Options: nosniff is absent, leaving clients susceptible to MIME confusion attacks.',
      severity: 'Low',
      category: 'Headers',
      scoreImpact: impact,
    });
  }

  // ==========================================================================
  // RULE SET 4: DOMAIN REGISTRATION AGE (RDAP)
  // ==========================================================================
  if (domainInfo.isYoungDomain && domainInfo.ageDays !== null) {
    const impact = 50;
    score += impact;
    const ageText = formatDuration(domainInfo.ageDays, domainInfo.createdDate);
    reasons.push({
      title: 'Newly Registered Domain (< 30 days)',
      description: `Domain was created ${ageText} ago. Newly registered domains carry high phishing risk.`,
      severity: 'High',
      category: 'Domain',
      scoreImpact: impact,
    });
  } else if (domainInfo.ageDays !== null && domainInfo.ageDays < 90) {
    const impact = 20;
    score += impact;
    const ageText = formatDuration(domainInfo.ageDays, domainInfo.createdDate);
    reasons.push({
      title: 'Recent Domain Registration (< 90 days)',
      description: `Domain is ${ageText} old. Limited historical reputation on the public web.`,
      severity: 'Medium',
      category: 'Domain',
      scoreImpact: impact,
    });
  }

  // ==========================================================================
  // RULE SET 5: COMMUNITY REPUTATION (SCALED & CAPPED AT +35)
  // ==========================================================================
  const communityPenalty = getCommunityReportPenalty(community.reportCount);
  if (communityPenalty > 0) {
    score += communityPenalty;
    const isClusterFail = community.reportCount >= 5;
    const isModerate = community.reportCount >= 2;
    const isCapped = community.reportCount >= 10;
    const reportWord = community.reportCount === 1 ? 'report' : 'reports';

    reasons.push({
      title: isClusterFail
        ? 'Multiple Abuse Reports in Threat Database'
        : isModerate
        ? 'Community Abuse Reports Present'
        : 'Single User Incident Report',
      description: `${community.reportCount} community ${reportWord}, contributing ${communityPenalty} points to the risk score${
        isCapped ? ' (capped at 35 points)' : ''
      }.`,
      severity: isClusterFail ? 'High' : isModerate ? 'Medium' : 'Low',
      category: 'Community',
      scoreImpact: communityPenalty,
    });
  }

  // ==========================================================================
  // RULE SET 6: OPTIONAL EXTERNAL THREAT FEEDS (IF ENABLED)
  // ==========================================================================
  if (external?.googleSafeBrowsing?.hasThreat) {
    const impact = 80;
    score += impact;
    reasons.push({
      title: 'Google Safe Browsing Blacklist Match',
      description: `Flagged as malicious by Google Safe Browsing: ${external.googleSafeBrowsing.threats.join(', ')}.`,
      severity: 'High',
      category: 'Threat Intel',
      scoreImpact: impact,
    });
  }

  if (external?.virusTotal && external.virusTotal.positives > 0) {
    const impact = getVirusTotalPenalty(external.virusTotal.positives);
    const isMany = external.virusTotal.positives >= 3;
    score += impact;
    reasons.push({
      title: 'Threat Database Check',
      description: getThreatDatabaseSummaryText(external.virusTotal.positives),
      severity: isMany ? 'High' : 'Medium',
      category: 'Threat Intel',
      scoreImpact: impact,
    });
  }

  // Bound score to [0, 100]
  const finalScore = Math.min(100, Math.max(0, score));

  // Determine verdict based on documented thresholds
  let verdict: Verdict = 'Safe';
  if (finalScore >= 70) {
    verdict = 'Dangerous';
  } else if (finalScore >= 30) {
    verdict = 'Suspicious';
  }

  // Sort reasons: High severity first, then Medium, then Low, then by impact
  const severityRank: Record<string, number> = { High: 3, Medium: 2, Low: 1 };
  reasons.sort((a, b) => {
    const rankDiff = (severityRank[b.severity] || 0) - (severityRank[a.severity] || 0);
    if (rankDiff !== 0) return rankDiff;
    return b.scoreImpact - a.scoreImpact;
  });

  return {
    score: finalScore,
    verdict,
    reasons,
  };
}
