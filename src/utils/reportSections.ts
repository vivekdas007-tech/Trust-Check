import type { CheckStatus, FullScanReport } from '../types.ts';
import {
  formatDuration,
  formatEnglishDate,
  getCertSectionExplanation,
  getCommunityScoreImpact,
  getCommunitySectionExplanation,
  getDomainSectionExplanation,
  getExternalSectionExplanation,
  getHeadersSectionExplanation,
  getThreatCriticalBreachesText,
  getThreatDatabaseSummary,
  getThreatUserDoGuidance,
  getThreatUserDontGuidance,
  getUrlSectionExplanation,
  parseUtcTimestamp,
} from './reportText.ts';

export type CellIconKind = 'check' | 'warn' | 'fail';
export type MissingKind = 'missing' | 'unavailable';

export interface ReportFieldCell {
  id: string;
  label: string;
  value: string;
  mono?: boolean;
  fullRow: boolean;
  icon?: CellIconKind;
  missingState?: MissingKind;
  href?: string;
}

export interface ReportFieldGroup {
  title?: string;
  shortCells: ReportFieldCell[];
  fullCells: ReportFieldCell[];
}

export interface BuiltReportSection {
  key: 'url' | 'certificate' | 'headers' | 'domain' | 'community' | 'reputation';
  title: string;
  status?: CheckStatus;
  explanation: string;
  groups: ReportFieldGroup[];
}

const SHORT_CELL_MAX_CHARS = 32;

function isLongValue(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.includes('\n') || trimmed.length > SHORT_CELL_MAX_CHARS;
}

function makeCell(
  id: string,
  label: string,
  value: string,
  options: {
    mono?: boolean;
    forceFullRow?: boolean;
    forceShort?: boolean;
    icon?: CellIconKind;
    missingState?: MissingKind;
    href?: string;
  } = {}
): ReportFieldCell {
  // Missing / unavailable fields and explicitly short summary cells stay side-by-side
  const fullRow = options.missingState || options.forceShort
    ? false
    : Boolean(options.forceFullRow) || isLongValue(value);

  return {
    id,
    label,
    value,
    mono: options.mono,
    fullRow,
    icon: options.icon,
    missingState: options.missingState,
    href: options.href,
  };
}

function makeMissingCell(
  id: string,
  label: string,
  kind: MissingKind,
  severity: 'warn' | 'fail' = 'warn',
  fieldNameOverride?: string
): ReportFieldCell {
  const fieldLabel = fieldNameOverride || label;
  return makeCell(id, label, `${fieldLabel} - ${kind}`, {
    icon: severity,
    missingState: kind,
    mono: false,
  });
}

function partitionCells(cells: ReportFieldCell[], title?: string): ReportFieldGroup {
  const shortCells: ReportFieldCell[] = [];
  const fullCells: ReportFieldCell[] = [];

  for (const cell of cells) {
    if (cell.fullRow) {
      fullCells.push(cell);
    } else {
      shortCells.push(cell);
    }
  }

  return { title, shortCells, fullCells };
}

function cleanEntityText(entity: { commonName?: string; organization?: string } | null): string {
  if (!entity) return '';
  const rawCn = entity.commonName?.trim() || '';
  const cn = /^unknown(\s+issuer)?$/i.test(rawCn) ? '' : rawCn;
  const org = entity.organization?.trim() || '';

  if (cn && org && cn.toLowerCase() !== org.toLowerCase()) {
    return `${cn} (${org})`;
  }
  return cn || org;
}

