import path from 'path';
import os from 'os';
import fs from 'fs';
import crypto from 'crypto';
import { createRequire } from 'module';
import type {
  ThreatFeedItem,
  ScanHistoryRecord,
  FullScanReport,
  CommunityPost,
  CommunityComment,
  BlogPost,
  BlogCategory,
  CommunityCategory,
  SiteStats,
} from './types.js';

interface StatementLike {
  get(...params: any[]): any;
  all(...params: any[]): any[];
  run(...params: any[]): { lastInsertRowid: number | bigint; changes: number | bigint };
}

interface DatabaseLike {
  exec(sql: string): void;
  pragma(statement: string): any;
  prepare(sql: string): StatementLike;
  transaction<T extends (...args: any[]) => any>(fn: T): T;
}

function getSafeRequire(): ((id: string) => any) | null {
  try {
    if (typeof require === 'function') {
      return require;
    }
  } catch {}
  try {
    if (typeof import.meta?.url === 'string') {
      return createRequire(import.meta.url);
    }
  } catch {}
  return null;
}

const safeRequire = getSafeRequire();

const IS_SERVERLESS = Boolean(
  process.env.VERCEL ||
    process.env.VERCEL_ENV ||
    process.env.AWS_LAMBDA_FUNCTION_NAME ||
    process.env.NOW_REGION
);

function resolveDbPath(): string {
  if (!IS_SERVERLESS) {
    return path.resolve(process.cwd(), 'trustcheck.db');
  }

  const tmpDbPath = path.join(os.tmpdir(), 'trustcheck.db');
  const bundledDbPath = path.resolve(process.cwd(), 'trustcheck.db');
  try {
    if (!fs.existsSync(tmpDbPath) && fs.existsSync(bundledDbPath)) {
      fs.copyFileSync(bundledDbPath, tmpDbPath);
    }
  } catch (err) {
    console.warn('[DB] Could not copy bundled database to temp directory:', err);
  }
  return tmpDbPath;
}

function wrapNodeSqlite(rawDb: any): DatabaseLike {
  return {
    exec(sql: string) {
      rawDb.exec(sql);
    },
    pragma(statement: string) {
      rawDb.exec(`PRAGMA ${statement}`);
    },
    prepare(sql: string): StatementLike {
      const stmt = rawDb.prepare(sql);
      return {
        get(...params: any[]) {
          return stmt.get(...params);
        },
        all(...params: any[]) {
          return stmt.all(...params);
        },
        run(...params: any[]) {
          return stmt.run(...params);
        },
      };
    },
    transaction<T extends (...args: any[]) => any>(fn: T): T {
      return ((...args: any[]) => {
        rawDb.exec('BEGIN');
        try {
          const result = fn(...args);
          rawDb.exec('COMMIT');
          return result;
        } catch (err) {
          try {
            rawDb.exec('ROLLBACK');
          } catch {}
          throw err;
        }
      }) as T;
    },
  };
}

function openSqliteDatabase(): DatabaseLike | null {
  const dbPath = resolveDbPath();

  if (safeRequire) {
    // 1. Prefer better-sqlite3 (local + Vercel when native bindings are available)
    try {
      const BetterSqlite3 = safeRequire('better-sqlite3');
      const instance = new BetterSqlite3(dbPath);
      try {
        instance.pragma(IS_SERVERLESS ? 'journal_mode = DELETE' : 'journal_mode = WAL');
      } catch {
        // Ignore journal_mode pragma failures on restricted filesystems
      }
      instance.pragma('foreign_keys = ON');
      return instance as DatabaseLike;
    } catch (err) {
      console.warn('[DB] better-sqlite3 unavailable, trying node:sqlite fallback:', (err as any)?.message || err);
    }

    // 2. Fallback to built-in node:sqlite (Node 22.5+ / Node 24)
    try {
      const nodeSqlite = safeRequire('node:sqlite');
      if (nodeSqlite?.DatabaseSync) {
        let rawDb: any;
        try {
          rawDb = new nodeSqlite.DatabaseSync(dbPath);
        } catch {
          rawDb = new nodeSqlite.DatabaseSync(':memory:');
        }
        const wrapped = wrapNodeSqlite(rawDb);
        try {
          wrapped.pragma(IS_SERVERLESS ? 'journal_mode = DELETE' : 'journal_mode = WAL');
        } catch {}
        wrapped.pragma('foreign_keys = ON');
        return wrapped;
      }
    } catch (err) {
      console.warn('[DB] node:sqlite unavailable, using in-memory store fallback:', (err as any)?.message || err);
    }
  }

  return null;
}

export let db: DatabaseLike | null = openSqliteDatabase();

// -----------------------------------------------------------------------------
// SHARED SEED DATA
// -----------------------------------------------------------------------------
const SEED_REPORTS = [
  {
    url: 'https://login-chase-security-verify.com/auth/login.php',
    domain: 'login-chase-security-verify.com',
    category: 'Phishing',
    note: 'Impersonating Chase login portal with credential harvester.',
    hoursAgo: 2,
  },
  {
    url: 'https://paypal-account-unlock-alert.net/signin',
    domain: 'paypal-account-unlock-alert.net',
    category: 'Phishing',
    note: 'Fake email warning user of account suspension.',
    hoursAgo: 5,
  },
  {
    url: 'https://quick-crypto-doubler-payment.io/deposit',
    domain: 'quick-crypto-doubler-payment.io',
    category: 'Fake payment link',
    note: 'Asks for BTC deposit promising 200% returns.',
    hoursAgo: 9,
  },
  {
    url: 'https://remote-google-data-entry-jobs.online/apply',
    domain: 'remote-google-data-entry-jobs.online',
    category: 'Fake job portal',
    note: 'Charges an upfront $150 equipment background fee.',
    hoursAgo: 14,
  },
  {
    url: 'https://apple-id-recovery-support-team.com/verify',
    domain: 'apple-id-recovery-support-team.com',
    category: 'Phishing',
    note: 'Phishing SMS claiming iPhone was found.',
    hoursAgo: 18,
  },
  {
    url: 'https://invoice-download-exe-service.xyz/doc7829.zip',
    domain: 'invoice-download-exe-service.xyz',
    category: 'Malware',
    note: 'Distributes malicious trojan disguised as PDF invoice.',
    hoursAgo: 24,
  },
  {
    url: 'https://steamcommunity-free-skins-trade.ru/login',
    domain: 'steamcommunity-free-skins-trade.ru',
    category: 'Phishing',
    note: 'Steals Steam session cookies via fake OpenID login.',
    hoursAgo: 30,
  },
  {
    url: 'https://bank-of-america-verify-session.net/secure',
    domain: 'bank-of-america-verify-session.net',
    category: 'Phishing',
    note: 'Copy of BofA banking interface requesting OTP token.',
    hoursAgo: 36,
  },
  {
    url: 'https://global-careers-visa-payment.top/application',
    domain: 'global-careers-visa-payment.top',
    category: 'Fake job portal',
    note: 'Unsolicited WhatsApp recruiter demanding visa processing deposit.',
    hoursAgo: 42,
  },
  {
    url: 'https://netflix-billing-renew-portal.info/update',
    domain: 'netflix-billing-renew-portal.info',
    category: 'Fake payment link',
    note: 'Fake streaming renewal page capturing CVV and debit cards.',
    hoursAgo: 48,
  },
];

