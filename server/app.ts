import dotenv from 'dotenv';
import express from 'express';
import rateLimit from 'express-rate-limit';
import crypto from 'crypto';
import { validateUrlForSsrf } from './ssrf.js';
import { analyzeUrl } from './urlAnalysis.js';
import { validateCertificate } from './certValidation.js';
import { auditSecurityHeaders } from './headerAudit.js';
import { queryDomainRdap } from './rdap.js';
import { checkOptionalThreatApis } from './optionalIntegrations.js';
import { calculateRiskScore, getCommunityReportPenalty } from './scoring.js';
import {
  hashIp,
  checkDuplicateReport,
  insertReport,
  getDomainReputation,
  getThreatFeed,
  getAllThreatReportsForCsv,
  saveScanReport,
  getRecentScans,
  getScanById,
  deleteAllScans,
  getSiteStats,
  checkCommunityPostRateLimit,
  checkCommunityCommentRateLimit,
  getCommunityPosts,
  getCommunityPostById,
  insertCommunityPost,
  insertCommunityComment,
  addHelpfulVote,
  removeHelpfulVote,
  flagCommunityPost,
  getFlaggedPostsForAdmin,
  adminDeleteCommunityPost,
  adminRestoreCommunityPost,
  adminDeleteCommunityComment,
  getBlogPosts,
  getRecentBlogPosts,
  getBlogPostBySlug,
  getRelatedBlogPosts,
  createBlogPost,
  updateBlogPost,
  deleteBlogPost,
} from './db.js';
import type { FullScanReport } from './types.js';

if (!process.env.VERCEL) {
  try {
    dotenv.config();
  } catch {}
}

export const app = express();

const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD?.trim() || 'admin123';
const SESSION_SECRET = process.env.SESSION_SECRET?.trim() || 'trustcheck_admin_secret_key_2026';

app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.set('trust proxy', 1);

function parseCookies(req: express.Request): Record<string, string> {
  const list: Record<string, string> = {};
  const rc = req.headers.cookie;
  if (!rc) return list;
  rc.split(';').forEach((cookie) => {
    const parts = cookie.split('=');
    const key = parts.shift()?.trim();
    if (key) {
      try {
        list[key] = decodeURIComponent(parts.join('='));
      } catch {
        list[key] = parts.join('=');
      }
    }
  });
  return list;
}

function getExpectedAdminToken(): string {
  return crypto.createHmac('sha256', SESSION_SECRET).update(ADMIN_PASSWORD).digest('hex');
}

function isAdminAuthenticated(req: express.Request): boolean {
  const cookies = parseCookies(req);
  const sessionToken = cookies['trustcheck_admin_session'];
  return Boolean(sessionToken && sessionToken === getExpectedAdminToken());
}

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction): void {
  if (!isAdminAuthenticated(req)) {
    res.status(401).json({ error: 'Unauthorized: Admin authentication required.' });
    return;
  }
  next();
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function getClientIp(req: express.Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  const firstForwarded = Array.isArray(forwarded)
    ? forwarded[0]
    : forwarded?.split(',')[0]?.trim();
  return firstForwarded || req.ip || req.socket?.remoteAddress || '127.0.0.1';
}

function isHttpsRequest(req: express.Request): boolean {
  const proto = req.headers['x-forwarded-proto'];
  const protoValue = Array.isArray(proto) ? proto[0] : proto;
  return Boolean(req.secure || protoValue === 'https');
}

const scanLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => getClientIp(req),
  validate: false,
  message: {
    error: 'Too many scan requests. Rate limit is 20 scans per minute per IP.',
  },
});

const helpfulLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => getClientIp(req),
  validate: false,
  message: {
    error: 'Too many helpful vote requests. Please wait a moment and try again.',
  },
});

const VISITOR_ID_REGEX = /^[a-zA-Z0-9_-]{16,80}$/;

function getVisitorKey(req: express.Request): string {
  const headerVisitorId = req.header('x-visitor-id')?.trim();
  if (headerVisitorId && VISITOR_ID_REGEX.test(headerVisitorId)) {
    return `v:${headerVisitorId}`;
  }
  return `ip:${hashIp(getClientIp(req))}`;
}

