import tls from 'tls';
import type { CertValidationResult, CheckStatus } from './types.js';
import { formatDuration, formatEnglishDate } from './dateFormat.js';

export async function validateCertificate(hostname: string): Promise<CertValidationResult> {
  const flags: string[] = [];

  return new Promise<CertValidationResult>((resolve) => {
    let settled = false;

    const timeout = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          socket.destroy();
        } catch {}
        resolve({
          status: 'fail',
          explanation: 'TLS handshake timed out after 6 seconds. The server did not respond on port 443.',
          hasTls: false,
          issuer: null,
          subject: null,
          validFrom: null,
          validTo: null,
          daysRemaining: null,
          hostnameMatch: false,
          selfSigned: false,
          isTrustedChain: false,
          isExpired: false,
          isShortLived: false,
          subjectAltNames: [],
          error: 'Connection timed out',
          flags: ['No responsive TLS service found on standard HTTPS port (443).'],
        });
      }
    }, 6000);

    const socket = tls.connect(
      {
        host: hostname,
        port: 443,
        servername: hostname,
        rejectUnauthorized: false, // Required to inspect untrusted/expired certs
      },
      () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeout);

        try {
          const isAuthorized = socket.authorized;
          const authError = socket.authorizationError ? String(socket.authorizationError) : undefined;
          const peerCert = socket.getPeerCertificate(true);

          socket.end();

          if (!peerCert || !peerCert.valid_to) {
            resolve({
              status: 'fail',
              explanation: 'Server completed TLS handshake but returned an empty certificate.',
              hasTls: false,
              issuer: null,
              subject: null,
              validFrom: null,
              validTo: null,
              daysRemaining: null,
              hostnameMatch: false,
              selfSigned: false,
              isTrustedChain: false,
              isExpired: false,
              isShortLived: false,
              subjectAltNames: [],
              flags: ['Empty or non-compliant TLS certificate presentation.'],
            });
            return;
          }

          // Parse dates
          const validFromDate = new Date(peerCert.valid_from);
          const validToDate = new Date(peerCert.valid_to);
          const now = Date.now();
          const msRemaining = validToDate.getTime() - now;
          const daysRemaining = Math.floor(msRemaining / (1000 * 60 * 60 * 24));

          const isExpired = msRemaining < 0;
          const isShortLived = daysRemaining >= 0 && daysRemaining < 7;

          // Parse SANs
          const sanString = peerCert.subjectaltname || '';
          const subjectAltNames = sanString
            .split(',')
            .map(s => s.trim().replace(/^DNS:/, ''))
            .filter(Boolean);

          // Check hostname match using standard Node TLS verification
          let hostnameMatch = true;
          try {
            const idError = tls.checkServerIdentity(hostname, peerCert);
            if (idError) {
              hostnameMatch = false;
            }
          } catch {
            hostnameMatch = false;
          }

          // Check self-signed
          const issuerCn = peerCert.issuer?.CN || '';
          const subjectCn = peerCert.subject?.CN || '';
          const issuerOrg = peerCert.issuer?.O || '';
          const subjectOrg = peerCert.subject?.O || '';

          const isSelfSigned =
            authError === 'DEPTH_ZERO_SELF_SIGNED_CERT' ||
            (issuerCn !== '' && issuerCn === subjectCn && issuerOrg === subjectOrg) ||
            peerCert.fingerprint === peerCert.issuerCertificate?.fingerprint;

          const toStringOrJoin = (val: string | string[] | undefined): string | undefined => {
            if (!val) return undefined;
            return Array.isArray(val) ? val.join(', ') : String(val);
          };

          const issuerCnVal = toStringOrJoin(peerCert.issuer?.CN);
          const issuerOVal = toStringOrJoin(peerCert.issuer?.O);
          const subjectCnVal = toStringOrJoin(peerCert.subject?.CN);
          const subjectOVal = toStringOrJoin(peerCert.subject?.O);

          // Format issuer and subject (keep undefined if absent so UI/PDF can render missing state)
          const issuer = issuerCnVal || issuerOVal
            ? {
                commonName: issuerCnVal || issuerOVal,
                organization: issuerOVal,
              }
            : null;

          const subject = subjectCnVal || subjectOVal
            ? {
                commonName: subjectCnVal || subjectOVal,
                organization: subjectOVal,
              }
            : null;

          // Build flags
          const validToIso = validToDate.toISOString();
          const nowIso = new Date(now).toISOString();

          if (isExpired) {
            const agoText = formatDuration(Math.abs(daysRemaining), validToIso, nowIso);
            flags.push(`Certificate expired on ${formatEnglishDate(validToIso)} (${agoText} ago).`);
          } else if (isShortLived) {
            const leftText = formatDuration(daysRemaining, nowIso, validToIso);
            flags.push(`Certificate expires soon: only ${leftText} remaining.`);
          }

          if (isSelfSigned) {
            flags.push('Certificate is self-signed and not signed by a recognized Certificate Authority (CA).');
          }

          if (!hostnameMatch) {
            flags.push(`Certificate Common Name/SAN does not match requested host "${hostname}".`);
          }

          if (!isAuthorized) {
            flags.push(`Certificate chain is not trusted by public root stores: ${authError || 'Untrusted chain'}.`);
          }

          // Status & explanation
          let status: CheckStatus = 'pass';
          const remainingText = formatDuration(Math.max(0, daysRemaining), nowIso, validToIso);
          let explanation = `Valid TLS certificate issued by ${issuer?.commonName || 'trusted CA'}, expiring in ${remainingText}.`;

          if (isExpired || !hostnameMatch || isSelfSigned || !isAuthorized) {
            status = 'fail';
            explanation = 'Certificate failed validation: ' + flags.join(' ');
          } else if (isShortLived) {
            status = 'warn';
            explanation = `Certificate is valid but expires in only ${remainingText}.`;
          }

          resolve({
            status,
            explanation,
            hasTls: true,
            issuer,
            subject,
            validFrom: validFromDate.toISOString(),
            validTo: validToDate.toISOString(),
            daysRemaining,
            hostnameMatch,
            selfSigned: isSelfSigned,
            isTrustedChain: isAuthorized,
            isExpired,
            isShortLived,
            subjectAltNames,
            error: authError,
            flags,
          });
        } catch (err: any) {
          resolve({
            status: 'fail',
            explanation: `Failed to parse TLS certificate: ${err.message}`,
            hasTls: false,
            issuer: null,
            subject: null,
            validFrom: null,
            validTo: null,
            daysRemaining: null,
            hostnameMatch: false,
            selfSigned: false,
            isTrustedChain: false,
            isExpired: false,
            isShortLived: false,
            subjectAltNames: [],
            error: err.message,
            flags: ['Error reading TLS peer certificate parameters.'],
          });
        }
      }
    );

    socket.on('error', (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve({
        status: 'fail',
        explanation: `Unable to establish TLS connection: ${err.message}`,
        hasTls: false,
        issuer: null,
        subject: null,
        validFrom: null,
        validTo: null,
        daysRemaining: null,
        hostnameMatch: false,
        selfSigned: false,
        isTrustedChain: false,
        isExpired: false,
        isShortLived: false,
        subjectAltNames: [],
        error: err.message,
        flags: [`TLS connection failed: ${err.message}`],
      });
    });
  });
}