export function buildUrlSection(report: FullScanReport): BuiltReportSection {
  const ua = report.urlAnalysis;
  const cells: ReportFieldCell[] = [
    makeCell('url-host', 'Host', ua.isIpHost ? 'IP address' : 'Hostname', {
      mono: true,
      icon: ua.isIpHost ? 'fail' : 'check',
    }),
    makeCell(
      'url-length',
      'Length',
      `${ua.urlLength} chars${ua.excessiveLength ? ' (Excessive)' : ''}`,
      {
        mono: true,
        icon: ua.excessiveLength ? 'warn' : 'check',
      }
    ),
    makeCell(
      'url-subdomains',
      'Subdomains',
      `${ua.subdomainCount}${ua.excessiveSubdomains ? ' (Excessive)' : ''}`,
      {
        mono: true,
        icon: ua.excessiveSubdomains ? 'warn' : 'check',
      }
    ),
    makeCell(
      'url-port',
      'Port',
      ua.nonStandardPort !== null ? String(ua.nonStandardPort) : '80 / 443',
      {
        mono: true,
        icon: ua.nonStandardPort !== null ? 'warn' : 'check',
      }
    ),
    makeCell('url-at', '"@" Symbol', ua.hasAtSymbol ? 'Present' : 'None', {
      mono: true,
      icon: ua.hasAtSymbol ? 'fail' : 'check',
    }),
    makeCell('url-punycode', 'Punycode', ua.hasPunycode ? 'Present' : 'None', {
      mono: true,
      icon: ua.hasPunycode ? 'warn' : 'check',
    }),
    makeCell(
      'url-keywords',
      'Keywords',
      ua.suspiciousKeywords.length > 0 ? ua.suspiciousKeywords.join(', ') : 'None',
      {
        mono: true,
        icon: ua.suspiciousKeywords.length > 0 ? 'warn' : 'check',
      }
    ),
    makeCell(
      'url-lookalike',
      'Brand lookalike',
      ua.brandLookalike
        ? `${ua.brandLookalike.matchedBrand} (${
            ua.brandLookalike.type === 'subdomain_deception'
              ? 'Subdomain deception'
              : `Distance ${ua.brandLookalike.distance}`
          })`
        : 'None detected',
      {
        mono: true,
        icon: ua.brandLookalike ? 'fail' : 'check',
      }
    ),
  ];

  if (ua.flags.length > 0) {
    cells.push(
      makeCell('url-flags', 'Flags', ua.flags.join('\n'), {
        forceFullRow: true,
        icon: ua.status === 'fail' ? 'fail' : 'warn',
      })
    );
  }

  return {
    key: 'url',
    title: '1. URL analysis',
    status: ua.status,
    explanation: getUrlSectionExplanation(report),
    groups: [partitionCells(cells)],
  };
}

