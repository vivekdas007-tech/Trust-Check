import React, { useState } from 'react';
import { ArrowRight, Loader2 } from 'lucide-react';
import { HeroMorph } from '../components/HeroMorph.tsx';

interface HomePageProps {
  onScanWithUrl: (url: string) => void;
  onNavigateToScan: () => void;
}

interface CheckBoxItem {
  tag: string;
  title: string;
  sentences: [string, string, string];
}

const CHECK_ITEMS: CheckBoxItem[] = [
  {
    tag: '01 / Address & host',
    title: 'URL analysis',
    sentences: [
      'Lookalike domains mimic familiar sites by swapping letters (like paypa1.com), putting a trusted name inside a subdomain, or hiding behind a raw IP address.',
      'We inspect the hostname, port, subdomain depth, URL length, Punycode characters, and sensitive words like login or billing, then compare the domain against commonly impersonated brands.',
      'Spotting a deceptive host name or unusual encoding before opening a link helps keep you off fake sign-in pages.',
    ],
  },
  {
    tag: '02 / TLS handshake',
    title: 'Certificate check',
    sentences: [
      'Every HTTPS site presents a certificate that names who issued it and which domains it covers.',
      'We read that certificate straight from the server on port 443 to check that it has not expired, matches the address you entered, chains to a trusted authority, and was not signed by the site itself.',
      'An expired, mismatched, or self-signed certificate means your browser cannot confirm who controls the server, leaving anything you submit exposed or unverified.',
    ],
  },
  {
    tag: '03 / HTTP policy',
    title: 'Security headers',
    sentences: [
      'Web servers send response headers that tell your browser how to protect your session.',
      'We follow up to five redirects to confirm whether plain HTTP traffic switches to HTTPS automatically, then inspect five headers: HSTS, Content Security Policy, X-Frame-Options, X-Content-Type-Options, and Referrer-Policy.',
      'Missing protections or unencrypted redirects leave visitors open to connection downgrades, hidden framing tricks, and script injection.',
    ],
  },
  {
    tag: '04 / Registry lookup',
    title: 'Domain age',
    sentences: [
      'Many deceptive sites run on throwaway domains registered shortly before an attack and abandoned days later.',
      'We query public RDAP registries for the root domain to pull its creation date, expiry date, and registrar, then count how many days the domain has existed.',
      'A domain registered less than 30 days ago adds sharply to the risk score, while domains under 90 days old receive a smaller caution penalty.',
    ],
  },
  {
    tag: '05 / Community data',
    title: 'Community reports',
    sentences: [
      'Automated server checks do not catch every new scam, especially when a site runs with a valid certificate.',
      'We look up the target domain in our local threat reports database and display the total report count, reported categories, and recent notes left by visitors.',
      'Even a single report on file raises the risk score right away so the next person sees the warning.',
    ],
  },
];

const renderCheckIcon = (index: number) => {
  const svgProps: React.SVGProps<SVGSVGElement> = {
    width: 32,
    height: 32,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: '#EEFFB8',
    strokeWidth: 1.65,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  };

  switch (index) {
    case 0:
      return (
        <svg {...svgProps}>
          <circle cx="11" cy="11" r="7" />
          <path d="M20 20L16.2 16.2" />
        </svg>
      );
    case 1:
      return (
        <svg {...svgProps}>
          <circle cx="12" cy="9.5" r="5.5" />
          <path d="M9 14.2L8 21L12 18.8L16 21L15 14.2" />
        </svg>
      );
    case 2:
      return (
        <svg {...svgProps}>
          <path d="M12 3L4 6.5V11.5C4 16.5 7.4 20.4 12 21.5C16.6 20.4 20 16.5 20 11.5V6.5L12 3Z" />
        </svg>
      );
    case 3:
      return (
        <svg {...svgProps}>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7V12L15.5 14" />
        </svg>
      );
    case 4:
      return (
        <svg {...svgProps}>
          <path d="M4 6.5C4 5.1 5.1 4 6.5 4H17.5C18.9 4 20 5.1 20 6.5V14.5C20 15.9 18.9 17 17.5 17H10L5.5 20.5V16.8C4.6 16.4 4 15.5 4 14.5V6.5Z" />
        </svg>
      );
    default:
      return null;
  }
};

