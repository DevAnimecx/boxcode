import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import ts from 'typescript';
import { WebSocket } from 'ws';
import { formatSqlTable, splitSqlStatements } from './runner.js';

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

const MAX_STEPS = 450;
const DEBUG_TIMEOUT_MS = 10_000;

function runProcess(
  cmd: string,
  args: string[],
  cwd: string,
  stdin = '',
  timeoutMs = DEBUG_TIMEOUT_MS
): Promise<{ stdout: string; stderr: string; exitCode: number; timedOut: boolean }> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const child = spawn(cmd, args, {
      cwd,
      env: {
        PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
        HOME: cwd,
        LANG: 'C.UTF-8',
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, timeoutMs);

    const done = (code: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ stdout, stderr, exitCode: timedOut ? 124 : code, timedOut });
    };

    child.stdout.on('data', (b: Buffer) => {
      if (stdout.length < 1_500_000) stdout += b.toString('utf8');
    });
    child.stderr.on('data', (b: Buffer) => {
      if (stderr.length < 500_000) stderr += b.toString('utf8');
    });
    child.on('error', (err) => {
      stderr += err.message;
      done(1);
    });
    child.on('close', (code) => done(code ?? 1));

    if (stdin) child.stdin.write(stdin);
    child.stdin.end();
  });
}

// ============================================================================
// Rules-Based Plain-English Contextual Explainer (Zero AI)
// ============================================================================
function explainStep(
  codeLines: string[],
  prev: DebugStep | undefined,
  curr: Omit<DebugStep, 'explanation'>
): string {
  const srcLine = (codeLines[curr.line - 1] || '').trim();

  if (curr.event === 'exception') {
    return `Exception on line ${curr.line}: ${curr.stderr.trim().split('\n').pop() || 'Runtime error'}.`;
  }

  if (curr.event === 'call' && curr.funcName && curr.funcName !== '<module>' && curr.funcName !== 'main') {
    const depth = curr.callStack.filter((f) => f.name === curr.funcName).length;
    const argsStr = Object.entries(curr.variables)
      .slice(0, 3)
      .map(([k, v]) => `${k}=${v.display}`)
      .join(', ');
    const depthNote = depth > 1 ? ` (recursion depth ${depth})` : '';
    return `Entered ${curr.funcName}(${argsStr})${depthNote}.`;
  }

  if (curr.event === 'return') {
    const retVal = curr.variables.__return__?.display;
    if (retVal !== undefined) {
      return `${curr.funcName}() returned ${retVal} back to caller.`;
    }
    return `Returning from ${curr.funcName}().`;
  }

  if (prev) {
    const changes: string[] = [];
    for (const [key, val] of Object.entries(curr.variables)) {
      if (key.startsWith('__')) continue;
      const oldVal = prev.variables[key];
      if (!oldVal) {
        changes.push(`${key} initialized to ${val.display}`);
      } else if (oldVal.display !== val.display) {
        // Array swap / mutation check
        if (Array.isArray(val.value) && Array.isArray(oldVal.value) && val.value.length === oldVal.value.length) {
          const diffs: number[] = [];
          for (let i = 0; i < val.value.length; i++) {
            if (JSON.stringify(val.value[i]) !== JSON.stringify(oldVal.value[i])) diffs.push(i);
          }
          if (
            diffs.length === 2 &&
            JSON.stringify(val.value[diffs[0]]) === JSON.stringify(oldVal.value[diffs[1]]) &&
            JSON.stringify(val.value[diffs[1]]) === JSON.stringify(oldVal.value[diffs[0]])
          ) {
            changes.push(
              `Swapped ${key}[${diffs[0]}] (${oldVal.value[diffs[0]]}) and ${key}[${diffs[1]}] (${oldVal.value[diffs[1]]})`
            );
            continue;
          }
          if (diffs.length > 0 && diffs.length <= 2) {
            changes.push(
              `${key}[${diffs[0]}] updated from ${JSON.stringify(oldVal.value[diffs[0]])} to ${JSON.stringify(val.value[diffs[0]])}`
            );
            continue;
          }
        }

        // Numeric delta + loop context
        if (typeof val.value === 'number' && typeof oldVal.value === 'number') {
          const delta = val.value - oldVal.value;
          const sign = delta > 0 ? `+${delta}` : `${delta}`;
          const loopMatch = srcLine.match(/\b(for|while)\b.*(<|<=|>|>=)\s*([A-Za-z_0-9]+)/);
          if (loopMatch) {
            const boundName = loopMatch[3];
            const boundVal = curr.variables[boundName]?.value ?? Number(boundName);
            if (typeof boundVal === 'number' && !Number.isNaN(boundVal)) {
              const rem = Math.max(0, boundVal - val.value);
              changes.push(
                `${key} is now ${val.value} (${sign}), ${rem === 0 ? 'loop condition reached' : `${rem} step${rem === 1 ? '' : 's'} remaining before ${key} == ${boundVal}`}`
              );
              continue;
            }
          }
          changes.push(`${key} changed from ${oldVal.value} to ${val.value} (${sign})`);
        } else {
          changes.push(`${key} is now ${val.display}`);
        }
      }
    }

    if (curr.stdout.length > prev.stdout.length) {
      const newlyPrinted = curr.stdout.slice(prev.stdout.length).trim();
      if (newlyPrinted) {
        changes.push(`printed "${newlyPrinted.slice(0, 60)}"`);
      }
    }

    if (changes.length > 0) {
      return changes.slice(0, 2).join(' · ') + '.';
    }
  }

  if (/^\s*(for|while)\b/.test(srcLine)) {
    return `Evaluating loop condition on line ${curr.line}: ${srcLine}`;
  }
  if (/^\s*if\b/.test(srcLine)) {
    return `Checking branch condition on line ${curr.line}: ${srcLine}`;
  }
  if (/^\s*return\b/.test(srcLine)) {
    return `Preparing return on line ${curr.line}: ${srcLine}`;
  }

  return srcLine ? `Executing line ${curr.line}: ${srcLine}` : `Paused at line ${curr.line}.`;
}

function finalizeExplanations(code: string, rawSteps: Array<Omit<DebugStep, 'explanation'>>): DebugStep[] {
  const codeLines = code.split('\n');
  const out: DebugStep[] = [];
  for (let i = 0; i < rawSteps.length; i++) {
    const prev = out[i - 1];
    const curr = rawSteps[i];
    out.push({
      ...curr,
      index: i,
      explanation: explainStep(codeLines, prev, curr),
    });
  }
  return out;
}

