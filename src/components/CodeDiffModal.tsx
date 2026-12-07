import React, { useMemo, useState } from 'react';
import { GitCompare, X } from 'lucide-react';
import { computeLineDiff } from '../utils/codeDiff';

interface CodeDiffModalProps {
  currentCode: string;
  initialReference?: string;
  referenceLabel?: string;
  onClose: () => void;
}

export function CodeDiffModal({
  currentCode,
  initialReference = '',
  referenceLabel = 'Reference / Previous Code',
  onClose,
}: CodeDiffModalProps) {
  const [referenceCode, setReferenceCode] = useState(initialReference);
  const [editingRef, setEditingRef] = useState(!initialReference);

  const diffLines = useMemo(
    () => computeLineDiff(referenceCode, currentCode),
    [referenceCode, currentCode]
  );

  const stats = useMemo(() => {
    let added = 0;
    let removed = 0;
    for (const d of diffLines) {
      if (d.kind === 'add') added++;
      if (d.kind === 'remove') removed++;
    }
    return { added, removed };
  }, [diffLines]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 p-0 sm:p-4 animate-bc-fade"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-3xl max-h-[88dvh] flex flex-col rounded-t-[24px] sm:rounded-[14px] border overflow-hidden"
        style={{
          backgroundColor: 'var(--bc-surface)',
          borderColor: 'var(--bc-border-strong)',
          color: 'var(--bc-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between gap-2 shrink-0"
          style={{ borderColor: 'var(--bc-border)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            <GitCompare className="w-4 h-4 text-[#818CF8] shrink-0" />
            <h2 className="text-sm font-semibold m-0 truncate">Code Diff</h2>
            <span className="text-[11px] font-mono-code text-[#34D399]">+{stats.added}</span>
            <span className="text-[11px] font-mono-code text-[#F87171]">-{stats.removed}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setEditingRef((v) => !v)}
              className="px-2.5 py-1 rounded-lg text-xs border"
              style={{ borderColor: 'var(--bc-border-strong)' }}
            >
              {editingRef ? 'View Diff' : 'Edit Reference'}
            </button>
            <button type="button" onClick={onClose} className="p-1.5 rounded-lg">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {editingRef ? (
          <div className="p-4 flex-1 flex flex-col gap-2 min-h-[260px]">
            <label className="text-xs" style={{ color: 'var(--bc-text-secondary)' }}>
              Paste {referenceLabel} to compare against your current code:
            </label>
            <textarea
              value={referenceCode}
              onChange={(e) => setReferenceCode(e.target.value)}
              placeholder="Paste reference or previous code here..."
              className="flex-1 min-h-[220px] p-3 rounded-lg border font-mono-code text-xs outline-none resize-none"
              style={{
                backgroundColor: 'var(--bc-bg)',
                borderColor: 'var(--bc-border-strong)',
                color: 'var(--bc-text)',
              }}
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setEditingRef(false)}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white"
                style={{ backgroundColor: 'var(--bc-primary)' }}
              >
                Compare Now
              </button>
            </div>
          </div>
        ) : (
          <div className="flex-1 overflow-auto font-mono-code text-xs p-3 space-y-0.5">
            {diffLines.map((line, i) => (
              <div
                key={i}
                className="flex items-start gap-2 px-2 py-0.5 rounded"
                style={{
                  backgroundColor:
                    line.kind === 'add'
                      ? 'rgba(52, 211, 153, 0.14)'
                      : line.kind === 'remove'
                        ? 'rgba(248, 113, 113, 0.14)'
                        : 'transparent',
                  color:
                    line.kind === 'add'
                      ? '#34D399'
                      : line.kind === 'remove'
                        ? '#F87171'
                        : 'var(--bc-text)',
                }}
              >
                <span className="w-7 text-right opacity-50 shrink-0 select-none">
                  {line.leftNum ?? ''}
                </span>
                <span className="w-7 text-right opacity-50 shrink-0 select-none">
                  {line.rightNum ?? ''}
                </span>
                <span className="w-3 shrink-0 select-none">
                  {line.kind === 'add' ? '+' : line.kind === 'remove' ? '-' : ' '}
                </span>
                <pre className="m-0 whitespace-pre-wrap break-all flex-1">{line.text}</pre>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
