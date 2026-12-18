import React, { useState, useEffect, useRef } from 'react';
import {
  MessageSquare,
  ThumbsUp,
  Flag,
  Search,
  Filter,
  Plus,
  Loader2,
  Calendar,
  User,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import type { CommunityPost, CommunityCategory } from '../types.ts';
import { Dropdown } from '../components/Dropdown.tsx';
import { formatEnglishDateTime } from '../utils/reportText.ts';
import { getVisitorHeaders } from '../utils/visitor.ts';
import { readApiJson } from '../utils/api.ts';

const MAX_BODY_HEIGHT_PX = 320;

interface CommunityPageProps {
  onSelectPost: (postId: number) => void;
  onScanUrl: (url: string) => void;
}

export const CommunityPage: React.FC<CommunityPageProps> = ({ onSelectPost, onScanUrl }) => {
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [page, setPage] = useState<number>(1);
  const [category, setCategory] = useState<string>('All');
  const [search, setSearch] = useState<string>('');
  const [sort, setSort] = useState<'newest' | 'helpful'>('newest');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // New Post Form state
  const [showNewPostForm, setShowNewPostForm] = useState<boolean>(false);
  const [formTitle, setFormTitle] = useState<string>('');
  const [formCategory, setFormCategory] = useState<CommunityCategory>('Experience');
  const [formAuthor, setFormAuthor] = useState<string>('');
  const [formBody, setFormBody] = useState<string>('');
  const [formSuspiciousUrl, setFormSuspiciousUrl] = useState<string>('');
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const [actionFeedback, setActionFeedback] = useState<{ [postId: number]: string }>({});
  const bodyTextareaRef = useRef<HTMLTextAreaElement>(null);
  const pendingLikePostIdsRef = useRef<Set<number>>(new Set());

  const adjustBodyHeight = () => {
    const el = bodyTextareaRef.current;
    if (!el) return;

    el.style.height = 'auto';
    const borderOffset = Math.max(0, el.offsetHeight - el.clientHeight);
    const neededHeight = el.scrollHeight + borderOffset;

    if (neededHeight > MAX_BODY_HEIGHT_PX) {
      el.style.height = `${MAX_BODY_HEIGHT_PX}px`;
      el.style.overflowY = 'auto';
    } else {
      el.style.height = `${neededHeight}px`;
      el.style.overflowY = 'hidden';
    }
  };

  useEffect(() => {
    if (showNewPostForm) {
      adjustBodyHeight();
    }
  }, [showNewPostForm, formBody]);

  const categories = ['All', 'Experience', 'Opinion', 'Prevention Tip', 'Question'];
  const filterCategoryOptions = categories.map((c) => ({ value: c, label: c }));
  const formCategoryOptions = [
    { value: 'Experience', label: 'Experience (I encountered a phishing attempt)' },
    { value: 'Prevention Tip', label: 'Prevention Tip' },
    { value: 'Opinion', label: 'Opinion' },
    { value: 'Question', label: 'Question' },
  ];

  const fetchPosts = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({
        page: String(page),
        sort,
      });
      if (category !== 'All') params.append('category', category);
      if (search.trim()) params.append('search', search.trim());

      const res = await fetch(`/api/community/posts?${params.toString()}`, {
        headers: getVisitorHeaders(),
      });
      const data = await readApiJson<any>(res);
      if (!res.ok) throw new Error(data?.error || 'We could not load community discussions right now.');
      setPosts(data.posts || []);
      setTotal(data.total || 0);
      setTotalPages(data.totalPages || 1);
    } catch (err: any) {
      setError(err.message || 'We could not load community discussions right now.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPosts();
  }, [page, category, sort]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    fetchPosts();
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim() || !formBody.trim()) {
      setFormError('Please add both a post title and some details before publishing.');
      return;
    }

    setSubmitting(true);
    setFormError(null);
    setFormSuccess(null);

    try {
      const res = await fetch('/api/community/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: formTitle.trim(),
          category: formCategory,
          authorName: formAuthor.trim() || 'Anonymous',
          body: formBody.trim(),
          suspiciousUrl: formSuspiciousUrl.trim() || undefined,
        }),
      });

      const data = await readApiJson<{ error?: string }>(res);
      if (!res.ok) {
        throw new Error(data.error || 'We could not publish your post. Please try again.');
      }

      setFormSuccess('Your post is live on the community board.');
      setFormTitle('');
      setFormBody('');
      setFormAuthor('');
      setFormSuspiciousUrl('');
      setShowNewPostForm(false);
      setPage(1);
      fetchPosts();
    } catch (err: any) {
      setFormError(err.message || 'Could not reach the server to publish your post.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleHelpfulVote = async (e: React.MouseEvent, post: CommunityPost) => {
    e.stopPropagation();
    if (pendingLikePostIdsRef.current.has(post.id)) return;

    const wasLiked = Boolean(post.viewerHasLiked);
    const prevCount = Math.max(0, post.helpfulCount);
    const nextLiked = !wasLiked;
    const optimisticCount = nextLiked ? prevCount + 1 : Math.max(0, prevCount - 1);

    pendingLikePostIdsRef.current.add(post.id);
    setActionFeedback((prev) => {
      if (!prev[post.id]) return prev;
      const copy = { ...prev };
      delete copy[post.id];
      return copy;
    });
    setPosts((prev) =>
      prev.map((p) =>
        p.id === post.id
          ? { ...p, viewerHasLiked: nextLiked, helpfulCount: optimisticCount }
          : p
      )
    );

    try {
      const res = await fetch(`/api/community/posts/${post.id}/helpful`, {
        method: nextLiked ? 'POST' : 'DELETE',
        headers: getVisitorHeaders(),
      });
      const data = await readApiJson<any>(res).catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Could not update vote.');
      }
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? {
                ...p,
                helpfulCount: typeof data.helpfulCount === 'number' ? data.helpfulCount : optimisticCount,
                viewerHasLiked: typeof data.viewerHasLiked === 'boolean' ? data.viewerHasLiked : nextLiked,
              }
            : p
        )
      );
    } catch (err: any) {
      setPosts((prev) =>
        prev.map((p) =>
          p.id === post.id
            ? { ...p, viewerHasLiked: wasLiked, helpfulCount: prevCount }
            : p
        )
      );
      setActionFeedback((prev) => ({
        ...prev,
        [post.id]: err?.message || 'Could not update helpful vote. Please try again.',
      }));
    } finally {
      pendingLikePostIdsRef.current.delete(post.id);
    }
  };

  const handleFlagPost = async (e: React.MouseEvent, postId: number) => {
    e.stopPropagation();
    if (!window.confirm('Report this post for abusive or spam content?')) return;

    try {
      const res = await fetch(`/api/community/posts/${postId}/flag`, {
        method: 'POST',
      });
      const data = await readApiJson<any>(res);
      if (!res.ok) {
        setActionFeedback((prev) => ({ ...prev, [postId]: data.error || 'Already reported' }));
        return;
      }
      if (data.isHidden) {
        setPosts((prev) => prev.filter((p) => p.id !== postId));
      } else {
        setPosts((prev) =>
          prev.map((p) => (p.id === postId ? { ...p, flagCount: data.flagCount } : p))
        );
      }
      setActionFeedback((prev) => ({ ...prev, [postId]: data.message || 'Report logged' }));
    } catch {
      setActionFeedback((prev) => ({ ...prev, [postId]: 'Error submitting report' }));
    }
  };

  return (
    <div className="py-10 lg:py-16 max-w-[1200px] mx-auto px-4 sm:px-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[rgba(255,255,255,0.08)]">
        <div>
          <h1 className="font-display text-[36px] sm:text-[48px] font-extrabold text-[#F5F5F5] tracking-[-0.04em] leading-[1.08]">
            Community <span className="text-[#C6F10E]">discussion</span>
          </h1>
          <p className="mt-2.5 text-[18px] text-[#A3A3A3] leading-relaxed max-w-[70ch]">
            Share suspicious messages you ran across, compare scam tactics, and ask security questions. If you include a suspicious link under Experience, we log that domain into our database so future scans warn others.
          </p>
        </div>
        <div className="shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowNewPostForm(!showNewPostForm);
              setFormSuccess(null);
              setFormError(null);
            }}
            className="inline-flex items-center gap-2 px-6 py-3 bg-[#C6F10E] hover:bg-[#D4FF26] text-[#0A0A0A] text-[15px] font-bold rounded-full transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4 shrink-0" />
            <span>{showNewPostForm ? 'Close Editor' : 'New Post'}</span>
          </button>
        </div>
      </div>

      {formSuccess && (
        <div className="mt-5 p-4 bg-[#131313] border border-[#34D399]/40 rounded-[20px] text-[14px] text-[#34D399] flex items-center gap-2.5">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{formSuccess}</span>
        </div>
      )}

      {/* New Post Form Drawer */}
      {showNewPostForm && (
        <div className="mt-6 p-6 sm:p-8 bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px]">
          <h2 className="font-display text-[22px] font-bold text-[#F5F5F5] mb-5 pb-3 border-b border-[rgba(255,255,255,0.08)]">
            Write a new post
          </h2>

          {formError && (
            <div className="mb-5 p-4 bg-[#DC143C] rounded-xl text-[14px] font-semibold text-[#FFFFFF] flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleCreatePost} className="space-y-5 text-[14px]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  id="community-form-category-label"
                  className="block font-semibold text-[#F5F5F5] mb-1.5"
                >
                  Category <span className="text-[#DC143C] font-bold">*</span>
                </label>
                <Dropdown
                  ariaLabelledBy="community-form-category-label"
                  nested
                  value={formCategory}
                  options={formCategoryOptions}
                  onChange={(val) => setFormCategory(val as CommunityCategory)}
                />
              </div>

              <div>
                <label className="block font-semibold text-[#F5F5F5] mb-1.5">
                  Display Name <span className="text-[#A3A3A3] font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={formAuthor}
                  onChange={(e) => setFormAuthor(e.target.value)}
                  maxLength={50}
                  placeholder="Anonymous"
                  className="w-full px-4 py-3 bg-[#0A0A0A] border border-transparent focus:border-[#C6F10E] rounded-xl text-[14px] text-[#F5F5F5] placeholder-[#A3A3A3]/70 transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#F5F5F5] mb-1.5">
                Post Title <span className="text-[#DC143C] font-bold">*</span> (max 120 characters)
              </label>
              <input
                type="text"
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                maxLength={120}
                placeholder="For example: received an urgent text claiming my power would be cut off"
                className="w-full px-4 py-3 bg-[#0A0A0A] border border-transparent focus:border-[#C6F10E] rounded-xl text-[14px] text-[#F5F5F5] placeholder-[#A3A3A3]/70 transition-colors"
                required
              />
              <div className="text-right text-[14px] text-[#A3A3A3] mt-1 font-mono">
                {formTitle.length} / 120
              </div>
            </div>

            {formCategory === 'Experience' && (
              <div className="p-4 bg-[#0A0A0A] rounded-xl">
                <label className="block font-semibold text-[#F5F5F5] mb-1.5">
                  Suspicious URL Involved <span className="text-[#A3A3A3] font-normal">(Optional)</span>
                </label>
                <input
                  type="text"
                  value={formSuspiciousUrl}
                  onChange={(e) => setFormSuspiciousUrl(e.target.value)}
                  placeholder="https://track-dhl-parcel-delivery.xyz"
                  className="w-full px-4 py-2.5 bg-[#131313] border border-transparent focus:border-[#C6F10E] rounded-xl text-[14px] text-[#F5F5F5] font-mono placeholder-[#A3A3A3]/70 transition-colors"
                />
                <p className="mt-1.5 text-[14px] text-[#A3A3A3]">
                  If you include a link here, we record that domain in our threat database so future scans warn others.
                </p>
              </div>
            )}

            <div>
              <label className="block font-semibold text-[#F5F5F5] mb-1.5">
                Body Content <span className="text-[#DC143C] font-bold">*</span> (max 2000 characters)
              </label>
              <textarea
                ref={bodyTextareaRef}
                value={formBody}
                onChange={(e) => setFormBody(e.target.value)}
                onInput={adjustBodyHeight}
                maxLength={2000}
                rows={3}
                placeholder="Describe what arrived, what looked off on the page, or tips that helped you spot it..."
                className="w-full px-4 py-3 bg-[#0A0A0A] border border-[rgba(255,255,255,0.08)] focus:border-[#C6F10E] rounded-xl text-[14px] text-[#F5F5F5] placeholder-[#A3A3A3]/70 leading-relaxed resize-none overflow-hidden max-h-[320px] transition-colors"
                required
              />
              <div className="flex flex-wrap justify-between gap-2 text-[14px] text-[#A3A3A3] mt-1">
                <span>All posts display as plain text and pasted links are never clickable.</span>
                <span className="font-mono">{formBody.length} / 2000</span>
              </div>
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowNewPostForm(false)}
                className="px-5 py-2.5 text-[#0A0A0A] bg-[#FFFFFF] hover:bg-[#E5E5E5] font-bold rounded-full transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#C6F10E] hover:bg-[#D4FF26] disabled:opacity-50 text-[#0A0A0A] font-bold rounded-full transition-colors cursor-pointer"
              >
                <ArrowRight className="w-4 h-4 shrink-0" />
                <span>{submitting ? 'Publishing...' : 'Publish Post'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Filter, Sort & Search Toolbar */}
      <div className="mt-8 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <form onSubmit={handleSearchSubmit} className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#A3A3A3] absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search posts by keyword, title, or author..."
            className="w-full pl-11 pr-4 py-2.5 bg-[#131313] border border-[rgba(255,255,255,0.08)] focus:border-[#C6F10E] rounded-full text-[14px] text-[#F5F5F5] placeholder-[#A3A3A3]/70 transition-colors"
          />
        </form>

        <div className="flex flex-wrap items-center gap-3 text-[14px]">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-[#A3A3A3] shrink-0" />
            <Dropdown
              ariaLabel="Filter community discussions by category"
              value={category}
              options={filterCategoryOptions}
              onChange={(val) => {
                setCategory(val);
                setPage(1);
              }}
            />
          </div>

          <div className="flex items-center border border-[rgba(255,255,255,0.08)] rounded-full bg-[#131313] p-1">
            <button
              type="button"
              onClick={() => {
                setSort('newest');
                setPage(1);
              }}
              className={`px-4 py-1.5 rounded-full font-semibold transition-colors cursor-pointer ${
                sort === 'newest' ? 'bg-[#C6F10E] text-[#0A0A0A]' : 'text-[#A3A3A3] hover:text-[#F5F5F5]'
              }`}
            >
              Newest
            </button>
            <button
              type="button"
              onClick={() => {
                setSort('helpful');
                setPage(1);
              }}
              className={`px-4 py-1.5 rounded-full font-semibold transition-colors cursor-pointer ${
                sort === 'helpful' ? 'bg-[#C6F10E] text-[#0A0A0A]' : 'text-[#A3A3A3] hover:text-[#F5F5F5]'
              }`}
            >
              Most Helpful
            </button>
          </div>
        </div>
      </div>

      {/* Posts List */}
      <div className="mt-6 space-y-5">
        {loading ? (
          <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] p-14 text-center">
            <Loader2 className="w-6 h-6 text-[#C6F10E] animate-spin mx-auto mb-3" />
            <p className="text-[15px] text-[#A3A3A3]">Loading community posts...</p>
          </div>
        ) : error ? (
          <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] p-10 text-center text-[16px] font-bold text-[#DC143C]">
            {error}
          </div>
        ) : posts.length === 0 ? (
          <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] p-14 text-center">
            <MessageSquare className="w-8 h-8 text-[#A3A3A3]/40 mx-auto mb-3" />
            <p className="text-[18px] font-semibold text-[#F5F5F5]">No matching posts found.</p>
            <p className="mt-2 text-[16px] text-[#A3A3A3] max-w-[55ch] mx-auto leading-relaxed">
              Clear your search filter or open a new discussion to share what you saw.
            </p>
          </div>
        ) : (
          posts.map((post) => (
            <div
              key={post.id}
              onClick={() => onSelectPost(post.id)}
              className="bg-[#131313] border border-[rgba(255,255,255,0.08)] hover:border-[rgba(255,255,255,0.2)] rounded-[20px] p-6 sm:p-7 transition-colors cursor-pointer"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[14px] text-[#A3A3A3] mb-3">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full font-medium text-[14px] bg-[#0A0A0A] text-[#F5F5F5]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C6F10E]" />
                    <span>{post.category}</span>
                  </span>
                  <span className="flex items-center font-medium text-[#F5F5F5]">
                    <User className="w-4 h-4 mr-1.5 text-[#A3A3A3]" />
                    {post.authorName}
                  </span>
                </div>
                <div className="flex items-center text-[#A3A3A3] text-[14px] font-mono">
                  <Calendar className="w-4 h-4 mr-1.5" />
                  {formatEnglishDateTime(post.createdAt)}
                </div>
              </div>

              <h2 className="font-display text-[20px] sm:text-[22px] font-bold text-[#F5F5F5] leading-snug hover:text-[#C6F10E] transition-colors">
                {post.title}
              </h2>

              <p className="mt-2.5 text-[15px] text-[#A3A3A3] line-clamp-3 leading-relaxed whitespace-pre-line">
                {post.body}
              </p>

              {/* Connected Suspicious URL if present */}
              {post.suspiciousUrl && (
                <div className="mt-4 p-3.5 bg-[#0A0A0A] rounded-xl text-[14px] flex flex-col sm:flex-row sm:items-center justify-between gap-2 font-mono">
                  <span className="text-[#A3A3A3] truncate">
                    Target: <strong className="text-[#F5F5F5]">{post.suspiciousUrl}</strong>
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onScanUrl(post.suspiciousUrl!);
                    }}
                    className="text-[#C6F10E] hover:underline font-sans font-semibold text-[14px] whitespace-nowrap text-left cursor-pointer"
                  >
                    Inspect in Scanner &rarr;
                  </button>
                </div>
              )}

              {/* Card Footer: Helpful, Comments, Flag */}
              <div className="mt-5 pt-4 border-t border-[rgba(255,255,255,0.08)] flex flex-wrap items-center justify-between gap-3 text-[14px] text-[#A3A3A3]">
                <div className="flex flex-wrap items-center gap-5">
                  <button
                    type="button"
                    aria-pressed={Boolean(post.viewerHasLiked)}
                    onClick={(e) => handleHelpfulVote(e, post)}
                    className={`group inline-flex items-center transition-colors cursor-pointer ${
                      post.viewerHasLiked
                        ? 'text-[#F5F5F5]'
                        : 'text-[#A3A3A3] hover:text-[#F5F5F5]'
                    }`}
                    title={post.viewerHasLiked ? 'Remove helpful vote' : 'Mark post as helpful'}
                  >
                    <ThumbsUp
                      className={`w-4 h-4 mr-1.5 shrink-0 transition-colors ${
                        post.viewerHasLiked
                          ? 'fill-[#C6F10E] text-[#C6F10E]'
                          : 'text-[#A3A3A3] group-hover:text-[#F5F5F5]'
                      }`}
                    />
                    <span>{post.helpfulCount} Helpful</span>
                  </button>

                  <span className="inline-flex items-center text-[#A3A3A3]">
                    <MessageSquare className="w-4 h-4 mr-1.5" />
                    <span>{post.commentCount} Comments</span>
                  </span>

                  <button
                    type="button"
                    onClick={(e) => handleFlagPost(e, post.id)}
                    className="group inline-flex items-center text-[#A3A3A3] hover:text-[#F5F5F5] transition-colors cursor-pointer"
                    title="Report abusive or fraudulent content"
                  >
                    <Flag className="w-4 h-4 mr-1.5 group-hover:text-[#DC143C] transition-colors" />
                    <span>Report</span>
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  {actionFeedback[post.id] && (
                    <span className="text-[14px] text-[#C6F10E] font-medium">
                      {actionFeedback[post.id]}
                    </span>
                  )}
                  <span className="text-[#C6F10E] font-semibold inline-flex items-center hover:underline">
                    View discussion <ArrowRight className="w-4 h-4 ml-1.5" />
                  </span>
                </div>
              </div>
            </div>
          ))
        )}

        {/* Pagination */}
        <div className="px-6 py-4 bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] flex flex-wrap items-center justify-between gap-3 text-[14px] text-[#A3A3A3]">
          <div>
            Showing page <span className="font-semibold text-[#F5F5F5]">{page}</span> of{' '}
            <span className="font-semibold text-[#F5F5F5]">{totalPages}</span> ({total} discussions)
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || loading}
              className="px-4 py-1.5 bg-[#0A0A0A] rounded-full text-[#F5F5F5] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#1A1A1A] font-medium transition-colors cursor-pointer"
            >
              Previous
            </button>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || loading}
              className="px-4 py-1.5 bg-[#0A0A0A] rounded-full text-[#F5F5F5] disabled:opacity-40 disabled:cursor-not-allowed hover:bg-[#1A1A1A] font-medium transition-colors cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
