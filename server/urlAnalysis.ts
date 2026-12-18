import net from 'net';
import type { UrlAnalysisResult, CheckStatus } from './types.js';

const POPULAR_BRANDS = [
  // Tech & Social
  'google.com',
  'apple.com',
  'microsoft.com',
  'amazon.com',
  'facebook.com',
  'instagram.com',
  'twitter.com',
  'netflix.com',
  'linkedin.com',
  'tiktok.com',
  'youtube.com',
  'github.com',
  'discord.com',
  'spotify.com',
  'dropbox.com',
  'adobe.com',
  'zoom.us',
  'telegram.org',
  'reddit.com',
  'whatsapp.com',
  'twitch.tv',
  'openai.com',
  // Banking & Financial
  'paypal.com',
  'chase.com',
  'bankofamerica.com',
  'wellsfargo.com',
  'citibank.com',
  'americanexpress.com',
  'capitalone.com',
  'stripe.com',
  'coinbase.com',
  'binance.com',
  'fidelity.com',
  'robinhood.com',
  'usbank.com',
  'barclays.co.uk',
  'hsbc.com',
  // Shopping, Retail & Shipping
  'ebay.com',
  'walmart.com',
  'target.com',
  'bestbuy.com',
  'dhl.com',
  'fedex.com',
  'usps.com',
  'ups.com',
  // Gaming
  'steamcommunity.com',
  'steampowered.com',
  'roblox.com',
  'playstation.com',
  'epicgames.com',
  'blizzard.com',
];

const SUSPICIOUS_KEYWORDS = [
  'login',
  'verify',
  'secure',
  'update',
  'account',
  'signin',
  'sign-in',
  'banking',
  'password',
  'authenticate',
  'wallet',
  'confirm',
  'security',
  'recover',
  'billing',
  'unlock',
  'session',
  'auth',
  'credential',
];

function levenshteinDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

  for (let i = 0; i <= m; i++) dp[i][0] = i;
  for (let j = 0; j <= n; j++) dp[0][j] = j;

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (a[i - 1] === b[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1];
      } else {
        dp[i][j] = 1 + Math.min(
          dp[i - 1][j],     // deletion
          dp[i][j - 1],     // insertion
          dp[i - 1][j - 1]  // substitution
        );
      }
    }
  }

  return dp[m][n];
}

function extractBaseName(hostname: string): { sld: string; rootDomain: string } {
  const parts = hostname.toLowerCase().split('.');
  if (parts.length >= 2) {
    // If two-part TLD like .co.uk
    if (parts.length >= 3 && ['co.uk', 'com.au', 'co.nz', 'com.br', 'org.uk'].includes(`${parts[parts.length - 2]}.${parts[parts.length - 1]}`)) {
      return {
        sld: parts[parts.length - 3],
        rootDomain: `${parts[parts.length - 3]}.${parts[parts.length - 2]}.${parts[parts.length - 1]}`,
      };
    }
    return {
      sld: parts[parts.length - 2],
      rootDomain: `${parts[parts.length - 2]}.${parts[parts.length - 1]}`,
    };
  }
  return { sld: hostname, rootDomain: hostname };
}

