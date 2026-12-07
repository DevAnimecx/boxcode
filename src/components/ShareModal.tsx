import React, { useState } from 'react';
import { Check, Code2, Copy, ExternalLink, Share2, X } from 'lucide-react';
import { Link } from '../utils/router';

interface ShareModalProps {
  shareId: string;
  expiresAt: number;
  debugStep?: number | null;
  onClose: () => void;
}

export function ShareModal({ shareId, expiresAt, debugStep, onClose }: ShareModalProps) {
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedEmbed, setCopiedEmbed] = useState(false);

  const stepQuery = typeof debugStep === 'number' ? `?step=${debugStep + 1}` : '';
  const shareUrl = `${window.location.origin}/s/${shareId}${stepQuery}`;
  const embedSnippet = `<iframe src="${window.location.origin}/embed/${shareId}${stepQuery}" width="100%" height="460" style="border:0;border-radius:12px;overflow:hidden;" loading="lazy"></iframe>`;
  const daysLeft = Math.max(1, Math.round((expiresAt - Date.now()) / (24 * 60 * 60 * 1000)));

  const copyText = async (text: string, which: 'url' | 'embed') => {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'url') {
        setCopiedUrl(true);
        setTimeout(() => setCopiedUrl(false), 1800);
      } else {
        setCopiedEmbed(true);
        setTimeout(() => setCopiedEmbed(false), 1800);
      }
    } catch {
      // ignore clipboard restrictions
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 p-0 sm:p-4 animate-bc-fade">
      <div
        className="w-full sm:max-w-md rounded-t-[24px] sm:rounded-[12px] border p-5 space-y-4"
        style={{
          backgroundColor: 'var(--bc-surface)',
          borderColor: 'var(--bc-border-strong)',
          boxShadow: 'var(--bc-shadow)',
        }}
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-[#4F46E5]" strokeWidth={1.5} />
            <h2 className="text-base font-semibold">Share Code</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:opacity-80"
            aria-label="Close share dialog"
          >
            <X className="w-4 h-4" strokeWidth={1.5} />
          </button>
        </div>

        <p className="text-xs" style={{ color: 'var(--bc-text-secondary)' }}>
          Anyone with this link can view code + output and Fork it into their editor. No account required. Expires in {daysLeft} days.
        </p>

        <div className="space-y-1.5">
          <label className="text-xs font-medium" style={{ color: 'var(--bc-text-secondary)' }}>
            Share URL
          </label>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={shareUrl}
              className="flex-1 px-3 py-2 rounded-lg text-xs font-mono-code border outline-none"
              style={{
                backgroundColor: 'var(--bc-bg)',
                borderColor: 'var(--bc-border)',
                color: 'var(--bc-text)',
              }}
            />
            <button
              type="button"
              onClick={() => copyText(shareUrl, 'url')}
              className="px-3 py-2 rounded-lg text-xs font-medium text-white flex items-center gap-1.5 shrink-0 active:scale-95 transition-transform"
              style={{ backgroundColor: 'var(--bc-primary)' }}
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5" strokeWidth={1.5} /> : <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />}
              {copiedUrl ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-medium flex items-center gap-1.5" style={{ color: 'var(--bc-text-secondary)' }}>
            <Code2 className="w-3.5 h-3.5" strokeWidth={1.5} />
            Embed in LMS / Google Classroom
          </label>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={embedSnippet}
              className="flex-1 px-3 py-2 rounded-lg text-xs font-mono-code border outline-none"
              style={{
                backgroundColor: 'var(--bc-bg)',
                borderColor: 'var(--bc-border)',
                color: 'var(--bc-text-secondary)',
              }}
            />
            <button
              type="button"
              onClick={() => copyText(embedSnippet, 'embed')}
              className="px-3 py-2 rounded-lg text-xs font-medium border flex items-center gap-1.5 shrink-0"
              style={{
                borderColor: 'var(--bc-border-strong)',
                color: 'var(--bc-text)',
              }}
            >
              {copiedEmbed ? <Check className="w-3.5 h-3.5" strokeWidth={1.5} /> : <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />}
              {copiedEmbed ? 'Copied' : 'Embed'}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <Link
            to={`/s/${shareId}`}
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border"
            style={{ borderColor: 'var(--bc-border-strong)', color: 'var(--bc-text)' }}
          >
            <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
            Open Share Page
          </Link>
        </div>
      </div>
    </div>
  );
}