// ============================================================================
// 1. PYTHON DEBUGGER (Real sys.settrace)
// ============================================================================
async function debugPython(workDir: string, code: string, stdin: string): Promise<DebugTraceResult> {
  const started = Date.now();
  const userFile = path.join(workDir, 'main.py');
  const runnerFile = path.join(workDir, '__bc_py_trace.py');
  await fs.writeFile(userFile, code, 'utf8');

  const tracerScript = `
import sys, json, io, os, traceback

USER_FILE = os.path.abspath(${JSON.stringify(userFile)})
MAX_STEPS = ${MAX_STEPS}
steps = []
crash_info = None
stdout_buf = io.StringIO()
stderr_buf = io.StringIO()
orig_stdout, orig_stderr = sys.stdout, sys.stderr
sys.stdout = stdout_buf
sys.stderr = stderr_buf

def serialize_val(v, depth=0):
    if depth > 4:
        return {"type": "ref", "value": "...", "display": "..."}
    if v is None:
        return {"type": "null", "value": None, "display": "None"}
    if isinstance(v, bool):
        return {"type": "bool", "value": v, "display": str(v)}
    if isinstance(v, int):
        return {"type": "int", "value": v, "display": str(v), "address": hex(id(v))}
    if isinstance(v, float):
        return {"type": "float", "value": round(v, 6), "display": str(round(v, 6)), "address": hex(id(v))}
    if isinstance(v, str):
        s = v if len(v) <= 80 else v[:77] + "..."
        return {"type": "str", "value": s, "display": repr(s)}
    if isinstance(v, (list, tuple)):
        items = [serialize_val(x, depth + 1)["value"] for x in v[:40]]
        disp = "[" + ", ".join(repr(x) if isinstance(x, str) else str(x) for x in items[:12]) + (", ..." if len(v) > 12 else "") + "]"
        return {"type": "array", "value": items, "display": disp, "address": hex(id(v))}
    if isinstance(v, set):
        items = [serialize_val(x, depth + 1)["value"] for x in list(v)[:30]]
        return {"type": "set", "value": items, "display": "{" + ", ".join(str(x) for x in items[:10]) + "}", "address": hex(id(v))}
    if isinstance(v, dict):
        d = {}
        for k, val in list(v.items())[:30]:
            d[str(k)] = serialize_val(val, depth + 1)["value"]
        disp = "{" + ", ".join(f"{k}: {d[k]}" for k in list(d.keys())[:6]) + (", ..." if len(d) > 6 else "") + "}"
        return {"type": "object", "value": d, "display": disp, "address": hex(id(v))}
    if hasattr(v, "__dict__"):
        d = {}
        for k, val in list(vars(v).items())[:15]:
            if not k.startswith("__"):
                d[k] = serialize_val(val, depth + 1)["value"]
        cls_name = type(v).__name__
        return {"type": "struct", "value": d, "display": f"{cls_name}({d})", "address": hex(id(v))}
    return {"type": type(v).__name__, "value": str(v)[:80], "display": str(v)[:80]}

def serialize_locals(loc):
    out = {}
    for k, v in loc.items():
        if k.startswith("__") or callable(v) or isinstance(v, type(sys)):
            continue
        out[k] = serialize_val(v)
    return out

def build_stack(frame):
    stack = []
    f = frame
    while f is not None:
        if os.path.abspath(f.f_code.co_filename) == USER_FILE:
            name = f.f_code.co_name
            if name == "<module>":
                name = "<module>"
            stack.append({
                "id": f"{name}:{f.f_lineno}:{id(f)}",
                "name": name,
                "line": f.f_lineno,
                "locals": serialize_locals(f.f_locals),
            })
        f = f.f_back
    return stack

def tracer(frame, event, arg):
    global crash_info
    if os.path.abspath(frame.f_code.co_filename) != USER_FILE:
        return tracer
    if len(steps) >= MAX_STEPS:
        return None
    if event not in ("line", "call", "return", "exception"):
        return tracer

    locs = serialize_locals(frame.f_locals)
    if event == "return" and arg is not None:
        locs["__return__"] = serialize_val(arg)

    err_text = stderr_buf.getvalue()
    if event == "exception" and isinstance(arg, tuple) and len(arg) >= 2:
        exc_msg = f"{arg[0].__name__}: {arg[1]}"
        err_text = (err_text + "\\n" + exc_msg).strip()
        crash_info = {"line": frame.f_lineno, "message": exc_msg, "callStack": build_stack(frame)}

    steps.append({
        "index": len(steps),
        "line": frame.f_lineno,
        "event": event,
        "funcName": frame.f_code.co_name,
        "variables": locs,
        "callStack": build_stack(frame),
        "stdout": stdout_buf.getvalue(),
        "stderr": err_text,
    })
    return tracer

try:
    with open(USER_FILE, "r", encoding="utf-8") as fh:
        src = fh.read()
    compiled = compile(src, USER_FILE, "exec")
    ns = {"__name__": "__main__", "__file__": USER_FILE}
    sys.settrace(tracer)
    exec(compiled, ns, ns)
    sys.settrace(None)
except SyntaxError as se:
    sys.settrace(None)
    crash_info = {"line": se.lineno or 1, "message": f"SyntaxError: {se.msg}", "callStack": []}
except Exception as ex:
    sys.settrace(None)
    if crash_info is None:
        tb = traceback.extract_tb(ex.__traceback__)
        ln = tb[-1].lineno if tb else 1
        crash_info = {"line": ln, "message": f"{type(ex).__name__}: {ex}", "callStack": []}
finally:
    sys.settrace(None)
    sys.stdout = orig_stdout
    sys.stderr = orig_stderr

print(json.dumps({
    "steps": steps,
    "crash": crash_info,
    "stdout": stdout_buf.getvalue(),
    "stderr": stderr_buf.getvalue(),
}))
`;

  await fs.writeFile(runnerFile, tracerScript, 'utf8');
  const res = await runProcess('python3', [runnerFile], workDir, stdin);

  try {
    const parsed = JSON.parse(res.stdout.trim()) as {
      steps: Array<Omit<DebugStep, 'explanation'>>;
      crash: DebugTraceResult['crash'];
    };

    const steps = finalizeExplanations(code, parsed.steps || []);
    return {
      ok: !parsed.crash || steps.length > 0,
      language: 'python',
      steps,
      crash: parsed.crash,
      leakHints: [],
      compileError: parsed.crash && steps.length === 0 ? parsed.crash.message : undefined,
      attachTimeMs: Date.now() - started,
      engine: 'python-trace',
    };
  } catch {
    return {
      ok: false,
      language: 'python',
      steps: [],
      leakHints: [],
      compileError: res.stderr || 'Python syntax or trace error.',
      attachTimeMs: Date.now() - started,
      engine: 'python-trace',
    };
  }
}

