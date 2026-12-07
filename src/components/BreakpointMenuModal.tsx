import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { Breakpoint, BreakpointType } from '../store/useDebugStore';

interface BreakpointMenuModalProps {
  line: number;
  existing?: Breakpoint;
  onSave: (kind: BreakpointType, opts: { condition?: string; logMessage?: string }) => void;
  onRemove: () => void;
  onClose: () => void;
}

export function BreakpointMenuModal({
  line,
  existing,
  onSave,
  onRemove,
  onClose,
}: BreakpointMenuModalProps) {
  const [kind, setKind] = useState<BreakpointType>(existing?.type || 'conditional');
  const [condition, setCondition] = useState(existing?.condition || '');
  const [logMessage, setLogMessage] = useState(existing?.logMessage || '');

  useEffect(() => {
    setKind(existing?.type || 'conditional');
    setCondition(existing?.condition || '');
    setLogMessage(existing?.logMessage || '');
  }, [existing, line]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
      style={{ backgroundColor: 'rgba(0,0,0,0.65)', backdropFilter: 'blur(4px)' }}
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-sm rounded-t-2xl sm:rounded-2xl border p-4 space-y-3"
        style={{
          backgroundColor: 'var(--bc-surface)',
          borderColor: 'var(--bc-border-strong)',
          color: 'var(--bc-text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold m-0">Breakpoint — Line {line}</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg"
            style={{ color: 'var(--bc-text-secondary)' }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
                { id: 'standard', label: '● Standard', color: '#EF4444' },
                { id: 'conditional', label: '◐ Conditional', color: '#F59E0B' },
                { id: 'logpoint', label: '◆ Logpoint', color: '#FBBF24' },
                { id: 'temporary', label: '○ Temporary', color: '#F87171' },
              ] as Array<{ id: BreakpointType; label: string; color: string }>
            ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setKind(opt.id)}
              className="px-2.5 py-2 rounded-lg text-xs font-medium border text-left transition-colors"
              style={{
                borderColor: kind === opt.id ? opt.color : 'var(--bc-border)',
                backgroundColor: kind === opt.id ? 'rgba(79,70,229,0.12)' : 'var(--bc-bg)',
              }}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {kind === 'conditional' && (
          <div className="space-y-1">
            <label className="text-xs" style={{ color: 'var(--bc-text-secondary)' }}>
              Pause when expression is truthy:
            </label>
            <input
              value={condition}
              onChange={(e) => setCondition(e.target.value)}
              placeholder="e.g. i == 5 || total > 20"
              autoFocus
              className="w-full px-3 py-2 rounded-lg text-xs font-mono-code border outline-none"
              style={{
                backgroundColor: 'var(--bc-bg)',
                borderColor: 'var(--bc-border-strong)',
                color: 'var(--bc-text)',
              }}
            />
          </div>
        )}

        {kind === 'logpoint' && (
          <div className="space-y-1">
            <label className="text-xs" style={{ color: 'var(--bc-text-secondary)' }}>
              Message to log without pausing (use {'{var}'}):
            </label>
            <input
              value={logMessage}
              onChange={(e) => setLogMessage(e.target.value)}
              placeholder="e.g. i={i}, sum={total}"
              autoFocus
              className="w-full px-3 py-2 rounded-lg text-xs font-mono-code border outline-none"
              style={{
                backgroundColor: 'var(--bc-bg)',
                borderColor: 'var(--bc-border-strong)',
                color: 'var(--bc-text)',
              }}
            />
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          {existing ? (
            <button
              type="button"
              onClick={() => {
                onRemove();
                onClose();
              }}
              className="px-3 py-2 rounded-lg text-xs font-medium text-[#F87171] border"
              style={{ borderColor: 'rgba(248,113,113,0.35)' }}
            >
              Remove
            </button>
          ) : (
            <span />
          )}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-lg text-xs border"
              style={{ borderColor: 'var(--bc-border)' }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => {
                onSave(kind, {
                  condition: kind === 'conditional' ? condition : undefined,
                  logMessage: kind === 'logpoint' ? logMessage : undefined,
                });
                onClose();
              }}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-white"
              style={{ backgroundColor: 'var(--bc-primary)' }}
            >
              Save
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