const SEED_COMMUNITY_POSTS: Array<{
  title: string;
  category: CommunityCategory;
  authorName: string;
  body: string;
  suspiciousUrl: string | null;
  helpfulCount: number;
  hoursAgo: number;
  comments: Array<{ author: string; comment: string; hoursAgo: number }>;
}> = [
  {
    title: 'Fake DHL parcel delivery SMS asking for $1.99 redelivery fee',
    category: 'Experience',
    authorName: 'Marcus T.',
    body: 'I received an SMS claiming my parcel could not be delivered due to an incorrect address and asking me to click a link to pay a $1.99 redelivery surcharge. The landing page looked identical to the official DHL tracking portal, but the domain was track-dhl-parcel-delivery.xyz. When inspecting the checkout form, it requested full debit card numbers, CVV, and ATM PIN. Legitimate postal carriers will never request payment via SMS links.',
    suspiciousUrl: 'https://track-dhl-parcel-delivery.xyz/address-update',
    helpfulCount: 14,
    hoursAgo: 36,
    comments: [
      { author: 'Elena R.', comment: 'I got the exact same text yesterday from a different number. Good catch on the URL.', hoursAgo: 30 },
      { author: 'Anonymous', comment: 'Always verify tracking numbers inside the official carrier app directly instead of clicking SMS links.', hoursAgo: 24 },
    ],
  },
  {
    title: 'WhatsApp recruiter offering $400/day for liking YouTube videos',
    category: 'Experience',
    authorName: 'Priya K.',
    body: 'A recruiter messaged me on WhatsApp claiming to represent a global marketing agency. They paid $10 via crypto for testing 3 video likes to build confidence. Afterwards, they invited me to a Telegram group and demanded a $200 deposit to unlock "VIP rating tasks". When I refused, they threatened legal action. This is the classic task scam.',
    suspiciousUrl: 'https://remote-youtube-rating-jobs.online/task',
    helpfulCount: 22,
    hoursAgo: 48,
    comments: [
      { author: 'David S.', comment: 'The initial small payout is psychological bait. Legitimate companies never charge you money to work.', hoursAgo: 42 },
    ],
  },
  {
    title: 'Received urgent bank KYC suspension SMS with suspicious link',
    category: 'Experience',
    authorName: 'Rajesh M.',
    body: 'SMS stated: "Dear customer, your bank account will be deactivated within 12 hours due to pending KYC update. Complete verification immediately at sbi-netbanking-kyc-verify.net". The site copied the bank color scheme and immediately presented an OTP entry popup before even asking for the password.',
    suspiciousUrl: 'https://sbi-netbanking-kyc-verify.net/login',
    helpfulCount: 19,
    hoursAgo: 60,
    comments: [
      { author: 'SecurityWatch', comment: 'Banks never send KYC links through SMS. Verification is always conducted in-branch or via the official app.', hoursAgo: 50 },
    ],
  },
  {
    title: 'How to identify deceptive UPI QR codes and collect requests',
    category: 'Prevention Tip',
    authorName: 'FinSec Specialist',
    body: 'A common payment fraud occurs when selling items on online classifieds. The buyer claims they want to send you money and sends a QR code or a payment request notification. Remember: entering your UPI PIN always authorizes money LEAVING your account, never receiving it. You do not need a PIN or QR scan to receive funds.',
    suspiciousUrl: null,
    helpfulCount: 31,
    hoursAgo: 72,
    comments: [
      { author: 'Siddharth', comment: 'Clear and concise. Shared this with my parents who recently started using UPI.', hoursAgo: 65 },
    ],
  },
  {
    title: 'Why domain age is the #1 signal when evaluating unknown eCommerce sites',
    category: 'Opinion',
    authorName: 'Analyst_Zero',
    body: 'In analyzing over 500 scam shopping sites, more than 85% were registered under 30 days prior to launching ad campaigns on social platforms. When seeing heavily discounted electronics or apparel advertised on Instagram or Facebook, always check the domain registration date using RDAP. If the store is under two months old, do not provide financial information.',
    suspiciousUrl: null,
    helpfulCount: 27,
    hoursAgo: 90,
    comments: [
      { author: 'TechieDev', comment: 'Agreed. Scammers register disposable domains, run ads for 2 weeks, collect credit card numbers, and disappear.', hoursAgo: 80 },
    ],
  },
  {
    title: 'Fake electricity bill disconnection SMS: how do they target active consumers?',
    category: 'Question',
    authorName: 'ConcernedCitizen',
    body: 'My neighborhood received mass SMS alerts claiming our power supply would be disconnected tonight at 9:30 PM due to unpaid bills, directing us to call a personal cell number. What leak vector are scammers using to target residential phone numbers with utility pretexts?',
    suspiciousUrl: null,
    helpfulCount: 9,
    hoursAgo: 110,
    comments: [
      { author: 'TelecomEngineer', comment: 'They send SMS blasts across sequential number ranges. They do not know your account balance; it is a volume numbers game.', hoursAgo: 95 },
    ],
  },
];