function normalizeInputUrl(raw: string): string {
  let trimmed = raw.trim();
  if (!trimmed) throw new Error('URL cannot be empty');

  if (!/^https?:\/\//i.test(trimmed)) {
    trimmed = 'https://' + trimmed;
  }

  const parsed = new URL(trimmed);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only HTTP and HTTPS protocols are supported.');
  }

  return parsed.toString();
}

function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^\w\-]+/g, '')
    .replace(/\-\-+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
}

// -----------------------------------------------------------------------------
// HEALTH & LIVE STATS ROUTE
// -----------------------------------------------------------------------------
app.get('/api/health', (_req, res): void => {
  res.json({ ok: true });
});

app.get('/api/stats', (_req, res): void => {
  try {
    const stats = getSiteStats();
    res.json(stats);
  } catch {
    res.status(500).json({ error: 'Failed to retrieve site statistics.' });
  }
});

// -----------------------------------------------------------------------------
// SCANNER API ROUTES
// -----------------------------------------------------------------------------
app.post('/api/scan', scanLimiter, async (req, res): Promise<void> => {
  try {
    const rawUrl = req.body?.url;
    if (!rawUrl || typeof rawUrl !== 'string') {
      res.status(400).json({ error: 'Please provide a valid URL string.' });
      return;
    }

    let targetUrl: string;
    try {
      targetUrl = normalizeInputUrl(rawUrl);
    } catch (err: any) {
      res.status(400).json({ error: err.message || 'Invalid URL format.' });
      return;
    }

    const parsed = new URL(targetUrl);
    const hostname = parsed.hostname.toLowerCase();

    // SSRF & Host Reachability Check
    const ssrfCheck = await validateUrlForSsrf(targetUrl);
    if (!ssrfCheck.safe) {
      res.status(400).json({
        error: ssrfCheck.error || 'The requested URL cannot be reached safely.',
      });
      return;
    }

    // Execute scans concurrently with individual fault tolerance
    const [
      urlAnalysis,
      certResult,
      headerResult,
      domainInfo,
      reputationData,
      optionalExternal,
    ] = await Promise.all([
      Promise.resolve(analyzeUrl(targetUrl)),
      validateCertificate(hostname),
      auditSecurityHeaders(targetUrl),
      queryDomainRdap(hostname),
      Promise.resolve(getDomainReputation(hostname)),
      checkOptionalThreatApis(targetUrl),
    ]);

    const communityScoreImpact = getCommunityReportPenalty(reputationData.count);
    const reportWord = reputationData.count === 1 ? 'report' : 'reports';
    const communityReputation = {
      status: (reputationData.count >= 5 ? 'fail' : reputationData.count > 0 ? 'warn' : 'pass') as any,
      explanation:
        reputationData.count > 0
          ? `${reputationData.count} community ${reportWord}, contributing ${communityScoreImpact} points to the risk score.`
          : '0 community reports, contributing 0 points to the risk score.',
      domain: hostname,
      reportCount: reputationData.count,
      scoreImpact: communityScoreImpact,
      categoryBreakdown: reputationData.categories,
      recentReports: reputationData.recent,
      flags:
        reputationData.count > 0
          ? [`${reputationData.count} community ${reportWord}, contributing ${communityScoreImpact} points to the risk score.`]
          : [],
    };

    const scoring = calculateRiskScore(
      urlAnalysis,
      certResult,
      headerResult,
      domainInfo,
      communityReputation,
      optionalExternal
    );

    const report: FullScanReport = {
      id: crypto.randomUUID(),
      url: targetUrl,
      domain: hostname,
      scannedAt: new Date().toISOString(),
      riskScore: scoring.score,
      verdict: scoring.verdict,
      reasons: scoring.reasons,
      urlAnalysis,
      certificate: certResult,
      securityHeaders: headerResult,
      domainInfo,
      communityReputation,
      externalThreats: optionalExternal,
    };

    try {
      saveScanReport(report);
    } catch (saveErr) {
      console.warn('Could not persist scan report:', saveErr);
    }
    res.json(report);
  } catch (err: any) {
    console.error('Scan execution error:', err);
    res.status(500).json({ error: err?.message || 'Failed to complete URL security scan.' });
  }
});