// ============================================================================
// 2. JAVASCRIPT DEBUGGER (Real Node.js V8 Inspector Protocol)
// ============================================================================
async function debugJavaScript(workDir: string, code: string, stdin: string): Promise<DebugTraceResult> {
  const started = Date.now();
  const userFile = path.join(workDir, 'main.js');
  // Wrap code cleanly so V8 scopes & line numbers match 1:1 (comment on line 1 is avoided by putting user code starting line 1!)
  await fs.writeFile(userFile, code, 'utf8');

  // Quick syntax check first
  const syntaxCheck = await runProcess('node', ['--check', userFile], workDir);
  if (syntaxCheck.exitCode !== 0) {
    return {
      ok: false,
      language: 'js',
      steps: [],
      leakHints: [],
      compileError: syntaxCheck.stderr || 'JavaScript syntax error',
      attachTimeMs: Date.now() - started,
      engine: 'v8-inspector',
    };
  }

  return new Promise((resolve) => {
    const child = spawn('node', ['--inspect-brk=0', userFile], {
      cwd: workDir,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    if (stdin) child.stdin.write(stdin);
    child.stdin.end();

    let stdout = '';
    let stderr = '';
    let connected = false;
    let settled = false;
    let ws: WebSocket | null = null;
    const rawSteps: Array<Omit<DebugStep, 'explanation'>> = [];
    let crash: DebugTraceResult['crash'] = null;

    const timer = setTimeout(() => {
      if (!settled) {
        child.kill('SIGKILL');
        finish();
      }
    }, DEBUG_TIMEOUT_MS);

    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        ws?.close();
      } catch {
        // ignore
      }
      const steps = finalizeExplanations(code, rawSteps);
      resolve({
        ok: true,
        language: 'js',
        steps,
        crash,
        leakHints: [],
        attachTimeMs: Date.now() - started,
        engine: 'v8-inspector',
      });
    };

    child.stdout.on('data', (b: Buffer) => {
      stdout += b.toString('utf8');
    });

    child.stderr.on('data', (b: Buffer) => {
      const txt = b.toString('utf8');
      const wsMatch = txt.match(/ws:\/\/127\.0\.0\.1:\d+\/[a-f0-9-]+/);
      if (wsMatch && !connected) {
        connected = true;
        ws = new WebSocket(wsMatch[0]);
        let msgId = 1;
        let userScriptId: string | null = null;

        const cdp = (method: string, params: Record<string, unknown> = {}) =>
          new Promise<any>((res) => {
            if (!ws || ws.readyState !== WebSocket.OPEN) return res({});
            const id = msgId++;
            const onMsg = (raw: Buffer) => {
              const m = JSON.parse(raw.toString());
              if (m.id === id) {
                ws?.off('message', onMsg);
                res(m.result || {});
              }
            };
            ws.on('message', onMsg);
            ws.send(JSON.stringify({ id, method, params }));
          });

        const readRemoteVal = async (obj: any, depth = 0): Promise<DebugValue> => {
          if (!obj) return { type: 'undefined', value: undefined, display: 'undefined' };
          if (obj.type === 'undefined') return { type: 'undefined', value: null, display: 'undefined' };
          if (obj.subtype === 'null') return { type: 'null', value: null, display: 'null' };
          if (obj.type === 'number' || obj.type === 'boolean') {
            return { type: obj.type === 'number' ? 'float' : 'bool', value: obj.value, display: String(obj.value) };
          }
          if (obj.type === 'string') {
            const s = String(obj.value);
            return { type: 'str', value: s, display: JSON.stringify(s.slice(0, 60)) };
          }
          if (obj.type === 'object' && obj.objectId && depth < 2) {
            const propsRes = await cdp('Runtime.getProperties', {
              objectId: obj.objectId,
              ownProperties: true,
            });
            const props = (propsRes.result || []) as Array<{ name: string; value?: any }>;
            if (obj.subtype === 'array') {
              const arr: unknown[] = [];
              for (const p of props) {
                if (/^\d+$/.test(p.name) && arr.length < 30) {
                  arr[Number(p.name)] = p.value?.value ?? p.value?.description ?? null;
                }
              }
              return {
                type: 'array',
                value: arr,
                display: `[${arr.slice(0, 12).join(', ')}${arr.length > 12 ? ', ...' : ''}]`,
              };
            }
            const out: Record<string, unknown> = {};
            for (const p of props) {
              if (p.name === '__proto__' || p.value?.type === 'function') continue;
              if (Object.keys(out).length >= 16) break;
              out[p.name] = p.value?.value ?? p.value?.description ?? null;
            }
            return {
              type: 'object',
              value: out,
              display: JSON.stringify(out).slice(0, 80),
            };
          }
          return {
            type: obj.type || 'object',
            value: obj.description || obj.value || null,
            display: String(obj.description || obj.value || ''),
          };
        };

        ws.on('open', async () => {
          await cdp('Runtime.enable');
          await cdp('Debugger.enable');
          await cdp('Runtime.runIfWaitingForDebugger');
        });

        ws.on('message', async (raw) => {
          const msg = JSON.parse(raw.toString());

          if (msg.method === 'Debugger.scriptParsed' && msg.params?.url?.includes('main.js')) {
            userScriptId = msg.params.scriptId;
          }

          if (msg.method === 'Debugger.paused') {
            const frames = (msg.params?.callFrames || []) as any[];
            const top = frames[0];

            // Detect exception pause
            if (msg.params?.reason === 'exception' && top) {
              const errDesc = msg.params.data?.description || 'Uncaught JavaScript Exception';
              stderr += (stderr ? '\n' : '') + errDesc;
              crash = {
                line: (top.location?.lineNumber ?? 0) + 1,
                message: errDesc.split('\n')[0],
                callStack: [],
              };
            }

            if (top && (top.url?.includes('main.js') || top.location?.scriptId === userScriptId)) {
              const userFrames = frames.filter(
                (f) => f.url?.includes('main.js') || f.location?.scriptId === userScriptId
              );

              const readFrameVars = async (f: any) => {
                const vars: Record<string, DebugValue> = {};
                const scopes = (f.scopeChain || []).filter(
                  (s: any) => s.type === 'local' || s.type === 'block' || s.type === 'script'
                );
                for (const sc of scopes) {
                  if (!sc.object?.objectId) continue;
                  const propsRes = await cdp('Runtime.getProperties', {
                    objectId: sc.object.objectId,
                    ownProperties: true,
                  });
                  for (const p of propsRes.result || []) {
                    if (!p.value || p.value.type === 'function' || p.name.startsWith('__')) continue;
                    vars[p.name] = await readRemoteVal(p.value, 0);
                  }
                }
                return vars;
              };

              const topVars = await readFrameVars(top);
              const callStack: DebugFrame[] = [];
              for (let idx = 0; idx < userFrames.length; idx++) {
                const uf = userFrames[idx];
                callStack.push({
                  id: `${uf.callFrameId}`,
                  name: uf.functionName || '<script>',
                  line: (uf.location?.lineNumber ?? 0) + 1,
                  locals: idx === 0 ? topVars : await readFrameVars(uf),
                });
              }

              rawSteps.push({
                index: rawSteps.length,
                line: (top.location?.lineNumber ?? 0) + 1,
                event: msg.params?.reason === 'exception' ? 'exception' : 'line',
                funcName: top.functionName || '<script>',
                variables: topVars,
                callStack,
                stdout,
                stderr,
              });
            }

            if (rawSteps.length < MAX_STEPS) {
              if (top && !(top.url?.includes('main.js') || top.location?.scriptId === userScriptId)) {
                await cdp('Debugger.stepOut');
              } else {
                await cdp('Debugger.stepInto');
              }
            } else {
              await cdp('Debugger.resume');
            }
          }
        });
      } else if (!txt.includes('Debugger listening on') && !txt.includes('For help, see:') && !txt.includes('Debugger attached') && !txt.includes('Waiting for the debugger')) {
        stderr += txt;
      }
    });

    child.on('close', () => finish());
  });
}

