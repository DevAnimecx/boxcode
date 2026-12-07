import React, { useEffect, useState } from 'react';
import { Clock, RotateCcw, X } from 'lucide-react';
import { listCodeSnapshots, type CodeSnapshot } from '../utils/codeHistory';
import { computeLineDiff } from '../utils/codeDiff';

interface HistoryModalProps {
  tabId: string;
  currentCode: string;
  onRestore: (code: string) => void;
  onClose: () => void;
}

export function HistoryModal({ tabId, currentCode, onRestore, onClose }: HistoryModalProps) {
  const [snapshots, setSnapshots] = useState<CodeSnapshot[]>([]);
  const [selectedIdx, setSelectedIdx] = useState(0);

  useEffect(() => {
    listCodeSnapshots(tabId).then((items) => {
      setSnapshots(items);
      setSelectedIdx(0);
    });
  }, [tabId]);

  const selected = snapshots[selectedIdx];
  const diff = selected ? computeLineDiff(selected.code, currentCode) : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 p-0 sm:p-4 animate-bc-fade"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-2xl max-h-[85dvh] flex flex-col rounded-t-[24px] sm:rounded-[14px] border overflow-hidden"
        style={{
          backgroundColor: 'var(--bc-surface)',
          borderColor: 'var(--bc-border-strong)',
          color: 'var(--bc-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="px-4 py-3 border-b flex items-center justify-between shrink-0"
          style={{ borderColor: 'var(--bc-border)' }}
        >
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#818CF8]" />
            <h2 className="text-sm font-semibold m-0">Code History (Last 50 Local Snapshots)</h2>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg">
            <X className="w-4 h-4" />
          </button>
        </div>

        {snapshots.length === 0 ? (
          <div className="p-8 text-center text-xs" style={{ color: 'var(--bc-text-secondary)' }}>
            No snapshots saved for this tab yet. Snapshots save automatically as you edit and run.
          </div>
        ) : (
          <div className="flex-1 min-h-0 flex flex-col">
            {/* Timeline Scrubber */}
            <div
              className="px-4 py-2.5 border-b space-y-1.5 shrink-0"
              style={{ backgroundColor: 'var(--bc-bg)', borderColor: 'var(--bc-border)' }}
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium">
                  {selected?.label} · {new Date(selected.savedAt).toLocaleTimeString()}
                </span>
                <span className="font-mono-code text-[11px]" style={{ color: 'var(--bc-text-secondary)' }}>
                  Version {snapshots.length - selectedIdx} of {snapshots.length}
                </span>
              </div>
              <input
                type="range"
                min={0}
                max={snapshots.length - 1}
                value={selectedIdx}
                onChange={(e) => setSelectedIdx(Number(e.target.value))}
                className="w-full accent-[#4F46E5] h-1.5 cursor-pointer"
              />
            </div>

            <div className="flex-1 overflow-auto p-3 font-mono-code text-xs space-y-0.5">
              {diff.map((d, i) => (
                <div
                  key={i}
                  className="px-2 py-0.5 rounded flex items-start gap-2"
                  style={{
                    backgroundColor:
                      d.kind === 'add'
                        ? 'rgba(52,211,153,0.12)'
                        : d.kind === 'remove'
                          ? 'rgba(248,113,113,0.12)'
                          : 'transparent',
                    color:
                      d.kind === 'add'
                        ? '#34D399'
                        : d.kind === 'remove'
                          ? '#F87171'
                          : 'var(--bc-text)',
                  }}
                >
                  <span className="w-3 shrink-0">{d.kind === 'add' ? '+' : d.kind === 'remove' ? '-' : ' '}</span>
                  <pre className="m-0 whitespace-pre-wrap break-all">{d.text}</pre>
                </div>
              ))}
            </div>

            <div
              className="px-4 py-3 border-t flex items-center justify-end gap-2 shrink-0"
              style={{ borderColor: 'var(--bc-border)' }}
            >
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-lg text-xs border"
                style={{ borderColor: 'var(--bc-border)' }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  if (selected) {
                    onRestore(selected.code);
                    onClose();
                  }
                }}
                className="px-4 py-1.5 rounded-lg text-xs font-semibold text-white flex items-center gap-1.5"
                style={{ backgroundColor: 'var(--bc-primary)' }}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Restore This Version
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