export function buildCertificateSection(report: FullScanReport): BuiltReportSection {
  const cert = report.certificate;
  const cells: ReportFieldCell[] = [];

  if (!cert.hasTls) {
    const tlsLookupFailed = Boolean(
      cert.error && /timed out|timeout|etimedout|eai_again|enotfound|econnreset/i.test(cert.error)
    );
    cells.push(
      makeMissingCell(
        'cert-tls',
        'TLS certificate',
        tlsLookupFailed ? 'unavailable' : 'missing',
        'fail'
      )
    );
    if (cert.error) {
      cells.push(
        makeCell('cert-error', 'Details', cert.error, {
          mono: true,
        })
      );
    }
    if (cert.flags.length > 0) {
      cells.push(
        makeCell('cert-flags', 'Flags', cert.flags.join('\n'), {
          forceFullRow: true,
          icon: 'fail',
        })
      );
    }

    return {
      key: 'certificate',
      title: '2. TLS certificate',
      status: cert.status,
      explanation: getCertSectionExplanation(report),
      groups: [partitionCells(cells)],
    };
  }

  cells.push(makeCell('cert-tls', 'TLS service', 'Supported', { icon: 'check' }));
  cells.push(
    makeCell('cert-chain', 'Chain', cert.isTrustedChain ? 'Trusted CA' : 'Untrusted', {
      icon: cert.isTrustedChain ? 'check' : 'fail',
    })
  );
  cells.push(
    makeCell('cert-hostname', 'Hostname match', cert.hostnameMatch ? 'Match' : 'Mismatch', {
      icon: cert.hostnameMatch ? 'check' : 'fail',
    })
  );
  cells.push(
    makeCell('cert-self-signed', 'Self-signed', cert.selfSigned ? 'Yes' : 'No', {
      icon: cert.selfSigned ? 'fail' : 'check',
    })
  );

  if (cert.daysRemaining === null) {
    cells.push(makeMissingCell('cert-days-left', 'Days left', 'missing', 'warn'));
  } else if (cert.isExpired || cert.daysRemaining < 0) {
    const expiredAgo = formatDuration(
      Math.abs(cert.daysRemaining),
      cert.validTo,
      report.scannedAt
    );
    cells.push(
      makeCell('cert-days-left', 'Days left', `Expired ${expiredAgo} ago`, {
        mono: true,
        icon: 'fail',
      })
    );
  } else {
    const leftText = formatDuration(cert.daysRemaining, report.scannedAt, cert.validTo);
    cells.push(
      makeCell('cert-days-left', 'Days left', leftText, {
        mono: true,
        icon: cert.isShortLived ? 'warn' : 'check',
      })
    );
  }

  const fromDate = parseUtcTimestamp(cert.validFrom);
  const toDate = parseUtcTimestamp(cert.validTo);
  if (fromDate && toDate) {
    const totalDays = Math.max(
      0,
      Math.round((toDate.getTime() - fromDate.getTime()) / 86400000)
    );
    cells.push(
      makeCell(
        'cert-total-validity',
        'Total validity',
        formatDuration(totalDays, cert.validFrom, cert.validTo),
        { mono: true }
      )
    );
  } else {
    cells.push(makeMissingCell('cert-total-validity', 'Total validity', 'missing', 'warn'));
  }

  if (cert.validFrom) {
    cells.push(
      makeCell('cert-valid-from', 'Valid from', formatEnglishDate(cert.validFrom), {
        mono: true,
      })
    );
  } else {
    cells.push(makeMissingCell('cert-valid-from', 'Valid from', 'missing', 'warn'));
  }

  if (cert.validTo) {
    cells.push(
      makeCell('cert-valid-to', 'Valid to', formatEnglishDate(cert.validTo), {
        mono: true,
      })
    );
  } else {
    cells.push(makeMissingCell('cert-valid-to', 'Valid to', 'missing', 'warn'));
  }

  const issuerText = cleanEntityText(cert.issuer);
  if (issuerText) {
    cells.push(makeCell('cert-issuer', 'Issuer', issuerText, { mono: true }));
  } else {
    cells.push(makeMissingCell('cert-issuer', 'Issuer', 'missing', 'warn'));
  }

  const subjectText = cleanEntityText(cert.subject);
  if (subjectText) {
    cells.push(makeCell('cert-subject', 'Subject', subjectText, { mono: true }));
  } else {
    cells.push(makeMissingCell('cert-subject', 'Subject', 'missing', 'warn'));
  }

  if (cert.subjectAltNames.length > 0) {
    cells.push(
      makeCell(
        'cert-sans',
        `Subject Alt Names (${cert.subjectAltNames.length})`,
        cert.subjectAltNames.join(', '),
        {
          mono: true,
          forceFullRow: cert.subjectAltNames.length > 1,
        }
      )
    );
  } else {
    cells.push(
      makeMissingCell('cert-sans', 'Subject Alt Names', 'missing', 'warn')
    );
  }

  if (cert.flags.length > 0) {
    cells.push(
      makeCell('cert-flags', 'Flags', cert.flags.join('\n'), {
        forceFullRow: true,
        icon: cert.status === 'fail' ? 'fail' : 'warn',
      })
    );
  }

  return {
    key: 'certificate',
    title: '2. TLS certificate',
    status: cert.status,
    explanation: getCertSectionExplanation(report),
    groups: [partitionCells(cells)],
  };
}

type SecurityHeaderKey = 'hsts' | 'csp' | 'xfo' | 'xcto' | 'rp';

function summarizeHeaderValue(
  key: SecurityHeaderKey,
  present: boolean,
  rawValue: string | null
): { text: string; icon: 'check' | 'warn' } {
  if (!present) {
    if (key === 'xcto' && rawValue?.trim()) {
      return { text: 'Not set to nosniff', icon: 'warn' };
    }
    return { text: 'Missing', icon: 'warn' };
  }

  switch (key) {
    case 'hsts': {
      const match = rawValue?.match(/max-age\s*=\s*(\d+)/i);
      if (match) {
        const seconds = parseInt(match[1], 10);
        if (!isNaN(seconds) && seconds >= 86400 && seconds % 86400 === 0) {
          const duration = formatDuration(seconds / 86400);
          return { text: `Enabled, ${duration}`, icon: 'check' };
        }
      }
      return { text: 'Enabled', icon: 'check' };
    }
    case 'csp':
      return { text: 'Configured', icon: 'check' };
    case 'xfo': {
      const match = rawValue?.match(/\b(DENY|SAMEORIGIN)\b/i);
      if (match) {
        return { text: `Set to ${match[1].toUpperCase()}`, icon: 'check' };
      }
      return { text: 'Configured', icon: 'check' };
    }
    case 'xcto':
      return { text: 'Set to nosniff', icon: 'check' };
    case 'rp':
      return { text: 'Configured', icon: 'check' };
  }
}