export function analyzeUrl(rawUrl: string): UrlAnalysisResult {
  const flags: string[] = [];
  const parsed = new URL(rawUrl);
  const hostname = parsed.hostname.toLowerCase();
  const urlLower = rawUrl.toLowerCase();

  // 1. IP-address hosts
  const isIpHost = net.isIP(hostname) !== 0;
  if (isIpHost) {
    flags.push('URL host is a raw IP address instead of a domain name.');
  }

  // 2. "@" in URL (credentials or host confusion lure)
  const hasAtSymbol = rawUrl.includes('@');
  if (hasAtSymbol) {
    flags.push('URL contains an "@" symbol, commonly used in deceptive host obfuscation attacks.');
  }

  // 3. Excessive length (> 100 characters)
  const urlLength = rawUrl.length;
  const excessiveLength = urlLength > 100;
  if (excessiveLength) {
    flags.push(`URL is unusually long (${urlLength} characters), typical of obfuscated phishing links.`);
  }

  // 4. Excessive subdomains
  const hostParts = hostname.split('.');
  const subdomainCount = Math.max(0, hostParts.length - 2);
  const excessiveSubdomains = subdomainCount >= 3;
  if (excessiveSubdomains) {
    flags.push(`Host contains excessive subdomain nesting (${subdomainCount} subdomains), often used to evade filters.`);
  }

  // 5. Punycode / Lookalike characters
  const hasPunycode = hostname.includes('xn--') || /[^\u0000-\u007F]/.test(rawUrl);
  if (hasPunycode) {
    flags.push('Host uses punycode or non-ASCII characters, which may conceal internationalized homograph impersonation.');
  }

  // 6. Suspicious keywords in host, path, or query
  const foundKeywords: string[] = [];
  for (const kw of SUSPICIOUS_KEYWORDS) {
    // Check if the keyword appears as a standalone token or part of pathname/query/subdomain
    const regex = new RegExp(`(^|[-._/?=&])${kw}([-._/?=&]|$)`, 'i');
    if (regex.test(urlLower) || hostname.includes(kw)) {
      foundKeywords.push(kw);
    }
  }
  const uniqueKeywords = Array.from(new Set(foundKeywords));
  if (uniqueKeywords.length > 0) {
    flags.push(`URL includes security-sensitive keywords: ${uniqueKeywords.join(', ')}.`);
  }

  // 7. Non-standard ports
  let nonStandardPort: number | null = null;
  if (parsed.port) {
    const portNum = parseInt(parsed.port, 10);
    const isStandard = (parsed.protocol === 'http:' && portNum === 80) || (parsed.protocol === 'https:' && portNum === 443);
    if (!isStandard) {
      nonStandardPort = portNum;
      flags.push(`URL specifies a non-standard port (${portNum}), which is uncommon for legitimate consumer services.`);
    }
  }

  // 8. Lookalikes of popular brands
  let brandLookalike: UrlAnalysisResult['brandLookalike'] = null;
  const { sld, rootDomain } = extractBaseName(hostname);

  for (const brand of POPULAR_BRANDS) {
    const brandBase = extractBaseName(brand).sld;

    // Check if exact match to the official brand
    if (rootDomain === brand || hostname === brand || hostname.endsWith(`.${brand}`)) {
      // It IS the brand itself, not a lookalike
      continue;
    }

    // Check subdomain deception (e.g., paypal.something-else.com or paypal-login.com)
    if (hostname.includes(brandBase)) {
      // Check if it's attached via hyphen or subdomain
      if (hostname.includes(`${brandBase}-`) || hostname.includes(`-${brandBase}`) || hostname.startsWith(`${brandBase}.`)) {
        brandLookalike = {
          matchedBrand: brand,
          distance: 0,
          type: 'subdomain_deception',
        };
        flags.push(`Deceptive brand mimicry: "${brandBase}" is placed in host name but is not the legitimate ${brand} domain.`);
        break;
      }
    }

    // Check typosquatting via Levenshtein distance on SLD (length >= 4)
    if (brandBase.length >= 4 && sld.length >= 4) {
      const dist = levenshteinDistance(sld, brandBase);
      if (dist === 1 || (dist === 2 && brandBase.length >= 6 && Math.abs(sld.length - brandBase.length) <= 1)) {
        brandLookalike = {
          matchedBrand: brand,
          distance: dist,
          type: 'typosquatting',
        };
        flags.push(`Potential typosquatting detected: "${sld}" closely resembles "${brand}" (edit distance: ${dist}).`);
        break;
      }
    }
  }

  // Determine overall status
  let status: CheckStatus = 'pass';
  let explanation = 'URL structure adheres to standard naming practices with no deceptive patterns detected.';

  if (brandLookalike || isIpHost || (hasPunycode && uniqueKeywords.length > 0)) {
    status = 'fail';
    explanation = 'URL structure presents critical risks, including brand impersonation, raw IP hosting, or deceptive encoding.';
  } else if (flags.length > 0) {
    status = 'warn';
    explanation = `URL contains ${flags.length} suspicious characteristic(s) that require review.`;
  }

  return {
    status,
    explanation,
    isIpHost,
    hasAtSymbol,
    excessiveLength,
    urlLength,
    excessiveSubdomains,
    subdomainCount,
    hasPunycode,
    suspiciousKeywords: uniqueKeywords,
    nonStandardPort,
    brandLookalike,
    flags,
  };
}