app.get('/api/scan/:id', (req, res): void => {
  try {
    const { id } = req.params;
    const report = getScanById(id);
    if (!report) {
      res.status(404).json({ error: 'Scan report not found.' });
      return;
    }
    res.json(report);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to retrieve scan report.' });
  }
});

app.get('/api/history', (_req, res): void => {
  try {
    const history = getRecentScans(20);
    res.json(history);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to load scan history.' });
  }
});

app.delete('/api/history', scanLimiter, (_req, res): void => {
  try {
    const deletedCount = deleteAllScans();
    res.json({ success: true, deletedCount });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to delete scan history.' });
  }
});

// -----------------------------------------------------------------------------
// THREAT FEED & REPORT A SITE
// -----------------------------------------------------------------------------
app.post('/api/reports', (req, res): void => {
  try {
    const { url, category, note } = req.body ?? {};

    if (!url || typeof url !== 'string') {
      res.status(400).json({ error: 'URL is required.' });
      return;
    }

    const validCategories = ['Phishing', 'Fake payment link', 'Fake job portal', 'Malware', 'Other'];
    if (!category || !validCategories.includes(category)) {
      res.status(400).json({
        error: `Invalid category. Must be one of: ${validCategories.join(', ')}`,
      });
      return;
    }

    let normalizedUrl: string;
    try {
      normalizedUrl = normalizeInputUrl(url);
    } catch {
      res.status(400).json({ error: 'Invalid URL format.' });
      return;
    }

    const domain = new URL(normalizedUrl).hostname.toLowerCase();
    const clientIp = getClientIp(req);
    const ipHash = hashIp(clientIp);

    if (checkDuplicateReport(domain, ipHash)) {
      res.status(429).json({
        error: 'A report for this domain has already been submitted from your network in the last 24 hours.',
      });
      return;
    }

    const cleanNote = note && typeof note === 'string' ? escapeHtml(note.trim().slice(0, 500)) : null;
    const reportId = insertReport(normalizedUrl, domain, category, cleanNote, ipHash);

    res.status(201).json({
      success: true,
      reportId,
      message: 'Report logged successfully in threat database.',
    });
  } catch (err: any) {
    console.error('Error recording report:', err);
    res.status(500).json({ error: err?.message || 'Failed to submit report.' });
  }
});

app.get('/api/threat-feed', (req, res): void => {
  try {
    const search = req.query.search ? String(req.query.search) : undefined;
    const category = req.query.category ? String(req.query.category) : undefined;
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10));
    const pageSize = Math.min(50, Math.max(1, parseInt(String(req.query.pageSize || '10'), 10)));

    const result = getThreatFeed({ search, category, page, pageSize });

    res.json({
      items: result.items,
      total: result.total,
      page,
      pageSize,
      totalPages: Math.ceil(result.total / pageSize),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to fetch threat feed.' });
  }
});

app.get('/api/threat-feed/export-csv', (_req, res): void => {
  try {
    const rows = getAllThreatReportsForCsv();

    let csv = 'Domain,Category,URL,Note,Reported At\r\n';
    for (const r of rows) {
      const cleanDomain = `"${(r.domain || '').replace(/"/g, '""')}"`;
      const cleanCat = `"${(r.category || '').replace(/"/g, '""')}"`;
      const cleanUrl = `"${(r.url || '').replace(/"/g, '""')}"`;
      const cleanNote = `"${(r.note || '').replace(/"/g, '""')}"`;
      const cleanDate = `"${(r.createdAt || '').replace(/"/g, '""')}"`;
      csv += `${cleanDomain},${cleanCat},${cleanUrl},${cleanNote},${cleanDate}\r\n`;
    }

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="trustcheck-threat-feed.csv"');
    res.send(csv);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'Failed to export CSV.' });
  }
});

