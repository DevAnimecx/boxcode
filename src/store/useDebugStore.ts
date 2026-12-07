import { create } from 'zustand';

export interface DebugValue {
  type: string;
  value: unknown;
  display: string;
  address?: string;
  deref?: unknown;
  heapId?: string;
}

export interface DebugFrame {
  id: string;
  name: string;
  line: number;
  locals: Record<string, DebugValue>;
}

export interface HeapBlock {
  id: string;
  label: string;
  sizeBytes: number;
  line: number;
  freed: boolean;
  value: unknown;
}

export interface DebugStep {
  index: number;
  line: number;
  event: 'line' | 'call' | 'return' | 'exception';
  funcName: string;
  variables: Record<string, DebugValue>;
  callStack: DebugFrame[];
  stdout: string;
  stderr: string;
  explanation: string;
  heap?: HeapBlock[];
}

export interface DebugTraceResult {
  ok: boolean;
  language: string;
  steps: DebugStep[];
  crash?: { line: number; message: string; callStack: DebugFrame[] } | null;
  leakHints: string[];
  compileError?: string;
  attachTimeMs: number;
  engine: string;
}

export type BreakpointType = 'standard' | 'conditional' | 'logpoint' | 'temporary';

export interface Breakpoint {
  line: number;
  type: BreakpointType;
  condition?: string;
  logMessage?: string;
}

export type DebugPanelTab = 'visualizer' | 'variables' | 'stack' | 'watch' | 'diff' | 'console';

export interface ConsoleLine {
  id: string;
  kind: 'cmd' | 'info' | 'logpoint' | 'error';
  text: string;
}

const DEBUG_PREFS_KEY = 'boxcode_debug_prefs_v1';

interface PersistedDebugPrefs {
  breakpointsByTab: Record<string, Breakpoint[]>;
  watchpoints: string[];
  watchExpressions: string[];
  functionBreakpoints: string[];
}

function loadPrefs(): PersistedDebugPrefs {
  try {
    const raw = localStorage.getItem(DEBUG_PREFS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedDebugPrefs>;
      return {
        breakpointsByTab: parsed.breakpointsByTab || {},
        watchpoints: parsed.watchpoints || [],
        watchExpressions: parsed.watchExpressions || [],
        functionBreakpoints: parsed.functionBreakpoints || [],
      };
    }
  } catch {
    // ignore
  }
  return {
    breakpointsByTab: {},
    watchpoints: [],
    watchExpressions: [],
    functionBreakpoints: [],
  };
}