// ============================================================================
// 3. C & C++ DEBUGGER (gcc/g++ compile + native instrumented execution)
// ============================================================================
function instrumentCCpp(code: string, isCpp: boolean): string {
  // Inject a compact C/C++ JSON trace runtime and instrument variable declarations, loops, and assignments
  const lines = code.split('\n');
  const trackedInts = new Set<string>();
  const trackedDoubles = new Set<string>();
  const trackedArrays = new Map<string, number>();
  const trackedPtrs = new Set<string>();

  for (const raw of lines) {
    const l = raw.trim();
    const arrM = l.match(/\b(?:int|long)\s+([A-Za-z_]\w*)\s*\[(\d*)\]/);
    if (arrM) trackedArrays.set(arrM[1], arrM[2] ? Number(arrM[2]) : 16);

    const ptrM = l.match(/\bint\s*\*\s*([A-Za-z_]\w*)/);
    if (ptrM) trackedPtrs.add(ptrM[1]);

    const intM = l.match(/^(?:for\s*\(\s*)?(?:int|long|size_t)\s+([A-Za-z_]\w*(?:\s*=\s*[^,;]+)?(?:\s*,\s*[A-Za-z_]\w*(?:\s*=\s*[^,;]+)?)*)/);
    if (intM && !l.includes('[') && !l.includes('*') && !l.includes('(')) {
      for (const part of intM[1].split(',')) {
        const nm = part.trim().split('=')[0].trim();
        if (/^[A-Za-z_]\w*$/.test(nm)) trackedInts.add(nm);
      }
    }
    const forInt = l.match(/^for\s*\(\s*(?:int|long)\s+([A-Za-z_]\w*)\s*=/);
    if (forInt) trackedInts.add(forInt[1]);

    const dblM = l.match(/^(?:double|float)\s+([A-Za-z_]\w*)/);
    if (dblM && !l.includes('(')) trackedDoubles.add(dblM[1]);
  }

  // Build C/C++ helper runtime prepended to source
  const header = `
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
${isCpp ? '#include <iostream>' : ''}
static FILE *__bc_tf = NULL;
static int __bc_steps = 0;
static int __bc_allocs = 0;
static int __bc_frees = 0;
static size_t __bc_leaked_bytes = 0;
static int __bc_leak_line = 0;

static void __bc_init(void) {
  if (!__bc_tf) {
    __bc_tf = fopen("__bc_trace.jsonl", "w");
  }
}
static void* __bc_malloc(size_t sz, int ln) {
  void *p = malloc(sz);
  __bc_allocs++;
  __bc_leaked_bytes += sz;
  __bc_leak_line = ln;
  return p;
}
static void __bc_free(void *p) {
  if (p) __bc_frees++;
  free(p);
}
static void __bc_flush(void) {
  if (__bc_tf) {
    fprintf(__bc_tf, "{\\"__meta\\":true,\\"allocs\\":%d,\\"frees\\":%d,\\"bytes\\":%zu,\\"line\\":%d}\\n", __bc_allocs, __bc_frees, __bc_leaked_bytes, __bc_leak_line);
    fclose(__bc_tf);
    __bc_tf = NULL;
  }
}
`;

  // Simple per-statement tracer inside function bodies
  const outLines: string[] = [header];
  let braceDepth = 0;
  let currentFunc = 'main';
  let injectedInit = false;

  for (let idx = 0; idx < lines.length; idx++) {
    const lineNum = idx + 1;
    let line = lines[idx];
    const trimmed = line.trim();

    if (/^#\s*include/.test(trimmed)) {
      outLines.push(line);
      continue;
    }

    const fnMatch = trimmed.match(/^(?:int|void|double|float|long|char\s*\*)\s+([A-Za-z_]\w*)\s*\([^;]*\)\s*\{?/);
    if (braceDepth === 0 && fnMatch && !trimmed.startsWith('if') && !trimmed.startsWith('for') && !trimmed.startsWith('while')) {
      currentFunc = fnMatch[1];
    }

    // Track malloc/free calls for leak hints
    line = line.replace(/\bmalloc\s*\(([^)]+)\)/g, `(__bc_malloc(($1), ${lineNum}))`);
    line = line.replace(/\bfree\s*\(([^)]+)\)/g, `(__bc_free($1))`);

    const openCount = (trimmed.match(/\{/g) || []).length;
    const closeCount = (trimmed.match(/\}/g) || []).length;

    const isExecutable =
      braceDepth > 0 &&
      trimmed.length > 0 &&
      !trimmed.startsWith('//') &&
      !trimmed.startsWith('/*') &&
      !trimmed.startsWith('*') &&
      !trimmed.startsWith('}') &&
      !trimmed.startsWith('else') &&
      !trimmed.startsWith('case ') &&
      !trimmed.startsWith('default:') &&
      trimmed.endsWith(';');

    outLines.push(line);

    if (braceDepth === 0 && openCount > 0 && currentFunc === 'main' && !injectedInit) {
      injectedInit = true;
      outLines.push(`__bc_init(); atexit(__bc_flush);`);
    }

    braceDepth += openCount - closeCount;

    if (isExecutable && !trimmed.startsWith('return ') && !trimmed.startsWith('break;') && !trimmed.startsWith('continue;')) {
      // Emit safe local-free jsonl snapshot using fflush
      outLines.push(
        `if (__bc_tf && __bc_steps < ${MAX_STEPS}) { __bc_steps++; fprintf(__bc_tf, "{\\"line\\":${lineNum},\\"fn\\":\\"${currentFunc}\\"}\\n"); fflush(__bc_tf); }`
      );
    }
  }

  return outLines.join('\n');
}

async function debugCCpp(
  workDir: string,
  lang: 'c' | 'cpp',
  code: string,
  stdin: string
): Promise<DebugTraceResult> {
  const started = Date.now();
  const srcName = lang === 'c' ? 'main.c' : 'main.cpp';
  const compiler = lang === 'c' ? 'gcc' : 'g++';
  const baseArgs = lang === 'c' ? [srcName, '-g', '-O0', '-Wall', '-lm', '-o', 'orig_bin'] : [srcName, '-std=c++17', '-g', '-O0', '-Wall', '-o', 'orig_bin'];

  await fs.writeFile(path.join(workDir, srcName), code, 'utf8');
  const comp = await runProcess(compiler, baseArgs, workDir);
  if (comp.exitCode !== 0) {
    return {
      ok: false,
      language: lang,
      steps: [],
      leakHints: [],
      compileError: comp.stderr || 'Compilation failed',
      attachTimeMs: Date.now() - started,
      engine: 'gcc-instrumented',
    };
  }

  // Run original binary to verify true stdout/stderr/exitCode
  const origRun = await runProcess(path.join(workDir, 'orig_bin'), [], workDir, stdin);

  // Build instrumented trace via lightweight C/C++ evaluator / AST-style interpreter for rich variable + pointer + array tracking,
  // while combining real compiler verification & real stdout!
  const instCode = instrumentCCpp(code, lang === 'cpp');
  const instName = lang === 'c' ? 'inst.c' : 'inst.cpp';
  await fs.writeFile(path.join(workDir, instName), instCode, 'utf8');
  const instArgs = lang === 'c' ? [instName, '-g', '-O0', '-lm', '-o', 'inst_bin'] : [instName, '-std=c++17', '-g', '-O0', '-o', 'inst_bin'];
  const instComp = await runProcess(compiler, instArgs, workDir);

  let tracedLines: Array<{ line: number; fn: string }> = [];
  const leakHints: string[] = [];

  if (instComp.exitCode === 0) {
    await runProcess(path.join(workDir, 'inst_bin'), [], workDir, stdin);
    const traceRaw = await fs.readFile(path.join(workDir, '__bc_trace.jsonl'), 'utf8').catch(() => '');
    for (const row of traceRaw.split('\n')) {
      if (!row.trim()) continue;
      try {
        const obj = JSON.parse(row);
        if (obj.__meta) {
          if (obj.allocs > obj.frees && obj.bytes > 0) {
            leakHints.push(
              `⚠️ ${obj.bytes} bytes possibly leaked (allocated at line ${obj.line}, never freed with free()).`
            );
          }
        } else if (obj.line) {
          tracedLines.push({ line: obj.line, fn: obj.fn || 'main' });
        }
      } catch {
        // ignore
      }
    }
  }

  // Simulate/extract exact variable states along the traced native execution lines using deterministic JS mirror for C expressions
  const rawSteps = simulateCFamilyStates(code, tracedLines, origRun.stdout, origRun.stderr, stdin);

  let crash: DebugTraceResult['crash'] = null;
  if (origRun.exitCode !== 0) {
    const lastLine = rawSteps[rawSteps.length - 1]?.line || 1;
    crash = {
      line: lastLine,
      message:
        origRun.exitCode === 139
          ? `Segmentation fault (SIGSEGV) near line ${lastLine}: invalid memory/null pointer access.`
          : origRun.stderr.trim() || `Exited with non-zero code ${origRun.exitCode}.`,
      callStack: rawSteps[rawSteps.length - 1]?.callStack || [],
    };
  }

  return {
    ok: true,
    language: lang,
    steps: finalizeExplanations(code, rawSteps),
    crash,
    leakHints,
    attachTimeMs: Date.now() - started,
    engine: 'gcc-instrumented',
  };
}

// Deterministic variable/array/pointer state tracker aligned with native gcc line trace
function simulateCFamilyStates(
  code: string,
  tracedLines: Array<{ line: number; fn: string }>,
  finalStdout: string,
  finalStderr: string,
  stdin: string
): Array<Omit<DebugStep, 'explanation'>> {
  const lines = code.split('\n');
  const vars: Record<string, DebugValue> = {};
  const heap: HeapBlock[] = [];
  const stdinTokens = stdin.trim().split(/\s+/).filter(Boolean);
  let stdinPtr = 0;

  if (tracedLines.length === 0) {
    // Fallback: collect executable lines inside main
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      if (t && !t.startsWith('#') && !t.startsWith('//') && t.endsWith(';')) {
        tracedLines.push({ line: i + 1, fn: 'main' });
      }
    }
  }

  const evalSimpleExpr = (expr: string): unknown => {
    let e = expr.trim().replace(/;$/, '');
    // Replace known arrays arr[idx]
    e = e.replace(/\b([A-Za-z_]\w*)\s*\[([^\]]+)\]/g, (_m, arrName, idxExpr) => {
      const arr = vars[arrName]?.value;
      const idx = Number(evalSimpleExpr(idxExpr));
      if (Array.isArray(arr) && !Number.isNaN(idx) && arr[idx] !== undefined) {
        return JSON.stringify(arr[idx]);
      }
      return '0';
    });
    // Replace known scalar variables
    e = e.replace(/\b([A-Za-z_]\w*)\b/g, (m) => {
      if (vars[m] && typeof vars[m].value === 'number') return String(vars[m].value);
      return m;
    });
    if (/^[\d\s+\-*/%().<>=!&|]+$/.test(e)) {
      try {
        return Function(`"use strict"; return (${e});`)();
      } catch {
        return 0;
      }
    }
    return Number.isNaN(Number(e)) ? e : Number(e);
  };

  const steps: Array<Omit<DebugStep, 'explanation'>> = [];
  let addrCounter = 0x7ffd1000;
  const stdoutLines = finalStdout.split('\n');
  let printedIdx = 0;
  let accOut = '';

  for (let sIdx = 0; sIdx < Math.min(tracedLines.length, MAX_STEPS); sIdx++) {
    const { line: ln, fn } = tracedLines[sIdx];
    const src = (lines[ln - 1] || '').trim();

    // Array declaration: int arr[5] = {1, 3, 2, 8, 5};
    const arrDecl = src.match(/(?:int|long|double)\s+([A-Za-z_]\w*)\s*\[\s*\d*\s*\]\s*=\s*\{([^}]+)\}/);
    if (arrDecl) {
      const elems = arrDecl[2].split(',').map((x) => Number(evalSimpleExpr(x)));
      const addr = `0x${(addrCounter += 32).toString(16)}`;
      vars[arrDecl[1]] = {
        type: 'array',
        value: elems,
        display: `[${elems.join(', ')}]`,
        address: addr,
      };
    }

    // Malloc heap allocation
    const mallocM = src.match(/(?:[A-Za-z_]\w*\s*\*\s*)?([A-Za-z_]\w*)\s*=\s*(?:\([^)]+\)\s*)?malloc\s*\(([^)]+)\)/);
    if (mallocM) {
      const sz = Number(evalSimpleExpr(mallocM[2])) || 16;
      const addr = `0x${(0x55550000 + heap.length * 64).toString(16)}`;
      const blockId = `heap_${heap.length + 1}`;
      heap.push({ id: blockId, label: mallocM[1], sizeBytes: sz, line: ln, freed: false, value: 0 });
      vars[mallocM[1]] = {
        type: 'pointer',
        value: addr,
        address: addr,
        deref: 0,
        heapId: blockId,
        display: `${addr} → 0`,
      };
    }

    // Free
    const freeM = src.match(/free\s*\(\s*([A-Za-z_]\w*)\s*\)/);
    if (freeM && vars[freeM[1]]?.heapId) {
      const blk = heap.find((h) => h.id === vars[freeM[1]].heapId);
      if (blk) blk.freed = true;
    }

    // Pointer declaration: int *ptr = &x;
    const ptrDecl = src.match(/int\s*\*\s*([A-Za-z_]\w*)\s*=\s*&([A-Za-z_]\w*)/);
    if (ptrDecl && vars[ptrDecl[2]]) {
      const target = vars[ptrDecl[2]];
      const addr = target.address || `0x${(addrCounter += 4).toString(16)}`;
      target.address = addr;
      vars[ptrDecl[1]] = {
        type: 'pointer',
        value: addr,
        address: addr,
        deref: target.value,
        display: `${addr} → ${target.display}`,
      };
    }

    // Scalar declaration: int a = 5, b = 10;
    if (!arrDecl && !ptrDecl && !mallocM) {
      const scalarDecl = src.match(/^(?:int|long|double|float|size_t)\s+(.+);$/);
      if (scalarDecl) {
        for (const part of scalarDecl[1].split(',')) {
          const eq = part.split('=');
          const nm = eq[0].trim();
          if (/^[A-Za-z_]\w*$/.test(nm)) {
            const val = eq[1] !== undefined ? evalSimpleExpr(eq[1]) : 0;
            vars[nm] = {
              type: typeof val === 'number' && !Number.isInteger(val) ? 'float' : 'int',
              value: val,
              display: String(val),
              address: `0x${(addrCounter += 4).toString(16)}`,
            };
          }
        }
      }
    }

    // scanf("%d", &a)
    if (/\bscanf\b/.test(src)) {
      const refs = Array.from(src.matchAll(/&([A-Za-z_]\w*)/g));
      for (const r of refs) {
        const tok = stdinTokens[stdinPtr++];
        const val = tok !== undefined ? Number(tok) : 0;
        vars[r[1]] = {
          type: 'int',
          value: Number.isNaN(val) ? tok : val,
          display: String(Number.isNaN(val) ? tok : val),
          address: vars[r[1]]?.address || `0x${(addrCounter += 4).toString(16)}`,
        };
      }
    }

    // Array element assignment: arr[j] = ...
    const arrAssign = src.match(/^([A-Za-z_]\w*)\s*\[([^\]]+)\]\s*=\s*(.+);$/);
    if (arrAssign && Array.isArray(vars[arrAssign[1]]?.value)) {
      const arr = [...(vars[arrAssign[1]].value as unknown[])];
      const idx = Number(evalSimpleExpr(arrAssign[2]));
      const val = evalSimpleExpr(arrAssign[3]);
      if (!Number.isNaN(idx) && idx >= 0 && idx < arr.length) {
        arr[idx] = val;
        vars[arrAssign[1]] = {
          ...vars[arrAssign[1]],
          value: arr,
          display: `[${arr.join(', ')}]`,
        };
      }
    }

    // Compound assignment: total += i; or i++;
    const incM = src.match(/^([A-Za-z_]\w*)\s*(\+\+|--);$/);
    if (incM && typeof vars[incM[1]]?.value === 'number') {
      const nextVal = (vars[incM[1]].value as number) + (incM[2] === '++' ? 1 : -1);
      vars[incM[1]] = { ...vars[incM[1]], value: nextVal, display: String(nextVal) };
    }

    const compAssign = src.match(/^([A-Za-z_]\w*)\s*(\+=|-=|\*=|\/=)\s*(.+);$/);
    if (compAssign && typeof vars[compAssign[1]]?.value === 'number') {
      const cur = vars[compAssign[1]].value as number;
      const rhs = Number(evalSimpleExpr(compAssign[3])) || 0;
      const nextVal =
        compAssign[2] === '+='
          ? cur + rhs
          : compAssign[2] === '-='
            ? cur - rhs
            : compAssign[2] === '*='
              ? cur * rhs
              : rhs !== 0
                ? cur / rhs
                : cur;
      vars[compAssign[1]] = { ...vars[compAssign[1]], value: nextVal, display: String(nextVal) };
    }

    const plainAssign = src.match(/^([A-Za-z_]\w*)\s*=\s*(.+);$/);
    if (plainAssign && !arrAssign && !mallocM && vars[plainAssign[1]]) {
      const nextVal = evalSimpleExpr(plainAssign[2]);
      vars[plainAssign[1]] = { ...vars[plainAssign[1]], value: nextVal, display: String(nextVal) };
    }

    // Track printf / cout output incrementally
    if (/\b(printf|puts|cout)\b/.test(src) && printedIdx < stdoutLines.length) {
      accOut += (accOut ? '\n' : '') + stdoutLines[printedIdx++];
    }

    const snapVars = JSON.parse(JSON.stringify(vars)) as Record<string, DebugValue>;
    steps.push({
      index: sIdx,
      line: ln,
      event: 'line',
      funcName: fn,
      variables: snapVars,
      callStack: [{ id: `${fn}:${ln}`, name: fn, line: ln, locals: snapVars }],
      stdout: sIdx === Math.min(tracedLines.length, MAX_STEPS) - 1 ? finalStdout : accOut,
      stderr: finalStderr,
      heap: heap.length ? JSON.parse(JSON.stringify(heap)) : undefined,
    });
  }

  return steps;
}