const CheckRow: React.FC<{
  item: CheckBoxItem;
  index: number;
}> = ({ item, index }) => {
  return (
    <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-10 items-start">
      <div className="md:col-span-4">
        <div className="flex items-center gap-3.5">
          <span
            aria-hidden="true"
            className="shrink-0 flex items-center justify-center"
          >
            {renderCheckIcon(index)}
          </span>
          <h3 className="font-display font-bold text-[26px] sm:text-[30px] lg:text-[32px] text-[#F5F5F5] tracking-[-0.04em] leading-tight">
            {item.title}
          </h3>
        </div>
      </div>

      <div className="md:col-span-8 space-y-3 text-[16px] sm:text-[17px] lg:text-[18px] text-[#A3A3A3] leading-relaxed max-w-[64ch]">
        <p>{item.sentences[0]}</p>
        <p>{item.sentences[1]}</p>
        <p>{item.sentences[2]}</p>
      </div>
    </div>
  );
};

export const HomePage: React.FC<HomePageProps> = ({
  onScanWithUrl,
  onNavigateToScan,
}) => {
  const [inlineUrl, setInlineUrl] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);

  const handleInlineSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    if (inlineUrl.trim()) {
      onScanWithUrl(inlineUrl.trim());
    } else {
      onNavigateToScan();
    }
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6">
      {/* A. HERO SECTION */}
      <section className="py-10 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
        {/* Left Column */}
        <div className="lg:col-span-7 space-y-6">
          <h1
            className="font-display font-extrabold text-[#F5F5F5] tracking-[-0.04em] leading-[1.03]"
            style={{ fontSize: 'clamp(44px, 6vw, 72px)' }}
          >
            Check links before you <span className="text-[#C6F10E]">trust</span> them
          </h1>

          <p className="text-[18px] text-[#A3A3A3] leading-relaxed max-w-[70ch]">
            Paste a web address to inspect how the domain is built, read its HTTPS certificate straight from the server, check security headers, and look up its registration age. We pair those live checks with abuse reports filed by visitors so you can spot warning signs before you click.
          </p>

          {/* 56px Pill Input with Attached --lime Pill Scan Button */}
          <form onSubmit={handleInlineSubmit} className="max-w-xl pt-1">
            <div className="h-[56px] p-1.5 rounded-full bg-[#131313] border border-[rgba(255,255,255,0.08)] focus-within:border-[#C6F10E] flex items-center gap-2 transition-colors">
              <input
                type="text"
                value={inlineUrl}
                onChange={(e) => setInlineUrl(e.target.value)}
                placeholder="Enter a web address or domain (e.g. example.com)"
                aria-label="Website URL to scan"
                disabled={submitting}
                className="flex-1 min-w-0 h-full pl-4 pr-2 bg-transparent text-[15px] text-[#F5F5F5] placeholder-[#A3A3A3] font-mono border-0"
              />
              <button
                type="submit"
                disabled={submitting}
                className="h-full px-5 sm:px-6 rounded-full bg-[#C6F10E] hover:bg-[#D4FF26] disabled:bg-[#262626] disabled:text-[#A3A3A3] text-[#0A0A0A] font-bold text-[15px] inline-flex items-center justify-center gap-2 transition-colors shrink-0 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 shrink-0 animate-spin motion-reduce:animate-none" />
                ) : (
                  <ArrowRight className="w-4 h-4 shrink-0" />
                )}
                <span>Scan</span>
              </button>
            </div>
          </form>
        </div>

        {/* Right Column: 3D Morphing Point-Cloud */}
        <div className="lg:col-span-5">
          <HeroMorph className="w-full h-[320px] lg:h-[520px]" />
        </div>
      </section>

      {/* B. SECTION TITLE */}
      <section className="py-10 lg:py-16 border-t border-[rgba(255,255,255,0.08)]">
        <div className="text-center max-w-2xl mx-auto mb-10 lg:mb-14 space-y-4">
          <h2 className="font-display font-extrabold text-[40px] sm:text-[48px] text-[#F5F5F5] tracking-[-0.04em] leading-[1.08]">
            What we <span className="text-[#C6F10E]">check</span>
          </h2>
          <p className="text-[18px] text-[#A3A3A3] leading-relaxed max-w-[70ch] mx-auto">
            Each scan runs five live checks against the server and public registries, then produces a score from 0 to 100. When external threat feeds are enabled on the server, those results count toward the score as well.
          </p>
        </div>

        {/* C. CLEAN BOX-FREE STACKED LIST WITH ICONS BESIDE TITLES */}
        <div className="max-w-5xl mx-auto space-y-12 sm:space-y-16">
          {CHECK_ITEMS.map((item, idx) => (
            <CheckRow
              key={item.tag}
              item={item}
              index={idx}
            />
          ))}
        </div>
      </section>
    </div>
  );
};