export function buildHeadersAndRedirectsSection(report: FullScanReport): BuiltReportSection {
  const sh = report.securityHeaders;
  const headersLookupFailed = sh.redirectChain.length === 0;

  const headerDefs: Array<{
    key: SecurityHeaderKey;
    label: string;
    data: { present: boolean; value: string | null };
  }> = [
    {
      key: 'hsts',
      label: 'Strict-Transport-Security',
      data: sh.headers.hsts,
    },
    {
      key: 'csp',
      label: 'Content-Security-Policy',
      data: sh.headers.csp,
    },
    {
      key: 'xfo',
      label: 'X-Frame-Options',
      data: sh.headers.xFrameOptions,
    },
    {
      key: 'xcto',
      label: 'X-Content-Type-Options',
      data: sh.headers.xContentTypeOptions,
    },
    {
      key: 'rp',
      label: 'Referrer-Policy',
      data: sh.headers.referrerPolicy,
    },
  ];

  const headerCells: ReportFieldCell[] = headerDefs.map((item) => {
    if (headersLookupFailed) {
      return makeCell(`hdr-${item.key}`, item.label, 'unavailable', {
        icon: 'warn',
        forceShort: true,
        mono: false,
      });
    }
    if (!item.data.present && !(item.key === 'xcto' && item.data.value?.trim())) {
      return makeCell(`hdr-${item.key}`, item.label, 'missing', {
        icon: 'warn',
        forceShort: true,
        mono: false,
      });
    }
    const summary = summarizeHeaderValue(item.key, item.data.present, item.data.value);
    return makeCell(`hdr-${item.key}`, item.label, summary.text, {
      mono: false,
      forceShort: true,
      icon: summary.icon,
    });
  });

  const redirectCells: ReportFieldCell[] = [];
  if (headersLookupFailed) {
    redirectCells.push(
      makeCell('redir-https', 'HTTP to HTTPS redirect', 'unavailable', {
        icon: 'warn',
        forceShort: true,
        mono: false,
      })
    );
    redirectCells.push(
      makeCell('redir-hops', 'Redirect hops', 'unavailable', {
        icon: 'warn',
        forceShort: true,
        mono: false,
      })
    );
  } else {
    redirectCells.push(
      makeCell(
        'redir-https',
        'HTTP to HTTPS redirect',
        sh.redirectsToHttps ? 'Yes' : 'No',
        {
          icon: sh.redirectsToHttps ? 'check' : 'warn',
        }
      )
    );

    const redirectHops = sh.redirectChain.filter((hop) => Boolean(hop.to)).length;
    if (redirectHops === 0) {
      const protocolLabel = (sh.finalUrl || report.url).startsWith('https://')
        ? 'HTTPS'
        : 'HTTP';
      redirectCells.push(
        makeCell(
          'redir-hops',
          'Redirect hops',
          `No redirects, loads directly over ${protocolLabel}`,
          { mono: false, forceShort: true }
        )
      );
    } else {
      redirectCells.push(
        makeCell(
          'redir-hops',
          'Redirect hops',
          `${redirectHops} ${redirectHops === 1 ? 'hop' : 'hops'}`,
          { mono: true }
        )
      );
    }
  }

  if (sh.finalUrl) {
    redirectCells.push(
      makeCell('redir-final', 'Final destination', sh.finalUrl, {
        mono: true,
      })
    );
  } else {
    redirectCells.push(
      makeCell(
        'redir-final',
        'Final destination',
        headersLookupFailed ? 'unavailable' : 'missing',
        {
          icon: 'warn',
          forceShort: true,
          mono: false,
        }
      )
    );
  }

  return {
    key: 'headers',
    title: '3. Headers and redirects',
    status: sh.status,
    explanation: getHeadersSectionExplanation(report),
    groups: [
      partitionCells(headerCells, 'Security headers'),
      partitionCells(redirectCells, 'Redirects'),
    ],
  };
}