const SEED_BLOG_ARTICLES: Array<{
  title: string;
  slug: string;
  category: BlogCategory;
  excerpt: string;
  hoursAgo: number;
  content: string;
}> = [
  {
    title: 'QR Code Phishing (Quishing) and How to Avoid It',
    slug: 'qr-code-phishing-quishing-guide',
    category: 'New Threats',
    excerpt: 'How attackers weaponize physical and digital QR codes to bypass enterprise email scanners and steal authentication tokens.',
    hoursAgo: 24,
    content: `## The Rise of QR Code Exploitation

Quick Response (QR) codes have become ubiquitous across parking meters, restaurant tables, event ticketing, and enterprise two-factor workflows. Cybercriminals increasingly exploit the inherent opacity of QR codes in attacks known as "quishing" (QR phishing).

Unlike standard text links, a QR code embeds the destination URL inside a two-dimensional barcode matrix. Traditional email security gateways and spam filters inspect plain text and HTML anchors; they frequently fail to parse or OCR embedded image barcodes. As a result, fraudulent QR codes successfully bypass inbox perimeter defenses.

### Common Quishing Tactics
1. **Physical Sticker Overlays**: Fraudsters paste counterfeit QR stickers over legitimate payment terminals, EV chargers, and municipal parking pay stations, routing drivers to replica payment portals.
2. **Multi-Factor Reset Pretexts**: Phishing emails disguised as Microsoft 365 or Google Workspace alerts instruct corporate users to scan a QR code on their personal smartphone to "re-authenticate session security". Because the smartphone is often outside corporate endpoint inspection, credentials and session cookies are captured unimpeded.
3. **Receipt and Invoice Spoofing**: Invoices containing QR codes designed to finalize instant transfers into adversary-controlled accounts.

### Prevention Checklist
- **Inspect Physical Stickers**: Before scanning any public QR code on parking meters or kiosks, inspect whether a physical sticker has been adhered over the original surface.
- **Preview the Full URL**: Utilize smartphone scanner settings that display the full decoded domain name before launching your browser. Verify the root domain matches the legitimate company.
- **Never Scan for Account Resets**: IT departments and enterprise cloud providers will never require employees to scan mobile QR codes to maintain desktop email sessions.
- **Check Certificate and Domain Age**: Test suspicious destination URLs in TrustCheck to verify domain age and SSL issuance before entering any personal data.`,
  },
  {
    title: 'Fake Job Offers and Recruitment Scams',
    slug: 'fake-job-offers-recruitment-scams',
    category: 'Case Studies',
    excerpt: 'Analyzing the mechanics of remote employment fraud, advance-fee equipment traps, and identity harvesting schemes.',
    hoursAgo: 48,
    content: `## Mechanics of Modern Employment Fraud

Remote hiring has expanded career opportunities across borders, but it has simultaneously unlocked a massive attack surface for sophisticated employment fraud networks. These operations exploit job seekers through psychological manipulation and high-pressure artificial urgency.

### Anatomy of the Attack
The attack lifecycle typically begins with an unsolicited outreach on WhatsApp, Telegram, or LinkedIn. The recruiter claims to represent a recognized global enterprise (such as Amazon, TikTok, or Google) offering flexible data entry, product review, or rating roles with salaries far exceeding market standards.

The scam transitions through distinct phases:
1. **The Low-Friction Interview**: Victims are invited to text-only interviews over messaging applications without video verification or corporate email exchanges.
2. **The Counterfeit Offer Letter**: A professional-looking PDF contract featuring forged corporate logos and fake human resources signatures is issued within hours.
3. **The Upfront Fee Request**: The employer instructs the candidate to purchase mandatory home office equipment, software licenses, or background checks from an approved "vendor" via cryptocurrency, wire transfer, or peer-to-peer apps, with promises of immediate reimbursement.
4. **Task-Deposit Traps**: Alternatively, candidates are asked to execute repetitive online rating tasks and pay increasing deposit amounts to unlock accrued earnings.

### Prevention Checklist
- **Verify Recruiter Domains**: Legitimate corporate recruiters communicate exclusively via verified corporate email domains (e.g., \`@google.com\`), never via free providers like Gmail, Outlook, or WhatsApp.
- **No Legitimate Job Requires Upfront Payments**: An employer will never require candidates to pay for background checks, hardware, or onboarding deposits.
- **Research the Domain**: If the recruiter directs you to an application portal, check its domain age on TrustCheck. Most recruitment scam domains are under 60 days old.
- **Insist on Live Communication**: Conduct independent verification through the company's official careers portal and require live video interviews with verified hiring managers.`,
  },
  {
    title: 'UPI and Fake Payment Link Scams',
    slug: 'upi-fake-payment-link-scams',
    category: 'Prevention',
    excerpt: 'A comprehensive guide to identifying collect requests, deceptive QR codes, and SMS refund traps in instant payment systems.',
    hoursAgo: 72,
    content: `## Protecting Against Instant Payment Fraud

Unified Payments Interface (UPI) and instant payment rails have revolutionized consumer transactions with zero-friction transfers. However, criminal syndicates exploit consumer misunderstandings regarding how peer-to-peer protocols process debits versus credits.

### The Most Common UPI Deceptions

#### 1. The "Receive Money" PIN Trap
The most pervasive scam involves sellers on online marketplaces. A buyer expresses interest in an item and states: "I have initiated the transfer; please enter your UPI PIN to approve receipt." In the UPI protocol, a PIN is **only** required when debiting funds from your bank account. Receiving funds requires zero action and no authentication credentials.

#### 2. Disguised Collect Requests
Scammers dispatch a UPI "Collect Request" titled "Refund approved" or "Cashback received: Rs. 5,000". Rushing through notifications, users mistakenly click the prompt and enter their PIN, instantly authorizing a transfer outward.

#### 3. Search Engine Ad Poisoning for Customer Support
When individuals search for airline, courier, or banking support numbers, fraudulent sponsored search results list call center numbers manned by scammers. Callers are instructed to download remote assistance tools (such as AnyDesk or TeamViewer) or click payment links to receive pending refunds.

### Prevention Checklist
- **Never Enter a PIN to Receive Money**: Memorize this cardinal rule: your UPI PIN or bank OTP is exclusively an authorization to send funds out.
- **Carefully Read Transaction Notifications**: Check whether the interface says "Pay" or "Receive". If you see a debit amount, decline immediately.
- **Avoid Third-Party Screen Sharing**: Never install remote access applications upon instruction from an unknown caller claiming to be a customer support agent.
- **Verify Support Contacts Directly**: Never use telephone numbers displayed in sponsored search ads. Retrieve phone numbers solely from official apps or printed bank statements.`,
  },
  {
    title: 'AI Voice and Deepfake Impersonation Scams',
    slug: 'ai-voice-deepfake-impersonation-scams',
    category: 'New Threats',
    excerpt: 'Understanding generative audio cloning, virtual kidnapping schemes, and emergency family executive impersonation.',
    hoursAgo: 96,
    content: `## The Weaponization of Generative Voice Cloning

Advancements in neural audio synthesis now enable threat actors to clone a human voice using as little as three to five seconds of clean audio extracted from social media reels, podcasts, or voicemail greetings. Generative audio cloning is transforming social engineering into an intensely personal threat.

### Attack Scenarios
- **Family Emergency Extortion**: Parents or grandparents receive calls from numbers spoofed to match their child. A synthetic voice mimicking their relative screams that they have been arrested, hospitalized, or involved in a traffic accident, followed by a second caller demanding immediate bail money via wire or cryptocurrency.
- **Corporate Executive Wire Fraud**: Finance personnel receive a realistic voice memo or direct phone call from their CEO ordering an urgent confidential supplier transfer. The cadence, accent, and breathing patterns match the executive perfectly.
- **Vendor Bank Detail Modification**: Threat actors combine compromised corporate email threads with synthetic voice confirmations to redirect high-value commercial invoices.

### How Voice Cloning Operates
Adversaries feed public audio clips into voice-conversion models. They employ real-time low-latency neural TTS (text-to-speech) pipelines to interact conversationally with victims, leveraging background noise soundboards (e.g., police sirens, hospital monitors) to maximize panic and reduce analytical scrutiny.

### Prevention Checklist
- **Establish a Family Emergency Passphrase**: Create a unique, offline verbal code word shared exclusively between immediate family members. If an emergency call occurs, require the caller to speak the safe phrase.
- **Implement Out-of-Band Financial Dual Authorization**: Corporate policies must enforce multi-person verification through separate channels before executing wire transfers or modifying vendor banking records.
- **Call Back on Known Verified Numbers**: Immediately disconnect urgent emergency calls and dial your family member directly on their saved cellular phone number.
- **Limit Public Audio Footprint**: Be mindful of publicly accessible videos showcasing pristine isolated speech samples.`,
  },
  {
    title: 'Why Certificate Trust Matters: Lessons from Certificate Authority Incidents',
    slug: 'why-certificate-trust-matters-ca-incidents',
    category: 'Certificate & Web Security',
    excerpt: 'How the public key infrastructure works, why browser root stores revoke rogue CAs, and how to spot invalid certificates.',
    hoursAgo: 120,
    content: `## The Bedrock of Web Transport Security

Every encrypted HTTPS connection relies on the Public Key Infrastructure (PKI) and trusted Certificate Authorities (CAs). When you visit a website, your browser evaluates cryptographic proofs to guarantee that the server is legitimately operated by the declared entity.

However, a valid padlock icon does not automatically equate to a safe website. Understanding how trust chains operate is essential for identifying sophisticated attacks.

### The Misconception of the HTTPS "Padlock"
For years, browser interfaces emphasized that HTTPS indicates a "secure" site. In reality:
- **HTTPS encrypts transport**: It prevents network eavesdroppers on public Wi-Fi from reading data in transit.
- **HTTPS does NOT verify intent**: Automated free certificate providers (such as Let's Encrypt) issue Domain Validated (DV) certificates to anyone demonstrating control of a domain. Consequently, over 80% of active phishing sites utilize legitimate, valid TLS certificates.

### Historical Certificate Authority Failures
The integrity of the entire web hinges on the strict auditing of root CAs:
1. **DigiNotar (2011)**: A Dutch CA was compromised, allowing attackers to issue hundreds of rogue certificates for high-profile domains (including Google and Skype). These were used for widespread Man-in-the-Middle (MitM) surveillance. Major browsers revoked trust in DigiNotar entirely, forcing its bankruptcy.
2. **Symantec CA Distrust (2017–2018)**: Following repeated mis-issuances of certificates without proper domain validation, Google and Mozilla executed a phased distrust of Symantec roots, compelling the migration of millions of domains.

### How TrustCheck Validates Certificates
TrustCheck inspects the raw TLS handshake rather than relying solely on HTTP padlocks:
- Confirms whether the certificate is issued by a recognized root store authority or is an untrusted self-signed key.
- Verifies exact Subject Alternative Name (SAN) match to eliminate wildcard host mismatches.
- Calculates expiration timelines and warns against short-lived or abandoned infrastructure.

### Prevention Checklist
- **Do Not Rely Exclusively on the Padlock**: An HTTPS padlock confirms encrypted transport, not website legitimacy or business honesty.
- **Inspect Certificate Details on Unknown Sites**: Verify the issuing organization and Common Name when interacting with critical services.
- **Heed Browser Warning Screens**: Never click past "Your connection is not private" or self-signed certificate warnings unless working in isolated development sandboxes.
- **Verify Domain Age Alongside Certificates**: Always correlate TLS validity with domain age and community reputation before entering passwords.`,
  },
];

