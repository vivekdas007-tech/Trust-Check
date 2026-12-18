/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect } from 'react';
import { Navbar, type PageId } from './components/Navbar.tsx';
import { Footer } from './components/Footer.tsx';
import { HomePage } from './pages/HomePage.tsx';
import { ScannerPage } from './pages/ScannerPage.tsx';
import { ReportPage } from './pages/ReportPage.tsx';
import { HistoryPage } from './pages/HistoryPage.tsx';
import { CommunityPage } from './pages/CommunityPage.tsx';
import { CommunityPostDetailPage } from './pages/CommunityPostDetailPage.tsx';
import { BlogPage } from './pages/BlogPage.tsx';
import { BlogPostDetailPage } from './pages/BlogPostDetailPage.tsx';
import { AdminPage } from './pages/AdminPage.tsx';
import { InteractiveBackground } from './components/InteractiveBackground.tsx';
import type { FullScanReport } from './types.ts';

function parseRoute(): { page: PageId; param?: string } {
  const rawPath = window.location.pathname;
  const path = rawPath.toLowerCase();

  if (path === '/scan') return { page: 'scan' };
  if (path === '/report') return { page: 'report' };
  if (path === '/history') return { page: 'history' };
  if (path === '/admin') return { page: 'admin' };

  if (path.startsWith('/community/')) {
    const id = rawPath.slice('/community/'.length);
    if (id && !isNaN(parseInt(id, 10))) {
      return { page: 'community-detail', param: id };
    }
    return { page: 'community' };
  }
  if (path === '/community') return { page: 'community' };

  if (path.startsWith('/articles/')) {
    const slug = rawPath.slice('/articles/'.length);
    if (slug) {
      return { page: 'blog-detail', param: slug };
    }
    return { page: 'blog' };
  }
  if (path === '/articles') return { page: 'blog' };

  if (path.startsWith('/blog/')) {
    const slug = rawPath.slice('/blog/'.length);
    if (slug) {
      window.history.replaceState({}, '', `/articles/${slug}`);
      return { page: 'blog-detail', param: slug };
    }
    window.history.replaceState({}, '', '/articles');
    return { page: 'blog' };
  }
  if (path === '/blog') {
    window.history.replaceState({}, '', '/articles');
    return { page: 'blog' };
  }

  return { page: 'home' };
}

