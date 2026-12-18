import http from 'http';
import https from 'https';
import { validateUrlForSsrf } from './ssrf.js';
import type { HeaderAuditResult, CheckStatus } from './types.js';

interface HopResult {
  url: string;
  status: number;
  headers: Record<string, string>;
  redirectUrl?: string;
}

async function fetchSingleHop(targetUrl: string, timeoutMs: number = 10000): Promise<HopResult> {
  const ssrfCheck = await validateUrlForSsrf(targetUrl);
  if (!ssrfCheck.safe) {
    throw new Error(`SSRF Blocked: ${ssrfCheck.error}`);
  }

  const parsed = new URL(targetUrl);
  const client = parsed.protocol === 'https:' ? https : http;

  return new Promise<HopResult>((resolve, reject) => {
    let settled = false;

    const req = client.request(
      targetUrl,
      {
        method: 'GET',
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; TrustCheck-Bot/1.0; +https://trustcheck.security)',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.5',
        },
        timeout: timeoutMs,
      },
      (res) => {
        if (settled) return;
        settled = true;

        const headers: Record<string, string> = {};
        for (const [key, val] of Object.entries(res.headers)) {
          if (val) {
            headers[key.toLowerCase()] = Array.isArray(val) ? val.join('; ') : val;
          }
        }

        const statusCode = res.statusCode || 200;
        let redirectUrl: string | undefined;

        if ([301, 302, 303, 307, 308].includes(statusCode) && headers['location']) {
          try {
            redirectUrl = new URL(headers['location'], targetUrl).toString();
          } catch {
            redirectUrl = headers['location'];
          }
        }

        // We only need the response headers; destroy the socket to avoid downloading large bodies
        res.resume();
        req.destroy();

        resolve({
          url: targetUrl,
          status: statusCode,
          headers,
          redirectUrl,
        });
      }
    );

    req.on('timeout', () => {
      if (!settled) {
        settled = true;
        req.destroy();
        reject(new Error(`Request timed out after ${Math.round(timeoutMs / 1000)} seconds`));
      }
    });

    req.on('error', (err) => {
      if (!settled) {
        settled = true;
        reject(err);
      }
    });

    req.end();
  });
}

export async function auditSecurityHeaders(targetUrl: string): Promise<HeaderAuditResult> {
  const flags: string[] = [];
  const redirectChain: Array<{ url: string; status: number; to?: string }> = [];

  let currentUrl = targetUrl;
  let finalHeaders: Record<string, string> = {};
  let hops = 0;
  const maxHops = 5;

  const deadline = Date.now() + 12000;

  try {
    while (hops < maxHops) {
      const remaining = deadline - Date.now();
      if (remaining <= 500) {
        flags.push('Redirect inspection stopped after reaching the request time budget.');
        break;
      }
      hops++;
      const hop = await fetchSingleHop(currentUrl, Math.min(5000, remaining));

      redirectChain.push({
        url: hop.url,
        status: hop.status,
        to: hop.redirectUrl,
      });

      finalHeaders = hop.headers;

      if (hop.redirectUrl) {
        currentUrl = hop.redirectUrl;
      } else {
        break;
      }
    }
  } catch (err: any) {
    flags.push(`Network request failed: ${err.message}`);
  }

  // Also check if an initial HTTP request redirects to HTTPS
  let redirectsToHttps = false;
  try {
    const targetParsed = new URL(targetUrl);
    if (targetParsed.protocol === 'https:' || redirectChain.length === 0) {
      const probeHttpUrl = `http://${targetParsed.hostname}${targetParsed.pathname}${targetParsed.search}`;
      const httpHop = await fetchSingleHop(probeHttpUrl, 4000);

      if (
        httpHop.redirectUrl &&
        httpHop.redirectUrl.startsWith('https://') &&
        [301, 302, 307, 308].includes(httpHop.status)
      ) {
        redirectsToHttps = true;
      } else if (currentUrl.startsWith('https://') && targetUrl.startsWith('http://')) {
        redirectsToHttps = true;
      }
    } else {
      redirectsToHttps = currentUrl.startsWith('https://');
    }
  } catch {
    // If HTTP port 80 fails or rejects, check if finalUrl is HTTPS
    redirectsToHttps = currentUrl.startsWith('https://');
  }

  if (!redirectsToHttps && !currentUrl.startsWith('https://')) {
    flags.push('Plain HTTP connection is accepted without automatic redirection to secure HTTPS.');
  }

  // Parse specific security headers
  const hstsVal = finalHeaders['strict-transport-security'] || null;
  const cspVal = finalHeaders['content-security-policy'] || null;
  const xfoVal = finalHeaders['x-frame-options'] || null;
  const xctoVal = finalHeaders['x-content-type-options'] || null;
  const rpVal = finalHeaders['referrer-policy'] || null;

  const hstsPresent = Boolean(hstsVal);
  const cspPresent = Boolean(cspVal);
  const xfoPresent = Boolean(xfoVal);
  const xctoPresent = Boolean(xctoVal && xctoVal.toLowerCase().includes('nosniff'));
  const rpPresent = Boolean(rpVal);

  if (!hstsPresent && currentUrl.startsWith('https://')) {
    flags.push('Strict-Transport-Security (HSTS) header is missing, so connections are vulnerable to SSL-stripping.');
  }

  if (!cspPresent) {
    flags.push('Content-Security-Policy (CSP) header is missing, so the site lacks defense-in-depth against XSS and injection.');
  }

  if (!xfoPresent && (!cspVal || !cspVal.includes('frame-ancestors'))) {
    flags.push('X-Frame-Options header is absent, so the site could be framed in clickjacking attacks.');
  }

  if (!xctoPresent) {
    flags.push('X-Content-Type-Options is missing or not set to "nosniff", leaving MIME-type sniffing unmitigated.');
  }

  if (!rpPresent) {
    flags.push('Referrer-Policy header is missing, so full URLs may leak in outgoing Referer headers.');
  }

  let status: CheckStatus = 'pass';
  let explanation = 'Key defensive security headers are configured and HTTP enforces HTTPS redirection.';

  if (flags.length >= 3 || !currentUrl.startsWith('https://')) {
    status = 'warn';
    explanation = `${flags.length} standard defensive security header(s) are missing or misconfigured.`;
  } else if (flags.length > 0) {
    status = 'warn';
    explanation = `Minor security header omissions detected (${flags.length} issue(s)).`;
  }

  return {
    status,
    explanation,
    headers: {
      hsts: { present: hstsPresent, value: hstsVal },
      csp: { present: cspPresent, value: cspVal },
      xFrameOptions: { present: xfoPresent, value: xfoVal },
      xContentTypeOptions: { present: xctoPresent, value: xctoVal },
      referrerPolicy: { present: rpPresent, value: rpVal },
    },
    redirectsToHttps,
    redirectChain,
    finalUrl: currentUrl,
    flags,
  };
}
