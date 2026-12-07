import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownToLine,
  ArrowUpFromLine,
  Bug,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Download,
  Eye,
  FastForward,
  GitCompare,
  Pause,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SkipBack,
  SkipForward,
  Square,
  Target,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import {
  evalDebugExpression,
  useDebugStore,
  type DebugPanelTab,
  type DebugValue,
} from '../store/useDebugStore';
import { useSmartDebugStore } from '../store/useSmartDebugStore';
import { analyzeCrash, suggestBreakpoints } from '../utils/smartDebug';
import { DebugVisualizer } from './DebugVisualizer';

const CONSOLE_COMMANDS = [
  'break ',
  'backtrace',
  'continue',
  'help',
  'info locals',
  'next',
  'print ',
  'reverse-next',
  'step',
  'watch ',
  'clear',
];

interface DebugDockProps {
  tabId: string;
  code: string;
  language: string;
  isMobilePortrait?: boolean;
  onJumpToLine?: (line: number) => void;
  onCloseMobileSheet?: () => void;
}

export function DebugDock({
  tabId,
  code,
  language,
  isMobilePortrait = false,
  onJumpToLine,
  onCloseMobileSheet,
}: DebugDockProps) {
  const {
    isAttaching,
    trace,
    previousTrace,
    stepIndex,
    selectedFrameIndex,
    isPlaying,
    speed,
    activeDebugTab,
    consoleLines,
    commandHistory,
    breakpointsByTab,
    watchpoints,
    watchExpressions,
    functionBreakpoints,
    setActiveDebugTab,
    setSpeed,
    setIsPlaying,
    setSelectedFrameIndex,
    stepForward,
    stepBackward,
    stepOver,
    stepOut,
    continueExec,
    jumpToStep,
    stopDebug,
    toggleBreakpoint,
    toggleWatchpoint,
    addWatchExpression,
    removeWatchExpression,
    addFunctionBreakpoint,
    removeFunctionBreakpoint,
    runConsoleCommand,
    clearConsole,
  } = useDebugStore();

  const { warnings } = useSmartDebugStore();
  const [varFilter, setVarFilter] = useState('');
  const [expandedVars, setExpandedVars] = useState<Record<string, boolean>>({});
  const [timeTravelVar, setTimeTravelVar] = useState<string | null>(null);
  const [dismissedSuggestions, setDismissedSuggestions] = useState(false);
  const [copiedVar, setCopiedVar] = useState<string | null>(null);
  const [watchInput, setWatchInput] = useState('');
  const [fnBpInput, setFnBpInput] = useState('');
  const [cmdInput, setCmdInput] = useState('');
  const [cmdHistIdx, setCmdHistIdx] = useState(-1);
  const swipeStepRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setDismissedSuggestions(false);
    setTimeTravelVar(null);
  }, [trace]);

  // Auto-play timer based on speed (0.25x - 4x)
  useEffect(() => {
    if (!isPlaying || !trace || trace.steps.length === 0) return;
    const intervalMs = Math.round(550 / speed);
    const id = window.setInterval(() => {
      stepForward();
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [isPlaying, speed, trace, stepForward]);

  const steps = trace?.steps || [];
  const currStep = steps[stepIndex];
  const prevStep = stepIndex > 0 ? steps[stepIndex - 1] : undefined;

  const activeFrame = currStep?.callStack[selectedFrameIndex] || currStep?.callStack[0];
  const frameVars = activeFrame?.locals || currStep?.variables || {};
  const prevFrameVars = prevStep?.variables || {};

  // Recursion depth count per function name
  const recursionCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    if (!currStep) return counts;
    for (const f of currStep.callStack) {
      counts[f.name] = (counts[f.name] || 0) + 1;
    }
    return counts;
  }, [currStep]);

  const filteredVars = useMemo(() => {
    const q = varFilter.trim().toLowerCase();
    return Object.entries(frameVars).filter(([k]) => {
      if (k.startsWith('__')) return false;
      return !q || k.toLowerCase().includes(q);
    });
  }, [frameVars, varFilter]);

  const matchingAutocomplete = useMemo(() => {
    const q = cmdInput.trim().toLowerCase();
    if (!q) return [];
    return CONSOLE_COMMANDS.filter((c) => c.startsWith(q) && c !== q).slice(0, 4);
  }, [cmdInput]);

  // "Try Breaking Here" smart suggestions
  const bpSuggestions = useMemo(
    () => (dismissedSuggestions ? [] : suggestBreakpoints(code, language, warnings)),
    [code, language, warnings, dismissedSuggestions]
  );

  // "Why Did This Crash?" analysis
  const crashAnalysis = useMemo(
    () => (trace?.crash ? analyzeCrash(trace.crash, code, language) : null),
    [trace?.crash, code, language]
  );

  // Loop Inspector detection
  const loopInspector = useMemo(() => {
    if (!currStep || steps.length === 0) return null;
    const codeLines = code.split('\n');
    const curLineText = (codeLines[currStep.line - 1] || '').trim();
    if (!/^(?:for|while)\b/.test(curLineText)) return null;
    const hitSteps = steps
      .map((s, idx) => ({ s, idx }))
      .filter(({ s }) => s.line === currStep.line);
    if (hitSteps.length <= 1) return null;
    const currentPos = hitSteps.findIndex((h) => h.idx >= stepIndex);
    const iterNum = currentPos === -1 ? hitSteps.length : currentPos + 1;
    const afterLoopStep = steps.findIndex((s, idx) => idx > hitSteps[hitSteps.length - 1].idx && s.line > currStep.line);
    return {
      header: curLineText,
      iteration: iterNum,
      total: hitSteps.length,
      previous: hitSteps
        .slice(Math.max(0, (currentPos === -1 ? hitSteps.length : currentPos) - 3), currentPos === -1 ? hitSteps.length : currentPos)
        .map((h, i) => ({
          iter: Math.max(1, iterNum - 3) + i,
          vars: Object.entries(h.s.variables)
            .filter(([k]) => !k.startsWith('__'))
            .slice(0, 3)
            .map(([k, v]) => `${k}=${v.display}`)
            .join(', '),
        })),
      skipToIdx: afterLoopStep !== -1 ? afterLoopStep : Math.min(steps.length - 1, hitSteps[hitSteps.length - 1].idx + 1),
    };
  }, [currStep, steps, stepIndex, code]);

  // Variable Time Travel timeline for selected var
  const timeTravelTimeline = useMemo(() => {
    if (!timeTravelVar || steps.length === 0) return [];
    return steps.map((s, idx) => ({
      stepIdx: idx,
      line: s.line,
      val: s.variables[timeTravelVar]?.display ?? '—',
    }));
  }, [timeTravelVar, steps]);

  // Diff My Run (Run #1 vs Run #2)
  const runDiffRows = useMemo(() => {
    if (!previousTrace || !trace || previousTrace.steps.length === 0 || trace.steps.length === 0) {
      return [];
    }
    const prevLast = previousTrace.steps[previousTrace.steps.length - 1];
    const currLast = trace.steps[trace.steps.length - 1];
    const keys = Array.from(
      new Set([
        ...Object.keys(prevLast.variables).filter((k) => !k.startsWith('__')),
        ...Object.keys(currLast.variables).filter((k) => !k.startsWith('__')),
      ])
    );
    return keys.map((k) => {
      const a = prevLast.variables[k]?.display ?? '—';
      const b = currLast.variables[k]?.display ?? '—';
      return { name: k, run1: a, run2: b, changed: a !== b };
    });
  }, [previousTrace, trace]);

  const tabBps = breakpointsByTab[tabId] || [];

  const handleExportJson = () => {
    if (!trace) return;
    const payload = {
      exportedAt: new Date().toISOString(),
      language,
      code,
      currentStep: stepIndex,
      trace,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `boxcode-debug-step-${stepIndex + 1}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderVarValue = (name: string, v: DebugValue) => {
    const isExpandable = Boolean(
      (Array.isArray(v.value) && v.value.length > 0) ||
        (v.value && typeof v.value === 'object' && Object.keys(v.value as object).length > 0)
    );
    const isExpanded = Boolean(expandedVars[name]);
    const isChanged =
      prevFrameVars[name] !== undefined && prevFrameVars[name].display !== v.display;
    const isAdded = prevStep !== undefined && prevFrameVars[name] === undefined;
    const isWatched = watchpoints.includes(name);

    return (
      <div
        key={name}
        className="rounded-lg border px-2.5 py-2 transition-colors"
        style={{
          borderColor: isChanged || isAdded ? 'rgba(52, 211, 153, 0.45)' : 'var(--bc-border)',
          backgroundColor:
            isChanged || isAdded ? 'rgba(52, 211, 153, 0.10)' : 'var(--bc-bg)',
          opacity: prevStep && !isChanged && !isAdded ? 0.72 : 1,
        }}
      >
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1.5 min-w-0">
            {isExpandable ? (
              <button
                type="button"
                onClick={() =>
                  setExpandedVars((prev) => ({ ...prev, [name]: !prev[name] }))
                }
                className="p-0.5"
                aria-label={`Expand ${name}`}
              >
                {isExpanded ? (
                  <ChevronDown className="w-3.5 h-3.5" strokeWidth={1.5} />
                ) : (
                  <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                )}
              </button>
            ) : (
              <span className="w-4" />
            )}

            <button
              type="button"
              onClick={() => toggleWatchpoint(name)}
              title={isWatched ? 'Remove watchpoint' : 'Set watchpoint (pause on change)'}
              className="w-3 h-3 rounded-full border shrink-0 flex items-center justify-center"
              style={{
                borderColor: isWatched ? '#3B82F6' : 'var(--bc-border-strong)',
                backgroundColor: isWatched ? '#3B82F6' : 'transparent',
              }}
            />

            <span className="font-mono-code font-semibold truncate">{name}</span>
            <span className="text-[10px] font-mono-code" style={{ color: 'var(--bc-text-secondary)' }}>
              {v.type}
            </span>
          </div>

          <div className="flex items-center gap-1.5 min-w-0">
            <span
              className="font-mono-code truncate max-w-[160px]"
              style={{ color: isChanged || isAdded ? 'var(--bc-success)' : 'var(--bc-text)' }}
            >
              {v.display}
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(v.display);
                setCopiedVar(name);
                setTimeout(() => setCopiedVar(null), 1200);
              }}
              className="p-1 opacity-60 hover:opacity-100"
              title="Copy value"
            >
              {copiedVar === name ? (
                <Check className="w-3 h-3 text-[#34D399]" />
              ) : (
                <Copy className="w-3 h-3" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setTimeTravelVar(timeTravelVar === name ? null : name)}
              className="p-1 opacity-60 hover:opacity-100"
              style={{ color: timeTravelVar === name ? '#818CF8' : undefined }}
              title="Time Travel this variable"
            >
              <Clock className="w-3 h-3" />
            </button>
            <button
              type="button"
              onClick={() => addWatchExpression(name)}
              className="p-1 opacity-60 hover:opacity-100"
              title="Add to Watch Expressions"
            >
              <Eye className="w-3 h-3" />
            </button>
          </div>
        </div>

        {/* Inline Expanded Array / Object / Struct */}
        {isExpandable && isExpanded && (
          <div
            className="mt-2 pl-5 pt-1.5 border-t space-y-1 font-mono-code text-[11px]"
            style={{ borderColor: 'var(--bc-border)' }}
          >
            {Array.isArray(v.value)
              ? v.value.map((elem, idx) => (
                  <div key={idx} className="flex items-center justify-between">
                    <span style={{ color: 'var(--bc-text-secondary)' }}>
                      {name}[{idx}]
                    </span>
                    <span>{JSON.stringify(elem)}</span>
                  </div>
                ))
              : Object.entries(v.value as Record<string, unknown>).map(([ck, cv]) => (
                  <div key={ck} className="flex items-center justify-between gap-2">
                    <span style={{ color: 'var(--bc-text-secondary)' }}>
                      {name}.{ck}
                    </span>
                    <span className="truncate max-w-[180px]">{JSON.stringify(cv)}</span>
                  </div>
                ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="h-full w-full flex flex-col overflow-hidden"
      style={{
        backgroundColor: 'var(--bc-surface)',
        borderTopLeftRadius: isMobilePortrait ? '24px' : '0px',
        borderTopRightRadius: isMobilePortrait ? '24px' : '0px',
      }}
    >
      {/* Top Debug Controls Toolbar */}
      <div
        className="px-2.5 py-2 border-b flex flex-wrap items-center justify-between gap-2 shrink-0"
        style={{ borderColor: 'var(--bc-border)' }}
      >
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => jumpToStep(0)}
            disabled={stepIndex <= 0 || isAttaching}
            className="p-1.5 rounded-lg border disabled:opacity-35"
            style={{ borderColor: 'var(--bc-border)' }}
            title="Jump to start"
          >
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={stepBackward}
            disabled={stepIndex <= 0 || isAttaching}
            className="p-1.5 rounded-lg border disabled:opacity-35"
            style={{ borderColor: 'var(--bc-border)' }}
            title="Step Backward (Reverse)"
          >
            <SkipBack className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => setIsPlaying(!isPlaying)}
            disabled={steps.length === 0 || isAttaching}
            className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white flex items-center gap-1 disabled:opacity-40 active:scale-95 transition-transform"
            style={{ backgroundColor: 'var(--bc-primary)' }}
            title={isPlaying ? 'Pause' : 'Play steps'}
          >
            {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 fill-current" />}
          </button>
          <button
            type="button"
            onClick={stepOver}
            disabled={stepIndex >= steps.length - 1 || isAttaching}
            className="p-1.5 rounded-lg border disabled:opacity-35"
            style={{ borderColor: 'var(--bc-border)' }}
            title="Step Over (F10)"
          >
            <SkipForward className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={stepForward}
            disabled={stepIndex >= steps.length - 1 || isAttaching}
            className="p-1.5 rounded-lg border disabled:opacity-35 hidden sm:inline-flex"
            style={{ borderColor: 'var(--bc-border)' }}
            title="Step Into (F11)"
          >
            <ArrowDownToLine className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={stepOut}
            disabled={stepIndex >= steps.length - 1 || isAttaching}
            className="p-1.5 rounded-lg border disabled:opacity-35 hidden sm:inline-flex"
            style={{ borderColor: 'var(--bc-border)' }}
            title="Step Out (Shift+F11)"
          >
            <ArrowUpFromLine className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
          <button
            type="button"
            onClick={() => continueExec(tabId)}
            disabled={stepIndex >= steps.length - 1 || isAttaching}
            className="p-1.5 rounded-lg border disabled:opacity-35"
            style={{ borderColor: 'var(--bc-border)' }}
            title="Continue to Breakpoint / Watchpoint (F5)"
          >
            <FastForward className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          {/* Speed selector */}
          <select
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value) as 0.25 | 0.5 | 1 | 2 | 4)}
            className="px-1.5 py-1 rounded-md text-[11px] font-mono-code border outline-none"
            style={{
              backgroundColor: 'var(--bc-bg)',
              borderColor: 'var(--bc-border)',
              color: 'var(--bc-text)',
            }}
            aria-label="Playback speed"
          >
            <option value={0.25}>0.25×</option>
            <option value={0.5}>0.5×</option>
            <option value={1}>1×</option>
            <option value={2}>2×</option>
            <option value={4}>4×</option>
          </select>

          <button
            type="button"
            onClick={handleExportJson}
            disabled={!trace}
            className="p-1.5 rounded-lg border disabled:opacity-35"
            style={{ borderColor: 'var(--bc-border)', color: 'var(--bc-text-secondary)' }}
            title="Export Debug Session JSON"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>

          <button
            type="button"
            onClick={stopDebug}
            className="p-1.5 rounded-lg border text-[#F87171]"
            style={{ borderColor: 'rgba(248,113,113,0.35)' }}
            title="Stop Debugging"
          >
            <Square className="w-3.5 h-3.5 fill-current" strokeWidth={1.5} />
          </button>

          {isMobilePortrait && onCloseMobileSheet && (
            <button
              type="button"
              onClick={onCloseMobileSheet}
              className="p-1.5 rounded-lg border"
              style={{ borderColor: 'var(--bc-border)' }}
              aria-label="Minimize debug panel"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Time-travel scrubber + Step/Line badge */}
      {steps.length > 0 && (
        <div
          className="px-3 py-1.5 border-b flex items-center gap-2.5 shrink-0"
          style={{ backgroundColor: 'var(--bc-bg)', borderColor: 'var(--bc-border)' }}
        >
          <span className="text-[11px] font-mono-code shrink-0" style={{ color: 'var(--bc-text-secondary)' }}>
            L{currStep?.line ?? 1}
          </span>
          <input
            type="range"
            min={0}
            max={Math.max(0, steps.length - 1)}
            value={stepIndex}
            onChange={(e) => jumpToStep(Number(e.target.value))}
            className="flex-1 accent-[#4F46E5] h-1.5 cursor-pointer"
            aria-label="Debug step scrubber"
          />
          <span className="text-[11px] font-mono-code tabular-nums shrink-0" style={{ color: 'var(--bc-text-secondary)' }}>
            {stepIndex + 1}/{steps.length}
          </span>
        </div>
      )}

      {/* Contextual Plain-English Explanation / Crash / Leak Hint */}
      <div
        onTouchStart={(e) => {
          swipeStepRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
        }}
        onTouchEnd={(e) => {
          if (!swipeStepRef.current) return;
          const dx = e.changedTouches[0].clientX - swipeStepRef.current.x;
          swipeStepRef.current = null;
          if (dx < -45) stepForward();
          else if (dx > 45) stepBackward();
        }}
        className="px-3 py-2 border-b text-xs shrink-0 space-y-1"
        style={{
          backgroundColor: 'rgba(79, 70, 229, 0.08)',
          borderColor: 'var(--bc-border)',
        }}
      >
        {isAttaching ? (
          <div className="flex items-center gap-2 text-[#818CF8]">
            <Bug className="w-3.5 h-3.5 animate-pulse" />
            <span>Compiling with debug symbols &amp; capturing execution trace...</span>
          </div>
        ) : trace?.compileError ? (
          <div className="text-[#F87171] font-mono-code whitespace-pre-wrap max-h-24 overflow-y-auto">
            {trace.compileError}
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-2">
              <p className="m-0 leading-snug font-medium">
                {currStep?.explanation || 'Ready to step.'}
              </p>
            </div>
            {crashAnalysis && stepIndex === steps.length - 1 && (
              <div
                className="mt-1.5 rounded-xl border p-2.5 space-y-1.5"
                style={{
                  backgroundColor: 'rgba(248, 113, 113, 0.10)',
                  borderColor: 'rgba(248, 113, 113, 0.35)',
                }}
              >
                <div className="flex items-center justify-between gap-2 text-[#F87171] font-semibold">
                  <span className="flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    WHY DID THIS CRASH? (Line {crashAnalysis.whereLine})
                  </span>
                </div>
                <p className="m-0 leading-snug">{crashAnalysis.whatHappened}</p>
                <p className="m-0 text-[11px] font-mono-code opacity-85">{crashAnalysis.whereCode}</p>
                <p className="m-0 text-[11px] text-[#34D399]">{crashAnalysis.suggestedFix}</p>
                <div className="flex items-center gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveDebugTab('visualizer');
                    }}
                    className="px-2 py-1 rounded border text-[11px]"
                    style={{ borderColor: 'var(--bc-border-strong)' }}
                  >
                    Show Memory / Visualizer
                  </button>
                  <button
                    type="button"
                    onClick={() => onJumpToLine?.(crashAnalysis.whereLine)}
                    className="px-2 py-1 rounded border text-[11px]"
                    style={{ borderColor: 'var(--bc-border-strong)' }}
                  >
                    Jump to Line {crashAnalysis.whereLine}
                  </button>
                </div>
              </div>
            )}

            {bpSuggestions.length > 0 && stepIndex === 0 && (
              <div
                className="mt-1.5 rounded-xl border p-2 space-y-1.5"
                style={{
                  backgroundColor: 'rgba(251, 191, 36, 0.08)',
                  borderColor: 'rgba(251, 191, 36, 0.3)',
                }}
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-[#FBBF24] flex items-center gap-1">
                    <Target className="w-3.5 h-3.5" />
                    Try breaking here
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        for (const s of bpSuggestions) {
                          if (!tabBps.some((b) => b.line === s.line)) {
                            toggleBreakpoint(tabId, s.line);
                          }
                        }
                        setDismissedSuggestions(true);
                      }}
                      className="text-[#34D399] font-semibold"
                    >
                      Set all
                    </button>
                    <button
                      type="button"
                      onClick={() => setDismissedSuggestions(true)}
                      className="opacity-70"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {bpSuggestions.map((s) => {
                    const isSet = tabBps.some((b) => b.line === s.line);
                    return (
                      <button
                        key={s.line}
                        type="button"
                        onClick={() => toggleBreakpoint(tabId, s.line)}
                        className="px-2 py-1 rounded-md border text-[11px] flex items-center gap-1"
                        style={{
                          borderColor: isSet ? '#EF4444' : 'var(--bc-border-strong)',
                          backgroundColor: isSet ? 'rgba(239,68,68,0.14)' : 'var(--bc-bg)',
                        }}
                        title={s.detail}
                      >
                        <span>L{s.line}: {s.reason}</span>
                        <span className="font-semibold text-[#818CF8]">
                          {isSet ? '✓' : 'Set'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {trace?.leakHints?.map((hint, idx) => (
              <div key={idx} className="text-[#FBBF24] text-[11px]">
                {hint}
              </div>
            ))}
          </>
        )}
      </div>

      {/* Debug Sub-Tabs */}
      <div
        className="px-2 py-1 border-b flex items-center gap-1 overflow-x-auto no-scrollbar shrink-0"
        style={{ backgroundColor: 'var(--bc-surface)', borderColor: 'var(--bc-border)' }}
      >
        {(
          [
            { id: 'visualizer', label: 'Visualizer' },
            { id: 'variables', label: `Vars (${filteredVars.length})` },
            { id: 'stack', label: `Stack (${currStep?.callStack.length || 0})` },
            { id: 'watch', label: `Watch (${watchExpressions.length})` },
            { id: 'diff', label: 'Diff Run' },
            { id: 'console', label: 'Console' },
          ] as Array<{ id: DebugPanelTab; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveDebugTab(t.id)}
            className="px-2.5 py-1.5 rounded-lg text-xs font-medium shrink-0 transition-colors"
            style={{
              backgroundColor: activeDebugTab === t.id ? 'var(--bc-primary)' : 'transparent',
              color: activeDebugTab === t.id ? '#fff' : 'var(--bc-text-secondary)',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Active Sub-Tab Body */}
      <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
        {activeDebugTab === 'visualizer' && (
          <DebugVisualizer
            steps={steps}
            stepIndex={stepIndex}
            code={code}
            onStepForward={stepForward}
            onStepBackward={stepBackward}
          />
        )}

        {activeDebugTab === 'variables' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-2.5">
            {/* Loop Inspector */}
            {loopInspector && (
              <div
                className="rounded-xl border p-2.5 space-y-1.5 text-xs"
                style={{
                  backgroundColor: 'rgba(79, 70, 229, 0.08)',
                  borderColor: 'rgba(79, 70, 229, 0.3)',
                }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#A5B4FC] flex items-center gap-1.5">
                    <RefreshCw className="w-3.5 h-3.5" />
                    Loop Inspector · Iter {loopInspector.iteration}/{loopInspector.total}
                  </span>
                  <button
                    type="button"
                    onClick={() => jumpToStep(loopInspector.skipToIdx)}
                    className="px-2 py-0.5 rounded bg-[#4F46E5] text-white text-[11px] font-medium"
                  >
                    Skip to end
                  </button>
                </div>
                <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-[#34D399] transition-all"
                    style={{
                      width: `${Math.round((loopInspector.iteration / loopInspector.total) * 100)}%`,
                    }}
                  />
                </div>
                {loopInspector.previous.length > 0 && (
                  <div className="text-[11px] font-mono-code space-y-0.5" style={{ color: 'var(--bc-text-secondary)' }}>
                    {loopInspector.previous.map((p) => (
                      <div key={p.iter} className="truncate">
                        iter {p.iter}: {p.vars}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Variable Time Travel Scrubber */}
            {timeTravelVar && timeTravelTimeline.length > 0 && (
              <div
                className="rounded-xl border p-2.5 space-y-1.5 text-xs"
                style={{ backgroundColor: 'var(--bc-bg)', borderColor: 'var(--bc-primary)' }}
              >
                <div className="flex items-center justify-between">
                  <span className="font-semibold flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-[#818CF8]" />
                    Time Travel: <span className="font-mono-code">{timeTravelVar}</span>
                  </span>
                  <button type="button" onClick={() => setTimeTravelVar(null)} className="p-0.5">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <input
                  type="range"
                  min={0}
                  max={timeTravelTimeline.length - 1}
                  value={stepIndex}
                  onChange={(e) => jumpToStep(Number(e.target.value))}
                  className="w-full accent-[#4F46E5] h-1.5"
                />
                <div className="flex items-center justify-between font-mono-code text-[11px]">
                  <span>Step {stepIndex + 1} (L{currStep?.line})</span>
                  <span className="text-[#34D399]">
                    {timeTravelTimeline[stepIndex]?.val}
                  </span>
                </div>
              </div>
            )}

            <div className="relative">
              <Search
                className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2"
                style={{ color: 'var(--bc-text-secondary)' }}
              />
              <input
                value={varFilter}
                onChange={(e) => setVarFilter(e.target.value)}
                placeholder="Filter variables..."
                className="w-full pl-8 pr-3 py-1.5 rounded-lg text-xs border outline-none"
                style={{
                  backgroundColor: 'var(--bc-bg)',
                  borderColor: 'var(--bc-border)',
                  color: 'var(--bc-text)',
                }}
              />
            </div>

            {filteredVars.length === 0 ? (
              <p className="text-xs py-4 text-center" style={{ color: 'var(--bc-text-secondary)' }}>
                No variables in scope at this step.
              </p>
            ) : (
              <div className="space-y-1.5">
                {filteredVars.map(([name, val]) => renderVarValue(name, val))}
              </div>
            )}

            {currStep?.stdout && (
              <div className="pt-2">
                <div className="text-[11px] font-semibold uppercase mb-1" style={{ color: 'var(--bc-text-secondary)' }}>
                  Stdout at Step {stepIndex + 1}
                </div>
                <pre
                  className="p-2.5 rounded-lg border text-xs font-mono-code whitespace-pre-wrap m-0"
                  style={{ backgroundColor: 'var(--bc-bg)', borderColor: 'var(--bc-border)' }}
                >
                  {currStep.stdout}
                </pre>
              </div>
            )}
          </div>
        )}

        {activeDebugTab === 'stack' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {!currStep || currStep.callStack.length === 0 ? (
              <p className="text-xs text-center py-4" style={{ color: 'var(--bc-text-secondary)' }}>
                No active call stack frames.
              </p>
            ) : (
              <div className="flex sm:flex-col gap-2 overflow-x-auto sm:overflow-x-visible pb-1">
                {currStep.callStack.map((frame, idx) => {
                  const selected = idx === selectedFrameIndex;
                  const recCount = recursionCounts[frame.name] || 1;
                  return (
                    <button
                      key={frame.id + idx}
                      type="button"
                      onClick={() => {
                        setSelectedFrameIndex(idx);
                        onJumpToLine?.(frame.line);
                      }}
                      className="text-left min-w-[200px] sm:min-w-0 w-full rounded-lg border p-2.5 space-y-1 shrink-0 transition-colors"
                      style={{
                        borderColor: selected ? 'var(--bc-primary)' : 'var(--bc-border)',
                        backgroundColor: selected ? 'rgba(79,70,229,0.14)' : 'var(--bc-bg)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-mono-code font-semibold">{frame.name}()</span>
                        <div className="flex items-center gap-1.5">
                          {recCount > 1 && (
                            <span className="px-1.5 py-0.5 rounded bg-[#4F46E5]/20 text-[#818CF8] text-[10px] font-mono-code">
                              ×{recCount}
                            </span>
                          )}
                          <span className="font-mono-code text-[11px]" style={{ color: 'var(--bc-text-secondary)' }}>
                            line {frame.line}
                          </span>
                        </div>
                      </div>
                      <div className="text-[11px] font-mono-code truncate" style={{ color: 'var(--bc-text-secondary)' }}>
                        {Object.entries(frame.locals)
                          .filter(([k]) => !k.startsWith('__'))
                          .slice(0, 4)
                          .map(([k, v]) => `${k}=${v.display}`)
                          .join(', ') || '(no locals)'}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {activeDebugTab === 'watch' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-4">
            {/* Watch Expressions */}
            <div className="space-y-2">
              <div className="text-xs font-semibold">Watch Expressions</div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addWatchExpression(watchInput);
                  setWatchInput('');
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  value={watchInput}
                  onChange={(e) => setWatchInput(e.target.value)}
                  placeholder="e.g. total > 10 or len(arr)"
                  className="flex-1 px-2.5 py-1.5 rounded-lg text-xs font-mono-code border outline-none"
                  style={{
                    backgroundColor: 'var(--bc-bg)',
                    borderColor: 'var(--bc-border)',
                    color: 'var(--bc-text)',
                  }}
                />
                <button
                  type="submit"
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-white flex items-center gap-1"
                  style={{ backgroundColor: 'var(--bc-primary)' }}
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add
                </button>
              </form>

              <div className="space-y-1.5">
                {watchExpressions.map((expr) => {
                  const ev = currStep ? evalDebugExpression(expr, frameVars) : null;
                  return (
                    <div
                      key={expr}
                      className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-xs font-mono-code"
                      style={{ backgroundColor: 'var(--bc-bg)', borderColor: 'var(--bc-border)' }}
                    >
                      <span className="truncate">{expr}</span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span style={{ color: ev?.ok ? 'var(--bc-success)' : 'var(--bc-error)' }}>
                          {ev ? ev.display : '—'}
                        </span>
                        <button
                          type="button"
                          onClick={() => removeWatchExpression(expr)}
                          className="opacity-60 hover:opacity-100"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Function / Regex Breakpoints */}
            <div className="space-y-2 pt-2 border-t" style={{ borderColor: 'var(--bc-border)' }}>
              <div className="text-xs font-semibold">Function &amp; Regex Breakpoints</div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  addFunctionBreakpoint(fnBpInput);
                  setFnBpInput('');
                }}
                className="flex items-center gap-1.5"
              >
                <input
                  value={fnBpInput}
                  onChange={(e) => setFnBpInput(e.target.value)}
                  placeholder="e.g. fib or ^sum.*"
                  className="flex-1 px-2.5 py-1.5 rounded-lg text-xs font-mono-code border outline-none"
                  style={{
                    backgroundColor: 'var(--bc-bg)',
                    borderColor: 'var(--bc-border)',
                    color: 'var(--bc-text)',
                  }}
                />
                <button
                  type="submit"
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium border"
                  style={{ borderColor: 'var(--bc-border-strong)' }}
                >
                  Add
                </button>
              </form>
              <div className="flex flex-wrap gap-1.5">
                {functionBreakpoints.map((pat) => (
                  <span
                    key={pat}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-mono-code bg-[#EF4444]/15 text-[#F87171]"
                  >
                    {pat}
                    <button type="button" onClick={() => removeFunctionBreakpoint(pat)}>
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeDebugTab === 'diff' && (
          <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
            <div className="flex items-center gap-2 font-semibold">
              <GitCompare className="w-4 h-4 text-[#818CF8]" />
              <span>Diff My Run (Run #1 vs Run #2)</span>
            </div>
            {!previousTrace ? (
              <p className="text-xs py-4 text-center" style={{ color: 'var(--bc-text-secondary)' }}>
                Run a second Debug session after editing your code to compare variable values, stop line, and crash state against the previous run.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-2">
                  <div
                    className="p-2.5 rounded-lg border"
                    style={{ backgroundColor: 'var(--bc-bg)', borderColor: 'var(--bc-border)' }}
                  >
                    <div className="text-[11px]" style={{ color: 'var(--bc-text-secondary)' }}>
                      Run #1 (previous)
                    </div>
                    <div className="font-mono-code font-semibold mt-0.5">
                      {previousTrace.crash
                        ? `Crash L${previousTrace.crash.line}`
                        : `Exit OK (${previousTrace.steps.length} steps)`}
                    </div>
                  </div>
                  <div
                    className="p-2.5 rounded-lg border"
                    style={{ backgroundColor: 'var(--bc-bg)', borderColor: 'var(--bc-border)' }}
                  >
                    <div className="text-[11px]" style={{ color: 'var(--bc-text-secondary)' }}>
                      Run #2 (current)
                    </div>
                    <div
                      className="font-mono-code font-semibold mt-0.5"
                      style={{ color: trace?.crash ? 'var(--bc-error)' : 'var(--bc-success)' }}
                    >
                      {trace?.crash
                        ? `Crash L${trace.crash.line}`
                        : `Fixed / Exit OK (${trace?.steps.length || 0} steps)`}
                    </div>
                  </div>
                </div>

                <div className="rounded-lg border overflow-hidden" style={{ borderColor: 'var(--bc-border)' }}>
                  <div
                    className="grid grid-cols-3 px-2.5 py-1.5 text-[11px] font-semibold border-b"
                    style={{ backgroundColor: 'var(--bc-bg)', borderColor: 'var(--bc-border)' }}
                  >
                    <span>Variable</span>
                    <span>Run #1</span>
                    <span>Run #2</span>
                  </div>
                  {runDiffRows.map((row) => (
                    <div
                      key={row.name}
                      className="grid grid-cols-3 px-2.5 py-1.5 font-mono-code text-[11px] border-b last:border-b-0"
                      style={{
                        borderColor: 'var(--bc-border)',
                        backgroundColor: row.changed ? 'rgba(52,211,153,0.08)' : 'transparent',
                      }}
                    >
                      <span className="truncate font-semibold">{row.name}</span>
                      <span className="truncate opacity-75">{row.run1}</span>
                      <span className="truncate" style={{ color: row.changed ? '#34D399' : undefined }}>
                        {row.run2}
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}

        {activeDebugTab === 'console' && (
          <div className="flex-1 min-h-0 flex flex-col">
            <div
              className="px-3 py-1.5 border-b flex items-center justify-between text-[11px]"
              style={{ borderColor: 'var(--bc-border)', color: 'var(--bc-text-secondary)' }}
            >
              <span className="flex items-center gap-1.5">
                <Terminal className="w-3.5 h-3.5" />
                Debug Console ({language.toUpperCase()})
              </span>
              <button type="button" onClick={clearConsole} className="flex items-center gap-1">
                <Trash2 className="w-3 h-3" />
                Clear
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 font-mono-code text-xs space-y-1.5">
              {consoleLines.map((line) => (
                <pre
                  key={line.id}
                  className="m-0 whitespace-pre-wrap break-words"
                  style={{
                    color:
                      line.kind === 'error'
                        ? 'var(--bc-error)'
                        : line.kind === 'logpoint'
                          ? '#FBBF24'
                          : line.kind === 'cmd'
                            ? '#818CF8'
                            : 'var(--bc-text)',
                  }}
                >
                  {line.text}
                </pre>
              ))}
            </div>

            {/* Autocomplete hints */}
            {matchingAutocomplete.length > 0 && (
              <div
                className="px-2.5 py-1 border-t flex items-center gap-1.5 overflow-x-auto no-scrollbar"
                style={{ backgroundColor: 'var(--bc-bg)', borderColor: 'var(--bc-border)' }}
              >
                {matchingAutocomplete.map((sug) => (
                  <button
                    key={sug}
                    type="button"
                    onClick={() => setCmdInput(sug)}
                    className="px-2 py-0.5 rounded text-[11px] font-mono-code bg-[#4F46E5]/15 text-[#A5B4FC]"
                  >
                    {sug}
                  </button>
                ))}
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                runConsoleCommand(tabId, cmdInput);
                setCmdInput('');
                setCmdHistIdx(-1);
              }}
              className="p-2 border-t flex items-center gap-1.5 shrink-0"
              style={{ borderColor: 'var(--bc-border)', backgroundColor: 'var(--bc-bg)' }}
            >
              <span className="font-mono-code text-xs text-[#818CF8]">(dbg)</span>
              <input
                value={cmdInput}
                onChange={(e) => setCmdInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowUp' && commandHistory.length > 0) {
                    e.preventDefault();
                    const nextIdx = Math.min(commandHistory.length - 1, cmdHistIdx + 1);
                    setCmdHistIdx(nextIdx);
                    setCmdInput(commandHistory[nextIdx]);
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault();
                    if (cmdHistIdx <= 0) {
                      setCmdHistIdx(-1);
                      setCmdInput('');
                    } else {
                      const nextIdx = cmdHistIdx - 1;
                      setCmdHistIdx(nextIdx);
                      setCmdInput(commandHistory[nextIdx]);
                    }
                  }
                }}
                placeholder="next, step, print i, break 5, watch total..."
                className="flex-1 bg-transparent font-mono-code text-xs outline-none"
              />
              <button
                type="submit"
                className="px-2.5 py-1 rounded-md text-xs font-medium text-white"
                style={{ backgroundColor: 'var(--bc-primary)' }}
              >
                Enter
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
