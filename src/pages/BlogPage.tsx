import React, { useState, useEffect } from 'react';
import { Search, Filter, Calendar, Clock, ArrowRight, Loader2, BookOpen } from 'lucide-react';
import type { BlogPost } from '../types.ts';
import { Dropdown } from '../components/Dropdown.tsx';
import { formatEnglishDate } from '../utils/reportText.ts';
import { readApiJson } from '../utils/api.ts';

interface BlogPageProps {
  onSelectArticle: (slug: string) => void;
}

export const BlogPage: React.FC<BlogPageProps> = ({ onSelectArticle }) => {
  const [posts, setPosts] = useState<BlogPost[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [category, setCategory] = useState<string>('All');
  const [search, setSearch] = useState<string>('');
  const [error, setError] = useState<string | null>(null);

  const categories = ['All', 'New Threats', 'Prevention', 'Case Studies', 'Certificate & Web Security'];
  const categoryOptions = categories.map((c) => ({ value: c, label: c }));

  const fetchArticles = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (category !== 'All') params.append('category', category);
      if (search.trim()) params.append('search', search.trim());

      const res = await fetch(`/api/blog/posts?${params.toString()}`);
      const data = await readApiJson<BlogPost[] & { error?: string }>(res);
      if (!res.ok) throw new Error((data as any)?.error || 'Failed to load articles.');
      setPosts(Array.isArray(data) ? data : []);
    } catch (err: any) {
      setError(err.message || 'Error loading articles.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchArticles();
  }, [category]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    fetchArticles();
  };

  const calculateReadTime = (text: string): string => {
    const wordCount = text.trim().split(/\s+/).length;
    const minutes = Math.max(1, Math.round(wordCount / 200));
    return `${minutes} min read`;
  };

  return (
    <div className="py-10 lg:py-16 max-w-[1200px] mx-auto px-4 sm:px-6">
      {/* Header */}
      <div className="pb-6 border-b border-[rgba(255,255,255,0.08)]">
        <h1 className="font-display text-[36px] sm:text-[48px] font-extrabold text-[#F5F5F5] tracking-[-0.04em] leading-[1.08]">
          Security <span className="text-[#C6F10E]">articles</span>
        </h1>
        <p className="mt-2.5 text-[18px] text-[#A3A3A3] leading-relaxed max-w-[70ch]">
          Plain guides on how common scams work, what HTTPS certificates actually check, and practical habits that help keep your accounts safe.
        </p>
      </div>

      {/* Filter and Search Bar */}
      <div className="mt-8 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <form onSubmit={handleSearchSubmit} className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#A3A3A3] absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search guides by title or topic..."
            className="w-full pl-11 pr-4 py-2.5 bg-[#131313] border border-[rgba(255,255,255,0.08)] focus:border-[#C6F10E] rounded-full text-[14px] text-[#F5F5F5] placeholder-[#A3A3A3]/70 transition-colors"
          />
        </form>

        <div className="flex items-center gap-2.5 text-[14px]">
          <Filter className="w-4 h-4 text-[#A3A3A3] shrink-0" />
          <span id="blog-category-label" className="text-[#A3A3A3] font-medium">Category:</span>
          <Dropdown
            ariaLabelledBy="blog-category-label"
            value={category}
            options={categoryOptions}
            onChange={setCategory}
          />
        </div>
      </div>

      {/* Article Grid */}
      <div className="mt-8">
        {loading ? (
          <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] p-14 text-center">
            <Loader2 className="w-6 h-6 text-[#C6F10E] animate-spin mx-auto mb-3" />
            <p className="text-[15px] text-[#A3A3A3]">Loading articles...</p>
          </div>
        ) : error ? (
          <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] p-10 text-center text-[16px] font-bold text-[#DC143C]">
            {error}
          </div>
        ) : posts.length === 0 ? (
          <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] p-14 text-center">
            <BookOpen className="w-8 h-8 text-[#A3A3A3]/40 mx-auto mb-3" />
            <p className="text-[18px] font-semibold text-[#F5F5F5]">No articles match that filter.</p>
            <p className="mt-2 text-[16px] text-[#A3A3A3] max-w-[55ch] mx-auto leading-relaxed">
              Clear the search box or switch back to All categories to view every guide.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {posts.map((post) => (
              <article
                key={post.id}
                onClick={() => onSelectArticle(post.slug)}
                className="bg-[#131313] border border-[rgba(255,255,255,0.08)] hover:border-[rgba(255,255,255,0.2)] rounded-[20px] p-6 sm:p-7 transition-colors cursor-pointer flex flex-col justify-between"
              >
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[14px] text-[#A3A3A3] mb-3.5 font-mono">
                    <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full font-medium bg-[#0A0A0A] text-[#F5F5F5] font-sans">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#C6F10E]" />
                      <span>{post.category}</span>
                    </span>
                    <div className="flex items-center gap-3 text-[#A3A3A3]">
                      <span className="flex items-center">
                        <Calendar className="w-3.5 h-3.5 mr-1.5" />
                        {formatEnglishDate(post.createdAt)}
                      </span>
                      <span className="flex items-center">
                        <Clock className="w-3.5 h-3.5 mr-1.5" />
                        {calculateReadTime(post.content)}
                      </span>
                    </div>
                  </div>

                  <h2 className="font-display text-[22px] font-bold text-[#F5F5F5] leading-snug hover:text-[#C6F10E] transition-colors">
                    {post.title}
                  </h2>

                  <p className="mt-2.5 text-[15px] text-[#A3A3A3] line-clamp-3 leading-relaxed">
                    {post.excerpt}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-[rgba(255,255,255,0.08)] flex items-center justify-between text-[14px] text-[#C6F10E] font-semibold">
                  <span>Read full analysis</span>
                  <ArrowRight className="w-4 h-4 text-[#C6F10E]" />
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