export function buildDomainSection(report: FullScanReport): BuiltReportSection {
  const di = report.domainInfo;
  const rdapFailed = Boolean(
    di.lookupFailed ??
      di.flags.some((f) => /could not be retrieved|failed|timed out/i.test(f))
  );
  const missingKind: MissingKind = rdapFailed ? 'unavailable' : 'missing';

  const cells: ReportFieldCell[] = [
    makeCell('dom-name', 'Domain', di.domain, { mono: true }),
  ];

  if (di.ageDays !== null) {
    const durationText = formatDuration(di.ageDays, di.createdDate, report.scannedAt);
    const value = di.isYoungDomain ? `${durationText} (under 30 days)` : durationText;
    cells.push(
      makeCell('dom-age', 'Domain age', value, {
        mono: true,
        icon: di.isYoungDomain ? 'fail' : di.ageDays < 90 ? 'warn' : 'check',
      })
    );
  } else {
    cells.push(makeMissingCell('dom-age', 'Domain age', missingKind, 'warn'));
  }

  if (di.createdDate) {
    cells.push(
      makeCell('dom-created', 'Registered', formatEnglishDate(di.createdDate), {
        mono: true,
      })
    );
  } else {
    cells.push(makeMissingCell('dom-created', 'Registered', missingKind, 'warn'));
  }

  if (di.expiresDate) {
    cells.push(
      makeCell('dom-expires', 'Expires', formatEnglishDate(di.expiresDate), {
        mono: true,
      })
    );
  } else {
    cells.push(makeMissingCell('dom-expires', 'Expires', missingKind, 'warn'));
  }

  if (di.registrar?.trim()) {
    cells.push(makeCell('dom-registrar', 'Registrar', di.registrar.trim(), { mono: true }));
  } else {
    cells.push(makeMissingCell('dom-registrar', 'Registrar', missingKind, 'warn'));
  }

  if (di.flags.length > 0) {
    cells.push(
      makeCell('dom-flags', 'Flags', di.flags.join('\n'), {
        forceFullRow: true,
        icon: di.status === 'fail' ? 'fail' : 'warn',
      })
    );
  }

  return {
    key: 'domain',
    title: '4. Domain age',
    status: di.status,
    explanation: getDomainSectionExplanation(report),
    groups: [partitionCells(cells)],
  };
}

export function buildCommunitySection(report: FullScanReport): BuiltReportSection {
  const cr = report.communityReputation;
  const scoreImpact = getCommunityScoreImpact(report);
  const cells: ReportFieldCell[] = [
    makeCell('comm-domain', 'Domain', cr.domain, { mono: true }),
    makeCell(
      'comm-count',
      'Reports',
      `${cr.reportCount} community ${cr.reportCount === 1 ? 'report' : 'reports'}`,
      {
        mono: true,
        forceShort: true,
        icon: cr.reportCount === 0 ? 'check' : cr.status === 'fail' ? 'fail' : 'warn',
      }
    ),
    makeCell(
      'comm-impact',
      'Score contribution',
      `+${scoreImpact} ${scoreImpact === 1 ? 'point' : 'points'}${
        cr.reportCount >= 10 ? ' (max cap)' : ''
      }`,
      {
        mono: true,
        forceShort: true,
        icon: cr.reportCount === 0 ? 'check' : cr.status === 'fail' ? 'fail' : 'warn',
      }
    ),
  ];

  const breakdownEntries = Object.entries(cr.categoryBreakdown);
  if (breakdownEntries.length > 0) {
    cells.push(
      makeCell(
        'comm-categories',
        'Category breakdown',
        breakdownEntries.map(([cat, count]) => `${cat}: ${count}`).join(', '),
        {
          mono: true,
          forceFullRow: breakdownEntries.length > 1,
          icon: cr.status === 'fail' ? 'fail' : 'warn',
        }
      )
    );
  }

  if (cr.recentReports.length > 0) {
    const notesText = cr.recentReports
      .map(
        (item) =>
          `${formatEnglishDate(item.createdAt)} (${item.category})${
            item.note ? `: "${item.note}"` : ''
          }`
      )
      .join('\n');
    cells.push(
      makeCell('comm-notes', 'Recent notes', notesText, {
        forceFullRow: true,
      })
    );
  }

  return {
    key: 'community',
    title: '5. Community reports',
    status: cr.status,
    explanation: getCommunitySectionExplanation(report),
    groups: [partitionCells(cells)],
  };
}