function savePrefs(prefs: PersistedDebugPrefs) {
  try {
    localStorage.setItem(DEBUG_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

// Deterministic safe watch & conditional BP evaluator against frame variables
export function evalDebugExpression(expr: string, vars: Record<string, DebugValue>): { ok: boolean; value: unknown; display: string } {
  const cleaned = expr.trim();
  if (!cleaned) return { ok: false, value: null, display: '' };

  try {
    // Support Python-style len(arr)
    const jsExpr = cleaned
      .replace(/\blen\s*\(\s*([A-Za-z_]\w*)\s*\)/g, '($1?.length ?? Object.keys($1 ?? {}).length)')
      .replace(/\band\b/g, '&&')
      .replace(/\bor\b/g, '||')
      .replace(/\bnot\b/g, '!')
      .replace(/\bTrue\b/g, 'true')
      .replace(/\bFalse\b/g, 'false')
      .replace(/\bNone\b/g, 'null');

    const argNames = Object.keys(vars).filter((k) => /^[A-Za-z_]\w*$/.test(k));
    const argValues = argNames.map((k) => vars[k]?.value);
    const fn = new Function(...argNames, `"use strict"; return (${jsExpr});`);
    const res = fn(...argValues);
    const display =
      res === undefined
        ? 'undefined'
        : typeof res === 'object' && res !== null
          ? JSON.stringify(res)
          : String(res);
    return { ok: true, value: res, display };
  } catch (err) {
    return { ok: false, value: null, display: err instanceof Error ? err.message : 'Invalid expr' };
  }
}

const initialPrefs = loadPrefs();

interface DebugStore extends PersistedDebugPrefs {
  isDebugMode: boolean;
  isAttaching: boolean;
  trace: DebugTraceResult | null;
  previousTrace: DebugTraceResult | null;
  stepIndex: number;
  selectedFrameIndex: number;
  isPlaying: boolean;
  speed: 0.25 | 0.5 | 1 | 2 | 4;
  activeDebugTab: DebugPanelTab;
  consoleLines: ConsoleLine[];
  commandHistory: string[];
  hitBreakpointLine: number | null;

  startDebug: (params: { tabId: string; language: string; code: string; stdin: string }) => Promise<void>;
  stopDebug: () => void;
  loadExternalTrace: (trace: DebugTraceResult, stepIndex?: number) => void;
  setActiveDebugTab: (tab: DebugPanelTab) => void;
  setSpeed: (speed: 0.25 | 0.5 | 1 | 2 | 4) => void;
  setIsPlaying: (playing: boolean) => void;
  setSelectedFrameIndex: (idx: number) => void;

  stepForward: () => void;
  stepBackward: () => void;
  stepOver: () => void;
  stepOut: () => void;
  continueExec: (tabId: string) => void;
  jumpToStep: (idx: number) => void;

  toggleBreakpoint: (tabId: string, line: number, opts?: Partial<Breakpoint>) => void;
  removeBreakpoint: (tabId: string, line: number) => void;
  toggleWatchpoint: (varName: string) => void;
  addWatchExpression: (expr: string) => void;
  removeWatchExpression: (expr: string) => void;
  addFunctionBreakpoint: (pattern: string) => void;
  removeFunctionBreakpoint: (pattern: string) => void;
  runConsoleCommand: (tabId: string, cmd: string) => void;
  clearConsole: () => void;
}

export const useDebugStore = create<DebugStore>((set, get) => ({
  ...initialPrefs,
  isDebugMode: false,
  isAttaching: false,
  trace: null,
  previousTrace: null,
  stepIndex: 0,
  selectedFrameIndex: 0,
  isPlaying: false,
  speed: 1,
  activeDebugTab: 'visualizer',
  consoleLines: [],
  commandHistory: [],
  hitBreakpointLine: null,

  startDebug: async ({ tabId, language, code, stdin }) => {
    const prev = get().trace;
    set({
      isDebugMode: true,
      isAttaching: true,
      isPlaying: false,
      previousTrace: prev && prev.steps.length > 0 ? prev : get().previousTrace,
      trace: null,
      stepIndex: 0,
      selectedFrameIndex: 0,
      hitBreakpointLine: null,
      consoleLines: [
        {
          id: `c_${Date.now()}`,
          kind: 'info',
          text: `Compiling & attaching debugger (${language.toUpperCase()})...`,
        },
      ],
    });

    try {
      const res = await fetch('/api/debug/start', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ language, code, stdin }),
      });
      const data = (await res.json()) as DebugTraceResult;

      const initLines: ConsoleLine[] = [
        {
          id: `c_att_${Date.now()}`,
          kind: data.compileError ? 'error' : 'info',
          text: data.compileError
            ? data.compileError
            : `Attached via ${data.engine} in ${data.attachTimeMs}ms (${data.steps.length} steps captured).`,
        },
      ];

      if (data.leakHints?.length) {
        for (const hint of data.leakHints) {
          initLines.push({ id: `c_leak_${Math.random()}`, kind: 'error', text: hint });
        }
      }

      // If user has breakpoints set, stop at first matching BP or step 0
      const bps = get().breakpointsByTab[tabId] || [];
      let startIdx = 0;
      if (bps.length > 0 && data.steps.length > 0) {
        const hitIdx = data.steps.findIndex((s) => bps.some((b) => b.line === s.line && b.type !== 'logpoint'));
        if (hitIdx > 0) startIdx = hitIdx;
      }

      set({
        isAttaching: false,
        trace: data,
        stepIndex: startIdx,
        selectedFrameIndex: 0,
        consoleLines: initLines,
        hitBreakpointLine: startIdx > 0 ? data.steps[startIdx]?.line ?? null : null,
      });
    } catch {
      set({
        isAttaching: false,
        consoleLines: [
          { id: `c_err_${Date.now()}`, kind: 'error', text: 'Failed to reach debug server.' },
        ],
      });
    }
  },

  stopDebug: () => {
    set({
      isDebugMode: false,
      isAttaching: false,
      isPlaying: false,
      trace: null,
      stepIndex: 0,
      hitBreakpointLine: null,
    });
  },

  loadExternalTrace: (trace, stepIndex = 0) => {
    set({
      isDebugMode: true,
      isAttaching: false,
      isPlaying: false,
      trace,
      stepIndex: Math.max(0, Math.min(stepIndex, Math.max(0, trace.steps.length - 1))),
      selectedFrameIndex: 0,
    });
  },

  setActiveDebugTab: (activeDebugTab) => set({ activeDebugTab }),
  setSpeed: (speed) => set({ speed }),
  setIsPlaying: (isPlaying) => set({ isPlaying }),
  setSelectedFrameIndex: (selectedFrameIndex) => set({ selectedFrameIndex }),

  jumpToStep: (idx) => {
    const { trace } = get();
    if (!trace || trace.steps.length === 0) return;
    const clamped = Math.max(0, Math.min(idx, trace.steps.length - 1));
    set({ stepIndex: clamped, selectedFrameIndex: 0, hitBreakpointLine: null });
  },

  stepForward: () => {
    const { trace, stepIndex } = get();
    if (!trace || stepIndex >= trace.steps.length - 1) {
      set({ isPlaying: false });
      return;
    }
    set({ stepIndex: stepIndex + 1, selectedFrameIndex: 0, hitBreakpointLine: null });
  },

  stepBackward: () => {
    const { trace, stepIndex } = get();
    if (!trace || stepIndex <= 0) return;
    set({ stepIndex: stepIndex - 1, selectedFrameIndex: 0, isPlaying: false, hitBreakpointLine: null });
  },

  stepOver: () => {
    const { trace, stepIndex } = get();
    if (!trace || stepIndex >= trace.steps.length - 1) return;
    const curDepth = trace.steps[stepIndex]?.callStack.length || 1;
    let next = stepIndex + 1;
    while (next < trace.steps.length - 1 && (trace.steps[next]?.callStack.length || 1) > curDepth) {
      next++;
    }
    set({ stepIndex: next, selectedFrameIndex: 0, hitBreakpointLine: null });
  },

  stepOut: () => {
    const { trace, stepIndex } = get();
    if (!trace || stepIndex >= trace.steps.length - 1) return;
    const curDepth = trace.steps[stepIndex]?.callStack.length || 1;
    if (curDepth <= 1) {
      set({ stepIndex: trace.steps.length - 1, selectedFrameIndex: 0 });
      return;
    }
    let next = stepIndex + 1;
    while (next < trace.steps.length - 1 && (trace.steps[next]?.callStack.length || 1) >= curDepth) {
      next++;
    }
    set({ stepIndex: next, selectedFrameIndex: 0, hitBreakpointLine: null });
  },

  continueExec: (tabId) => {
    const { trace, stepIndex, breakpointsByTab, watchpoints, functionBreakpoints, consoleLines } = get();
    if (!trace || trace.steps.length === 0) return;
    const bps = breakpointsByTab[tabId] || [];
    const newLogs: ConsoleLine[] = [];

    for (let i = stepIndex + 1; i < trace.steps.length; i++) {
      const s = trace.steps[i];
      const prev = trace.steps[i - 1];

      // Check watchpoints
      for (const wp of watchpoints) {
        const oldDisp = prev?.variables[wp]?.display;
        const newDisp = s.variables[wp]?.display;
        if (oldDisp !== undefined && newDisp !== undefined && oldDisp !== newDisp) {
          newLogs.push({
            id: `wp_${i}_${wp}`,
            kind: 'info',
            text: `Watchpoint hit on '${wp}': ${oldDisp} → ${newDisp} (line ${s.line})`,
          });
          set({
            stepIndex: i,
            selectedFrameIndex: 0,
            isPlaying: false,
            hitBreakpointLine: s.line,
            consoleLines: [...consoleLines, ...newLogs].slice(-80),
          });
          return;
        }
      }

      // Check function / regex breakpoints
      if (s.event === 'call' || (prev && prev.funcName !== s.funcName)) {
        for (const pat of functionBreakpoints) {
          try {
            if (new RegExp(pat).test(s.funcName)) {
              newLogs.push({
                id: `fbp_${i}`,
                kind: 'info',
                text: `Function breakpoint '${pat}' matched ${s.funcName}() at line ${s.line}`,
              });
              set({
                stepIndex: i,
                selectedFrameIndex: 0,
                isPlaying: false,
                hitBreakpointLine: s.line,
                consoleLines: [...consoleLines, ...newLogs].slice(-80),
              });
              return;
            }
          } catch {
            if (s.funcName === pat) {
              set({ stepIndex: i, selectedFrameIndex: 0, isPlaying: false, hitBreakpointLine: s.line });
              return;
            }
          }
        }
      }

      // Check line breakpoints
      const bp = bps.find((b) => b.line === s.line);
      if (bp) {
        if (bp.type === 'logpoint') {
          const msg = (bp.logMessage || `line ${s.line}`).replace(/\{([^}]+)\}/g, (_m, expr) => {
            const ev = evalDebugExpression(expr, s.variables);
            return ev.ok ? ev.display : expr;
          });
          newLogs.push({
            id: `lp_${i}_${s.line}`,
            kind: 'logpoint',
            text: `[Logpoint L${s.line}] ${msg}`,
          });
          continue; // logpoints do not pause!
        }

        if (bp.type === 'conditional' && bp.condition) {
          const ev = evalDebugExpression(bp.condition, s.variables);
          if (!ev.ok || !ev.value) continue;
        }

        if (bp.type === 'temporary') {
          get().removeBreakpoint(tabId, bp.line);
        }

        set({
          stepIndex: i,
          selectedFrameIndex: 0,
          isPlaying: false,
          hitBreakpointLine: s.line,
          consoleLines: [...consoleLines, ...newLogs].slice(-80),
        });
        return;
      }
    }

    // No breakpoint hit -> jump to final step
    set({
      stepIndex: trace.steps.length - 1,
      selectedFrameIndex: 0,
      isPlaying: false,
      hitBreakpointLine: null,
      consoleLines: [...consoleLines, ...newLogs].slice(-80),
    });
  },

  toggleBreakpoint: (tabId, line, opts) => {
    const { breakpointsByTab, watchpoints, watchExpressions, functionBreakpoints } = get();
    const list = breakpointsByTab[tabId] || [];
    const exists = list.find((b) => b.line === line);
    const nextList =
      exists && !opts
        ? list.filter((b) => b.line !== line)
        : [
            ...list.filter((b) => b.line !== line),
            { line, type: opts?.type || 'standard', condition: opts?.condition, logMessage: opts?.logMessage },
          ];
    const nextMap = { ...breakpointsByTab, [tabId]: nextList };
    set({ breakpointsByTab: nextMap });
    savePrefs({ breakpointsByTab: nextMap, watchpoints, watchExpressions, functionBreakpoints });
  },

  removeBreakpoint: (tabId, line) => {
    const { breakpointsByTab, watchpoints, watchExpressions, functionBreakpoints } = get();
    const nextMap = {
      ...breakpointsByTab,
      [tabId]: (breakpointsByTab[tabId] || []).filter((b) => b.line !== line),
    };
    set({ breakpointsByTab: nextMap });
    savePrefs({ breakpointsByTab: nextMap, watchpoints, watchExpressions, functionBreakpoints });
  },

  toggleWatchpoint: (varName) => {
    const { breakpointsByTab, watchpoints, watchExpressions, functionBreakpoints } = get();
    const next = watchpoints.includes(varName)
      ? watchpoints.filter((w) => w !== varName)
      : [...watchpoints, varName];
    set({ watchpoints: next });
    savePrefs({ breakpointsByTab, watchpoints: next, watchExpressions, functionBreakpoints });
  },

  addWatchExpression: (expr) => {
    const cleaned = expr.trim();
    if (!cleaned) return;
    const { breakpointsByTab, watchpoints, watchExpressions, functionBreakpoints } = get();
    if (watchExpressions.includes(cleaned)) return;
    const next = [...watchExpressions, cleaned];
    set({ watchExpressions: next });
    savePrefs({ breakpointsByTab, watchpoints, watchExpressions: next, functionBreakpoints });
  },

  removeWatchExpression: (expr) => {
    const { breakpointsByTab, watchpoints, watchExpressions, functionBreakpoints } = get();
    const next = watchExpressions.filter((e) => e !== expr);
    set({ watchExpressions: next });
    savePrefs({ breakpointsByTab, watchpoints, watchExpressions: next, functionBreakpoints });
  },

  addFunctionBreakpoint: (pattern) => {
    const cleaned = pattern.trim();
    if (!cleaned) return;
    const { breakpointsByTab, watchpoints, watchExpressions, functionBreakpoints } = get();
    if (functionBreakpoints.includes(cleaned)) return;
    const next = [...functionBreakpoints, cleaned];
    set({ functionBreakpoints: next });
    savePrefs({ breakpointsByTab, watchpoints, watchExpressions, functionBreakpoints });
  },

  removeFunctionBreakpoint: (pattern) => {
    const { breakpointsByTab, watchpoints, watchExpressions, functionBreakpoints } = get();
    const next = functionBreakpoints.filter((f) => f !== pattern);
    set({ functionBreakpoints: next });
    savePrefs({ breakpointsByTab, watchpoints, watchExpressions, functionBreakpoints });
  },

  runConsoleCommand: (tabId, rawCmd) => {
    const cmd = rawCmd.trim();
    if (!cmd) return;
    const { trace, stepIndex, consoleLines, commandHistory } = get();
    const step = trace?.steps[stepIndex];
    const nextHist = [cmd, ...commandHistory.filter((c) => c !== cmd)].slice(0, 30);
    const append = (kind: ConsoleLine['kind'], text: string) => {
      const nextLines: ConsoleLine[] = [
        ...consoleLines,
        { id: `cmd_${Date.now()}_${Math.random()}`, kind: 'cmd' as const, text: `(debug) ${cmd}` },
        { id: `res_${Date.now()}_${Math.random()}`, kind, text },
      ].slice(-80);
      set({
        commandHistory: nextHist,
        consoleLines: nextLines,
      });
    };

    const parts = cmd.split(/\s+/);
    const verb = parts[0].toLowerCase();
    const arg = parts.slice(1).join(' ');

    if (verb === 'clear') {
      set({ consoleLines: [], commandHistory: nextHist });
      return;
    }
    if (verb === 'help' || verb === '?') {
      append(
        'info',
        'Commands: next (n), step (s), reverse-next (rn), continue (c), break <line|fn>, watch <var>, print <expr>, backtrace (bt), info locals, clear'
      );
      return;
    }
    if (verb === 'n' || verb === 'next') {
      get().stepOver();
      append('info', `Stepped over → line ${get().trace?.steps[get().stepIndex]?.line ?? '?'}`);
      return;
    }
    if (verb === 's' || verb === 'step') {
      get().stepForward();
      append('info', `Stepped → line ${get().trace?.steps[get().stepIndex]?.line ?? '?'}`);
      return;
    }
    if (verb === 'rn' || verb === 'reverse-next' || verb === 'back') {
      get().stepBackward();
      append('info', `Stepped backward → line ${get().trace?.steps[get().stepIndex]?.line ?? '?'}`);
      return;
    }
    if (verb === 'c' || verb === 'continue') {
      get().continueExec(tabId);
      return;
    }
    if ((verb === 'b' || verb === 'break') && arg) {
      if (/^\d+$/.test(arg)) {
        const ln = Number(arg);
        get().toggleBreakpoint(tabId, ln, { type: 'standard' });
        append('info', `Breakpoint set at line ${ln}`);
      } else {
        get().addFunctionBreakpoint(arg);
        append('info', `Function/regex breakpoint added: ${arg}`);
      }
      return;
    }
    if (verb === 'watch' && arg) {
      get().toggleWatchpoint(arg);
      append('info', `Toggled watchpoint on '${arg}'`);
      return;
    }
    if ((verb === 'bt' || verb === 'backtrace') && step) {
      const stackText = step.callStack
        .map((f, idx) => `#${idx}  ${f.name}() at line ${f.line}`)
        .join('\n');
      append('info', stackText || 'No active stack frames.');
      return;
    }
    if (verb === 'info' && arg.startsWith('local') && step) {
      const txt = Object.entries(step.variables)
        .filter(([k]) => !k.startsWith('__'))
        .map(([k, v]) => `${k} = ${v.display}`)
        .join('\n');
      append('info', txt || 'No local variables in current frame.');
      return;
    }
    if ((verb === 'p' || verb === 'print') && arg && step) {
      const ev = evalDebugExpression(arg, step.variables);
      append(ev.ok ? 'info' : 'error', ev.ok ? `$ = ${ev.display}` : ev.display);
      return;
    }

    // Fallback: evaluate directly as an expression if paused
    if (step) {
      const ev = evalDebugExpression(cmd, step.variables);
      if (ev.ok) {
        append('info', `$ = ${ev.display}`);
        return;
      }
    }

    append('error', `Unknown command '${cmd}'. Type 'help' for debugger commands.`);
  },

  clearConsole: () => set({ consoleLines: [] }),
}));
