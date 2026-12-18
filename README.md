# TrustCheck

**From suspicious links to explainable security intelligence.**  
A full-stack URL security analyzer and community threat-intelligence platform that turns live network diagnostics, registry lookups, external vendor reputation checks, and user-submitted abuse reports into a clear, actionable risk verdict.

> *"Don't just trust a padlock — inspect the domain, the certificate, the headers, and the community evidence behind it."*

---

## 💡 The Problem

Modern phishing sites frequently use valid HTTPS certificates, lookalike domains, and short-lived infrastructure that appear legitimate at a glance. Everyday users rarely have a simple way to inspect what sits behind a link before clicking—such as how recently a domain was registered, whether its certificate matches the host, whether defensive browser headers are present, or whether security vendors and visitors have already flagged it.

**TrustCheck** brings these checks together in one place: instead of relying on a single indicator, it runs multiple live diagnostics and combines them with threat intelligence and clear user guidance into an easy-to-understand report.

---

## ✨ Key Features

| Capability | What it does |
| --- | --- |
| 🔍 **URL & host analysis** | Inspects link structure, subdomain depth, encoding patterns, and potential brand lookalikes. |
| 🔒 **TLS/SSL certificate check** | Verifies HTTPS certificate validity, expiration, trusted issuer chain, and hostname matching. |
| 🛡️ **Security header audit** | Checks HTTPS redirection and key defensive HTTP response headers. |
| 🕰️ **Domain age lookup** | Queries public RDAP registries to surface domain registration age and registrar details. |
| 🌐 **Threat database & vendor analysis** | Optionally checks external threat feeds (such as VirusTotal and Google Safe Browsing) to surface threat categories, vendor-by-vendor verdicts, and actionable do/don't guidance. |
| 📊 **Explainable risk scoring** | Produces an overall risk score (`0–100`), verdict (`Safe`, `Suspicious`, `Dangerous`), and downloadable PDF report. |
| 🚨 **Community threat reporting** | Lets visitors report suspicious URLs to help warn future users. |
| 💬 **Community discussions** | Categorized discussion board with search, helpful votes, comments, and moderation support. |
| 📚 **Security articles** | Educational guides covering common online scams, phishing tactics, and web security fundamentals. |

---

## 🔁 How It Works

When a user submits a URL for scanning:

1. **Input & Target Validation** — Normalizes the web address and verifies that the target resolves to a valid public host, returning clear diagnostics if a domain does not exist or is unreachable.
2. **Concurrent Live Checks** — Evaluates URL structure, inspects the TLS certificate, audits HTTP headers/redirects, and queries RDAP registration records.
3. **Community & Threat Intelligence** — Checks community-reported domains and external threat-intelligence feeds (including vendor analysis and threat categories when configured).
4. **Risk Verdict, Guidance & PDF Export** — Combines all findings into a weighted `0–100` score with plain-language explanations, recommended safety actions, and one-click PDF export.

---

## 🛠️ Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, Motion, Lucide React |
| **3D Visuals** | Three.js |
| **PDF Export** | jsPDF, jsPDF-AutoTable |
| **Backend** | Node.js, Express |
| **Database** | SQLite |
| **Deployment** | Vercel (Static SPA + Serverless Functions) |

---

## 🏗️ Architecture

```text
Browser (React + Vite SPA)
   │
   ├── Pages & Static Assets ──────────► CDN / Static Hosting
   │
   └── API Requests ───────────────────► Express Backend (Serverless / Node)
                                              │
                ┌─────────────────────────────┼─────────────────────────────┐
                ▼                             ▼                             ▼
       Live Diagnostic Checks       Risk Scoring & Guidance      Database & Threat Intel
   (URL, TLS, Headers, RDAP)       (0–100 Score & Actions)     (Scans, Reports, Articles)
```

---

## 📁 Project Structure

```text
TrustCheck/
├── api/            # Serverless API entrypoint
├── public/         # Static assets
├── server/         # Backend API, diagnostic modules & data layer
├── src/            # React frontend (components, pages & utilities)
├── index.html      # Application entry HTML
├── package.json    # Project scripts and dependencies
├── server.ts       # Local development server
├── tsconfig.json   # TypeScript configuration
├── vercel.json     # Deployment routing configuration
└── vite.config.ts  # Frontend bundler configuration
```

---

## 🚀 Getting Started

### Local Development
1. Clone the repository and install dependencies:
   ```bash
   git clone <your-repo-url>
   cd TrustCheck
   npm install
   ```
2. Configure any optional environment variables in a local `.env` file (based on `.env.example`)—never commit `.env` to version control.
3. Start the development server:
   ```bash
   npm run dev
   ```
   Open `http://localhost:3000` in your browser.

### Deploying to Vercel
1. Push the repository to GitHub and import it in **Vercel**.
2. Add any optional API keys or configuration variables in **Vercel → Project Settings → Environment Variables**.
3. Deploy—routing and build settings are preconfigured.

---

## ⚠️ Disclaimer

TrustCheck provides informational security diagnostics based on public records, live server responses, optional external threat feeds, and community reports at the time of each scan. A low risk score is a helpful signal, not a guarantee that a website is safe.
