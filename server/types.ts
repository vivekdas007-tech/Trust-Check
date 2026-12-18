export type Severity = 'High' | 'Medium' | 'Low';
export type CheckStatus = 'pass' | 'warn' | 'fail';
export type Verdict = 'Safe' | 'Suspicious' | 'Dangerous';

export interface ScoreReason {
  title: string;
  description: string;
  severity: Severity;
  category: 'URL' | 'Certificate' | 'Headers' | 'Domain' | 'Community' | 'Threat Intel';
  scoreImpact: number;
}

export interface UrlAnalysisResult {
  status: CheckStatus;
  explanation: string;
  isIpHost: boolean;
  hasAtSymbol: boolean;
  excessiveLength: boolean;
  urlLength: number;
  excessiveSubdomains: boolean;
  subdomainCount: number;
  hasPunycode: boolean;
  suspiciousKeywords: string[];
  nonStandardPort: number | null;
  brandLookalike: {
    matchedBrand: string;
    distance: number;
    type: 'typosquatting' | 'subdomain_deception';
  } | null;
  flags: string[];
}

export interface CertValidationResult {
  status: CheckStatus;
  explanation: string;
  hasTls: boolean;
  issuer: {
    commonName?: string;
    organization?: string;
  } | null;
  subject: {
    commonName?: string;
    organization?: string;
  } | null;
  validFrom: string | null;
  validTo: string | null;
  daysRemaining: number | null;
  hostnameMatch: boolean;
  selfSigned: boolean;
  isTrustedChain: boolean;
  isExpired: boolean;
  isShortLived: boolean;
  subjectAltNames: string[];
  error?: string;
  flags: string[];
}

export interface HeaderAuditResult {
  status: CheckStatus;
  explanation: string;
  headers: {
    hsts: { present: boolean; value: string | null };
    csp: { present: boolean; value: string | null };
    xFrameOptions: { present: boolean; value: string | null };
    xContentTypeOptions: { present: boolean; value: string | null };
    referrerPolicy: { present: boolean; value: string | null };
  };
  redirectsToHttps: boolean;
  redirectChain: Array<{ url: string; status: number; to?: string }>;
  finalUrl: string;
  flags: string[];
}

export interface DomainInfoResult {
  status: CheckStatus;
  explanation: string;
  domain: string;
  createdDate: string | null;
  expiresDate: string | null;
  ageDays: number | null;
  isYoungDomain: boolean;
  registrar: string | null;
  lookupFailed?: boolean;
  flags: string[];
}

export interface CommunityReputationResult {
  status: CheckStatus;
  explanation: string;
  domain: string;
  reportCount: number;
  scoreImpact?: number;
  categoryBreakdown: Record<string, number>;
  recentReports: Array<{
    category: string;
    note: string | null;
    createdAt: string;
  }>;
  flags: string[];
}

export interface ExternalThreatResult {
  googleSafeBrowsing?: {
    checked: boolean;
    hasThreat: boolean;
    threats: string[];
  };
  virusTotal?: {
    checked: boolean;
    positives: number;
    total: number;
    permalink?: string;
    threatCategories?: string[];
    vendors?: Array<{
      name: string;
      category: 'malicious' | 'suspicious' | 'clean';
      result: string;
    }>;
  };
}

export interface FullScanReport {
  id: string;
  url: string;
  domain: string;
  scannedAt: string;
  riskScore: number;
  verdict: Verdict;
  reasons: ScoreReason[];
  urlAnalysis: UrlAnalysisResult;
  certificate: CertValidationResult;
  securityHeaders: HeaderAuditResult;
  domainInfo: DomainInfoResult;
  communityReputation: CommunityReputationResult;
  externalThreats?: ExternalThreatResult;
}

export interface SiteReportRecord {
  id: number;
  url: string;
  domain: string;
  category: string;
  note: string | null;
  ipHash: string;
  createdAt: string;
}

export interface ThreatFeedItem {
  domain: string;
  category: string;
  reportCount: number;
  lastReported: string;
}

export interface ScanHistoryRecord {
  id: string;
  url: string;
  domain: string;
  score: number;
  verdict: Verdict;
  scannedAt: string;
  reportJson: string;
}

// Community Types
export type CommunityCategory = 'Experience' | 'Opinion' | 'Prevention Tip' | 'Question';

export interface CommunityPost {
  id: number;
  title: string;
  category: CommunityCategory;
  authorName: string;
  body: string;
  suspiciousUrl: string | null;
  helpfulCount: number;
  viewerHasLiked?: boolean;
  commentCount: number;
  flagCount: number;
  isHidden: boolean;
  createdAt: string;
}

export interface CommunityComment {
  id: number;
  postId: number;
  authorName: string;
  comment: string;
  createdAt: string;
}

// Blog Types
export type BlogCategory = 'New Threats' | 'Prevention' | 'Case Studies' | 'Certificate & Web Security';

export interface BlogPost {
  id: number;
  title: string;
  slug: string;
  category: BlogCategory;
  excerpt: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

// Site Stats Type
export interface SiteStats {
  totalScans: number;
  totalReports: number;
  totalCommunityPosts: number;
}