// -----------------------------------------------------------------------------
// COMMUNITY DISCUSSION BOARD API
// -----------------------------------------------------------------------------
app.get('/api/community/posts', (req, res): void => {
  try {
    const category = req.query.category ? String(req.query.category) : undefined;
    const search = req.query.search ? String(req.query.search) : undefined;
    const sort = req.query.sort === 'helpful' ? 'helpful' : 'newest';
    const page = Math.max(1, parseInt(String(req.query.page || '1'), 10));
    const pageSize = 10;
    const visitorId = getVisitorKey(req);

    const result = getCommunityPosts({ category, search, sort, page, pageSize, visitorId });
    res.json({
      posts: result.posts,
      total: result.total,
      page,
      pageSize,
      totalPages: Math.ceil(result.total / pageSize),
    });
  } catch {
    res.status(500).json({ error: 'Failed to retrieve community discussions.' });
  }
});

app.get('/api/community/posts/:id', (req, res): void => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: 'Invalid post ID.' });
      return;
    }

    const visitorId = getVisitorKey(req);
    const data = getCommunityPostById(id, visitorId);
    if (!data) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    if (data.post.isHidden && !isAdminAuthenticated(req)) {
      res.status(404).json({ error: 'This post is under community moderation review.' });
      return;
    }

    res.json(data);
  } catch {
    res.status(500).json({ error: 'Failed to fetch discussion details.' });
  }
});

app.post('/api/community/posts', (req, res): void => {
  try {
    const ipHash = hashIp(getClientIp(req));

    if (!checkCommunityPostRateLimit(ipHash)) {
      res.status(429).json({ error: 'Rate limit exceeded: You may publish a maximum of 5 posts per hour.' });
      return;
    }

    const { title, category, authorName, body, suspiciousUrl } = req.body ?? {};

    if (!title || typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ error: 'Title is required.' });
      return;
    }

    if (!body || typeof body !== 'string' || !body.trim()) {
      res.status(400).json({ error: 'Body content is required.' });
      return;
    }

    const validCategories = ['Experience', 'Opinion', 'Prevention Tip', 'Question'];
    if (!category || !validCategories.includes(category)) {
      res.status(400).json({ error: `Category must be one of: ${validCategories.join(', ')}` });
      return;
    }

    if (title.trim().length > 120) {
      res.status(400).json({ error: 'Title must be 120 characters or fewer.' });
      return;
    }

    if (body.trim().length > 2000) {
      res.status(400).json({ error: 'Body must be 2000 characters or fewer.' });
      return;
    }

    const urlMatches = body.match(/https?:\/\//gi) || [];
    if (urlMatches.length > 3) {
      res.status(400).json({ error: 'Content exceeds the safety limit of 3 URLs per post.' });
      return;
    }

    if (/(.)\1{14,}/.test(body) || /(.)\1{14,}/.test(title)) {
      res.status(400).json({ error: 'Submission rejected due to repetitive character patterns.' });
      return;
    }

    const cleanTitle = escapeHtml(title.trim());
    const cleanBody = escapeHtml(body.trim());
    const cleanAuthor = authorName && typeof authorName === 'string' && authorName.trim()
      ? escapeHtml(authorName.trim().slice(0, 50))
      : 'Anonymous';

    let cleanSuspiciousUrl: string | null = null;
    if (suspiciousUrl && typeof suspiciousUrl === 'string' && suspiciousUrl.trim()) {
      cleanSuspiciousUrl = escapeHtml(suspiciousUrl.trim().slice(0, 250));
    }

    const postId = insertCommunityPost({
      title: cleanTitle,
      category,
      authorName: cleanAuthor,
      body: cleanBody,
      suspiciousUrl: cleanSuspiciousUrl,
      ipHash,
    });

    res.status(201).json({ success: true, postId });
  } catch {
    res.status(500).json({ error: 'Failed to create community discussion post.' });
  }
});

