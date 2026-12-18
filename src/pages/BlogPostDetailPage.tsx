import React, { useState, useEffect } from 'react';
import {
  ArrowLeft,
  Calendar,
  Clock,
  ShieldCheck,
  Loader2,
  ArrowRight,
} from 'lucide-react';
import type { BlogPost } from '../types.ts';
import { SafeMarkdown } from '../components/SafeMarkdown.tsx';
import { formatEnglishDate } from '../utils/reportText.ts';
import { readApiJson } from '../utils/api.ts';

interface BlogPostDetailPageProps {
  slug: string;
  onBack: () => void;
  onSelectArticle: (slug: string) => void;
}

export const BlogPostDetailPage: React.FC<BlogPostDetailPageProps> = ({
  slug,
  onBack,
  onSelectArticle,
}) => {
  const [data, setData] = useState<{ post: BlogPost; relatedPosts: BlogPost[] } | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setLoading(true);
    setError(null);
    fetch(`/api/blog/posts/${encodeURIComponent(slug)}`)
      .then(async (res) => {
        const json = await readApiJson<{ post: BlogPost; relatedPosts: BlogPost[]; error?: string }>(res);
        if (!res.ok) throw new Error(json?.error || 'Article not found.');
        return json;
      })
      .then((json) => {
        setData(json);
        if (json?.post?.title) {
          document.title = `${json.post.title} — Articles — TrustCheck`;
        }
        setLoading(false);
      })
      .catch((err) => {
        setError(err.message || 'Error loading article.');
        setLoading(false);
      });
  }, [slug]);

  const calculateReadTime = (text: string): string => {
    const wordCount = text.trim().split(/\s+/).length;
    const minutes = Math.max(1, Math.round(wordCount / 200));
    return `${minutes} min read`;
  };

  return (
    <div className="py-10 lg:py-16 max-w-[1200px] mx-auto px-4 sm:px-6">
      <div className="max-w-4xl mx-auto">
        {/* Back Button */}
        <div className="mb-6">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-[#131313] border border-[rgba(255,255,255,0.08)] text-[14px] font-semibold text-[#A3A3A3] hover:text-[#F5F5F5] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" />
            <span>Back to Articles</span>
          </button>
        </div>

        {loading ? (
          <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] p-16 text-center">
            <Loader2 className="w-6 h-6 text-[#C6F10E] animate-spin mx-auto mb-3" />
            <p className="text-[15px] text-[#A3A3A3]">Loading article...</p>
          </div>
        ) : error || !data ? (
          <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] p-10 text-center text-[16px] font-bold text-[#DC143C]">
            {error || 'We could not find that article.'}
          </div>
        ) : (
          <article className="space-y-8">
            <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] p-6 sm:p-10 max-w-[780px] mx-auto">
              {/* Metadata Header */}
              <header className="pb-6 border-b border-[rgba(255,255,255,0.08)]">
                <div className="flex flex-wrap items-center gap-3 text-[14px] text-[#A3A3A3] mb-4 font-mono">
                  <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full font-medium bg-[#0A0A0A] text-[#F5F5F5] font-sans">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C6F10E]" />
                    <span>{data.post.category}</span>
                  </span>
                  <span className="flex items-center">
                    <Calendar className="w-4 h-4 mr-1.5 text-[#A3A3A3]" />
                    {formatEnglishDate(data.post.createdAt)}
                  </span>
                  <span className="flex items-center">
                    <Clock className="w-4 h-4 mr-1.5 text-[#A3A3A3]" />
                    {calculateReadTime(data.post.content)}
                  </span>
                </div>

                <h1 className="font-display text-[28px] sm:text-[36px] font-extrabold text-[#F5F5F5] leading-[1.12] tracking-[-0.04em]">
                  {data.post.title}
                </h1>

                <p className="mt-3.5 text-[16px] text-[#A3A3A3] leading-relaxed font-medium">
                  {data.post.excerpt}
                </p>
              </header>

              {/* Markdown Article Content */}
              <div className="pt-6">
                <SafeMarkdown content={data.post.content} />
              </div>

              {/* Summary Box */}
              <div className="mt-10 p-6 bg-[#0A0A0A] rounded-xl">
                <div className="flex items-center gap-2.5 text-[#F5F5F5] font-bold text-[16px] mb-3">
                  <ShieldCheck className="w-5 h-5 text-[#C6F10E] shrink-0" />
                  <span>Practical steps to keep in mind</span>
                </div>
                <ul className="text-[15px] text-[#A3A3A3] space-y-2.5 list-disc pl-5 leading-relaxed">
                  <li>Skip signing in or entering payment details from links inside unexpected emails or texts.</li>
                  <li>Run the web address through TrustCheck to see its domain age and certificate details before paying or applying.</li>
                  <li>Verify urgent bank or delivery messages through an independent number rather than one shown on the page.</li>
                  <li>Remember that a browser padlock only confirms encrypted delivery to that domain, not that the people behind it are honest.</li>
                </ul>
              </div>
            </div>

            {/* Related Articles Section */}
            {data.relatedPosts.length > 0 && (
              <div className="max-w-[780px] mx-auto pt-8 border-t border-[rgba(255,255,255,0.08)]">
                <h3 className="text-[14px] font-bold text-[#F5F5F5] uppercase tracking-wider mb-5 font-mono">
                  More guides
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  {data.relatedPosts.map((rel) => (
                    <div
                      key={rel.id}
                      onClick={() => {
                        onSelectArticle(rel.slug);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="p-5 bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] hover:border-[rgba(255,255,255,0.2)] transition-colors cursor-pointer flex flex-col justify-between"
                    >
                      <div>
                        <span className="inline-flex items-center gap-2 text-[14px] font-medium text-[#F5F5F5] bg-[#0A0A0A] px-3 py-1 rounded-full">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#C6F10E]" />
                          <span>{rel.category}</span>
                        </span>
                        <h4 className="font-display text-[18px] font-bold text-[#F5F5F5] mt-3 line-clamp-2 leading-snug">
                          {rel.title}
                        </h4>
                        <p className="text-[14px] text-[#A3A3A3] mt-1.5 line-clamp-2 leading-relaxed">
                          {rel.excerpt}
                        </p>
                      </div>
                      <div className="mt-4 pt-3 border-t border-[rgba(255,255,255,0.08)] flex items-center text-[14px] font-semibold text-[#C6F10E]">
                        <span>Read article</span>
                        <ArrowRight className="w-4 h-4 ml-1.5" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </article>
        )}
      </div>
    </div>
  );
};
