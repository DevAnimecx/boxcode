import React from 'react';
import { ChevronDown, Redo2, Undo2 } from 'lucide-react';

const SYMBOLS = [
  '  ',
  '{',
  '}',
  '(',
  ')',
  '[',
  ']',
  '"',
  "'",
  ';',
  '=',
  '<',
  '>',
  ':',
  '/',
  '\\',
  '*',
  '+',
  '-',
  '&',
  '|',
  '!',
];

interface SymbolBarProps {
  onInsert: (sym: string) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  onDismissKeyboard?: () => void;
}

function hapticTick() {
  if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
    try {
      navigator.vibrate(6);
    } catch {
      // ignore
    }
  }
}

export function SymbolBar({ onInsert, onUndo, onRedo, onDismissKeyboard }: SymbolBarProps) {
  return (
    <div
      className="flex items-center gap-1 px-2 py-1 border-t shrink-0"
      style={{
        backgroundColor: 'var(--bc-surface)',
        borderColor: 'var(--bc-border)',
      }}
      aria-label="Mobile quick code toolbar"
    >
      {/* Pinned Undo / Redo for mobile */}
      {(onUndo || onRedo) && (
        <div
          className="flex items-center gap-1 pr-1.5 border-r shrink-0"
          style={{ borderColor: 'var(--bc-border)' }}
        >
          {onUndo && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                hapticTick();
                onUndo();
              }}
              aria-label="Undo"
              className="w-8 h-8 rounded-lg flex items-center justify-center active:scale-90 transition-transform"
              style={{
                backgroundColor: 'var(--bc-surface-elevated)',
                color: 'var(--bc-text)',
                border: '1px solid var(--bc-border)',
              }}
            >
              <Undo2 className="w-3.5 h-3.5" strokeWidth={1.6} />
            </button>
          )}
          {onRedo && (
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault();
                hapticTick();
                onRedo();
              }}
              aria-label="Redo"
              className="w-8 h-8 rounded-lg flex items-center justify-center active:scale-90 transition-transform"
              style={{
                backgroundColor: 'var(--bc-surface-elevated)',
                color: 'var(--bc-text)',
                border: '1px solid var(--bc-border)',
              }}
            >
              <Redo2 className="w-3.5 h-3.5" strokeWidth={1.6} />
            </button>
          )}
        </div>
      )}

      {/* Horizontally scrollable quick symbol keys */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar flex-1">
        {SYMBOLS.map((sym, i) => (
          <button
            key={i}
            type="button"
            onMouseDown={(e) => {
              e.preventDefault();
              hapticTick();
              onInsert(sym);
            }}
            className="shrink-0 min-w-[32px] h-8 px-2 rounded-lg font-mono-code text-[13px] font-medium flex items-center justify-center active:scale-90 transition-transform select-none"
            style={{
              backgroundColor: 'var(--bc-surface-elevated)',
              color: 'var(--bc-text)',
              border: '1px solid var(--bc-border)',
            }}
          >
            {sym === '  ' ? 'Tab' : sym}
          </button>
        ))}
      </div>

      {onDismissKeyboard && (
        <button
          type="button"
          onMouseDown={(e) => {
            e.preventDefault();
            onDismissKeyboard();
          }}
          aria-label="Hide keyboard"
          title="Hide keyboard"
          className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 border active:scale-90 transition-transform"
          style={{
            backgroundColor: 'var(--bc-bg)',
            borderColor: 'var(--bc-border)',
            color: 'var(--bc-text-secondary)',
          }}
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
      )}
    </div>
  );
}
