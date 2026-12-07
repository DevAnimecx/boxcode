import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bug,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Copy,
  Keyboard,
  Play,
  Sparkles,
  Terminal,
  X,
} from 'lucide-react';
import type { RunHistoryItem } from '../store/useEditorStore';
import { useSmartDebugStore } from '../store/useSmartDebugStore';
import { parseErrorLineRefs } from '../utils/errorParser';
import { explainError, predictProgramOutput } from '../utils/smartDebug';

interface OutputPanelProps {
  history: RunHistoryItem[];
  isRunning: boolean;
  runPhase: 'idle' | 'compiling' | 'running';
  liveStdout: string;
  liveStderr: string;
  stdin: string;
  code?: string;
  language?: string;
  onSetBreakpoint?: (line: number) => void;
  onStdinChange: (val: string) => void;
  onRunWithInput: () => void;
  onJumpToLine: (line: number) => void;
  showStdin: boolean;
  onToggleStdin: (open?: boolean) => void;
  isMobilePortrait?: boolean;
  sheetMode?: 'collapsed' | 'half' | 'full';
  onSheetModeChange?: (mode: 'collapsed' | 'half' | 'full') => void;
  onCloseMobileSheet?: () => void;
  onDragDelta?: (dy: number | null) => void;
}

export function OutputPanel({
  history,
  isRunning,
  runPhase,
  liveStdout,
  liveStderr,
  stdin,
  code = '',
  language = '',
  onSetBreakpoint,
  onStdinChange,
  onRunWithInput,
  onJumpToLine,
  showStdin,
  onToggleStdin,
  isMobilePortrait = false,
  sheetMode = 'half',
  onSheetModeChange,
  onCloseMobileSheet,
  onDragDelta,
}: OutputPanelProps) {
  const [historyIndex, setHistoryIndex] = useState(0);
  const [copiedOutput, setCopiedOutput] = useState(false);
  const [showExplanation, setShowExplanation] = useState(false);
  const { smartDebugInstalled, backendLabel } = useSmartDebugStore();
  const stdinRef = useRef<HTMLTextAreaElement | null>(null);
  const sheetDragRef = useRef<{ y: number } | null>(null);
  const outputSwipeRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setHistoryIndex(0);
    setShowExplanation(false);
  }, [history.length, isRunning]);

  useEffect(() => {
    if (showStdin) {
      setTimeout(() => stdinRef.current?.focus(), 60);
    }
  }, [showStdin]);

  const activeItem = !isRunning && history.length > 0 ? history[historyIndex] : null;
  const displayStdout = isRunning ? liveStdout : activeItem?.stdout ?? '';
  const displayStderr = isRunning ? liveStderr : activeItem?.stderr ?? '';
  const hasError = Boolean(
    !isRunning && activeItem && (activeItem.exitCode !== 0 || activeItem.stderr.trim().length > 0)
  );
  const hasStdin = stdin.trim().length > 0;

  const errorSegments = parseErrorLineRefs(displayStderr);
  const errorExplanation = useMemo(
    () => (displayStderr && showExplanation ? explainError(displayStderr, code, language) : null),
    [displayStderr, showExplanation, code, language]
  );
  const prediction = useMemo(
    () => (smartDebugInstalled && code && language ? predictProgramOutput(code, language) : null),
    [smartDebugInstalled, code, language]
  );

  const handleCopyOutput = async () => {
    const combined = [displayStdout, displayStderr].filter(Boolean).join('\n');
    if (!combined) return;
    try {
      await navigator.clipboard.writeText(combined);
      setCopiedOutput(true);
      setTimeout(() => setCopiedOutput(false), 1500);
    } catch {
      // ignore
    }
  };

  // Real-time vertical drag on mobile sheet handle / header
  const handleHeaderTouchStart = (e: React.TouchEvent) => {
    if (!isMobilePortrait) return;
    sheetDragRef.current = { y: e.touches[0].clientY };
  };

  const handleHeaderTouchMove = (e: React.TouchEvent) => {
    if (!isMobilePortrait || !sheetDragRef.current) return;
    const dy = e.touches[0].clientY - sheetDragRef.current.y;
    onDragDelta?.(dy);
  };

  const handleHeaderTouchEnd = (e: React.TouchEvent) => {
    if (!isMobilePortrait || !sheetDragRef.current || !onSheetModeChange) {
      onDragDelta?.(null);
      return;
    }
    const dy = e.changedTouches[0].clientY - sheetDragRef.current.y;
    sheetDragRef.current = null;
    onDragDelta?.(null);

    if (dy < -48) {
      onSheetModeChange('full');
    } else if (dy > 48) {
      if (sheetMode === 'full') onSheetModeChange('half');
      else onSheetModeChange('collapsed');
    }
  };

  // Horizontal swipe on output area to browse last 10 runs
  const handleOutputTouchStart = (e: React.TouchEvent) => {
    const t = e.touches[0];
    outputSwipeRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleOutputTouchEnd = (e: React.TouchEvent) => {
    if (!outputSwipeRef.current || isRunning || history.length <= 1) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - outputSwipeRef.current.x;
    const dy = t.clientY - outputSwipeRef.current.y;
    outputSwipeRef.current = null;

    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) {
      if (dx < 0 && historyIndex < history.length - 1) {
        setHistoryIndex((i) => i + 1);
      } else if (dx > 0 && historyIndex > 0) {
        setHistoryIndex((i) => i - 1);
      }
    }
  };

  return (
    <div
      className={`flex flex-col h-full w-full overflow-hidden ${
        hasError ? 'ring-1 ring-inset ring-[#F87171]' : ''
      }`}
      style={{
        backgroundColor: 'var(--bc-surface)',
        borderTopLeftRadius: isMobilePortrait ? '24px' : '0px',
        borderTopRightRadius: isMobilePortrait ? '24px' : '0px',
      }}
    >
      {/* Mobile drag handle */}
      {isMobilePortrait && (
        <div
          onTouchStart={handleHeaderTouchStart}
          onTouchMove={handleHeaderTouchMove}
          onTouchEnd={handleHeaderTouchEnd}
          className="flex flex-col items-center pt-2.5 pb-1 cursor-grab touch-none shrink-0"
        >
          <div
            className="w-11 h-1.5 rounded-full"
            style={{ backgroundColor: 'var(--bc-border-strong)' }}
          />
        </div>
      )}

      {/* Header bar */}
      <div
        onTouchStart={handleHeaderTouchStart}
        onTouchMove={handleHeaderTouchMove}
        onTouchEnd={handleHeaderTouchEnd}
        className="flex items-center justify-between px-3 py-2 border-b shrink-0 gap-2 touch-none"
        style={{ borderColor: 'var(--bc-border)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Terminal
            className="w-4 h-4 shrink-0"
            strokeWidth={1.5}
            style={{ color: 'var(--bc-text-secondary)' }}
          />
          <span className="text-xs font-semibold tracking-wide uppercase">Output</span>

          {isRunning ? (
            <span className="inline-flex items-center gap-1.5 text-xs px-2 py-0.5 rounded-full bg-[#4F46E5]/15 text-[#818CF8]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#4F46E5] animate-ping" />
              {runPhase === 'compiling' ? 'Compiling...' : 'Running...'}
            </span>
          ) : activeItem ? (
            <div className="flex items-center gap-1.5 text-xs">
              <span
                className="px-2 py-0.5 rounded-full font-mono-code font-medium"
                style={{
                  backgroundColor:
                    activeItem.exitCode === 0
                      ? 'rgba(52, 211, 153, 0.14)'
                      : 'rgba(248, 113, 113, 0.14)',
                  color: activeItem.exitCode === 0 ? 'var(--bc-success)' : 'var(--bc-error)',
                }}
              >
                Exit {activeItem.exitCode}
              </span>
              <span className="tabular-nums" style={{ color: 'var(--bc-text-secondary)' }}>
                {activeItem.execTimeMs}ms
              </span>
            </div>
          ) : null}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {/* Output history switcher (last 10 runs) */}
          {!isRunning && history.length > 1 && (
            <div
              className="flex items-center gap-0.5 mr-0.5 px-1 py-0.5 rounded-lg border text-[11px]"
              style={{
                borderColor: 'var(--bc-border)',
                color: 'var(--bc-text-secondary)',
              }}
              title="Output history (swipe left/right)"
            >
              <button
                type="button"
                disabled={historyIndex >= history.length - 1}
                onClick={() => setHistoryIndex((i) => Math.min(history.length - 1, i + 1))}
                className="p-1 disabled:opacity-30"
                aria-label="Older run"
              >
                <ChevronLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
              <span className="px-0.5 tabular-nums">
                {historyIndex + 1}/{history.length}
              </span>
              <button
                type="button"
                disabled={historyIndex <= 0}
                onClick={() => setHistoryIndex((i) => Math.max(0, i - 1))}
                className="p-1 disabled:opacity-30"
                aria-label="Newer run"
              >
                <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.5} />
              </button>
            </div>
          )}

          {(displayStdout || displayStderr) && (
            <button
              type="button"
              onClick={handleCopyOutput}
              className="p-1.5 rounded-lg border active:scale-90 transition-transform"
              style={{ borderColor: 'var(--bc-border)', color: 'var(--bc-text-secondary)' }}
              aria-label="Copy output"
              title="Copy output"
            >
              {copiedOutput ? (
                <Check className="w-3.5 h-3.5 text-[#34D399]" strokeWidth={1.6} />
              ) : (
                <Copy className="w-3.5 h-3.5" strokeWidth={1.5} />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => onToggleStdin()}
            className="relative flex items-center gap-1 px-2 py-1.5 rounded-lg border text-xs font-medium transition-colors"
            style={{
              borderColor: showStdin || hasStdin ? 'var(--bc-primary)' : 'var(--bc-border)',
              backgroundColor: showStdin ? 'rgba(79, 70, 229, 0.14)' : 'transparent',
              color: showStdin || hasStdin ? 'var(--bc-text)' : 'var(--bc-text-secondary)',
            }}
            title="Toggle STDIN input"
          >
            <Keyboard className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span className="hidden xs:inline sm:inline">STDIN</span>
            {hasStdin && !showStdin && (
              <span className="w-1.5 h-1.5 rounded-full bg-[#4F46E5]" />
            )}
          </button>

          {isMobilePortrait && onSheetModeChange && (
            <button
              type="button"
              onClick={() => onSheetModeChange(sheetMode === 'full' ? 'half' : 'full')}
              aria-label={sheetMode === 'full' ? 'Restore output height' : 'Expand output'}
              className="p-1.5 rounded-lg border"
              style={{ borderColor: 'var(--bc-border)', color: 'var(--bc-text-secondary)' }}
            >
              {sheetMode === 'full' ? (
                <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.5} />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" strokeWidth={1.5} />
              )}
            </button>
          )}

          {isMobilePortrait && onCloseMobileSheet && (
            <button
              type="button"
              onClick={onCloseMobileSheet}
              aria-label="Collapse output sheet"
              className="p-1.5 rounded-lg border"
              style={{ borderColor: 'var(--bc-border)', color: 'var(--bc-text-secondary)' }}
            >
              <X className="w-3.5 h-3.5" strokeWidth={1.5} />
            </button>
          )}
        </div>
      </div>

      {/* Dedicated STDIN input box above output */}
      {showStdin && (
        <div
          className="p-2.5 border-b shrink-0 space-y-2"
          style={{
            borderColor: 'var(--bc-border)',
            backgroundColor: 'var(--bc-bg)',
          }}
        >
          <div className="flex items-center justify-between text-xs">
            <span className="font-medium" style={{ color: 'var(--bc-text-secondary)' }}>
              Standard Input (STDIN)
            </span>
            <div className="flex items-center gap-2">
              {hasStdin && (
                <button
                  type="button"
                  onClick={() => onStdinChange('')}
                  className="text-[11px] hover:opacity-80"
                  style={{ color: 'var(--bc-text-secondary)' }}
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={onRunWithInput}
                disabled={isRunning}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold text-white disabled:opacity-50 active:scale-95 transition-transform"
                style={{ backgroundColor: 'var(--bc-primary)' }}
              >
                <Play className="w-3 h-3 fill-current" strokeWidth={1.5} />
                Run with Input
              </button>
            </div>
          </div>
          <textarea
            ref={stdinRef}
            value={stdin}
            onChange={(e) => onStdinChange(e.target.value)}
            rows={3}
            placeholder="Enter multi-line input here (e.g. 14 28)..."
            className="w-full rounded-lg p-2.5 font-mono-code text-xs outline-none resize-y border"
            style={{
              backgroundColor: 'var(--bc-surface)',
              borderColor: 'var(--bc-border-strong)',
              color: 'var(--bc-text)',
            }}
          />
        </div>
      )}

      {/* Output stream */}
      <div
        onTouchStart={handleOutputTouchStart}
        onTouchEnd={handleOutputTouchEnd}
        className="flex-1 overflow-y-auto p-3.5 font-mono-code text-[13px] leading-relaxed select-text"
      >
        {!isRunning && !activeItem ? (
          <div
            className="h-full flex flex-col items-center justify-center text-center gap-2 py-6"
            style={{ color: 'var(--bc-text-secondary)' }}
          >
            <p className="text-xs font-sans">
              Press <span className="font-semibold" style={{ color: 'var(--bc-text)' }}>Run</span>{' '}
              or{' '}
              <kbd
                className="px-1.5 py-0.5 rounded border text-[11px]"
                style={{ borderColor: 'var(--bc-border)' }}
              >
                Ctrl/⌘ + Enter
              </kbd>
            </p>
            <p className="text-[11px] font-sans">
              Long-press Run on mobile for STDIN · Last 10 runs saved in memory
            </p>
            {prediction && (
              <div
                className="mt-2 max-w-xs w-full text-left rounded-xl border p-2.5 font-sans text-xs space-y-1"
                style={{
                  backgroundColor: 'rgba(79, 70, 229, 0.08)',
                  borderColor: 'rgba(79, 70, 229, 0.3)',
                  color: 'var(--bc-text)',
                }}
              >
                <div className="flex items-center justify-between text-[11px] text-[#A5B4FC]">
                  <span className="font-semibold flex items-center gap-1">
                    <Sparkles className="w-3 h-3" />
                    Smart Debug Prediction
                  </span>
                  <span>{prediction.confidence}%</span>
                </div>
                <pre className="m-0 font-mono-code text-[11px] whitespace-pre-wrap">
                  Expected: {prediction.predictedStdout}
                </pre>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            {prediction && activeItem && activeItem.exitCode === 0 && (
              <div
                className="rounded-lg border px-2.5 py-2 font-sans text-xs flex items-center justify-between gap-2"
                style={{
                  borderColor:
                    displayStdout.trim() === prediction.predictedStdout.trim()
                      ? 'rgba(52,211,153,0.35)'
                      : 'rgba(251,191,36,0.45)',
                  backgroundColor:
                    displayStdout.trim() === prediction.predictedStdout.trim()
                      ? 'rgba(52,211,153,0.08)'
                      : 'rgba(251,191,36,0.08)',
                }}
              >
                <span>
                  {displayStdout.trim() === prediction.predictedStdout.trim()
                    ? '✓ Output matches Smart Debug prediction'
                    : `Mismatch! Expected "${prediction.predictedStdout.trim()}", got "${displayStdout.trim()}"`}
                </span>
              </div>
            )}

            {displayStdout && (
              <pre
                className="whitespace-pre-wrap break-words m-0"
                style={{ color: 'var(--bc-text)' }}
              >
                {displayStdout}
              </pre>
            )}

            {displayStderr && (
              <div className="space-y-2">
                <pre
                  className="whitespace-pre-wrap break-words m-0 p-2.5 rounded-lg border text-xs"
                  style={{
                    color: 'var(--bc-error)',
                    backgroundColor: 'rgba(248, 113, 113, 0.08)',
                    borderColor: 'rgba(248, 113, 113, 0.25)',
                  }}
                >
                  {errorSegments.map((seg, i) =>
                    seg.line ? (
                      <button
                        key={i}
                        type="button"
                        onClick={() => onJumpToLine(seg.line!)}
                        className="underline decoration-dotted font-semibold hover:opacity-80 cursor-pointer inline"
                        title={`Jump to line ${seg.line}`}
                      >
                        {seg.text}
                      </button>
                    ) : (
                      <React.Fragment key={i}>{seg.text}</React.Fragment>
                    )
                  )}
                </pre>

                {!isRunning && (
                  <div className="flex items-center gap-2 font-sans">
                    <button
                      type="button"
                      onClick={() => setShowExplanation((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white active:scale-95 transition-transform"
                      style={{ backgroundColor: 'var(--bc-primary)' }}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{showExplanation ? 'Hide Explanation' : 'Explain This Error'}</span>
                    </button>
                    <span className="text-[10px]" style={{ color: 'var(--bc-text-secondary)' }}>
                      Local · {backendLabel}
                    </span>
                  </div>
                )}

                {errorExplanation && (
                  <div
                    className="rounded-xl border p-3 font-sans text-xs space-y-1.5"
                    style={{
                      backgroundColor: 'rgba(79, 70, 229, 0.10)',
                      borderColor: 'rgba(79, 70, 229, 0.35)',
                    }}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#A5B4FC]">
                        Smart Debug ({errorExplanation.category} · {errorExplanation.inferenceMs}ms)
                      </span>
                      <span className="font-mono-code text-[10px] opacity-70">
                        {errorExplanation.patternId}
                      </span>
                    </div>
                    <p className="m-0 leading-relaxed">{errorExplanation.plainEnglish}</p>
                    <p className="m-0 text-[#34D399]">{errorExplanation.hint}</p>
                    <div className="flex items-center gap-2 pt-1">
                      {errorExplanation.line && (
                        <button
                          type="button"
                          onClick={() => onJumpToLine(errorExplanation.line!)}
                          className="px-2.5 py-1 rounded-md border text-[11px]"
                          style={{ borderColor: 'var(--bc-border-strong)' }}
                        >
                          Jump to Line {errorExplanation.line}
                        </button>
                      )}
                      {errorExplanation.suggestedBreakpointLine && onSetBreakpoint && (
                        <button
                          type="button"
                          onClick={() => {
                            onSetBreakpoint(errorExplanation.suggestedBreakpointLine!);
                          }}
                          className="px-2.5 py-1 rounded-md text-[11px] font-medium bg-[#EF4444]/15 text-[#F87171] flex items-center gap-1"
                        >
                          <Bug className="w-3 h-3" />
                          Set Breakpoint (L{errorExplanation.suggestedBreakpointLine})
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {!isRunning && activeItem && !displayStdout && !displayStderr && (
              <div className="text-xs italic" style={{ color: 'var(--bc-text-secondary)' }}>
                Program exited with code {activeItem.exitCode} (no output).
              </div>
            )}
          </div>
        )}
      </div>

      {/* History swipe dots on mobile when >1 run */}
      {!isRunning && history.length > 1 && (
        <div
          className="px-3 py-1.5 border-t flex items-center justify-center gap-1.5 shrink-0"
          style={{ borderColor: 'var(--bc-border)' }}
        >
          {history.map((h, idx) => (
            <button
              key={h.id}
              type="button"
              onClick={() => setHistoryIndex(idx)}
              aria-label={`Run ${idx + 1}`}
              className="h-1.5 rounded-full transition-all"
              style={{
                width: idx === historyIndex ? '14px' : '6px',
                backgroundColor:
                  idx === historyIndex
                    ? h.exitCode === 0
                      ? 'var(--bc-success)'
                      : 'var(--bc-error)'
                    : 'var(--bc-border-strong)',
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}