export default function App() {
  const [currentPage, setCurrentPage] = useState<PageId>('home');
  const [routeParam, setRouteParam] = useState<string | undefined>(undefined);

  // Scanner state
  const [scanInitialUrl, setScanInitialUrl] = useState<string>('');
  const [scanAutoTrigger, setScanAutoTrigger] = useState<boolean>(false);
  const [activeReport, setActiveReport] = useState<FullScanReport | null>(null);

  // Report Form prefill
  const [reportDomainPrefill, setReportDomainPrefill] = useState<string | undefined>(undefined);

  useEffect(() => {
    const route = parseRoute();
    setCurrentPage(route.page);
    setRouteParam(route.param);

    const handlePopState = () => {
      const r = parseRoute();
      setCurrentPage(r.page);
      setRouteParam(r.param);
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    switch (currentPage) {
      case 'scan':
        document.title = 'Scan — TrustCheck';
        break;
      case 'report':
        document.title = 'Report a Site — TrustCheck';
        break;
      case 'history':
        document.title = 'History — TrustCheck';
        break;
      case 'community':
      case 'community-detail':
        document.title = 'Community — TrustCheck';
        break;
      case 'blog':
      case 'blog-detail':
        document.title = 'Articles — TrustCheck';
        break;
      case 'admin':
        document.title = 'Admin — TrustCheck';
        break;
      default:
        document.title = 'TrustCheck';
        break;
    }
  }, [currentPage]);

  const navigate = (page: PageId, param?: string, pathOverride?: string) => {
    setCurrentPage(page);
    setRouteParam(param);

    let path = '/';
    if (pathOverride) {
      path = pathOverride;
    } else {
      switch (page) {
        case 'home':
          path = '/';
          break;
        case 'scan':
          path = '/scan';
          break;
        case 'report':
          path = '/report';
          break;
        case 'history':
          path = '/history';
          break;
        case 'community':
          path = '/community';
          break;
        case 'community-detail':
          path = `/community/${param}`;
          break;
        case 'blog':
          path = '/articles';
          break;
        case 'blog-detail':
          path = `/articles/${param}`;
          break;
        case 'admin':
          path = '/admin';
          break;
      }
    }

    if (window.location.pathname !== path) {
      window.history.pushState({}, '', path);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleScanWithUrl = (url: string) => {
    setActiveReport(null);
    setScanInitialUrl(url);
    setScanAutoTrigger(true);
    navigate('scan');
  };

  const handleOpenReportFromHistory = (report: FullScanReport) => {
    setActiveReport(report);
    setScanInitialUrl(report.url);
    setScanAutoTrigger(false);
    navigate('scan');
  };

  const handlePrimaryNavigate = (page: PageId) => {
    setActiveReport(null);
    setScanInitialUrl('');
    setScanAutoTrigger(false);
    navigate(page);
  };

  return (
    <div className="relative min-h-screen flex flex-col bg-[#0A0A0A] text-[#F5F5F5]">
      <InteractiveBackground />
      <div className="relative z-10 flex flex-col min-h-screen">
        <Navbar
          currentPage={currentPage}
          onNavigate={handlePrimaryNavigate}
        />

        <main className="flex-1">
          {/* 1. HOME LANDING PAGE */}
          {currentPage === 'home' && (
            <HomePage
              onScanWithUrl={handleScanWithUrl}
              onNavigateToScan={() => navigate('scan')}
            />
          )}

          {/* 2. SCANNER PAGE (/scan) */}
          {currentPage === 'scan' && (
            <ScannerPage
              initialReport={activeReport}
              initialUrl={scanInitialUrl}
              autoScan={scanAutoTrigger}
              onNavigateToReport={(domain) => {
                setReportDomainPrefill(domain);
                navigate('report');
              }}
            />
          )}

          {/* 3. REPORT A SITE PAGE (/report) */}
          {currentPage === 'report' && (
            <ReportPage
              initialDomain={reportDomainPrefill}
              onNavigateToScan={(submittedUrl) => {
                if (submittedUrl) {
                  handleScanWithUrl(submittedUrl);
                } else {
                  navigate('scan');
                }
              }}
            />
          )}

          {/* 4. HISTORY PAGE (/history) */}
          {currentPage === 'history' && (
            <HistoryPage onOpenReport={handleOpenReportFromHistory} />
          )}

          {/* 5. COMMUNITY DISCUSSIONS (/community) */}
          {currentPage === 'community' && (
            <CommunityPage
              onSelectPost={(id) => navigate('community-detail', String(id))}
              onScanUrl={handleScanWithUrl}
            />
          )}

          {currentPage === 'community-detail' && routeParam && (
            <CommunityPostDetailPage
              postId={parseInt(routeParam, 10)}
              onBack={() => navigate('community')}
              onScanUrl={handleScanWithUrl}
            />
          )}

          {/* 6. ARTICLES (/articles) */}
          {currentPage === 'blog' && (
            <BlogPage onSelectArticle={(slug) => navigate('blog-detail', slug)} />
          )}

          {currentPage === 'blog-detail' && routeParam && (
            <BlogPostDetailPage
              slug={routeParam}
              onBack={() => navigate('blog')}
              onSelectArticle={(slug) => navigate('blog-detail', slug)}
            />
          )}

          {/* 7. ADMIN DASHBOARD (/admin) */}
          {currentPage === 'admin' && <AdminPage />}
        </main>

        <Footer onNavigate={(page) => navigate(page)} />
      </div>
    </div>
  );
}