export function buildReputationSection(report: FullScanReport): BuiltReportSection | null {
  const ext = report.externalThreats;
  if (!ext || (!ext.googleSafeBrowsing && !ext.virusTotal)) {
    return null;
  }

  const cells: ReportFieldCell[] = [];
  if (ext.googleSafeBrowsing) {
    const gsb = ext.googleSafeBrowsing;
    cells.push(
      makeCell(
        'rep-gsb',
        'Google Safe Browsing',
        gsb.hasThreat ? `Threat: ${gsb.threats.join(', ')}` : 'Clean',
        {
          icon: gsb.hasThreat ? 'fail' : 'check',
        }
      )
    );
  }

  if (ext.virusTotal) {
    const vt = ext.virusTotal;
    cells.push(
      makeCell(
        'rep-vt',
        'Threat database check',
        getThreatDatabaseSummary(vt.positives),
        {
          mono: false,
          forceFullRow: true,
          icon: vt.positives >= 3 ? 'fail' : vt.positives > 0 ? 'warn' : 'check',
        }
      )
    );
  }

  const isExternalDanger = Boolean(
    ext.googleSafeBrowsing?.hasThreat || (ext.virusTotal && ext.virusTotal.positives >= 3)
  );
  const isExternalWarn = Boolean(!isExternalDanger && ext.virusTotal && ext.virusTotal.positives > 0);

  cells.push(
    makeCell('rep-breaches', 'Critical breaches', getThreatCriticalBreachesText(report), {
      mono: false,
      forceFullRow: true,
      icon: isExternalDanger ? 'fail' : isExternalWarn ? 'warn' : 'check',
    })
  );

  const vendorCells: ReportFieldCell[] = (ext.virusTotal?.vendors || []).map((v, idx) =>
    makeCell(`rep-vendor-${idx}`, v.name, v.result, {
      mono: false,
      forceShort: true,
      icon: v.category === 'malicious' ? 'fail' : v.category === 'suspicious' ? 'warn' : 'check',
    })
  );

  const guidanceCells: ReportFieldCell[] = [
    makeCell('rep-should-do', 'What you should do', getThreatUserDoGuidance(report), {
      mono: false,
      forceFullRow: true,
      icon: 'check',
    }),
    makeCell(
      'rep-should-not-do',
      'What you should not do',
      getThreatUserDontGuidance(report),
      {
        mono: false,
        forceFullRow: true,
        icon: isExternalDanger || report.verdict === 'Dangerous' ? 'fail' : 'warn',
      }
    ),
  ];

  const extStatus: CheckStatus = isExternalDanger
    ? 'fail'
    : isExternalWarn
    ? 'warn'
    : 'pass';

  const groups: ReportFieldGroup[] = [partitionCells(cells)];
  if (vendorCells.length > 0) {
    groups.push(partitionCells(vendorCells, "Security vendors' analysis"));
  }
  groups.push(partitionCells(guidanceCells, 'Recommended actions'));

  return {
    key: 'reputation',
    title: '6. Threat database check',
    status: extStatus,
    explanation: getExternalSectionExplanation(report),
    groups,
  };
}

export function buildAllReportSections(report: FullScanReport): BuiltReportSection[] {
  const sections: BuiltReportSection[] = [
    buildUrlSection(report),
    buildCertificateSection(report),
    buildHeadersAndRedirectsSection(report),
    buildDomainSection(report),
    buildCommunitySection(report),
  ];

  const rep = buildReputationSection(report);
  if (rep) {
    sections.push(rep);
  }

  return sections;
}
