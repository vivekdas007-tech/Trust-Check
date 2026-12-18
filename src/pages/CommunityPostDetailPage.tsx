import React, { useState, useEffect, useRef } from 'react';
import {
  ArrowLeft,
  ThumbsUp,
  Flag,
  MessageSquare,
  User,
  Calendar,
  Send,
  Loader2,
  AlertCircle,
  Search,
} from 'lucide-react';
import type { CommunityPost, CommunityComment } from '../types.ts';
import { formatEnglishDateTime } from '../utils/reportText.ts';
import { getVisitorHeaders } from '../utils/visitor.ts';
import { readApiJson } from '../utils/api.ts';

const MAX_COMMENT_HEIGHT_PX = 320;

interface CommunityPostDetailPageProps {
  postId: number;
  onBack: () => void;
  onScanUrl: (url: string) => void;
}

export const CommunityPostDetailPage: React.FC<CommunityPostDetailPageProps> = ({
  postId,
  onBack,
  onScanUrl,
}) => {
  const [data, setData] = useState<{ post: CommunityPost; comments: CommunityComment[] } | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [commentText, setCommentText] = useState<string>('');
  const [commentAuthor, setCommentAuthor] = useState<string>('');
  const [submittingComment, setSubmittingComment] = useState<boolean>(false);
  const [commentError, setCommentError] = useState<string | null>(null);
  const [actionFeedback, setActionFeedback] = useState<string | null>(null);
  const commentTextareaRef = useRef<HTMLTextAreaElement>(null);
  const likePendingRef = useRef<boolean>(false);

  const adjustCommentHeight = () => {
    const el = commentTextareaRef.current;
    if (!el) return;

    el.style.height = 'auto';
    const borderOffset = Math.max(0, el.offsetHeight - el.clientHeight);
    const neededHeight = el.scrollHeight + borderOffset;

    if (neededHeight > MAX_COMMENT_HEIGHT_PX) {
      el.style.height = `${MAX_COMMENT_HEIGHT_PX}px`;
      el.style.overflowY = 'auto';
    } else {
      el.style.height = `${neededHeight}px`;
      el.style.overflowY = 'hidden';
    }
  };

  useEffect(() => {
    adjustCommentHeight();
  }, [commentText]);

  const fetchPostDetails = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/community/posts/${postId}`, {
        headers: getVisitorHeaders(),
      });
      const json = await readApiJson<any>(res);
      if (!res.ok) {
        throw new Error(json?.error || 'Failed to load post.');
      }
      setData(json);
    } catch (err: any) {
      setError(err.message || 'Error loading post details.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPostDetails();
  }, [postId]);

  const handleHelpfulVote = async () => {
    if (!data || likePendingRef.current) return;

    const wasLiked = Boolean(data.post.viewerHasLiked);
    const prevCount = Math.max(0, data.post.helpfulCount);
    const nextLiked = !wasLiked;
    const optimisticCount = nextLiked ? prevCount + 1 : Math.max(0, prevCount - 1);

    likePendingRef.current = true;
    setActionFeedback(null);
    setData({
      ...data,
      post: {
        ...data.post,
        viewerHasLiked: nextLiked,
        helpfulCount: optimisticCount,
      },
    });

    try {
      const res = await fetch(`/api/community/posts/${postId}/helpful`, {
        method: nextLiked ? 'POST' : 'DELETE',
        headers: getVisitorHeaders(),
      });
      const resJson = await readApiJson<any>(res).catch(() => ({}));
      if (!res.ok) {
        throw new Error(resJson.error || 'Could not update vote.');
      }
      setData((curr) =>
        curr
          ? {
              ...curr,
              post: {
                ...curr.post,
                helpfulCount:
                  typeof resJson.helpfulCount === 'number' ? resJson.helpfulCount : optimisticCount,
                viewerHasLiked:
                  typeof resJson.viewerHasLiked === 'boolean' ? resJson.viewerHasLiked : nextLiked,
              },
            }
          : curr
      );
    } catch (err: any) {
      setData((curr) =>
        curr
          ? {
              ...curr,
              post: {
                ...curr.post,
                helpfulCount: prevCount,
                viewerHasLiked: wasLiked,
              },
            }
          : curr
      );
      setActionFeedback(err?.message || 'Could not update helpful vote. Please try again.');
    } finally {
      likePendingRef.current = false;
    }
  };

  const handleFlagPost = async () => {
    if (!data) return;
    if (!window.confirm('Report this post for abusive or deceptive content?')) return;

    try {
      const res = await fetch(`/api/community/posts/${postId}/flag`, {
        method: 'POST',
      });
      const resJson = await readApiJson<any>(res);
      if (!res.ok) {
        setActionFeedback(resJson.error || 'Already reported');
        return;
      }
      setActionFeedback(resJson.message || 'Report logged');
      if (resJson.isHidden) {
        setTimeout(onBack, 1500);
      }
    } catch {
      setActionFeedback('Failed to submit flag');
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim()) {
      setCommentError('Comment text cannot be empty.');
      return;
    }

    setSubmittingComment(true);
    setCommentError(null);

    try {
      const res = await fetch(`/api/community/posts/${postId}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          authorName: commentAuthor.trim() || 'Anonymous',
          comment: commentText.trim(),
        }),
      });

      const resJson = await readApiJson<any>(res);
      if (!res.ok) {
        throw new Error(resJson.error || 'Failed to publish comment.');
      }

      setCommentText('');
      setCommentAuthor('');
      fetchPostDetails();
    } catch (err: any) {
      setCommentError(err.message || 'Error recording comment.');
    } finally {
      setSubmittingComment(false);
    }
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
            <span>Back to Community Discussions</span>
          </button>
        </div>

        {loading ? (
          <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] p-14 text-center">
            <Loader2 className="w-6 h-6 text-[#C6F10E] animate-spin mx-auto mb-3" />
            <p className="text-[15px] text-[#A3A3A3]">Loading post...</p>
          </div>
        ) : error || !data ? (
          <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] p-10 text-center text-[16px] font-bold text-[#DC143C]">
            {error || 'We could not load this discussion. It may have been hidden for review.'}
          </div>
        ) : (
          <div className="space-y-5">
            {/* Post Content Card */}
            <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] p-6 sm:p-8">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-[rgba(255,255,255,0.08)] text-[14px] text-[#A3A3A3]">
                <div className="flex items-center gap-3">
                  <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full font-medium text-[14px] bg-[#0A0A0A] text-[#F5F5F5]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#C6F10E]" />
                    <span>{data.post.category}</span>
                  </span>
                  <span className="flex items-center font-medium text-[#F5F5F5]">
                    <User className="w-4 h-4 mr-1.5 text-[#A3A3A3]" />
                    {data.post.authorName}
                  </span>
                </div>
                <div className="flex items-center text-[#A3A3A3] text-[14px] font-mono">
                  <Calendar className="w-4 h-4 mr-1.5" />
                  {formatEnglishDateTime(data.post.createdAt)}
                </div>
              </div>

              <h1 className="font-display text-[28px] sm:text-[34px] font-extrabold text-[#F5F5F5] mt-5 leading-tight tracking-[-0.04em]">
                {data.post.title}
              </h1>

              {/* Plain text body — never rendered as HTML, URLs never clickable */}
              <div className="mt-5 text-[16px] text-[#F5F5F5]/90 leading-relaxed whitespace-pre-line font-sans">
                {data.post.body}
              </div>

              {/* Suspicious URL link to scanner */}
              {data.post.suspiciousUrl && (
                <div className="mt-6 p-4 bg-[#0A0A0A] rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[14px] font-mono">
                  <div className="truncate">
                    <span className="text-[#A3A3A3]">Suspicious Target Involved: </span>
                    <span className="text-[#F5F5F5] font-semibold select-all">{data.post.suspiciousUrl}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onScanUrl(data.post.suspiciousUrl!)}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-[#FFFFFF] hover:bg-[#E5E5E5] rounded-full text-[#0A0A0A] font-sans font-bold text-[14px] transition-colors shrink-0 cursor-pointer"
                  >
                    <Search className="w-4 h-4 shrink-0" />
                    <span>Scan with TrustCheck</span>
                  </button>
                </div>
              )}

              {/* Action Bar */}
              <div className="mt-6 pt-5 border-t border-[rgba(255,255,255,0.08)] flex flex-wrap items-center justify-between gap-3 text-[14px] text-[#A3A3A3]">
                <div className="flex items-center gap-5">
                  <button
                    type="button"
                    aria-pressed={Boolean(data.post.viewerHasLiked)}
                    onClick={handleHelpfulVote}
                    title={data.post.viewerHasLiked ? 'Remove helpful vote' : 'Mark post as helpful'}
                    className={`group inline-flex items-center transition-colors cursor-pointer ${
                      data.post.viewerHasLiked
                        ? 'text-[#F5F5F5]'
                        : 'text-[#A3A3A3] hover:text-[#F5F5F5]'
                    }`}
                  >
                    <ThumbsUp
                      className={`w-4 h-4 mr-1.5 shrink-0 transition-colors ${
                        data.post.viewerHasLiked
                          ? 'fill-[#C6F10E] text-[#C6F10E]'
                          : 'text-[#A3A3A3] group-hover:text-[#F5F5F5]'
                      }`}
                    />
                    <span className="font-medium">{data.post.helpfulCount} Helpful</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleFlagPost}
                    className="group inline-flex items-center text-[#A3A3A3] hover:text-[#F5F5F5] transition-colors cursor-pointer"
                  >
                    <Flag className="w-4 h-4 mr-1.5 group-hover:text-[#DC143C] transition-colors" />
                    <span>Report Post</span>
                  </button>
                </div>

                {actionFeedback && (
                  <span className="text-[14px] text-[#C6F10E] font-medium">
                    {actionFeedback}
                  </span>
                )}
              </div>
            </div>

            {/* Comments Section */}
            <div className="bg-[#131313] border border-[rgba(255,255,255,0.08)] rounded-[20px] p-6 sm:p-8">
              <h2 className="font-display text-[20px] font-bold text-[#F5F5F5] mb-5 flex items-center gap-2.5">
                <MessageSquare className="w-5 h-5 text-[#C6F10E]" />
                <span>Community Comments ({data.comments.length})</span>
              </h2>

              {data.comments.length === 0 ? (
                <p className="text-[16px] text-[#A3A3A3] py-6 text-center leading-relaxed">
                  No replies yet. Add your thoughts or safety notes below.
                </p>
              ) : (
                <div className="divide-y divide-[rgba(255,255,255,0.08)] space-y-4 mb-6">
                  {data.comments.map((c) => (
                    <div key={c.id} className="pt-4 first:pt-0">
                      <div className="flex items-center justify-between text-[14px] text-[#A3A3A3] mb-1.5 font-mono">
                        <span className="font-semibold text-[#F5F5F5] font-sans">{c.authorName}</span>
                        <span>{formatEnglishDateTime(c.createdAt)}</span>
                      </div>
                      <p className="text-[15px] text-[#A3A3A3] leading-relaxed whitespace-pre-line">
                        {c.comment}
                      </p>
                    </div>
                  ))}
                </div>
              )}

              {/* Comment Form */}
              <form onSubmit={handleAddComment} className="pt-5 border-t border-[rgba(255,255,255,0.08)] space-y-4 text-[14px]">
                <h3 className="font-display text-[18px] font-bold text-[#F5F5F5]">Leave a Comment</h3>

                {commentError && (
                  <div className="p-3.5 bg-[#DC143C] rounded-xl text-[#FFFFFF] font-semibold flex items-center gap-2">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{commentError}</span>
                  </div>
                )}

                <div>
                  <label className="block font-semibold text-[#F5F5F5] mb-1.5">
                    Display Name <span className="text-[#A3A3A3] font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={commentAuthor}
                    onChange={(e) => setCommentAuthor(e.target.value)}
                    maxLength={50}
                    placeholder="Anonymous"
                    className="w-full sm:w-72 px-4 py-2.5 bg-[#0A0A0A] border border-transparent focus:border-[#C6F10E] rounded-xl text-[14px] text-[#F5F5F5] placeholder-[#A3A3A3]/70 transition-colors"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#F5F5F5] mb-1.5">
                    Comment <span className="text-[#DC143C] font-bold">*</span> (max 500 characters)
                  </label>
                  <textarea
                    ref={commentTextareaRef}
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    onInput={adjustCommentHeight}
                    maxLength={500}
                    rows={3}
                    placeholder="Share what you noticed or add advice for others..."
                    className="w-full px-4 py-3 bg-[#0A0A0A] border border-[rgba(255,255,255,0.08)] focus:border-[#C6F10E] rounded-xl text-[14px] text-[#F5F5F5] placeholder-[#A3A3A3]/70 leading-relaxed resize-none overflow-hidden max-h-[320px] transition-colors"
                    required
                  />
                  <div className="flex justify-between text-[14px] text-[#A3A3A3] mt-1 font-mono">
                    <span>Up to 500 characters</span>
                    <span>{commentText.length} / 500</span>
                  </div>
                </div>

                <div>
                  <button
                    type="submit"
                    disabled={submittingComment}
                    className="inline-flex items-center gap-2 px-6 py-3 bg-[#C6F10E] hover:bg-[#D4FF26] disabled:opacity-50 text-[#0A0A0A] font-bold rounded-full text-[14px] transition-colors cursor-pointer"
                  >
                    <Send className="w-4 h-4 shrink-0" />
                    <span>{submittingComment ? 'Submitting...' : 'Post Comment'}</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