// -----------------------------------------------------------------------------
// SQLITE SCHEMA & SEEDING (when SQLite engine is available)
// -----------------------------------------------------------------------------
if (db) {
  try {
    const activeDb = db;
    activeDb.exec(`
      CREATE TABLE IF NOT EXISTS reports (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        url TEXT NOT NULL,
        domain TEXT NOT NULL,
        category TEXT NOT NULL,
        note TEXT,
        ip_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_reports_domain ON reports(domain);
      CREATE INDEX IF NOT EXISTS idx_reports_created ON reports(created_at);
      CREATE INDEX IF NOT EXISTS idx_reports_dup ON reports(domain, ip_hash, created_at);

      CREATE TABLE IF NOT EXISTS scans (
        id TEXT PRIMARY KEY,
        url TEXT NOT NULL,
        domain TEXT NOT NULL,
        score INTEGER NOT NULL,
        verdict TEXT NOT NULL,
        scanned_at TEXT NOT NULL,
        report_json TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_scans_domain ON scans(domain);
      CREATE INDEX IF NOT EXISTS idx_scans_created ON scans(scanned_at);

      CREATE TABLE IF NOT EXISTS community_posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        category TEXT NOT NULL,
        author_name TEXT NOT NULL,
        body TEXT NOT NULL,
        suspicious_url TEXT,
        helpful_count INTEGER DEFAULT 0,
        flag_count INTEGER DEFAULT 0,
        is_hidden INTEGER DEFAULT 0,
        ip_hash TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_cp_cat ON community_posts(category);
      CREATE INDEX IF NOT EXISTS idx_cp_created ON community_posts(created_at);
      CREATE INDEX IF NOT EXISTS idx_cp_hidden ON community_posts(is_hidden);

      CREATE TABLE IF NOT EXISTS community_comments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        post_id INTEGER NOT NULL,
        author_name TEXT NOT NULL,
        comment TEXT NOT NULL,
        ip_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        FOREIGN KEY(post_id) REFERENCES community_posts(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_cc_post ON community_comments(post_id);

      CREATE TABLE IF NOT EXISTS community_helpful_votes (
        post_id INTEGER NOT NULL,
        ip_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY(post_id, ip_hash),
        FOREIGN KEY(post_id) REFERENCES community_posts(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS community_helpful_visitor_votes (
        post_id INTEGER NOT NULL,
        visitor_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY(post_id, visitor_id),
        FOREIGN KEY(post_id) REFERENCES community_posts(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_chvv_visitor ON community_helpful_visitor_votes(visitor_id, post_id);

      CREATE TABLE IF NOT EXISTS community_flags (
        post_id INTEGER NOT NULL,
        ip_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY(post_id, ip_hash),
        FOREIGN KEY(post_id) REFERENCES community_posts(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS blog_posts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        slug TEXT UNIQUE NOT NULL,
        category TEXT NOT NULL,
        excerpt TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_bp_slug ON blog_posts(slug);
      CREATE INDEX IF NOT EXISTS idx_bp_created ON blog_posts(created_at);
    `);

    // 1. Seed initial reports if empty
    const { count: reportCount } = activeDb.prepare('SELECT COUNT(*) as count FROM reports').get() as { count: number };
    if (reportCount === 0) {
      const insertSeed = activeDb.prepare(`
        INSERT INTO reports (url, domain, category, note, ip_hash, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
      `);
      const now = Date.now();
      const seedTransaction = activeDb.transaction(() => {
        for (const report of SEED_REPORTS) {
          const createdAt = new Date(now - report.hoursAgo * 3600 * 1000).toISOString();
          const ipHash = crypto.createHash('sha256').update(`seed-ip-${report.domain}`).digest('hex');
          insertSeed.run(report.url, report.domain, report.category, report.note, ipHash, createdAt);
        }
      });
      seedTransaction();
    }

    // 2. Seed Community Posts & Comments if empty
    const { count: communityCount } = activeDb.prepare('SELECT COUNT(*) as count FROM community_posts').get() as { count: number };
    if (communityCount === 0) {
      const insertPost = activeDb.prepare(`
        INSERT INTO community_posts (title, category, author_name, body, suspicious_url, helpful_count, flag_count, is_hidden, ip_hash, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const insertComment = activeDb.prepare(`
        INSERT INTO community_comments (post_id, author_name, comment, ip_hash, created_at)
        VALUES (?, ?, ?, ?, ?)
      `);
      const now = Date.now();
      const seedCommunityTx = activeDb.transaction(() => {
        for (const post of SEED_COMMUNITY_POSTS) {
          const createdAt = new Date(now - post.hoursAgo * 3600 * 1000).toISOString();
          const ipHash = crypto.createHash('sha256').update(`seed-post-${post.title}`).digest('hex');
          const res = insertPost.run(
            post.title,
            post.category,
            post.authorName,
            post.body,
            post.suspiciousUrl,
            post.helpfulCount,
            0,
            0,
            ipHash,
            createdAt
          );
          const postId = Number(res.lastInsertRowid);

          if (post.suspiciousUrl) {
            try {
              const parsed = new URL(post.suspiciousUrl);
              const domain = parsed.hostname.toLowerCase();
              const checkStmt = activeDb.prepare('SELECT id FROM reports WHERE domain = ? LIMIT 1');
              if (!checkStmt.get(domain)) {
                const insReport = activeDb.prepare(`
                  INSERT INTO reports (url, domain, category, note, ip_hash, created_at)
                  VALUES (?, ?, ?, ?, ?, ?)
                `);
                insReport.run(post.suspiciousUrl, domain, 'Phishing', `Community report: ${post.title}`, ipHash, createdAt);
              }
            } catch {}
          }

          for (const c of post.comments) {
            const cDate = new Date(now - c.hoursAgo * 3600 * 1000).toISOString();
            const cIp = crypto.createHash('sha256').update(`seed-comment-${c.comment}`).digest('hex');
            insertComment.run(postId, c.author, c.comment, cIp, cDate);
          }
        }
      });
      seedCommunityTx();
    }

    // 3. Seed Starter Blog Posts if empty
    const { count: blogCount } = activeDb.prepare('SELECT COUNT(*) as count FROM blog_posts').get() as { count: number };
    if (blogCount === 0) {
      const insertBlog = activeDb.prepare(`
        INSERT INTO blog_posts (title, slug, category, excerpt, content, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `);
      const now = Date.now();
      const seedBlogTx = activeDb.transaction(() => {
        for (const art of SEED_BLOG_ARTICLES) {
          const createdAt = new Date(now - art.hoursAgo * 3600 * 1000).toISOString();
          insertBlog.run(art.title, art.slug, art.category, art.excerpt, art.content, createdAt, createdAt);
        }
      });
      seedBlogTx();
    }
  } catch (err) {
    console.warn('[DB] SQLite initialization failed, falling back to in-memory store:', (err as any)?.message || err);
    db = null;
  }
}

// -----------------------------------------------------------------------------
// IN-MEMORY FALLBACK STORE (only used when neither better-sqlite3 nor node:sqlite loads)
// -----------------------------------------------------------------------------
interface MemoryReport {
  id: number;
  url: string;
  domain: string;
  category: string;
  note: string | null;
  ipHash: string;
  createdAt: string;
}

interface MemoryPost {
  id: number;
  title: string;
  category: CommunityCategory;
  authorName: string;
  body: string;
  suspiciousUrl: string | null;
  helpfulCount: number;
  flagCount: number;
  isHidden: boolean;
  ipHash: string;
  createdAt: string;
}

interface MemoryComment {
  id: number;
  postId: number;
  authorName: string;
  comment: string;
  ipHash: string;
  createdAt: string;
}

interface MemoryBlogPost extends BlogPost {}

const memoryStore = (() => {
  if (db) return null;

  const now = Date.now();
  let nextReportId = 1;
  let nextPostId = 1;
  let nextCommentId = 1;
  let nextBlogId = 1;

  const reports: MemoryReport[] = SEED_REPORTS.map((r) => ({
    id: nextReportId++,
    url: r.url,
    domain: r.domain,
    category: r.category,
    note: r.note,
    ipHash: crypto.createHash('sha256').update(`seed-ip-${r.domain}`).digest('hex'),
    createdAt: new Date(now - r.hoursAgo * 3600 * 1000).toISOString(),
  }));

  const scans: ScanHistoryRecord[] = [];
  const posts: MemoryPost[] = [];
  const comments: MemoryComment[] = [];
  const helpfulVisitorVotes = new Set<string>();
  const flags = new Set<string>();

  for (const p of SEED_COMMUNITY_POSTS) {
    const createdAt = new Date(now - p.hoursAgo * 3600 * 1000).toISOString();
    const ipHash = crypto.createHash('sha256').update(`seed-post-${p.title}`).digest('hex');
    const postId = nextPostId++;
    posts.push({
      id: postId,
      title: p.title,
      category: p.category,
      authorName: p.authorName,
      body: p.body,
      suspiciousUrl: p.suspiciousUrl,
      helpfulCount: p.helpfulCount,
      flagCount: 0,
      isHidden: false,
      ipHash,
      createdAt,
    });

    if (p.suspiciousUrl) {
      try {
        const domain = new URL(p.suspiciousUrl).hostname.toLowerCase();
        if (!reports.some((r) => r.domain === domain)) {
          reports.push({
            id: nextReportId++,
            url: p.suspiciousUrl,
            domain,
            category: 'Phishing',
            note: `Community report: ${p.title}`,
            ipHash,
            createdAt,
          });
        }
      } catch {}
    }

    for (const c of p.comments) {
      comments.push({
        id: nextCommentId++,
        postId,
        authorName: c.author,
        comment: c.comment,
        ipHash: crypto.createHash('sha256').update(`seed-comment-${c.comment}`).digest('hex'),
        createdAt: new Date(now - c.hoursAgo * 3600 * 1000).toISOString(),
      });
    }
  }

  const blogPosts: MemoryBlogPost[] = SEED_BLOG_ARTICLES.map((art) => {
    const createdAt = new Date(now - art.hoursAgo * 3600 * 1000).toISOString();
    return {
      id: nextBlogId++,
      title: art.title,
      slug: art.slug,
      category: art.category,
      excerpt: art.excerpt,
      content: art.content,
      createdAt,
      updatedAt: createdAt,
    };
  });

  return {
    reports,
    scans,
    posts,
    comments,
    helpfulVisitorVotes,
    flags,
    blogPosts,
    allocReportId: () => nextReportId++,
    allocPostId: () => nextPostId++,
    allocCommentId: () => nextCommentId++,
    allocBlogId: () => nextBlogId++,
  };
})();

const txDb = db;
const addHelpfulVoteTx = txDb
  ? txDb.transaction((postId: number, visitorId: string) => {
      const postRow = txDb
        .prepare('SELECT id, helpful_count as helpfulCount FROM community_posts WHERE id = ?')
        .get(postId) as { id: number; helpfulCount: number } | undefined;

      if (!postRow) {
        return { notFound: true, helpfulCount: 0, viewerHasLiked: false };
      }

      const insertRes = txDb
        .prepare(
          `INSERT OR IGNORE INTO community_helpful_visitor_votes (post_id, visitor_id, created_at)
           VALUES (?, ?, ?)`
        )
        .run(postId, visitorId, new Date().toISOString());

      if (Number(insertRes.changes) > 0) {
        txDb.prepare(
          `UPDATE community_posts
           SET helpful_count = COALESCE(helpful_count, 0) + 1
           WHERE id = ?`
        ).run(postId);
      }

      const updated = txDb
        .prepare('SELECT helpful_count as helpfulCount FROM community_posts WHERE id = ?')
        .get(postId) as { helpfulCount: number } | undefined;

      return {
        notFound: false,
        helpfulCount: Math.max(0, updated?.helpfulCount ?? 0),
        viewerHasLiked: true,
      };
    })
  : null;

const removeHelpfulVoteTx = txDb
  ? txDb.transaction((postId: number, visitorId: string) => {
      const postRow = txDb
        .prepare('SELECT id, helpful_count as helpfulCount FROM community_posts WHERE id = ?')
        .get(postId) as { id: number; helpfulCount: number } | undefined;

      if (!postRow) {
        return { notFound: true, helpfulCount: 0, viewerHasLiked: false };
      }

      const deleteRes = txDb
        .prepare('DELETE FROM community_helpful_visitor_votes WHERE post_id = ? AND visitor_id = ?')
        .run(postId, visitorId);

      if (Number(deleteRes.changes) > 0) {
        txDb.prepare(
          `UPDATE community_posts
           SET helpful_count = MAX(0, COALESCE(helpful_count, 0) - 1)
           WHERE id = ?`
        ).run(postId);
      }

      const updated = txDb
        .prepare('SELECT helpful_count as helpfulCount FROM community_posts WHERE id = ?')
        .get(postId) as { helpfulCount: number } | undefined;

      return {
        notFound: false,
        helpfulCount: Math.max(0, updated?.helpfulCount ?? 0),
        viewerHasLiked: false,
      };
    })
  : null;

// -----------------------------------------------------------------------------
// REPUTATION & DUPLICATE UTILITIES
// -----------------------------------------------------------------------------

export function hashIp(ip: string): string {
  const salt = 'trustcheck_ip_salt_sec_2026';
  return crypto.createHash('sha256').update(`${salt}:${ip}`).digest('hex');
}

export function checkDuplicateReport(domain: string, ipHash: string): boolean {
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  if (!db) {
    return memoryStore!.reports.some(
      (r) => r.domain === domain && r.ipHash === ipHash && r.createdAt > cutoff
    );
  }
  const stmt = db.prepare(`
    SELECT id FROM reports 
    WHERE domain = ? AND ip_hash = ? AND created_at > ?
    LIMIT 1
  `);
  const row = stmt.get(domain, ipHash, cutoff);
  return Boolean(row);
}

export function insertReport(url: string, domain: string, category: string, note: string | null, ipHash: string): number {
  const createdAt = new Date().toISOString();
  if (!db) {
    const id = memoryStore!.allocReportId();
    memoryStore!.reports.push({ id, url, domain, category, note, ipHash, createdAt });
    return id;
  }
  const stmt = db.prepare(`
    INSERT INTO reports (url, domain, category, note, ip_hash, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const info = stmt.run(url, domain, category, note, ipHash, createdAt);
  return Number(info.lastInsertRowid);
}

export function getDomainReputation(domain: string): {
  count: number;
  categories: Record<string, number>;
  recent: Array<{ category: string; note: string | null; createdAt: string }>;
} {
  const exactDomain = domain.trim().toLowerCase();
  if (!db) {
    const matching = memoryStore!.reports
      .filter((r) => r.domain === exactDomain)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const categories: Record<string, number> = {};
    for (const r of matching) {
      categories[r.category] = (categories[r.category] || 0) + 1;
    }
    return {
      count: matching.length,
      categories,
      recent: matching.slice(0, 5).map((r) => ({
        category: r.category,
        note: r.note,
        createdAt: r.createdAt,
      })),
    };
  }

  const countStmt = db.prepare('SELECT COUNT(DISTINCT id) as count FROM reports WHERE domain = ?');
  const countRow = countStmt.get(exactDomain) as { count: number };

  const catStmt = db.prepare(`
    SELECT category, COUNT(DISTINCT id) as count 
    FROM reports 
    WHERE domain = ? 
    GROUP BY category
  `);
  const catRows = catStmt.all(exactDomain) as Array<{ category: string; count: number }>;
  const categories: Record<string, number> = {};
  for (const r of catRows) {
    categories[r.category] = r.count;
  }

  const recentStmt = db.prepare(`
    SELECT category, note, created_at as createdAt 
    FROM reports 
    WHERE domain = ? 
    ORDER BY created_at DESC 
    LIMIT 5
  `);
  const recent = recentStmt.all(exactDomain) as Array<{ category: string; note: string | null; createdAt: string }>;

  return {
    count: countRow ? countRow.count : 0,
    categories,
    recent,
  };
}

export function getThreatFeed(options: {
  search?: string;
  category?: string;
  page: number;
  pageSize: number;
}): { items: ThreatFeedItem[]; total: number } {
  const { search, category, page, pageSize } = options;
  const offset = (page - 1) * pageSize;

  if (!db) {
    let filtered = memoryStore!.reports;
    if (search && search.trim()) {
      const term = search.trim().toLowerCase();
      filtered = filtered.filter(
        (r) =>
          r.domain.toLowerCase().includes(term) ||
          r.url.toLowerCase().includes(term) ||
          (r.note || '').toLowerCase().includes(term)
      );
    }
    if (category && category !== 'All') {
      filtered = filtered.filter((r) => r.category === category);
    }

    const total = new Set(filtered.map((r) => r.domain)).size;
    const grouped = new Map<string, ThreatFeedItem>();
    for (const r of filtered) {
      const key = `${r.domain}\u0000${r.category}`;
      const existing = grouped.get(key);
      if (!existing) {
        grouped.set(key, {
          domain: r.domain,
          category: r.category,
          reportCount: 1,
          lastReported: r.createdAt,
        });
      } else {
        existing.reportCount += 1;
        if (r.createdAt > existing.lastReported) {
          existing.lastReported = r.createdAt;
        }
      }
    }
    const items = Array.from(grouped.values())
      .sort((a, b) => b.lastReported.localeCompare(a.lastReported))
      .slice(offset, offset + pageSize);
    return { items, total };
  }

  let whereClauses: string[] = [];
  let params: any[] = [];

  if (search && search.trim()) {
    whereClauses.push('(domain LIKE ? OR url LIKE ? OR note LIKE ?)');
    const term = `%${search.trim().toLowerCase()}%`;
    params.push(term, term, term);
  }

  if (category && category !== 'All') {
    whereClauses.push('category = ?');
    params.push(category);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const countSql = `
    SELECT COUNT(DISTINCT domain) as total 
    FROM reports 
    ${whereSql}
  `;
  const countRow = db.prepare(countSql).get(...params) as { total: number };
  const total = countRow ? countRow.total : 0;

  const dataSql = `
    SELECT 
      domain,
      category,
      COUNT(*) as reportCount,
      MAX(created_at) as lastReported
    FROM reports
    ${whereSql}
    GROUP BY domain, category
    ORDER BY lastReported DESC
    LIMIT ? OFFSET ?
  `;
  const items = db.prepare(dataSql).all(...params, pageSize, offset) as ThreatFeedItem[];

  return { items, total };
}

export function getAllThreatReportsForCsv(): Array<{
  domain: string;
  category: string;
  url: string;
  note: string | null;
  createdAt: string;
}> {
  if (!db) {
    return [...memoryStore!.reports]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(({ domain, category, url, note, createdAt }) => ({
        domain,
        category,
        url,
        note,
        createdAt,
      }));
  }
  const stmt = db.prepare(`
    SELECT domain, category, url, note, created_at as createdAt
    FROM reports
    ORDER BY created_at DESC
  `);
  return stmt.all() as any[];
}

export function saveScanReport(report: FullScanReport): void {
  if (!db) {
    const idx = memoryStore!.scans.findIndex((s) => s.id === report.id);
    const record: ScanHistoryRecord = {
      id: report.id,
      url: report.url,
      domain: report.domain,
      score: report.riskScore,
      verdict: report.verdict,
      scannedAt: report.scannedAt,
      reportJson: JSON.stringify(report),
    };
    if (idx >= 0) {
      memoryStore!.scans[idx] = record;
    } else {
      memoryStore!.scans.push(record);
    }
    return;
  }
  const stmt = db.prepare(`
    INSERT OR REPLACE INTO scans (id, url, domain, score, verdict, scanned_at, report_json)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run(
    report.id,
    report.url,
    report.domain,
    report.riskScore,
    report.verdict,
    report.scannedAt,
    JSON.stringify(report)
  );
}

export function getRecentScans(limit: number = 20): ScanHistoryRecord[] {
  if (!db) {
    return [...memoryStore!.scans]
      .sort((a, b) => b.scannedAt.localeCompare(a.scannedAt))
      .slice(0, limit);
  }
  const stmt = db.prepare(`
    SELECT id, url, domain, score, verdict, scanned_at as scannedAt, report_json as reportJson
    FROM scans
    ORDER BY scanned_at DESC
    LIMIT ?
  `);
  return stmt.all(limit) as ScanHistoryRecord[];
}

export function getScanById(id: string): FullScanReport | null {
  if (!db) {
    const row = memoryStore!.scans.find((s) => s.id === id);
    if (!row) return null;
    try {
      return JSON.parse(row.reportJson);
    } catch {
      return null;
    }
  }
  const stmt = db.prepare(`
    SELECT report_json as reportJson
    FROM scans
    WHERE id = ?
    LIMIT 1
  `);
  const row = stmt.get(id) as { reportJson: string } | undefined;
  if (!row) return null;
  try {
    return JSON.parse(row.reportJson);
  } catch {
    return null;
  }
}

export function deleteAllScans(): number {
  if (!db) {
    const count = memoryStore!.scans.length;
    memoryStore!.scans.length = 0;
    return count;
  }
  const stmt = db.prepare('DELETE FROM scans WHERE 1 = ?');
  const info = stmt.run(1);
  return Number(info.changes);
}

// -----------------------------------------------------------------------------
// LIVE SITE STATS
// -----------------------------------------------------------------------------

export function getSiteStats(): SiteStats {
  if (!db) {
    return {
      totalScans: memoryStore!.scans.length,
      totalReports: memoryStore!.reports.length,
      totalCommunityPosts: memoryStore!.posts.filter((p) => !p.isHidden).length,
    };
  }
  const scanRow = db.prepare('SELECT COUNT(*) as count FROM scans').get() as { count: number };
  const reportRow = db.prepare('SELECT COUNT(*) as count FROM reports').get() as { count: number };
  const postRow = db.prepare('SELECT COUNT(*) as count FROM community_posts WHERE is_hidden = 0').get() as { count: number };

  return {
    totalScans: scanRow ? scanRow.count : 0,
    totalReports: reportRow ? reportRow.count : 0,
    totalCommunityPosts: postRow ? postRow.count : 0,
  };
}

// -----------------------------------------------------------------------------
// COMMUNITY BOARD OPERATIONS
// -----------------------------------------------------------------------------

export function checkCommunityPostRateLimit(ipHash: string): boolean {
  const oneHourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
  if (!db) {
    const count = memoryStore!.posts.filter((p) => p.ipHash === ipHash && p.createdAt > oneHourAgo).length;
    return count < 5;
  }
  const stmt = db.prepare('SELECT COUNT(*) as count FROM community_posts WHERE ip_hash = ? AND created_at > ?');
  const row = stmt.get(ipHash, oneHourAgo) as { count: number };
  return (row?.count || 0) < 5;
}

export function checkCommunityCommentRateLimit(ipHash: string): boolean {
  const oneHourAgo = new Date(Date.now() - 3600 * 1000).toISOString();
  if (!db) {
    const count = memoryStore!.comments.filter((c) => c.ipHash === ipHash && c.createdAt > oneHourAgo).length;
    return count < 20;
  }
  const stmt = db.prepare('SELECT COUNT(*) as count FROM community_comments WHERE ip_hash = ? AND created_at > ?');
  const row = stmt.get(ipHash, oneHourAgo) as { count: number };
  return (row?.count || 0) < 20;
}

export function getCommunityPosts(options: {
  category?: string;
  search?: string;
  sort?: 'newest' | 'helpful';
  page: number;
  pageSize: number;
  includeHidden?: boolean;
  visitorId?: string;
}): { posts: CommunityPost[]; total: number } {
  const { category, search, sort = 'newest', page, pageSize, includeHidden = false, visitorId } = options;
  const offset = (page - 1) * pageSize;

  if (!db) {
    let filtered = memoryStore!.posts.filter((p) => includeHidden || !p.isHidden);
    if (category && category !== 'All') {
      filtered = filtered.filter((p) => p.category === category);
    }
    if (search && search.trim()) {
      const term = search.trim().toLowerCase();
      filtered = filtered.filter(
        (p) =>
          p.title.toLowerCase().includes(term) ||
          p.body.toLowerCase().includes(term) ||
          p.authorName.toLowerCase().includes(term)
      );
    }

    const total = filtered.length;
    const sorted = [...filtered].sort((a, b) => {
      if (sort === 'helpful') {
        if (b.helpfulCount !== a.helpfulCount) return b.helpfulCount - a.helpfulCount;
      }
      return b.createdAt.localeCompare(a.createdAt);
    });

    const pageSlice = sorted.slice(offset, offset + pageSize).map((p) => ({
      id: p.id,
      title: p.title,
      category: p.category,
      authorName: p.authorName,
      body: p.body,
      suspiciousUrl: p.suspiciousUrl,
      helpfulCount: p.helpfulCount,
      flagCount: p.flagCount,
      isHidden: p.isHidden,
      createdAt: p.createdAt,
      commentCount: memoryStore!.comments.filter((c) => c.postId === p.id).length,
      viewerHasLiked: visitorId ? memoryStore!.helpfulVisitorVotes.has(`${p.id}:${visitorId}`) : false,
    }));

    return { posts: pageSlice, total };
  }

  let whereClauses: string[] = [];
  let params: any[] = [];

  if (!includeHidden) {
    whereClauses.push('cp.is_hidden = 0');
  }

  if (category && category !== 'All') {
    whereClauses.push('cp.category = ?');
    params.push(category);
  }

  if (search && search.trim()) {
    whereClauses.push('(cp.title LIKE ? OR cp.body LIKE ? OR cp.author_name LIKE ?)');
    const term = `%${search.trim().toLowerCase()}%`;
    params.push(term, term, term);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  const orderSql = sort === 'helpful' ? 'ORDER BY cp.helpful_count DESC, cp.created_at DESC' : 'ORDER BY cp.created_at DESC';

  const countSql = `SELECT COUNT(*) as total FROM community_posts cp ${whereSql}`;
  const countRow = db.prepare(countSql).get(...params) as { total: number };
  const total = countRow ? countRow.total : 0;

  const likedSelect = visitorId
    ? 'EXISTS(SELECT 1 FROM community_helpful_visitor_votes v WHERE v.post_id = cp.id AND v.visitor_id = ?) as viewerHasLiked'
    : '0 as viewerHasLiked';
  const queryParams = visitorId ? [visitorId, ...params, pageSize, offset] : [...params, pageSize, offset];

  const dataSql = `
    SELECT 
      cp.id,
      cp.title,
      cp.category,
      cp.author_name as authorName,
      cp.body,
      cp.suspicious_url as suspiciousUrl,
      cp.helpful_count as helpfulCount,
      cp.flag_count as flagCount,
      cp.is_hidden as isHidden,
      cp.created_at as createdAt,
      COUNT(cc.id) as commentCount,
      ${likedSelect}
    FROM community_posts cp
    LEFT JOIN community_comments cc ON cc.post_id = cp.id
    ${whereSql}
    GROUP BY cp.id
    ${orderSql}
    LIMIT ? OFFSET ?
  `;

  const rows = db.prepare(dataSql).all(...queryParams) as any[];
  const posts: CommunityPost[] = rows.map((r) => ({
    ...r,
    isHidden: Boolean(r.isHidden),
    viewerHasLiked: Boolean(r.viewerHasLiked),
  }));

  return { posts, total };
}

export function getCommunityPostById(
  id: number,
  visitorId?: string
): { post: CommunityPost; comments: CommunityComment[] } | null {
  if (!db) {
    const p = memoryStore!.posts.find((item) => item.id === id);
    if (!p) return null;
    const comments = memoryStore!.comments
      .filter((c) => c.postId === id)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(({ id: cId, postId, authorName, comment, createdAt }) => ({
        id: cId,
        postId,
        authorName,
        comment,
        createdAt,
      }));

    return {
      post: {
        id: p.id,
        title: p.title,
        category: p.category,
        authorName: p.authorName,
        body: p.body,
        suspiciousUrl: p.suspiciousUrl,
        helpfulCount: p.helpfulCount,
        flagCount: p.flagCount,
        isHidden: p.isHidden,
        createdAt: p.createdAt,
        commentCount: comments.length,
        viewerHasLiked: visitorId ? memoryStore!.helpfulVisitorVotes.has(`${p.id}:${visitorId}`) : false,
      },
      comments,
    };
  }

  const likedSelect = visitorId
    ? 'EXISTS(SELECT 1 FROM community_helpful_visitor_votes v WHERE v.post_id = cp.id AND v.visitor_id = ?) as viewerHasLiked'
    : '0 as viewerHasLiked';

  const postSql = `
    SELECT 
      cp.id,
      cp.title,
      cp.category,
      cp.author_name as authorName,
      cp.body,
      cp.suspicious_url as suspiciousUrl,
      cp.helpful_count as helpfulCount,
      cp.flag_count as flagCount,
      cp.is_hidden as isHidden,
      cp.created_at as createdAt,
      COUNT(cc.id) as commentCount,
      ${likedSelect}
    FROM community_posts cp
    LEFT JOIN community_comments cc ON cc.post_id = cp.id
    WHERE cp.id = ?
    GROUP BY cp.id
    LIMIT 1
  `;
  const postRow = (visitorId ? db.prepare(postSql).get(visitorId, id) : db.prepare(postSql).get(id)) as any;
  if (!postRow) return null;

  const commentsSql = `
    SELECT 
      id,
      post_id as postId,
      author_name as authorName,
      comment,
      created_at as createdAt
    FROM community_comments
    WHERE post_id = ?
    ORDER BY created_at ASC
  `;
  const comments = db.prepare(commentsSql).all(id) as CommunityComment[];

  return {
    post: {
      ...postRow,
      isHidden: Boolean(postRow.isHidden),
      viewerHasLiked: Boolean(postRow.viewerHasLiked),
    },
    comments,
  };
}

export function insertCommunityPost(data: {
  title: string;
  category: string;
  authorName: string;
  body: string;
  suspiciousUrl?: string | null;
  ipHash: string;
}): number {
  const createdAt = new Date().toISOString();
  if (!db) {
    const postId = memoryStore!.allocPostId();
    memoryStore!.posts.push({
      id: postId,
      title: data.title,
      category: data.category as CommunityCategory,
      authorName: data.authorName || 'Anonymous',
      body: data.body,
      suspiciousUrl: data.suspiciousUrl || null,
      helpfulCount: 0,
      flagCount: 0,
      isHidden: false,
      ipHash: data.ipHash,
      createdAt,
    });
    if (data.suspiciousUrl && data.suspiciousUrl.trim()) {
      try {
        let normUrl = data.suspiciousUrl.trim();
        if (!/^https?:\/\//i.test(normUrl)) normUrl = 'https://' + normUrl;
        const domain = new URL(normUrl).hostname.toLowerCase();
        if (!memoryStore!.reports.some((r) => r.domain === domain && r.ipHash === data.ipHash)) {
          memoryStore!.reports.push({
            id: memoryStore!.allocReportId(),
            url: normUrl,
            domain,
            category: 'Phishing',
            note: `Community report: ${data.title}`,
            ipHash: data.ipHash,
            createdAt,
          });
        }
      } catch {}
    }
    return postId;
  }

  const stmt = db.prepare(`
    INSERT INTO community_posts (title, category, author_name, body, suspicious_url, helpful_count, flag_count, is_hidden, ip_hash, created_at)
    VALUES (?, ?, ?, ?, ?, 0, 0, 0, ?, ?)
  `);
  const res = stmt.run(
    data.title,
    data.category,
    data.authorName || 'Anonymous',
    data.body,
    data.suspiciousUrl || null,
    data.ipHash,
    createdAt
  );

  const postId = Number(res.lastInsertRowid);

  if (data.suspiciousUrl && data.suspiciousUrl.trim()) {
    try {
      let normUrl = data.suspiciousUrl.trim();
      if (!/^https?:\/\//i.test(normUrl)) normUrl = 'https://' + normUrl;
      const parsed = new URL(normUrl);
      const domain = parsed.hostname.toLowerCase();
      const checkStmt = db.prepare('SELECT id FROM reports WHERE domain = ? AND ip_hash = ? LIMIT 1');
      if (!checkStmt.get(domain, data.ipHash)) {
        const insReport = db.prepare(`
          INSERT INTO reports (url, domain, category, note, ip_hash, created_at)
          VALUES (?, ?, ?, ?, ?, ?)
        `);
        insReport.run(normUrl, domain, 'Phishing', `Community report: ${data.title}`, data.ipHash, createdAt);
      }
    } catch {}
  }

  return postId;
}

export function insertCommunityComment(data: {
  postId: number;
  authorName: string;
  comment: string;
  ipHash: string;
}): number {
  const createdAt = new Date().toISOString();
  if (!db) {
    const id = memoryStore!.allocCommentId();
    memoryStore!.comments.push({
      id,
      postId: data.postId,
      authorName: data.authorName || 'Anonymous',
      comment: data.comment,
      ipHash: data.ipHash,
      createdAt,
    });
    return id;
  }
  const stmt = db.prepare(`
    INSERT INTO community_comments (post_id, author_name, comment, ip_hash, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  const res = stmt.run(data.postId, data.authorName || 'Anonymous', data.comment, data.ipHash, createdAt);
  return Number(res.lastInsertRowid);
}

export function addHelpfulVote(
  postId: number,
  visitorId: string
): { notFound: boolean; helpfulCount: number; viewerHasLiked: boolean } {
  if (!db || !addHelpfulVoteTx) {
    const post = memoryStore!.posts.find((p) => p.id === postId);
    if (!post) return { notFound: true, helpfulCount: 0, viewerHasLiked: false };
    const key = `${postId}:${visitorId}`;
    if (!memoryStore!.helpfulVisitorVotes.has(key)) {
      memoryStore!.helpfulVisitorVotes.add(key);
      post.helpfulCount = Math.max(0, post.helpfulCount) + 1;
    }
    return { notFound: false, helpfulCount: post.helpfulCount, viewerHasLiked: true };
  }
  return addHelpfulVoteTx(postId, visitorId);
}

export function removeHelpfulVote(
  postId: number,
  visitorId: string
): { notFound: boolean; helpfulCount: number; viewerHasLiked: boolean } {
  if (!db || !removeHelpfulVoteTx) {
    const post = memoryStore!.posts.find((p) => p.id === postId);
    if (!post) return { notFound: true, helpfulCount: 0, viewerHasLiked: false };
    const key = `${postId}:${visitorId}`;
    if (memoryStore!.helpfulVisitorVotes.delete(key)) {
      post.helpfulCount = Math.max(0, post.helpfulCount - 1);
    }
    return { notFound: false, helpfulCount: post.helpfulCount, viewerHasLiked: false };
  }
  return removeHelpfulVoteTx(postId, visitorId);
}

export function flagCommunityPost(
  postId: number,
  ipHash: string
): { success: boolean; flagCount: number; isHidden: boolean; alreadyFlagged?: boolean } {
  if (!db) {
    const post = memoryStore!.posts.find((p) => p.id === postId);
    const key = `${postId}:${ipHash}`;
    if (memoryStore!.flags.has(key)) {
      return {
        success: false,
        flagCount: post?.flagCount || 0,
        isHidden: Boolean(post?.isHidden),
        alreadyFlagged: true,
      };
    }
    memoryStore!.flags.add(key);
    if (post) {
      post.flagCount += 1;
      if (post.flagCount >= 3) post.isHidden = true;
    }
    return {
      success: true,
      flagCount: post?.flagCount || 0,
      isHidden: Boolean(post?.isHidden),
    };
  }

  try {
    const insertFlag = db.prepare(`
      INSERT INTO community_flags (post_id, ip_hash, created_at)
      VALUES (?, ?, ?)
    `);
    insertFlag.run(postId, ipHash, new Date().toISOString());

    const updateCount = db.prepare(`
      UPDATE community_posts
      SET flag_count = flag_count + 1,
          is_hidden = CASE WHEN flag_count + 1 >= 3 THEN 1 ELSE is_hidden END
      WHERE id = ?
    `);
    updateCount.run(postId);

    const getRow = db.prepare('SELECT flag_count as flagCount, is_hidden as isHidden FROM community_posts WHERE id = ?');
    const row = getRow.get(postId) as { flagCount: number; isHidden: number };
    return { success: true, flagCount: row?.flagCount || 0, isHidden: Boolean(row?.isHidden) };
  } catch (err: any) {
    if (err.message && err.message.includes('UNIQUE constraint failed')) {
      const getRow = db.prepare('SELECT flag_count as flagCount, is_hidden as isHidden FROM community_posts WHERE id = ?');
      const row = getRow.get(postId) as { flagCount: number; isHidden: number };
      return { success: false, flagCount: row?.flagCount || 0, isHidden: Boolean(row?.isHidden), alreadyFlagged: true };
    }
    throw err;
  }
}

export function getFlaggedPostsForAdmin(): CommunityPost[] {
  if (!db) {
    return memoryStore!.posts
      .filter((p) => p.flagCount > 0 || p.isHidden)
      .sort((a, b) => {
        if (b.flagCount !== a.flagCount) return b.flagCount - a.flagCount;
        return b.createdAt.localeCompare(a.createdAt);
      })
      .map((p) => ({
        id: p.id,
        title: p.title,
        category: p.category,
        authorName: p.authorName,
        body: p.body,
        suspiciousUrl: p.suspiciousUrl,
        helpfulCount: p.helpfulCount,
        flagCount: p.flagCount,
        isHidden: p.isHidden,
        createdAt: p.createdAt,
        commentCount: 0,
      }));
  }
  const stmt = db.prepare(`
    SELECT 
      id,
      title,
      category,
      author_name as authorName,
      body,
      suspicious_url as suspiciousUrl,
      helpful_count as helpfulCount,
      flag_count as flagCount,
      is_hidden as isHidden,
      created_at as createdAt,
      0 as commentCount
    FROM community_posts
    WHERE flag_count > 0 OR is_hidden = 1
    ORDER BY flag_count DESC, created_at DESC
  `);
  const rows = stmt.all() as any[];
  return rows.map((r) => ({ ...r, isHidden: Boolean(r.isHidden) }));
}

export function adminDeleteCommunityPost(postId: number): void {
  if (!db) {
    const idx = memoryStore!.posts.findIndex((p) => p.id === postId);
    if (idx >= 0) memoryStore!.posts.splice(idx, 1);
    for (let i = memoryStore!.comments.length - 1; i >= 0; i--) {
      if (memoryStore!.comments[i].postId === postId) memoryStore!.comments.splice(i, 1);
    }
    return;
  }
  const stmt = db.prepare('DELETE FROM community_posts WHERE id = ?');
  stmt.run(postId);
}

export function adminRestoreCommunityPost(postId: number): void {
  if (!db) {
    const post = memoryStore!.posts.find((p) => p.id === postId);
    if (post) {
      post.isHidden = false;
      post.flagCount = 0;
    }
    return;
  }
  const stmt = db.prepare('UPDATE community_posts SET is_hidden = 0, flag_count = 0 WHERE id = ?');
  stmt.run(postId);
}

export function adminDeleteCommunityComment(commentId: number): void {
  if (!db) {
    const idx = memoryStore!.comments.findIndex((c) => c.id === commentId);
    if (idx >= 0) memoryStore!.comments.splice(idx, 1);
    return;
  }
  const stmt = db.prepare('DELETE FROM community_comments WHERE id = ?');
  stmt.run(commentId);
}

// -----------------------------------------------------------------------------
// BLOG OPERATIONS
// -----------------------------------------------------------------------------

export function getBlogPosts(options?: { category?: string; search?: string }): BlogPost[] {
  if (!db) {
    let filtered = [...memoryStore!.blogPosts];
    if (options?.category && options.category !== 'All') {
      filtered = filtered.filter((p) => p.category === options.category);
    }
    if (options?.search && options.search.trim()) {
      const term = options.search.trim().toLowerCase();
      filtered = filtered.filter(
        (p) =>
          p.title.toLowerCase().includes(term) ||
          p.excerpt.toLowerCase().includes(term) ||
          p.content.toLowerCase().includes(term)
      );
    }
    return filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  let whereClauses: string[] = [];
  let params: any[] = [];

  if (options?.category && options.category !== 'All') {
    whereClauses.push('category = ?');
    params.push(options.category);
  }

  if (options?.search && options.search.trim()) {
    whereClauses.push('(title LIKE ? OR excerpt LIKE ? OR content LIKE ?)');
    const term = `%${options.search.trim().toLowerCase()}%`;
    params.push(term, term, term);
  }

  const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
  const stmt = db.prepare(`
    SELECT id, title, slug, category, excerpt, content, created_at as createdAt, updated_at as updatedAt
    FROM blog_posts
    ${whereSql}
    ORDER BY created_at DESC
  `);
  return stmt.all(...params) as BlogPost[];
}

export function getRecentBlogPosts(limit: number = 3): BlogPost[] {
  if (!db) {
    return [...memoryStore!.blogPosts]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  }
  const stmt = db.prepare(`
    SELECT id, title, slug, category, excerpt, content, created_at as createdAt, updated_at as updatedAt
    FROM blog_posts
    ORDER BY created_at DESC
    LIMIT ?
  `);
  return stmt.all(limit) as BlogPost[];
}

export function getBlogPostBySlug(slug: string): BlogPost | null {
  if (!db) {
    return memoryStore!.blogPosts.find((p) => p.slug === slug) || null;
  }
  const stmt = db.prepare(`
    SELECT id, title, slug, category, excerpt, content, created_at as createdAt, updated_at as updatedAt
    FROM blog_posts
    WHERE slug = ?
    LIMIT 1
  `);
  const row = stmt.get(slug) as BlogPost | undefined;
  return row || null;
}

export function getRelatedBlogPosts(currentId: number, category: string, limit: number = 2): BlogPost[] {
  if (!db) {
    let rows = memoryStore!.blogPosts
      .filter((p) => p.id !== currentId && p.category === category)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
    if (rows.length < limit) {
      rows = memoryStore!.blogPosts
        .filter((p) => p.id !== currentId)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .slice(0, limit);
    }
    return rows;
  }

  const stmt = db.prepare(`
    SELECT id, title, slug, category, excerpt, content, created_at as createdAt, updated_at as updatedAt
    FROM blog_posts
    WHERE id != ? AND category = ?
    ORDER BY created_at DESC
    LIMIT ?
  `);
  let rows = stmt.all(currentId, category, limit) as BlogPost[];
  if (rows.length < limit) {
    const fallbackStmt = db.prepare(`
      SELECT id, title, slug, category, excerpt, content, created_at as createdAt, updated_at as updatedAt
      FROM blog_posts
      WHERE id != ?
      ORDER BY created_at DESC
      LIMIT ?
    `);
    rows = fallbackStmt.all(currentId, limit) as BlogPost[];
  }
  return rows;
}

export function createBlogPost(data: {
  title: string;
  slug: string;
  category: string;
  excerpt: string;
  content: string;
}): number {
  const now = new Date().toISOString();
  if (!db) {
    const id = memoryStore!.allocBlogId();
    memoryStore!.blogPosts.push({
      id,
      title: data.title,
      slug: data.slug,
      category: data.category as BlogCategory,
      excerpt: data.excerpt,
      content: data.content,
      createdAt: now,
      updatedAt: now,
    });
    return id;
  }
  const stmt = db.prepare(`
    INSERT INTO blog_posts (title, slug, category, excerpt, content, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const res = stmt.run(data.title, data.slug, data.category, data.excerpt, data.content, now, now);
  return Number(res.lastInsertRowid);
}

export function updateBlogPost(
  id: number,
  data: {
    title: string;
    slug: string;
    category: string;
    excerpt: string;
    content: string;
  }
): void {
  const now = new Date().toISOString();
  if (!db) {
    const post = memoryStore!.blogPosts.find((p) => p.id === id);
    if (post) {
      post.title = data.title;
      post.slug = data.slug;
      post.category = data.category as BlogCategory;
      post.excerpt = data.excerpt;
      post.content = data.content;
      post.updatedAt = now;
    }
    return;
  }
  const stmt = db.prepare(`
    UPDATE blog_posts
    SET title = ?, slug = ?, category = ?, excerpt = ?, content = ?, updated_at = ?
    WHERE id = ?
  `);
  stmt.run(data.title, data.slug, data.category, data.excerpt, data.content, now, id);
}

export function deleteBlogPost(id: number): void {
  if (!db) {
    const idx = memoryStore!.blogPosts.findIndex((p) => p.id === id);
    if (idx >= 0) memoryStore!.blogPosts.splice(idx, 1);
    return;
  }
  const stmt = db.prepare('DELETE FROM blog_posts WHERE id = ?');
  stmt.run(id);
}