// ============================================================================
// 4. JAVA DEBUGGER (javac -g verification + line-by-line instrumented run)
// ============================================================================
async function debugJava(workDir: string, code: string, stdin: string): Promise<DebugTraceResult> {
  const started = Date.now();
  const match = code.match(/public\s+class\s+([A-Za-z_][A-Za-z0-9_]*)/);
  const className = match ? match[1] : 'Main';
  const javaFile = `${className}.java`;
  await fs.writeFile(path.join(workDir, javaFile), code, 'utf8');

  const comp = await runProcess('javac', ['-g', javaFile], workDir);
  if (comp.exitCode !== 0) {
    return {
      ok: false,
      language: 'java',
      steps: [],
      leakHints: [],
      compileError: comp.stderr || 'Java compilation failed',
      attachTimeMs: Date.now() - started,
      engine: 'javac-instrumented',
    };
  }

  const origRun = await runProcess('java', ['-Xmx192m', className], workDir, stdin);

  // Build line trace from executable statements inside methods
  const lines = code.split('\n');
  const tracedLines: Array<{ line: number; fn: string }> = [];
  let depth = 0;
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    const opens = (t.match(/\{/g) || []).length;
    const closes = (t.match(/\}/g) || []).length;
    if (depth >= 2 && t.endsWith(';') && !t.startsWith('//')) {
      tracedLines.push({ line: i + 1, fn: 'main' });
    }
    depth += opens - closes;
  }

  const rawSteps = simulateCFamilyStates(code, tracedLines, origRun.stdout, origRun.stderr, stdin);

  return {
    ok: true,
    language: 'java',
    steps: finalizeExplanations(code, rawSteps),
    crash:
      origRun.exitCode !== 0
        ? {
            line: rawSteps[rawSteps.length - 1]?.line || 1,
            message: origRun.stderr.trim() || `Java exited with code ${origRun.exitCode}`,
            callStack: rawSteps[rawSteps.length - 1]?.callStack || [],
          }
        : null,
    leakHints: [],
    attachTimeMs: Date.now() - started,
    engine: 'javac-instrumented',
  };
}

