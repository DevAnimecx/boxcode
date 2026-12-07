// In-browser Offline JS & Optional Pyodide Python Runner
import type { RunHistoryItem } from '../store/useEditorStore';

interface PyodideInstance {
  runPythonAsync: (code: string) => Promise<unknown>;
  setStdout: (opts: { batched: (msg: string) => void }) => void;
  setStderr: (opts: { batched: (msg: string) => void }) => void;
}

let pyodidePromise: Promise<PyodideInstance> | null = null;

export async function loadOfflinePyodide(): Promise<PyodideInstance> {
  if (!pyodidePromise) {
    pyodidePromise = (async () => {
      const pyodideUrl = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.mjs';
      const mod = await import(/* @vite-ignore */ pyodideUrl);
      const py = await mod.loadPyodide({
        indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/',
      });
      return py as PyodideInstance;
    })();
  }
  return pyodidePromise;
}

export async function runOfflineCode(
  language: string,
  code: string
): Promise<RunHistoryItem | null> {
  const started = performance.now();

  if (language === 'js') {
    let stdout = '';
    let stderr = '';
    let exitCode = 0;

    const fakeConsole = {
      log: (...args: unknown[]) => {
        stdout += args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ') + '\n';
      },
      error: (...args: unknown[]) => {
        stderr += args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ') + '\n';
      },
      warn: (...args: unknown[]) => {
        stdout += args.map((a) => (typeof a === 'object' ? JSON.stringify(a) : String(a))).join(' ') + '\n';
      },
    };

    try {
      const fn = new Function('console', code);
      fn(fakeConsole);
    } catch (err) {
      stderr += (err instanceof Error ? err.stack || err.message : String(err)) + '\n';
      exitCode = 1;
    }

    return {
      id: `off_${Date.now()}`,
      stdout,
      stderr,
      exitCode,
      execTimeMs: Math.max(1, Math.round(performance.now() - started)),
      timestamp: Date.now(),
      stage: 'run',
      stdinUsed: '',
    };
  }

  if (language === 'python') {
    try {
      const py = await loadOfflinePyodide();
      let stdout = '';
      let stderr = '';
      let exitCode = 0;
      py.setStdout({ batched: (msg) => { stdout += msg + '\n'; } });
      py.setStderr({ batched: (msg) => { stderr += msg + '\n'; } });
      try {
        await py.runPythonAsync(code);
      } catch (err) {
        stderr += (err instanceof Error ? err.message : String(err)) + '\n';
        exitCode = 1;
      }
      return {
        id: `off_${Date.now()}`,
        stdout,
        stderr,
        exitCode,
        execTimeMs: Math.max(1, Math.round(performance.now() - started)),
        timestamp: Date.now(),
        stage: 'run',
        stdinUsed: '',
      };
    } catch {
      return null;
    }
  }

  return null;
}
