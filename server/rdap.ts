import type { DomainInfoResult, CheckStatus } from './types.js';
import { formatDuration } from './dateFormat.js';

function getRootDomain(hostname: string): string {
  const parts = hostname.toLowerCase().split('.');
  if (parts.length <= 2) return hostname;

  // Handle common two-part public suffixes
  const twoPartSuffixes = ['co.uk', 'com.au', 'co.nz', 'com.br', 'org.uk', 'gov.uk', 'co.jp', 'com.tr'];
  const lastTwo = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;

  if (twoPartSuffixes.includes(lastTwo) && parts.length >= 3) {
    return `${parts[parts.length - 3]}.${lastTwo}`;
  }

  return `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
}

function getCandidateRdapUrls(rootDomain: string): string[] {
  const urls: string[] = [
    // Primary user-specified endpoint
    `https://rdap.org/domain/${encodeURIComponent(rootDomain)}`,
  ];

  const parts = rootDomain.split('.');
  const tld = parts[parts.length - 1];

  // Authoritative registry fallbacks in case rdap.org challenges with Cloudflare captcha
  if (tld === 'com') {
    urls.push(`https://rdap.verisign.com/com/v1/domain/${encodeURIComponent(rootDomain)}`);
  } else if (tld === 'net') {
    urls.push(`https://rdap.verisign.com/net/v1/domain/${encodeURIComponent(rootDomain)}`);
  } else if (tld === 'org') {
    urls.push(`https://rdap.publicinterestregistry.org/rdap/domain/${encodeURIComponent(rootDomain)}`);
  } else if (tld === 'io' || tld === 'xyz' || tld === 'info' || tld === 'online' || tld === 'top') {
    urls.push(`https://rdap.donuts.co/rdap/domain/${encodeURIComponent(rootDomain)}`);
  }

  return urls;
}

export async function queryDomainRdap(hostname: string): Promise<DomainInfoResult> {
  const flags: string[] = [];
  const rootDomain = getRootDomain(hostname);

  let createdDate: string | null = null;
  let expiresDate: string | null = null;
  let ageDays: number | null = null;
  let registrar: string | null = null;
  let isYoungDomain = false;
  let succeeded = false;

  const candidateUrls = getCandidateRdapUrls(rootDomain);

  for (const url of candidateUrls) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4500);

      const res = await fetch(url, {
        headers: {
          'Accept': 'application/rdap+json, application/json',
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 TrustCheck/1.0',
        },
        signal: controller.signal,
      });

      clearTimeout(timeout);

      if (res.ok) {
        const contentType = res.headers.get('content-type') || '';
        if (contentType.includes('json') || contentType.includes('rdap')) {
          const data = await res.json();

          // Parse events for registration and expiration
          if (Array.isArray(data.events)) {
            for (const evt of data.events) {
              if (evt.eventAction === 'registration' || evt.eventAction === 'created') {
                createdDate = evt.eventDate;
              } else if (evt.eventAction === 'expiration') {
                expiresDate = evt.eventDate;
              }
            }
          }

          // Parse entities for registrar
          if (Array.isArray(data.entities)) {
            for (const entity of data.entities) {
              if (Array.isArray(entity.roles) && entity.roles.includes('registrar')) {
                if (Array.isArray(entity.vcardArray) && entity.vcardArray[1]) {
                  const fnEntry = entity.vcardArray[1].find((item: any) => item[0] === 'fn');
                  if (fnEntry && fnEntry[3]) {
                    registrar = String(fnEntry[3]);
                  }
                }
                if (!registrar && entity.handle) {
                  registrar = String(entity.handle);
                }
              }
            }
          }

          if (createdDate) {
            const createdMs = new Date(createdDate).getTime();
            const diffMs = Date.now() - createdMs;
            ageDays = Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));

            if (ageDays < 30) {
              isYoungDomain = true;
              const ageText = formatDuration(ageDays, createdDate);
              flags.push(`Domain is freshly registered (${ageText} old). Newly created domains have a high correlation with phishing lures and disposable infrastructure.`);
            }
          }

          succeeded = true;
          break; // successfully retrieved from RDAP
        }
      }
    } catch {
      // Continue to next fallback
    }
  }

  if (!succeeded && !createdDate) {
    flags.push('Domain registration details could not be retrieved from regional RDAP registries.');
  }

  let status: CheckStatus = 'pass';
  const formattedAge = formatDuration(ageDays, createdDate);
  let explanation = ageDays !== null
    ? `Domain was registered ${formattedAge} ago.`
    : 'RDAP domain age information could not be confirmed via authoritative registries.';

  if (isYoungDomain) {
    status = 'fail';
    explanation = `High risk: domain was registered ${formattedAge} ago.`;
  } else if (!createdDate) {
    status = 'warn';
    explanation = 'Domain creation date was not provided by the regional registrar RDAP service.';
  }

  return {
    status,
    explanation,
    domain: rootDomain,
    createdDate,
    expiresDate,
    ageDays,
    isYoungDomain,
    registrar,
    lookupFailed: !succeeded,
    flags,
  };
}