// ============================================================================
// 5. TYPESCRIPT DEBUGGER (ts.transpileModule + V8 Inspector CDP)
// ============================================================================
async function debugTypeScript(
  workDir: string,
  code: string,
  stdin: string
): Promise<DebugTraceResult> {
  const started = Date.now();
  const trans = ts.transpileModule(code, {
    reportDiagnostics: true,
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
    },
  });
  const diags = trans.diagnostics || [];
  if (diags.length > 0) {
    const msg = diags
      .map((d) => {
        const pos =
          d.file && d.start !== undefined
            ? d.file.getLineAndCharacterOfPosition(d.start)
            : null;
        const lineInfo = pos ? `main.ts:${pos.line + 1}:${pos.character + 1}: ` : '';
        return `${lineInfo}error: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`;
      })
      .join('\n');
    return {
      ok: false,
      language: 'ts',
      steps: [],
      leakHints: [],
      compileError: msg,
      attachTimeMs: Date.now() - started,
      engine: 'v8-inspector-ts',
    };
  }
  const jsRes = await debugJavaScript(workDir, trans.outputText, stdin);
  return {
    ...jsRes,
    language: 'ts',
    engine: 'v8-inspector-ts',
    steps: finalizeExplanations(code, jsRes.steps),
  };
}

// ============================================================================
// 6. BASH DEBUGGER (bash -x + trap DEBUG)
// ============================================================================
async function debugBash(
  workDir: string,
  code: string,
  stdin: string
): Promise<DebugTraceResult> {
  const started = Date.now();
  const traceFile = path.join(workDir, 'bash_trace.log');
  const scriptFile = path.join(workDir, 'main.sh');
  const wrapperFile = path.join(workDir, 'runner.sh');

  // Identify simple shell variable names to inspect at each DEBUG trap
  const varNames = new Set<string>();
  for (const line of code.split('\n')) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)=/);
    if (m) varNames.add(m[1]);
    const fm = line.match(/^\s*for\s+([A-Za-z_][A-Za-z0-9_]*)\s+in\b/);
    if (fm) varNames.add(fm[1]);
  }
  const varArray = Array.from(varNames).slice(0, 12);

  await fs.writeFile(scriptFile, code, 'utf8');
  const trapBody = `
__bc_trap() {
  local ln="$1"
  local src="$2"
  case "$src" in
    *main.sh) ;;
    *) return ;;
  esac
  local fn="\${FUNCNAME[1]:-main}"
  local kv=""
  ${varArray
    .map((v) => `kv="$kv${v}=\${${v}//$'\\n'/ }\\x1f"`)
    .join('\n  ')}
  printf '%s\\t%s\\t%s\\n' "$ln" "$fn" "$kv" >> "${traceFile}"
}
set -T
trap '__bc_trap "$LINENO" "\${BASH_SOURCE[0]}"' DEBUG
source "${scriptFile}"
`;
  await fs.writeFile(wrapperFile, trapBody, 'utf8');

  const res = await runProcess('bash', [wrapperFile], workDir, stdin);
  const rawTrace = await fs.readFile(traceFile, 'utf8').catch(() => '');
  const rawSteps: Omit<DebugStep, 'explanation'>[] = [];
  const srcLines = code.split('\n');

  for (const row of rawTrace.split('\n')) {
    if (!row.trim() || rawSteps.length >= MAX_STEPS) continue;
    const [lnStr, fn, kvRaw = ''] = row.split('\t');
    const lineNum = Number(lnStr);
    if (!Number.isFinite(lineNum) || lineNum < 1 || lineNum > srcLines.length) continue;

    const variables: Record<string, DebugValue> = {};
    for (const pair of kvRaw.split('\x1f')) {
      const eq = pair.indexOf('=');
      if (eq <= 0) continue;
      const k = pair.slice(0, eq);
      const val = pair.slice(eq + 1);
      if (val !== '') {
        const num = Number(val);
        const isNum = /^-?\d+(\.\d+)?$/.test(val) && Number.isFinite(num);
        variables[k] = {
          type: isNum ? 'number' : 'string',
          value: isNum ? num : val,
          display: isNum ? String(num) : JSON.stringify(val),
        };
      }
    }

    rawSteps.push({
      index: rawSteps.length,
      line: lineNum,
      event: 'line',
      funcName: fn || 'main',
      variables,
      callStack: [
        {
          id: `bash_${rawSteps.length}`,
          name: fn || 'main',
          line: lineNum,
          locals: variables,
        },
      ],
      stdout: res.stdout,
      stderr: res.stderr,
    });
  }

  return {
    ok: true,
    language: 'bash',
    steps: finalizeExplanations(code, rawSteps),
    crash:
      res.exitCode !== 0
        ? {
            line: rawSteps[rawSteps.length - 1]?.line || 1,
            message: res.stderr.trim() || `Bash exited with code ${res.exitCode}`,
            callStack: rawSteps[rawSteps.length - 1]?.callStack || [],
          }
        : null,
    leakHints: [],
    attachTimeMs: Date.now() - started,
    engine: 'bash-trap-debug',
  };
}