app.post('/api/community/posts/:id/comments', (req, res): void => {
  try {
    const postId = parseInt(req.params.id, 10);
    if (isNaN(postId)) {
      res.status(400).json({ error: 'Invalid post ID.' });
      return;
    }

    const ipHash = hashIp(getClientIp(req));

    if (!checkCommunityCommentRateLimit(ipHash)) {
      res.status(429).json({ error: 'Rate limit exceeded: You may publish a maximum of 20 comments per hour.' });
      return;
    }

    const { authorName, comment } = req.body ?? {};

    if (!comment || typeof comment !== 'string' || !comment.trim()) {
      res.status(400).json({ error: 'Comment text cannot be empty.' });
      return;
    }

    if (comment.trim().length > 500) {
      res.status(400).json({ error: 'Comment must be 500 characters or fewer.' });
      return;
    }

    const urlMatches = comment.match(/https?:\/\//gi) || [];
    if (urlMatches.length > 2) {
      res.status(400).json({ error: 'Comment exceeds allowed link threshold.' });
      return;
    }

    const cleanComment = escapeHtml(comment.trim());
    const cleanAuthor = authorName && typeof authorName === 'string' && authorName.trim()
      ? escapeHtml(authorName.trim().slice(0, 50))
      : 'Anonymous';

    const commentId = insertCommunityComment({
      postId,
      authorName: cleanAuthor,
      comment: cleanComment,
      ipHash,
    });

    res.status(201).json({ success: true, commentId });
  } catch {
    res.status(500).json({ error: 'Failed to record comment.' });
  }
});

app.post('/api/community/posts/:id/helpful', helpfulLimiter, (req, res): void => {
  try {
    const postId = parseInt(req.params.id, 10);
    if (!Number.isInteger(postId) || postId <= 0) {
      res.status(400).json({ error: 'Invalid post ID.' });
      return;
    }

    const visitorId = getVisitorKey(req);
    const result = addHelpfulVote(postId, visitorId);

    if (result.notFound) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    res.json({
      success: true,
      helpfulCount: result.helpfulCount,
      viewerHasLiked: result.viewerHasLiked,
    });
  } catch {
    res.status(500).json({ error: 'Failed to record vote.' });
  }
});

app.delete('/api/community/posts/:id/helpful', helpfulLimiter, (req, res): void => {
  try {
    const postId = parseInt(req.params.id, 10);
    if (!Number.isInteger(postId) || postId <= 0) {
      res.status(400).json({ error: 'Invalid post ID.' });
      return;
    }

    const visitorId = getVisitorKey(req);
    const result = removeHelpfulVote(postId, visitorId);

    if (result.notFound) {
      res.status(404).json({ error: 'Post not found.' });
      return;
    }

    res.json({
      success: true,
      helpfulCount: result.helpfulCount,
      viewerHasLiked: result.viewerHasLiked,
    });
  } catch {
    res.status(500).json({ error: 'Failed to remove vote.' });
  }
});

app.post('/api/community/posts/:id/flag', (req, res): void => {
  try {
    const postId = parseInt(req.params.id, 10);
    if (isNaN(postId)) {
      res.status(400).json({ error: 'Invalid post ID.' });
      return;
    }

    const ipHash = hashIp(getClientIp(req));
    const result = flagCommunityPost(postId, ipHash);

    if (!result.success && result.alreadyFlagged) {
      res.status(409).json({ error: 'You have already reported this post.', flagCount: result.flagCount });
      return;
    }

    res.json({
      success: true,
      flagCount: result.flagCount,
      isHidden: result.isHidden,
      message: result.isHidden
        ? 'Post has received 3 flags and has been hidden for moderation.'
        : 'Report registered for moderation review.',
    });
  } catch {
    res.status(500).json({ error: 'Failed to submit post flag.' });
  }
});

// -----------------------------------------------------------------------------
// BLOG API
// -----------------------------------------------------------------------------
app.get('/api/blog/posts', (req, res): void => {
  try {
    const category = req.query.category ? String(req.query.category) : undefined;
    const search = req.query.search ? String(req.query.search) : undefined;
    const posts = getBlogPosts({ category, search });
    res.json(posts);
  } catch {
    res.status(500).json({ error: 'Failed to retrieve blog articles.' });
  }
});

app.get('/api/blog/recent', (_req, res): void => {
  try {
    const posts = getRecentBlogPosts(3);
    res.json(posts);
  } catch {
    res.status(500).json({ error: 'Failed to load recent blog articles.' });
  }
});

app.get('/api/blog/posts/:slug', (req, res): void => {
  try {
    const { slug } = req.params;
    const post = getBlogPostBySlug(slug);
    if (!post) {
      res.status(404).json({ error: 'Article not found.' });
      return;
    }
    const relatedPosts = getRelatedBlogPosts(post.id, post.category, 2);
    res.json({ post, relatedPosts });
  } catch {
    res.status(500).json({ error: 'Failed to fetch article details.' });
  }
});

// -----------------------------------------------------------------------------
// ADMIN AUTH & MANAGEMENT API
// -----------------------------------------------------------------------------
app.post('/api/admin/login', (req, res): void => {
  const { password } = req.body ?? {};
  if (!password || password !== ADMIN_PASSWORD) {
    res.status(401).json({ error: 'Invalid administrator credentials.' });
    return;
  }

  const token = getExpectedAdminToken();
  const secureFlag = isHttpsRequest(req) ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `trustcheck_admin_session=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=604800${secureFlag}`
  );

  res.json({ success: true, message: 'Authentication successful.' });
});

