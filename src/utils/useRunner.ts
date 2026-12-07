import { useCallback, useRef, useState } from 'react';
import { useAuthStore } from '../store/useAuthStore';
import type { RunHistoryItem } from '../store/useEditorStore';

export function useCodeRunner() {
  const [isRunning, setIsRunning] = useState(false);
  const [runPhase, setRunPhase] = useState<'idle' | 'compiling' | 'running'>('idle');
  const [liveStdout, setLiveStdout] = useState('');
  const [liveStderr, setLiveStderr] = useState('');
  const [feedback, setFeedback] = useState<'idle' | 'success' | 'error'>('idle');
  const feedbackTimerRef = useRef<number | null>(null);

  const triggerFeedback = useCallback((kind: 'success' | 'error') => {
    setFeedback(kind);
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      try {
        navigator.vibrate(kind === 'success' ? 25 : [30, 50, 30]);
      } catch {
        // ignore vibration restrictions
      }
    }
    if (feedbackTimerRef.current) window.clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = window.setTimeout(() => setFeedback('idle'), 500);
  }, []);

  const maybeNotifyBackground = useCallback((exitCode: number) => {
    if (
      typeof document !== 'undefined' &&
      document.hidden &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      new Notification('Box Code — Your code is ready', {
        body: exitCode === 0 ? 'Execution finished successfully (exit 0).' : `Finished with exit code ${exitCode}.`,
        icon: '/icon.svg',
      });
    }
  }, []);

  const run = useCallback(
    async (params: {
      language: string;
      code: string;
      stdin: string;
      onDone?: (item: RunHistoryItem) => void;
    }): Promise<RunHistoryItem> => {
      setIsRunning(true);
      setRunPhase('running');
      setLiveStdout('');
      setLiveStderr('');

      const runId = `run_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;

      const finalize = (res: {
        stdout: string;
        stderr: string;
        exitCode: number;
        execTimeMs: number;
        stage: 'compile' | 'run';
      }): RunHistoryItem => {
        const item: RunHistoryItem = {
          id: runId,
          stdout: res.stdout,
          stderr: res.stderr,
          exitCode: res.exitCode,
          execTimeMs: res.execTimeMs,
          timestamp: Date.now(),
          stage: res.stage,
          stdinUsed: params.stdin,
        };
        setIsRunning(false);
        setRunPhase('idle');
        triggerFeedback(res.exitCode === 0 ? 'success' : 'error');
        maybeNotifyBackground(res.exitCode);
        params.onDone?.(item);
        return item;
      };

      // Try WebSocket streaming first; fall back to HTTP POST /api/execute if WS fails
      try {
        const result = await new Promise<{
          stdout: string;
          stderr: string;
          exitCode: number;
          execTimeMs: number;
          stage: 'compile' | 'run';
        }>((resolve, reject) => {
          const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
          const ws = new WebSocket(`${proto}//${window.location.host}/ws/execute`);
          let accStdout = '';
          let accStderr = '';
          let settled = false;

          const timeout = window.setTimeout(() => {
            if (!settled) {
              settled = true;
              ws.close();
              reject(new Error('WS timeout'));
            }
          }, 15_000);

          ws.onopen = () => {
            const authToken = useAuthStore.getState().accessToken || undefined;
            ws.send(
              JSON.stringify({
                type: 'run',
                runId,
                language: params.language,
                code: params.code,
                stdin: params.stdin,
                authToken,
              })
            );
          };

          ws.onmessage = (ev) => {
            try {
              const msg = JSON.parse(ev.data);
              if (msg.runId && msg.runId !== runId) return;
              if (msg.type === 'phase') {
                setRunPhase(msg.phase);
              } else if (msg.type === 'stdout') {
                accStdout += msg.chunk;
                setLiveStdout(accStdout);
              } else if (msg.type === 'stderr') {
                accStderr += msg.chunk;
                setLiveStderr(accStderr);
              } else if (msg.type === 'done') {
                settled = true;
                window.clearTimeout(timeout);
                ws.close();
                resolve({
                  stdout: msg.stdout ?? accStdout,
                  stderr: msg.stderr ?? accStderr,
                  exitCode: msg.exitCode ?? 0,
                  execTimeMs: msg.execTimeMs ?? 0,
                  stage: msg.stage ?? 'run',
                });
              } else if (msg.type === 'error') {
                settled = true;
                window.clearTimeout(timeout);
                ws.close();
                reject(new Error(msg.message || 'WS execution error'));
              }
            } catch {
              // ignore
            }
          };

          ws.onerror = () => {
            if (!settled) {
              settled = true;
              window.clearTimeout(timeout);
              ws.close();
              reject(new Error('WS connection failed'));
            }
          };
        });

        return finalize(result);
      } catch {
        // Fallback HTTP execution
        try {
          const authHeaders = useAuthStore.getState().authHeaders();
          const res = await fetch('/api/execute', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', ...authHeaders },
            credentials: 'include',
            body: JSON.stringify({
              language: params.language,
              code: params.code,
              stdin: params.stdin,
            }),
          });
          const data = await res.json();
          return finalize({
            stdout: data.stdout || '',
            stderr: data.stderr || data.error || '',
            exitCode: data.exitCode ?? (res.ok ? 0 : 1),
            execTimeMs: data.execTimeMs ?? 0,
            stage: data.stage ?? 'run',
          });
        } catch {
          return finalize({
            stdout: '',
            stderr: navigator.onLine
              ? 'Could not reach execution server.'
              : 'You are offline. Editing works offline — connect to run code.',
            exitCode: 1,
            execTimeMs: 0,
            stage: 'run',
          });
        }
      }
    },
    [maybeNotifyBackground, triggerFeedback]
  );

  return {
    isRunning,
    runPhase,
    liveStdout,
    liveStderr,
    feedback,
    run,
  };
}