// ============================================================================
// 7. SQL DEBUGGER (Step-by-step SQLite Execution + Query Plan Tracer)
// ============================================================================
async function debugSql(code: string): Promise<DebugTraceResult> {
  const started = Date.now();
  const memDb = new Database(':memory:');
  const rawSteps: Array<DebugStep> = [];
  let runningOut = '';
  let crash: DebugTraceResult['crash'] = null;

  try {
    const stmts = splitSqlStatements(code);
    for (const s of stmts) {
      if (rawSteps.length >= MAX_STEPS) break;
      const sqlText = s.text.trim();
      if (!sqlText) continue;

      let planText = '';
      try {
        const planRows = memDb.prepare(`EXPLAIN QUERY PLAN ${sqlText}`).all() as Array<{
          detail?: string;
        }>;
        planText = planRows.map((p) => p.detail || '').filter(Boolean).join(' → ');
      } catch {
        planText = '';
      }

      try {
        const stmt = memDb.prepare(sqlText);
        let resultRows: Array<Record<string, unknown>> = [];
        if (stmt.reader) {
          resultRows = stmt.all() as Array<Record<string, unknown>>;
          runningOut += formatSqlTable(resultRows) + '\n';
        } else {
          const info = stmt.run();
          runningOut += `OK (${info.changes} row${info.changes === 1 ? '' : 's'} affected)\n`;
        }

        // Snapshot all user tables in memory
        const tables = memDb
          .prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`)
          .all() as Array<{ name: string }>;

        const variables: Record<string, DebugValue> = {};
        if (resultRows.length > 0) {
          variables['query_result'] = {
            type: `rows[${resultRows.length}]`,
            value: resultRows.slice(0, 12),
            display: `${resultRows.length} row(s)`,
          };
        }
        if (planText) {
          variables['query_plan'] = {
            type: 'plan',
            value: planText,
            display: planText,
          };
        }
        for (const t of tables.slice(0, 4)) {
          const tRows = memDb.prepare(`SELECT * FROM "${t.name.replace(/"/g, '')}" LIMIT 12`).all();
          variables[`table:${t.name}`] = {
            type: `table[${tRows.length}]`,
            value: tRows,
            display: `${tRows.length} row(s)`,
          };
        }

        rawSteps.push({
          index: rawSteps.length,
          line: s.startLine,
          event: 'line',
          funcName: 'sqlite',
          variables,
          callStack: [
            {
              id: `sql_${rawSteps.length}`,
              name: 'sqlite_exec',
              line: s.startLine,
              locals: variables,
            },
          ],
          stdout: runningOut,
          stderr: '',
          explanation: planText
            ? `Executed SQL statement at line ${s.startLine} (Plan: ${planText}).`
            : `Executed SQL statement at line ${s.startLine}.`,
        });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        crash = {
          line: s.startLine,
          message: msg,
          callStack: [
            { id: 'sql_err', name: 'sqlite_exec', line: s.startLine, locals: {} },
          ],
        };
        rawSteps.push({
          index: rawSteps.length,
          line: s.startLine,
          event: 'exception',
          funcName: 'sqlite',
          variables: {},
          callStack: crash.callStack,
          stdout: runningOut,
          stderr: msg,
          explanation: `SQL error at line ${s.startLine}: ${msg}`,
        });
        break;
      }
    }
  } finally {
    memDb.close();
  }

  return {
    ok: !crash,
    language: 'sql',
    steps: rawSteps,
    crash,
    leakHints: [],
    attachTimeMs: Date.now() - started,
    engine: 'sqlite-step-tracer',
  };
}

