# TrustCheck — Enterprise URL Security Analyzer & Intelligence Platform

TrustCheck is an enterprise-grade URL security application that combines automated transport/certificate diagnostics, real-time RDAP verification, collaborative threat intelligence, community incident sharing, and expert security research publications.

---

## Quick Setup & Running Locally

### 1. Install Dependencies
```bash
npm install
```

### 2. Configure Environment Variables
Copy `.env.example` to `.env` if custom configurations are needed:
```bash
cp .env.example .env
```
Default Administrator credentials:
- `ADMIN_PASSWORD`: Configures access to `/admin` (defaults to `admin123` if unset).

### 3. Start the Development Server
```bash
npm run dev
```
The server will start on port `3000` (`http://localhost:3000`).

### 4. Production Build
```bash
npm run build
npm start
```

---

## Application Pages & Structure

1. **Home (`/`)**:
   - Informational landing page featuring the core value proposition.
   - Inline URL scanner launcher with prefill and auto-scan capabilities.
   - "What We Check" feature breakdown (URL analysis, TLS certificates, defensive headers, community reports).
   - "How It Works" 3-step procedural guide.
   - Real-time database telemetry (Total Scans, Total Community Reports, Total Discussions).
   - Latest 3 research publications from the Blog.

2. **Scan (`/scan`)**:
   - Automated socket-level security inspector.
   - Computes weighted Risk Scores (0–100) and verdicts (**Safe**, **Suspicious**, **Dangerous**).
   - Detailed inspection across URL naming heuristics, SSL/TLS certificates, HTTP defensive headers, and RDAP registration age.

3. **Threat Feed (`/threat-feed`)**:
   - Aggregated repository of reported suspicious domains.
   - Filter by threat classification (Phishing, Fake payment link, Fake job portal, Malware, Other).
   - Keyword search and server-side pagination.
   - One-click CSV export (`/api/threat-feed/export-csv`).

4. **Report a Site (`/report`)**:
   - Community threat reporting interface with 24-hour duplicate prevention per IP per domain.

5. **History (`/history`)**:
   - Persistent log of the 20 most recent scans stored in SQLite. Click any row to reopen the full diagnostic report.

6. **Community (`/community` & `/community/:id`)**:
   - Peer discussion forum for sharing phishing experiences, prevention advice, opinions, and questions.
   - Strict XSS protection: all user content is stored and rendered as plain text (URLs are never rendered as clickable anchors).
   - Post filtering by category, keyword search, pagination, and sorting by Newest or Most Helpful.
   - "Helpful" vote tracking (1 vote per IP per post).
   - Flagging mechanism: posts with 3 or more flags are automatically hidden from public view and routed to the moderation queue.
   - Optional suspicious URL linking: automatically logs reported targets into the Threat Feed.
   - Rate limited to 5 posts and 20 comments per hour per client IP.

7. **Blog Publications (`/blog` & `/blog/:slug`)**:
   - Educational articles on quishing (QR phishing), recruitment fraud, UPI payment scams, AI voice cloning, and certificate authority trust chains.
   - Clean, readable column layout (~700px width) with safe Markdown parsing.
   - "How to Stay Safe" summary checklist and related research recommendations.

8. **Admin Portal (`/admin`)**:
   - Protected administration console accessed via `/admin` (not linked in public navigation).
   - Password authentication backed by HttpOnly session cookies.
   - Full publication lifecycle management: create, edit, live-preview Markdown, and delete blog posts.
   - Community moderation queue: review flagged discussions, clear flags/restore posts, or permanently purge abusive records.

---

## Security Safeguards
- **SSRF Immunity**: Prohibits connections to private, loopback, link-local, and multicast IP ranges (RFC 1918, RFC 3927, RFC 6890, RFC 4193).
- **Socket Safety**: 10-second timeout on all outbound requests with zero iframe execution.
- **SQL Sanitization**: All database operations execute through parameterized SQLite statements.
- **Plaintext User Content**: Strict absence of clickable anchors in community user content to prevent malicious drive-by links.
