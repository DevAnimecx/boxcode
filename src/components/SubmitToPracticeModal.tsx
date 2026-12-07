import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Search, Target, X } from 'lucide-react';
import { useAuthStore } from '../store/useAuthStore';
import { navigate } from '../utils/router';
import { AuthModal } from './AuthModal';

interface PracticeItem {
  id: string;
  orderNum: number;
  title: string;
  level: string;
  topic: string;
}

export function SubmitToPracticeModal({
  fileName,
  language,
  code,
  initialProblemId,
  onClose,
}: {
  fileName: string;
  language: string;
  code: string;
  initialProblemId?: string;
  onClose: () => void;
}) {
  const { user, authHeaders } = useAuthStore();
  const [problems, setProblems] = useState<PracticeItem[]>([]);
  const [query, setQuery] = useState('');
  const [selectedId, setSelectedId] = useState<string>(initialProblemId || '');
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<{
    allPassed: boolean;
    passedCount: number;
    totalCount: number;
    error?: string;
  } | null>(null);
  const [showAuth, setShowAuth] = useState(false);

  useEffect(() => {
    fetch('/api/practice')
      .then((r) => r.json())
      .then((d) => {
        const list = (d.problems || []) as PracticeItem[];
        setProblems(list);
        if (initialProblemId && list.some((p) => p.id === initialProblemId)) {
          setSelectedId(initialProblemId);
        } else if (list[0] && !selectedId) {
          setSelectedId(list[0].id);
        }
      })
      .catch(() => {});
  }, [initialProblemId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      if (initialProblemId) {
        const pinned = problems.find((p) => p.id === initialProblemId);
        const rest = problems.filter((p) => p.id !== initialProblemId).slice(0, 39);
        return pinned ? [pinned, ...rest] : problems.slice(0, 40);
      }
      return problems.slice(0, 40);
    }
    return problems
      .filter((p) => `#${p.orderNum} ${p.title} ${p.topic}`.toLowerCase().includes(q))
      .slice(0, 40);
  }, [problems, query, initialProblemId]);

  const handleSubmit = async () => {
    if (!user) {
      setShowAuth(true);
      return;
    }
    if (!selectedId) return;
    setSubmitting(true);
    setResult(null);
    try {
      const res = await fetch(`/api/practice/${encodeURIComponent(selectedId)}/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...authHeaders() },
        credentials: 'include',
        body: JSON.stringify({ code, language }),
      });
      const d = await res.json();
      if (!res.ok) {
        setResult({
          allPassed: false,
          passedCount: 0,
          totalCount: 0,
          error: d.error || 'Submission failed',
        });
      } else {
        setResult({
          allPassed: Boolean(d.allPassed),
          passedCount: d.passedCount,
          totalCount: d.totalCount,
        });
      }
    } catch {
      setResult({ allPassed: false, passedCount: 0, totalCount: 0, error: 'Network error' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-2xl bg-[#161622] border border-slate-800 text-slate-100 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="font-bold text-sm flex items-center gap-2">
            <Target className="w-4 h-4 text-emerald-400" />
            <span>Submit {fileName} to Practice</span>
          </h3>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search problem #, title, or topic..."
            className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#0D0D14] border border-slate-800 text-xs"
          />
        </div>

        <div className="max-h-52 overflow-y-auto divide-y divide-slate-800 rounded-xl border border-slate-800 bg-[#0D0D14]">
          {filtered.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setSelectedId(p.id)}
              className={`w-full px-3 py-2 text-left text-xs flex items-center justify-between gap-2 ${
                selectedId === p.id ? 'bg-emerald-500/20 text-emerald-200' : 'hover:bg-white/5'
              }`}
            >
              <span className="truncate">
                <span className="font-mono text-emerald-400 mr-1.5">#{p.orderNum}</span>
                {p.title}
                {p.id === initialProblemId && (
                  <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300">
                    Linked
                  </span>
                )}
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 shrink-0">
                {p.level}
              </span>
            </button>
          ))}
        </div>

        {result && (
          <div
            className={`p-3 rounded-xl text-xs space-y-2 ${
              result.allPassed
                ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-200'
                : 'bg-rose-500/15 border border-rose-500/30 text-rose-200'
            }`}
          >
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>
                {result.error
                  ? result.error
                  : result.allPassed
                    ? `Accepted! Passed all ${result.passedCount}/${result.totalCount} test cases.`
                    : `Passed ${result.passedCount}/${result.totalCount} test cases.`}
              </span>
            </div>
            {selectedId && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate(`/practice/${selectedId}`);
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold underline hover:opacity-80"
              >
                <span>Open problem in Practice</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>
        )}

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={submitting || !selectedId}
            onClick={handleSubmit}
            className="flex-1 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-sm disabled:opacity-50"
          >
            {submitting ? 'Grading...' : 'Run & Submit to Practice'}
          </button>
          {selectedId && (
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate(`/practice/${selectedId}`);
              }}
              className="px-3 py-2.5 rounded-xl border border-slate-700 hover:bg-slate-800 text-xs text-slate-200"
              title="View Problem"
            >
              View
            </button>
          )}
        </div>
      </div>
      {showAuth && <AuthModal onClose={() => setShowAuth(false)} />}
    </div>
  );
}
