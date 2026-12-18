import dns from 'dns';
import net from 'net';

/**
 * Validates whether an IPv4 address is in a private, loopback, link-local,
 * multicast, or reserved range.
 */
function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split('.').map(p => parseInt(p, 10));
  if (parts.length !== 4 || parts.some(p => isNaN(p) || p < 0 || p > 255)) {
    return true; // invalid format considered unsafe
  }

  const [a, b] = parts;

  // 0.0.0.0/8 (Broadcast/unspecified)
  if (a === 0) return true;

  // 10.0.0.0/8 (Private network)
  if (a === 10) return true;

  // 127.0.0.0/8 (Loopback)
  if (a === 127) return true;

  // 100.64.0.0/10 (Carrier grade NAT)
  if (a === 100 && b >= 64 && b <= 127) return true;

  // 169.254.0.0/16 (Link-local)
  if (a === 169 && b === 254) return true;

  // 172.16.0.0/12 (Private network: 172.16.0.0 - 172.31.255.255)
  if (a === 172 && b >= 16 && b <= 31) return true;

  // 192.0.0.0/24 (IETF Protocol Assignments)
  // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 0) return true;

  // 192.168.0.0/16 (Private network)
  if (a === 192 && b === 168) return true;

  // 198.18.0.0/15 (Benchmarking)
  // 198.51.100.0/24 (TEST-NET-2)
  if (a === 198 && ((b >= 18 && b <= 19) || b === 51)) return true;

  // 203.0.113.0/24 (TEST-NET-3)
  if (a === 203 && b === 0 && parts[2] === 113) return true;

  // 224.0.0.0/4 (Multicast) & 240.0.0.0/4 (Reserved)
  if (a >= 224) return true;

  return false;
}

/**
 * Validates whether an IPv6 address is private, loopback, link-local, or documentation.
 */
function isPrivateIPv6(ip: string): boolean {
  const normalized = ip.toLowerCase();

  // Loopback ::1 & unspecified ::
  if (normalized === '::1' || normalized === '::' || normalized === '0:0:0:0:0:0:0:1' || normalized === '0:0:0:0:0:0:0:0') {
    return true;
  }

  // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1
  if (normalized.startsWith('::ffff:')) {
    const ipv4Part = normalized.replace('::ffff:', '');
    if (net.isIPv4(ipv4Part)) {
      return isPrivateIPv4(ipv4Part);
    }
    return true;
  }

  // Link-local: fe80::/10 (fe8, fe9, fea, feb)
  if (/^fe[89ab]/i.test(normalized)) {
    return true;
  }

  // Unique local addresses (ULA): fc00::/7 (fc00:: - fdff::)
  if (/^f[cd]/i.test(normalized)) {
    return true;
  }

  // Documentation / benchmark / discard
  if (normalized.startsWith('2001:db8') || normalized.startsWith('100::')) {
    return true;
  }

  return false;
}

export function isPrivateIp(ip: string): boolean {
  const ipType = net.isIP(ip);
  if (ipType === 4) {
    return isPrivateIPv4(ip);
  }
  if (ipType === 6) {
    return isPrivateIPv6(ip);
  }
  return true; // Not a valid IP
}

export interface SsrfCheckResult {
  safe: boolean;
  error?: string;
  resolvedIps?: string[];
}

/**
 * Checks a URL and resolves its host against DNS to prevent SSRF
 */
export async function validateUrlForSsrf(rawUrl: string): Promise<SsrfCheckResult> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch (err) {
    return { safe: false, error: 'Invalid URL format' };
  }

  // Only allow http and https schemes
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { safe: false, error: `Disallowed protocol "${parsed.protocol}". Only HTTP and HTTPS are permitted.` };
  }

  const hostname = parsed.hostname.toLowerCase();

  // Check special dangerous hosts
  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname.endsWith('.lan') ||
    hostname === '127.0.0.1' ||
    hostname === '0.0.0.0' ||
    hostname === '[::1]' ||
    hostname === '::1'
  ) {
    return { safe: false, error: 'Host resolves to a restricted local or internal address.' };
  }

  // If host is raw IP
  const rawIpType = net.isIP(hostname);
  if (rawIpType !== 0) {
    if (isPrivateIp(hostname)) {
      return { safe: false, error: 'Host is a private, loopback, or reserved IP address.' };
    }
    return { safe: true, resolvedIps: [hostname] };
  }

  // Resolve DNS to verify all destination IPs
  let resolvedIps: string[] = [];
  try {
    const addresses = await dns.promises.lookup(hostname, { all: true, verbatim: true });
    resolvedIps = addresses.map((a) => a.address);
  } catch (err: any) {
    const code = err?.code;
    // Fallback to c-ares DNS resolution if getaddrinfo reports EBUSY or EAI_AGAIN
    if (code === 'EBUSY' || code === 'EAI_AGAIN') {
      try {
        const [v4, v6] = await Promise.allSettled([
          dns.promises.resolve4(hostname),
          dns.promises.resolve6(hostname),
        ]);
        if (v4.status === 'fulfilled') resolvedIps.push(...v4.value);
        if (v6.status === 'fulfilled') resolvedIps.push(...v6.value);

        if (resolvedIps.length === 0) {
          const v4Code = v4.status === 'rejected' ? v4.reason?.code : undefined;
          const v6Code = v6.status === 'rejected' ? v6.reason?.code : undefined;
          if (v4Code === 'ENOTFOUND' || v4Code === 'ENODATA' || v6Code === 'ENOTFOUND' || v6Code === 'ENODATA') {
            return {
              safe: false,
              error: `Unable to reach "${hostname}". This domain does not appear to exist or has no active public DNS records.`,
            };
          }
          return {
            safe: false,
            error: `Unable to verify "${hostname}". Public DNS lookup could not be completed—please check the address and try again.`,
          };
        }
      } catch {
        return {
          safe: false,
          error: `Unable to verify "${hostname}". Public DNS lookup could not be completed—please check the address and try again.`,
        };
      }
    } else if (code === 'ENOTFOUND' || code === 'ENODATA') {
      return {
        safe: false,
        error: `Unable to reach "${hostname}". This domain does not appear to exist or has no active public DNS records.`,
      };
    } else if (code === 'ETIMEOUT' || code === 'ETIMEDOUT' || code === 'ESERVFAIL' || code === 'ECONNREFUSED') {
      return {
        safe: false,
        error: `Unable to verify "${hostname}". The domain's DNS servers did not respond in time—please try again shortly.`,
      };
    } else {
      return {
        safe: false,
        error: `Unable to resolve "${hostname}". Please verify that the URL is spelled correctly and points to an active public domain.`,
      };
    }
  }

  if (resolvedIps.length === 0) {
    return {
      safe: false,
      error: `Unable to reach "${hostname}". This domain does not appear to exist or has no active public DNS records.`,
    };
  }

  for (const ip of resolvedIps) {
    if (isPrivateIp(ip)) {
      return {
        safe: false,
        error: `Host resolves to private IP (${ip}), which is blocked for security.`,
        resolvedIps,
      };
    }
  }

  return { safe: true, resolvedIps };
}