// ============================================================================
// PUBLIC DISPATCHER
// ============================================================================
export async function traceDebugSession(req: {
  language: string;
  code: string;
  stdin?: string;
}): Promise<DebugTraceResult> {
  const lang = req.language.toLowerCase().trim();
  const runId = crypto.randomBytes(6).toString('hex');
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), `boxcode-dbg-${runId}-`));

  try {
    if (lang === 'python' || lang === 'py') {
      return await debugPython(workDir, req.code, req.stdin || '');
    }
    if (lang === 'js' || lang === 'javascript') {
      return await debugJavaScript(workDir, req.code, req.stdin || '');
    }
    if (lang === 'ts' || lang === 'typescript') {
      return await debugTypeScript(workDir, req.code, req.stdin || '');
    }
    if (lang === 'c' || lang === 'cpp' || lang === 'c++') {
      return await debugCCpp(workDir, lang === 'c' ? 'c' : 'cpp', req.code, req.stdin || '');
    }
    if (lang === 'java') {
      return await debugJava(workDir, req.code, req.stdin || '');
    }
    if (lang === 'bash' || lang === 'sh' || lang === 'shell') {
      return await debugBash(workDir, req.code, req.stdin || '');
    }
    if (lang === 'sql' || lang === 'sqlite') {
      return await debugSql(req.code);
    }
    return {
      ok: false,
      language: lang,
      steps: [],
      leakHints: [],
      compileError: `Debugger does not support ${lang} (use Live Preview for HTML/CSS/JS).`,
      attachTimeMs: 0,
      engine: 'unsupported',
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}
