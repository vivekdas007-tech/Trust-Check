import React, { useState, useEffect } from 'react';
import {
  Lock,
  LogOut,
  Plus,
  Trash2,
  Edit2,
  RotateCcw,
  AlertTriangle,
  CheckCircle2,
  FileText,
  Shield,
  Loader2,
  Eye,
  ArrowRight,
} from 'lucide-react';
import type { BlogPost, CommunityPost, BlogCategory } from '../types.ts';
import { SafeMarkdown } from '../components/SafeMarkdown.tsx';
import { Dropdown } from '../components/Dropdown.tsx';
import { formatEnglishDate, formatEnglishDateTime } from '../utils/reportText.ts';
import { readApiJson } from '../utils/api.ts';

export const AdminPage: React.FC = () => {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [passwordInput, setPasswordInput] = useState<string>('');
  const [loginError, setLoginError] = useState<string | null>(null);
  const [loggingIn, setLoggingIn] = useState<boolean>(false);

  const [activeTab, setActiveTab] = useState<'blog' | 'moderation'>('blog');

  const [blogPosts, setBlogPosts] = useState<BlogPost[]>([]);
  const [loadingBlog, setLoadingBlog] = useState<boolean>(false);
  const [editingPost, setEditingPost] = useState<BlogPost | null>(null);
  const [isCreatingPost, setIsCreatingPost] = useState<boolean>(false);

  const [formTitle, setFormTitle] = useState<string>('');
  const [formSlug, setFormSlug] = useState<string>('');
  const [formCategory, setFormCategory] = useState<BlogCategory>('New Threats');
  const [formExcerpt, setFormExcerpt] = useState<string>('');
  const [formContent, setFormContent] = useState<string>('');
  const [previewMarkdown, setPreviewMarkdown] = useState<boolean>(false);
  const [blogFormError, setBlogFormError] = useState<string | null>(null);
  const [blogFormSuccess, setBlogFormSuccess] = useState<string | null>(null);
  const [savingBlog, setSavingBlog] = useState<boolean>(false);

  const [flaggedPosts, setFlaggedPosts] = useState<CommunityPost[]>([]);
  const [loadingMod, setLoadingMod] = useState<boolean>(false);
  const [modFeedback, setModFeedback] = useState<string | null>(null);

  const blogCategories: BlogCategory[] = [
    'New Threats',
    'Prevention',
    'Case Studies',
    'Certificate & Web Security',
  ];
  const blogCategoryOptions = blogCategories.map((c) => ({ value: c, label: c }));

  useEffect(() => {
    fetch('/api/admin/check')
      .then((res) => readApiJson<any>(res))
      .then((data) => {
        setAuthenticated(Boolean(data.authenticated));
      })
      .catch(() => setAuthenticated(false));
  }, []);

  useEffect(() => {
    if (authenticated) {
      loadBlogList();
      loadFlaggedContent();
    }
  }, [authenticated]);

  const loadBlogList = () => {
    setLoadingBlog(true);
    fetch('/api/blog/posts')
      .then((res) => readApiJson<any>(res))
      .then((data) => {
        setBlogPosts(Array.isArray(data) ? data : []);
        setLoadingBlog(false);
      })
      .catch(() => setLoadingBlog(false));
  };

  const loadFlaggedContent = () => {
    setLoadingMod(true);
    fetch('/api/admin/flagged-content')
      .then((res) => readApiJson<any>(res))
      .then((data) => {
        setFlaggedPosts(data.posts || []);
        setLoadingMod(false);
      })
      .catch(() => setLoadingMod(false));
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!passwordInput) return;

    setLoggingIn(true);
    setLoginError(null);

    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: passwordInput }),
      });

      const data = await readApiJson<any>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Could not sign you in. Check the password and try again.');
      }

      setAuthenticated(true);
      setPasswordInput('');
    } catch (err: any) {
      setLoginError(err.message || 'Could not sign you in. Please try again.');
    } finally {
      setLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    await fetch('/api/admin/logout', { method: 'POST' });
    setAuthenticated(false);
  };

  const startNewPost = () => {
    setEditingPost(null);
    setFormTitle('');
    setFormSlug('');
    setFormCategory('New Threats');
    setFormExcerpt('');
    setFormContent('');
    setBlogFormError(null);
    setBlogFormSuccess(null);
    setIsCreatingPost(true);
  };

  const startEditPost = (post: BlogPost) => {
    setIsCreatingPost(false);
    setEditingPost(post);
    setFormTitle(post.title);
    setFormSlug(post.slug);
    setFormCategory(post.category);
    setFormExcerpt(post.excerpt);
    setFormContent(post.content);
    setBlogFormError(null);
    setBlogFormSuccess(null);
  };

  const cancelPostForm = () => {
    setIsCreatingPost(false);
    setEditingPost(null);
    setBlogFormError(null);
  };

  const handleSaveBlogPost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim() || !formExcerpt.trim() || !formContent.trim()) {
      setBlogFormError('Please fill in the title, summary, and article body before saving.');
      return;
    }

    setSavingBlog(true);
    setBlogFormError(null);
    setBlogFormSuccess(null);

    const payload = {
      title: formTitle.trim(),
      slug: formSlug.trim() || undefined,
      category: formCategory,
      excerpt: formExcerpt.trim(),
      content: formContent.trim(),
    };

    try {
      const url = editingPost ? `/api/admin/blog/${editingPost.id}` : '/api/admin/blog';
      const method = editingPost ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await readApiJson<any>(res);
      if (!res.ok) {
        throw new Error(data.error || 'Could not save the article.');
      }

      setBlogFormSuccess(editingPost ? 'Article updated.' : 'Article published.');
      cancelPostForm();
      loadBlogList();
    } catch (err: any) {
      setBlogFormError(err.message || 'Could not save the article. Please try again.');
    } finally {
      setSavingBlog(false);
    }
  };

  const handleDeleteBlogPost = async (id: number) => {
    if (!window.confirm('Are you sure you want to permanently delete this article?')) return;
    try {
      const res = await fetch(`/api/admin/blog/${id}`, { method: 'DELETE' });
      if (res.ok) {
        loadBlogList();
      }
    } catch (err) {
      console.error('Failed to delete post', err);
    }
  };

  const handleRestoreCommunityPost = async (id: number) => {
    try {
      const res = await fetch(`/api/admin/community/posts/${id}/restore`, { method: 'POST' });
      if (res.ok) {
        setModFeedback('The post is visible on the community board again and its flags have been cleared.');
        loadFlaggedContent();
      }
    } catch {
      setModFeedback('Could not restore the post right now. Please try again.');
    }
  };

  const handleDeleteCommunityPost = async (id: number) => {
    if (!window.confirm('Delete this community post and all its comments permanently?')) return;
    try {
      const res = await fetch(`/api/admin/community/posts/${id}`, { method: 'DELETE' });
      if (res.ok) {
        setModFeedback('The post and all of its comments have been deleted.');
        loadFlaggedContent();
      }
    } catch {
      setModFeedback('Could not delete the post right now. Please try again.');
    }
  };

  if (authenticated === null) {
    return (
      <div className="py-20 text-center text-[15px] text-[#A3A3A3]">
        <Loader2 className="w-6 h-6 text-[#C6F10E] animate-spin mx-auto mb-3" />
        Checking administrator session...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="py-16 max-w-md mx-auto px-4">
        <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] p-8">
          <div className="w-12 h-12 bg-[#0A0A0A] text-[#C6F10E] rounded-full flex items-center justify-center mx-auto mb-5">
            <Lock className="w-5 h-5" />
          </div>

          <h1 className="font-display text-[28px] font-extrabold text-[#F5F5F5] text-center tracking-[-0.04em]">
            Admin <span className="text-[#C6F10E]">access</span>
          </h1>
          <p className="mt-2 text-[16px] text-[#A3A3A3] text-center leading-relaxed">
            Sign in with your administrator password to write articles and review flagged community posts.
          </p>

          {loginError && (
            <div className="mt-5 p-3.5 bg-[#DC143C] rounded-xl text-[14px] font-semibold text-[#FFFFFF] flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="mt-6 space-y-4 text-[14px]">
            <div>
              <label className="block font-semibold text-[#F5F5F5] mb-1.5">
                Admin Password
              </label>
              <input
                type="password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                placeholder="Enter administrator password"
                className="w-full px-4 py-3 bg-[#0A0A0A] border border-transparent focus:border-[#C6F10E] rounded-xl text-[14px] text-[#F5F5F5] placeholder-[#A3A3A3]/70 transition-colors"
                required
              />
            </div>

            <button
              type="submit"
              disabled={loggingIn}
              className="w-full inline-flex items-center justify-center gap-2 py-3 bg-[#C6F10E] hover:bg-[#D4FF26] disabled:opacity-50 text-[#0A0A0A] font-bold rounded-full text-[15px] transition-colors cursor-pointer"
            >
              <ArrowRight className="w-4 h-4 shrink-0" />
              <span>{loggingIn ? 'Authenticating...' : 'Sign In'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="py-10 lg:py-16 max-w-[1200px] mx-auto px-4 sm:px-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-6 border-b border-[rgba(255,255,255,0.08)]">
        <div>
          <span className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full text-[14px] font-mono bg-[#131313] text-[#F5F5F5] border border-[rgba(255,255,255,0.08)] mb-3">
            <span className="w-1.5 h-1.5 rounded-full bg-[#C6F10E]" />
            <span>Admin Portal</span>
          </span>
          <h1 className="font-display text-[32px] sm:text-[42px] font-extrabold text-[#F5F5F5] tracking-[-0.04em]">
            Site <span className="text-[#C6F10E]">administration</span>
          </h1>
          <p className="mt-2 text-[16px] text-[#A3A3A3] max-w-[70ch] leading-relaxed">
            Publish security guides for Articles and review community posts flagged by visitors.
          </p>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#FFFFFF] hover:bg-[#E5E5E5] rounded-full text-[14px] text-[#0A0A0A] font-bold transition-colors cursor-pointer shrink-0"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>Sign Out</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="mt-6 flex border-b border-[rgba(255,255,255,0.08)] gap-6 text-[15px] font-semibold">
        <button
          type="button"
          onClick={() => setActiveTab('blog')}
          className={`pb-3 transition-colors border-b-2 flex items-center gap-2 cursor-pointer ${
            activeTab === 'blog'
              ? 'border-[#C6F10E] text-[#C6F10E]'
              : 'border-transparent text-[#A3A3A3] hover:text-[#F5F5F5]'
          }`}
        >
          <FileText className="w-4 h-4" />
          <span>Articles ({blogPosts.length})</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('moderation')}
          className={`pb-3 transition-colors border-b-2 flex items-center gap-2 cursor-pointer ${
            activeTab === 'moderation'
              ? 'border-[#C6F10E] text-[#C6F10E]'
              : 'border-transparent text-[#A3A3A3] hover:text-[#F5F5F5]'
          }`}
        >
          <Shield className="w-4 h-4" />
          <span>Community Moderation Queue ({flaggedPosts.length})</span>
        </button>
      </div>

      {/* TAB 1: ARTICLES MANAGEMENT */}
      {activeTab === 'blog' && (
        <div className="mt-8 space-y-6">
          <div className="flex items-center justify-between gap-4">
            <h2 className="font-display text-[22px] font-bold text-[#F5F5F5]">
              Articles
            </h2>
            {!isCreatingPost && !editingPost && (
              <button
                type="button"
                onClick={startNewPost}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#C6F10E] hover:bg-[#D4FF26] text-[#0A0A0A] rounded-full text-[14px] font-bold transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4 shrink-0" />
                <span>New Article</span>
              </button>
            )}
          </div>

          {blogFormSuccess && (
            <div className="p-4 bg-[#131313] border border-[#34D399]/40 rounded-[20px] text-[14px] text-[#34D399] flex items-center gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{blogFormSuccess}</span>
            </div>
          )}

          {(isCreatingPost || editingPost) && (
            <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] p-6 sm:p-8 space-y-5 text-[14px]">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[rgba(255,255,255,0.08)]">
                <h3 className="font-display font-bold text-[#F5F5F5] text-[20px]">
                  {editingPost ? 'Edit article' : 'Write a new article'}
                </h3>
                <button
                  type="button"
                  onClick={() => setPreviewMarkdown(!previewMarkdown)}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#0A0A0A] hover:bg-[#1A1A1A] rounded-full text-[#F5F5F5] text-[14px] font-medium transition-colors cursor-pointer"
                >
                  <Eye className="w-4 h-4 text-[#C6F10E]" />
                  <span>{previewMarkdown ? 'Hide Preview' : 'Live Markdown Preview'}</span>
                </button>
              </div>

              {blogFormError && (
                <div className="p-3.5 bg-[#DC143C] rounded-xl text-[14px] font-semibold text-[#FFFFFF]">
                  {blogFormError}
                </div>
              )}

              <form onSubmit={handleSaveBlogPost} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-[#F5F5F5] mb-1.5">
                      Article Title <span className="text-[#DC143C] font-bold">*</span>
                    </label>
                    <input
                      type="text"
                      value={formTitle}
                      onChange={(e) => setFormTitle(e.target.value)}
                      placeholder="e.g. Preventing Subdomain Takeover Vulnerabilities"
                      className="w-full px-4 py-2.5 bg-[#0A0A0A] border border-transparent focus:border-[#C6F10E] rounded-xl text-[#F5F5F5] placeholder-[#A3A3A3]/70 transition-colors"
                      required
                    />
                  </div>

                  <div>
                    <label
                      id="admin-blog-category-label"
                      className="block font-semibold text-[#F5F5F5] mb-1.5"
                    >
                      Category <span className="text-[#DC143C] font-bold">*</span>
                    </label>
                    <Dropdown
                      ariaLabelledBy="admin-blog-category-label"
                      nested
                      value={formCategory}
                      options={blogCategoryOptions}
                      onChange={(val) => setFormCategory(val as BlogCategory)}
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-[#F5F5F5] mb-1.5">
                    Slug <span className="text-[#A3A3A3] font-normal">(Auto-generated from title if blank)</span>
                  </label>
                  <input
                    type="text"
                    value={formSlug}
                    onChange={(e) => setFormSlug(e.target.value)}
                    placeholder="custom-url-slug"
                    className="w-full px-4 py-2.5 bg-[#0A0A0A] border border-transparent focus:border-[#C6F10E] rounded-xl text-[#F5F5F5] font-mono text-[14px] placeholder-[#A3A3A3]/70 transition-colors"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#F5F5F5] mb-1.5">
                    Summary <span className="text-[#DC143C] font-bold">*</span>{' '}
                    <span className="text-[#A3A3A3] font-normal">(one short sentence shown on article cards)</span>
                  </label>
                  <input
                    type="text"
                    value={formExcerpt}
                    onChange={(e) => setFormExcerpt(e.target.value)}
                    placeholder="One-sentence summary for the articles list"
                    className="w-full px-4 py-2.5 bg-[#0A0A0A] border border-transparent focus:border-[#C6F10E] rounded-xl text-[#F5F5F5] placeholder-[#A3A3A3]/70 transition-colors"
                    required
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#F5F5F5] mb-1.5">
                    Content (Markdown) <span className="text-[#DC143C] font-bold">*</span>
                  </label>
                  <textarea
                    value={formContent}
                    onChange={(e) => setFormContent(e.target.value)}
                    rows={12}
                    placeholder="Write the article in Markdown (# Heading, ## Subheading, - list item)"
                    className="w-full px-4 py-3 bg-[#0A0A0A] border border-transparent focus:border-[#C6F10E] rounded-xl text-[#F5F5F5] font-mono text-[14px] placeholder-[#A3A3A3]/70 transition-colors"
                    required
                  />
                </div>

                {previewMarkdown && (
                  <div className="p-5 bg-[#0A0A0A] rounded-xl">
                    <div className="text-[14px] font-bold text-[#A3A3A3] uppercase tracking-wider mb-3 font-mono">
                      Live Markdown Preview:
                    </div>
                    <div className="bg-[#131313] p-6 rounded-xl max-w-[700px]">
                      <SafeMarkdown content={formContent || '*Your formatted article preview will appear here as you write.*'} />
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={cancelPostForm}
                    className="px-5 py-2.5 bg-[#FFFFFF] hover:bg-[#E5E5E5] text-[#0A0A0A] font-bold rounded-full transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingBlog}
                    className="inline-flex items-center gap-2 px-6 py-2.5 bg-[#C6F10E] hover:bg-[#D4FF26] disabled:opacity-50 text-[#0A0A0A] font-bold rounded-full transition-colors cursor-pointer"
                  >
                    <ArrowRight className="w-4 h-4 shrink-0" />
                    <span>{savingBlog ? 'Saving...' : editingPost ? 'Update Article' : 'Publish Article'}</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* Articles Table */}
          <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] overflow-x-auto">
            {loadingBlog ? (
              <div className="p-10 text-center text-[15px] text-[#A3A3A3]">Loading articles...</div>
            ) : blogPosts.length === 0 ? (
              <div className="p-10 text-center text-[15px] text-[#A3A3A3]">No articles found.</div>
            ) : (
              <table className="w-full text-[14px] text-left">
                <thead className="bg-[#0A0A0A] border-b border-[rgba(255,255,255,0.08)] text-[#A3A3A3] font-mono uppercase tracking-wider">
                  <tr>
                    <th className="py-3.5 px-5">Title &amp; Slug</th>
                    <th className="py-3.5 px-5">Category</th>
                    <th className="py-3.5 px-5">Published</th>
                    <th className="py-3.5 px-5 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[rgba(255,255,255,0.08)] text-[#F5F5F5]">
                  {blogPosts.map((post) => (
                    <tr key={post.id} className="hover:bg-[#1A1A1A] transition-colors">
                      <td className="py-4 px-5">
                        <div className="font-bold text-[#F5F5F5]">{post.title}</div>
                        <div className="text-[14px] text-[#A3A3A3] font-mono">/articles/{post.slug}</div>
                      </td>
                      <td className="py-4 px-5">
                        <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#0A0A0A] text-[#F5F5F5] font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C6F10E]" />
                          <span>{post.category}</span>
                        </span>
                      </td>
                      <td className="py-4 px-5 text-[#A3A3A3] font-mono text-[14px]">
                        {formatEnglishDate(post.createdAt)}
                      </td>
                      <td className="py-4 px-5 text-right space-x-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => startEditPost(post)}
                          className="text-[#C6F10E] hover:underline font-semibold inline-flex items-center cursor-pointer"
                        >
                          <Edit2 className="w-4 h-4 mr-1" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteBlogPost(post.id)}
                          className="text-[#F5F5F5] hover:underline font-semibold inline-flex items-center cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4 mr-1 text-[#DC143C]" /> Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: COMMUNITY MODERATION QUEUE */}
      {activeTab === 'moderation' && (
        <div className="mt-8 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-[22px] font-bold text-[#F5F5F5]">
                Flagged discussions
              </h2>
              <p className="text-[16px] text-[#A3A3A3] mt-1 max-w-[70ch] leading-relaxed">
                Posts with three or more visitor reports are hidden from the public board automatically until you restore or remove them.
              </p>
            </div>
            <button
              type="button"
              onClick={loadFlaggedContent}
              className="text-[14px] text-[#C6F10E] hover:underline flex items-center font-semibold cursor-pointer"
            >
              <RotateCcw className="w-4 h-4 mr-1.5" /> Refresh
            </button>
          </div>

          {modFeedback && (
            <div className="p-4 bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] text-[14px] text-[#F5F5F5]">
              {modFeedback}
            </div>
          )}

          <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] overflow-hidden">
            {loadingMod ? (
              <div className="p-10 text-center text-[15px] text-[#A3A3A3]">Loading flagged posts...</div>
            ) : flaggedPosts.length === 0 ? (
              <div className="p-14 text-center text-[15px] text-[#A3A3A3]">
                <CheckCircle2 className="w-8 h-8 text-[#34D399] mx-auto mb-3" />
                <p className="font-semibold text-[#F5F5F5] text-[18px]">No flagged posts right now.</p>
                <p className="mt-1.5 text-[16px] text-[#A3A3A3] max-w-[55ch] mx-auto leading-relaxed">
                  When visitors flag a community post for review, it shows up here.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-[rgba(255,255,255,0.08)]">
                {flaggedPosts.map((post) => (
                  <div key={post.id} className="p-6 space-y-3 text-[14px]">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[#A3A3A3]">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span
                          className={`px-3 py-1 rounded-full font-bold ${
                            post.isHidden
                              ? 'bg-[#DC143C] text-[#FFFFFF]'
                              : 'bg-[#CC5500] text-[#FFFFFF]'
                          }`}
                        >
                          {post.isHidden ? 'Hidden (≥ 3 Flags)' : `${post.flagCount} Report(s)`}
                        </span>
                        <span className="font-semibold text-[#F5F5F5] text-[16px]">{post.title}</span>
                      </div>
                      <span className="font-mono text-[14px]">
                        Author: {post.authorName} • {formatEnglishDateTime(post.createdAt)}
                      </span>
                    </div>

                    <div className="p-4 bg-[#0A0A0A] rounded-xl text-[#A3A3A3] whitespace-pre-line">
                      {post.body}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                      <button
                        type="button"
                        onClick={() => handleRestoreCommunityPost(post.id)}
                        className="px-4 py-2 bg-[#34D399] hover:bg-[#2AC28B] text-[#0A0A0A] rounded-full font-bold text-[14px] transition-colors cursor-pointer"
                      >
                        Restore Post (Clear Flags)
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteCommunityPost(post.id)}
                        className="px-4 py-2 bg-[#DC143C] hover:bg-[#B01030] text-[#FFFFFF] rounded-full font-bold text-[14px] transition-colors cursor-pointer"
                      >
                        Delete Permanently
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