app.post('/api/admin/logout', (req, res): void => {
  const secureFlag = isHttpsRequest(req) ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `trustcheck_admin_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`
  );
  res.json({ success: true });
});

app.get('/api/admin/check', (req, res): void => {
  res.json({ authenticated: isAdminAuthenticated(req) });
});

app.post('/api/admin/blog', requireAdmin, (req, res): void => {
  try {
    const { title, slug, category, excerpt, content } = req.body ?? {};

    if (!title || !category || !excerpt || !content) {
      res.status(400).json({ error: 'Title, category, excerpt, and content are required.' });
      return;
    }

    const generatedSlug = slug && slug.trim() ? slugify(slug) : slugify(title);
    const existing = getBlogPostBySlug(generatedSlug);
    if (existing) {
      res.status(409).json({ error: `An article with slug "${generatedSlug}" already exists.` });
      return;
    }

    const id = createBlogPost({
      title: title.trim(),
      slug: generatedSlug,
      category,
      excerpt: excerpt.trim(),
      content: content.trim(),
    });

    res.status(201).json({ success: true, id, slug: generatedSlug });
  } catch {
    res.status(500).json({ error: 'Failed to create blog post.' });
  }
});

app.put('/api/admin/blog/:id', requireAdmin, (req, res): void => {
  try {
    const id = parseInt(req.params.id, 10);
    const { title, slug, category, excerpt, content } = req.body ?? {};

    if (!title || !category || !excerpt || !content) {
      res.status(400).json({ error: 'All fields are required.' });
      return;
    }

    const generatedSlug = slug && slug.trim() ? slugify(slug) : slugify(title);
    updateBlogPost(id, {
      title: title.trim(),
      slug: generatedSlug,
      category,
      excerpt: excerpt.trim(),
      content: content.trim(),
    });

    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to update blog post.' });
  }
});

app.delete('/api/admin/blog/:id', requireAdmin, (req, res): void => {
  try {
    const id = parseInt(req.params.id, 10);
    deleteBlogPost(id);
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete blog post.' });
  }
});

app.get('/api/admin/flagged-content', requireAdmin, (_req, res): void => {
  try {
    const posts = getFlaggedPostsForAdmin();
    res.json({ posts });
  } catch {
    res.status(500).json({ error: 'Failed to load flagged moderation queue.' });
  }
});

app.post('/api/admin/community/posts/:id/restore', requireAdmin, (req, res): void => {
  try {
    const id = parseInt(req.params.id, 10);
    adminRestoreCommunityPost(id);
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to restore community post.' });
  }
});

app.delete('/api/admin/community/posts/:id', requireAdmin, (req, res): void => {
  try {
    const id = parseInt(req.params.id, 10);
    adminDeleteCommunityPost(id);
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete community post.' });
  }
});

app.delete('/api/admin/community/comments/:id', requireAdmin, (req, res): void => {
  try {
    const id = parseInt(req.params.id, 10);
    adminDeleteCommunityComment(id);
    res.json({ success: true });
  } catch {
    res.status(500).json({ error: 'Failed to delete community comment.' });
  }
});

// Ensure unknown /api routes and API middleware errors always return JSON
app.use('/api', (_req, res): void => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction): void => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const status =
    typeof err?.status === 'number'
      ? err.status
      : typeof err?.statusCode === 'number'
      ? err.statusCode
      : 500;
  if (req.path.startsWith('/api')) {
    res.status(status).json({ error: err?.message || 'Internal server error.' });
    return;
  }
  next(err);
});

export default app;
