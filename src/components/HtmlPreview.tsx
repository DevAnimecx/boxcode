import React, { useEffect, useState } from 'react';
import { RefreshCw, Terminal, Trash2 } from 'lucide-react';

interface HtmlPreviewProps {
  htmlCode: string;
  cssCode: string;
  jsCode: string;
}

interface ConsoleEntry {
  level: 'log' | 'warn' | 'error';
  text: string;
}

export function HtmlPreview({ htmlCode, cssCode, jsCode }: HtmlPreviewProps) {
  const [srcDoc, setSrcDoc] = useState('');
  const [logs, setLogs] = useState<ConsoleEntry[]>([]);
  const [showConsole, setShowConsole] = useState(false);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const timer = setTimeout(() => {
      const safeJs = jsCode.replace(/<\/script>/gi, '<\\/script>');
      const doc = `<!doctype html>
<html>
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <style>${cssCode}</style>
  </head>
  <body>
    ${htmlCode}
    <script>
      (function () {
        const send = (level, args) => {
          try {
            parent.postMessage({
              __boxcode_console: true,
              level,
              text: args.map((a) => typeof a === 'object' ? JSON.stringify(a) : String(a)).join(' ')
            }, '*');
          } catch (e) {}
        };
        const origLog = console.log;
        const origWarn = console.warn;
        const origErr = console.error;
        console.log = (...args) => { send('log', args); origLog.apply(console, args); };
        console.warn = (...args) => { send('warn', args); origWarn.apply(console, args); };
        console.error = (...args) => { send('error', args); origErr.apply(console, args); };
        window.addEventListener('error', (ev) => send('error', [ev.message]));
      })();
    </script>
    <script>${safeJs}</script>
  </body>
</html>`;
      setLogs([]);
      setSrcDoc(doc);
    }, 500);

    return () => clearTimeout(timer);
  }, [htmlCode, cssCode, jsCode, nonce]);

  useEffect(() => {
    const onMsg = (ev: MessageEvent) => {
      if (ev.data && ev.data.__boxcode_console) {
        setLogs((prev) => [...prev.slice(-49), { level: ev.data.level, text: ev.data.text }]);
      }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, []);

  return (
    <div
      className="flex flex-col h-full w-full overflow-hidden"
      style={{ backgroundColor: 'var(--bc-surface)' }}
    >
      <div
        className="flex items-center justify-between px-3 py-2 border-b text-xs shrink-0"
        style={{ borderColor: 'var(--bc-border)', color: 'var(--bc-text-secondary)' }}
      >
        <div className="flex items-center gap-2">
          <span className="inline-block w-2 h-2 rounded-full bg-[#34D399]" />
          <span className="font-medium" style={{ color: 'var(--bc-text)' }}>
            Live Preview
          </span>
          <span>· auto 500ms</span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowConsole((v) => !v)}
            className="flex items-center gap-1 px-2 py-1 rounded-md border text-xs"
            style={{
              borderColor: 'var(--bc-border)',
              color: logs.length > 0 ? 'var(--bc-text)' : 'var(--bc-text-secondary)',
            }}
          >
            <Terminal className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Console{logs.length > 0 ? ` (${logs.length})` : ''}</span>
          </button>
          <button
            type="button"
            onClick={() => setNonce((n) => n + 1)}
            aria-label="Reload preview"
            className="p-1.5 rounded-md border"
            style={{ borderColor: 'var(--bc-border)', color: 'var(--bc-text-secondary)' }}
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      <iframe
        title="Box Code Live HTML Preview"
        sandbox="allow-scripts"
        srcDoc={srcDoc}
        className="flex-1 w-full bg-white border-0"
      />

      {showConsole && (
        <div
          className="h-36 border-t flex flex-col shrink-0"
          style={{
            borderColor: 'var(--bc-border)',
            backgroundColor: 'var(--bc-bg)',
          }}
        >
          <div
            className="flex items-center justify-between px-3 py-1 border-b text-xs"
            style={{ borderColor: 'var(--bc-border)', color: 'var(--bc-text-secondary)' }}
          >
            <span>Console</span>
            <button
              type="button"
              onClick={() => setLogs([])}
              className="flex items-center gap-1 hover:opacity-80"
            >
              <Trash2 className="w-3 h-3" strokeWidth={1.5} />
              Clear
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-2 font-mono-code text-xs space-y-1">
            {logs.length === 0 ? (
              <div style={{ color: 'var(--bc-text-secondary)' }}>No console output yet.</div>
            ) : (
              logs.map((entry, idx) => (
                <div
                  key={idx}
                  style={{
                    color:
                      entry.level === 'error'
                        ? 'var(--bc-error)'
                        : entry.level === 'warn'
                          ? '#FBBF24'
                          : 'var(--bc-text)',
                  }}
                >
                  {entry.text}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
