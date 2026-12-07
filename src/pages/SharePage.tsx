import React, { useEffect, useState } from 'react';
import { Bug, Check, Code2, Copy, Folder, GitFork, Play, SkipBack, SkipForward, Terminal } from 'lucide-react';
import { CodeEditor } from '../components/CodeEditor';
import { DebugVisualizer } from '../components/DebugVisualizer';
import { HtmlPreview } from '../components/HtmlPreview';
import { WorkspacePickerModal } from '../components/WorkspacePickerModal';
import { LANGUAGES, type LanguageId } from '../data/languages';
import type { DebugTraceResult } from '../store/useDebugStore';
import { resolveTheme, useEditorStore } from '../store/useEditorStore';
import { Link, navigate } from '../utils/router';

interface ShareData {
  id: string;
  title: string;
  language: LanguageId;
  code: string;
  htmlCode: string;
  cssCode: string;
  jsCode: string;
  stdout: string;
  stderr: string;
  exitCode: number | null;
  execTimeMs: number | null;
  debugTrace?: DebugTraceResult | null;
  debugStep?: number | null;
  parentShareId?: string | null;
  expectedStdout?: string | null;
  isBugHunt?: boolean;
  forkPassed?: boolean | null;
  forks?: Array<{
    id: string;
    title: string;
    stdout: string;
    exit_code: number | null;
    fork_passed: number | null;
    created_at: number;
  }>;
  createdAt: number;
  expiresAt: number;
  views: number;
}

export function SharePage({ shareId, isEmbed = false }: { shareId: string; isEmbed?: boolean }) {
  const { theme, fontSize, forkSnippet } = useEditorStore();
  const resolvedTheme = resolveTheme(theme);

  const [data, setData] = useState<ShareData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedEmbed, setCopiedEmbed] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [showSaveWs, setShowSaveWs] = useState(false);
  const [savedWs, setSavedWs] = useState(false);
  const [webTab, setWebTab] = useState<'html' | 'css' | 'js'>('html');
  const [mobilePane, setMobilePane] = useState<'code' | 'output'>('code');
  const [debugStepIdx, setDebugStepIdx] = useState<number>(0);

  useEffect(() => {
    let active = true;
    fetch(`/api/share/${encodeURIComponent(shareId)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('Shared snippet not found or expired.');
        return res.json();
      })
      .then((json: ShareData) => {
        if (!active) return;
        setData(json);
        if (json.debugTrace && json.debugTrace.steps?.length) {
          const urlStep = Number(new URLSearchParams(window.location.search).get('step'));
          const initial = Number.isFinite(urlStep) && urlStep >= 1
            ? Math.min(json.debugTrace.steps.length - 1, urlStep - 1)
            : typeof json.debugStep === 'number'
              ? Math.max(0, Math.min(json.debugTrace.steps.length - 1, json.debugStep))
              : 0;
          setDebugStepIdx(initial);
          setMobilePane('output');
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      });
    return () => {
      active = false;
    };
  }, [shareId]);

  const handleFork = () => {
    if (!data) return;
    forkSnippet({
      language: LANGUAGES[data.language] ? data.language : 'c',
      title: `${data.title} (fork)`,
      code: data.code,
      htmlCode: data.htmlCode,
      cssCode: data.cssCode,
      jsCode: data.jsCode,
      parentShareId: data.id,
      expectedStdout: data.expectedStdout || undefined,
    });
    navigate('/editor');
  };

  const copyEmbed = async () => {
    const snippet = `<iframe src="${window.location.origin}/embed/${shareId}" width="100%" height="460" style="border:0;border-radius:12px;overflow:hidden;" loading="lazy"></iframe>`;
    try {
      await navigator.clipboard.writeText(snippet);
      setCopiedEmbed(true);
      setTimeout(() => setCopiedEmbed(false), 1800);
    } catch {
      // ignore
    }
  };

  if (error) {
    return (
      <div
        className="min-h-screen flex flex-col items-center justify-center p-6 text-center gap-4"
        style={{ backgroundColor: 'var(--bc-bg)', color: 'var(--bc-text)' }}
      >
        <p className="text-sm font-medium">{error}</p>
        <Link
          to="/editor"
          className="px-4 py-2 rounded-lg text-xs font-semibold text-white"
          style={{ backgroundColor: 'var(--bc-primary)' }}
        >
          Open Editor
        </Link>
      </div>
    );
  }

  if (!data) {
    return (
      <div
        className="min-h-screen flex items-center justify-center text-xs"
        style={{ backgroundColor: 'var(--bc-bg)', color: 'var(--bc-text-secondary)' }}
      >
        Loading shared code...
      </div>
    );
  }

  const meta = LANGUAGES[data.language] || LANGUAGES.c;
  const isWeb = meta.isWebPreview;
  const debugSteps = data.debugTrace?.steps || [];
  const hasDebugTrace = !isWeb && debugSteps.length > 0;
  const currDebugStep = hasDebugTrace ? debugSteps[debugStepIdx] : undefined;

  const copyCode = async () => {
    if (!data) return;
    const text = isWeb
      ? webTab === 'html'
        ? data.htmlCode
        : webTab === 'css'
          ? data.cssCode
          : data.jsCode
      : data.code;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="h-[100dvh] flex flex-col overflow-hidden animate-bc-fade"
      style={{ backgroundColor: 'var(--bc-bg)', color: 'var(--bc-text)' }}
    >
      {/* Clean Share Header */}
      <header
        className="h-12 px-3 sm:px-4 border-b flex items-center justify-between gap-2 shrink-0"
        style={{ backgroundColor: 'var(--bc-surface)', borderColor: 'var(--bc-border)' }}
      >
        <div className="flex items-center gap-2 min-w-0">
          <Link
            to="/"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-white shrink-0"
            style={{ backgroundColor: 'var(--bc-primary)' }}
          >
            <Play className="w-3.5 h-3.5" strokeWidth={1.8} />
          </Link>
          <span className="font-mono-code text-xs px-2 py-0.5 rounded bg-[#4F46E5]/15 text-[#818CF8] shrink-0">
            {meta.shortLabel}
          </span>
          <span className="text-xs sm:text-sm font-medium truncate">{data.title}</span>
          {!isEmbed && (
            <span className="hidden sm:inline text-xs shrink-0" style={{ color: 'var(--bc-text-secondary)' }}>
              · {data.views} views
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={copyCode}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border active:scale-95 transition-transform"
            style={{ borderColor: 'var(--bc-border-strong)', color: 'var(--bc-text-secondary)' }}
            aria-label="Copy code"
          >
            {copiedCode ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Copy className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{copiedCode ? 'Copied' : 'Copy'}</span>
          </button>
          {!isEmbed && (
            <button
              type="button"
              onClick={copyEmbed}
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs border"
              style={{ borderColor: 'var(--bc-border-strong)', color: 'var(--bc-text-secondary)' }}
            >
              {copiedEmbed ? <Check className="w-3.5 h-3.5 text-[#34D399]" /> : <Code2 className="w-3.5 h-3.5" />}
              {copiedEmbed ? 'Embed Copied' : 'Embed'}
            </button>
          )}
          {!isEmbed && (
            <button
              type="button"
              onClick={() => setShowSaveWs(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs border active:scale-95 transition-transform"
              style={{ borderColor: 'rgba(245,158,11,0.45)', color: '#FBBF24' }}
              title="Save snippet to Local Workspace (Shared folder)"
            >
              <Folder className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{savedWs ? 'Saved!' : 'Save WS'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleFork}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-white active:scale-95 transition-transform"
            style={{ backgroundColor: 'var(--bc-primary)' }}
          >
            <GitFork className="w-3.5 h-3.5" strokeWidth={1.5} />
            <span>Fork</span>
            <span className="hidden sm:inline">to Editor</span>
          </button>
        </div>
      </header>

      {/* Mobile Segmented Switcher */}
      <div
        className="md:hidden grid grid-cols-2 p-1.5 gap-1.5 border-b shrink-0"
        style={{ backgroundColor: 'var(--bc-surface)', borderColor: 'var(--bc-border)' }}
      >
        <button
          type="button"
          onClick={() => setMobilePane('code')}
          className="py-1.5 rounded-lg text-xs font-semibold"
          style={{
            backgroundColor: mobilePane === 'code' ? 'var(--bc-primary)' : 'var(--bc-bg)',
            color: mobilePane === 'code' ? '#fff' : 'var(--bc-text-secondary)',
          }}
        >
          Code
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('output')}
          className="py-1.5 rounded-lg text-xs font-semibold"
          style={{
            backgroundColor: mobilePane === 'output' ? 'var(--bc-primary)' : 'var(--bc-bg)',
            color: mobilePane === 'output' ? '#fff' : 'var(--bc-text-secondary)',
          }}
        >
          {isWeb ? 'Live Preview' : hasDebugTrace ? `Debug (${debugStepIdx + 1}/${debugSteps.length})` : 'Output'}
        </button>
      </div>

      {/* Code + Output */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row">
        <div
          className={`${
            mobilePane === 'code' ? 'flex-1' : 'hidden'
          } md:flex md:w-3/5 min-h-0 flex-col md:border-r`}
          style={{ borderColor: 'var(--bc-border)' }}
        >
          {isWeb && (
            <div
              className="flex items-center gap-1 px-3 py-1.5 border-b shrink-0"
              style={{ backgroundColor: 'var(--bc-surface)', borderColor: 'var(--bc-border)' }}
            >
              {(['html', 'css', 'js'] as const).map((sub) => (
                <button
                  key={sub}
                  type="button"
                  onClick={() => setWebTab(sub)}
                  className="px-2.5 py-1 rounded-md text-xs font-mono-code uppercase"
                  style={{
                    backgroundColor: webTab === sub ? 'var(--bc-primary)' : 'transparent',
                    color: webTab === sub ? '#fff' : 'var(--bc-text-secondary)',
                  }}
                >
                  {sub}
                </button>
              ))}
            </div>
          )}
          <div className="flex-1 min-h-0">
            <CodeEditor
              value={
                isWeb
                  ? webTab === 'html'
                    ? data.htmlCode
                    : webTab === 'css'
                      ? data.cssCode
                      : data.jsCode
                  : data.code
              }
              language={
                isWeb
                  ? webTab === 'html'
                    ? 'html-only'
                    : webTab === 'css'
                      ? 'css'
                      : 'js'
                  : data.language
              }
              theme={resolvedTheme}
              fontSize={fontSize}
              readOnly
              debugLine={currDebugStep?.line ?? null}
              inlineValues={
                currDebugStep
                  ? Object.fromEntries(
                      Object.entries(currDebugStep.variables)
                        .filter(([k]) => !k.startsWith('__'))
                        .map(([k, v]) => [k, v.display])
                    )
                  : undefined
              }
            />
          </div>
        </div>

        <div
          className={`${
            mobilePane === 'output' ? 'flex-1' : 'hidden'
          } md:flex md:w-2/5 min-h-0 flex-col`}
          style={{ backgroundColor: 'var(--bc-surface)' }}
        >
          {isWeb ? (
            <HtmlPreview htmlCode={data.htmlCode} cssCode={data.cssCode} jsCode={data.jsCode} />
          ) : hasDebugTrace ? (
            <div className="flex-1 min-h-0 flex flex-col">
              <div
                className="px-3 py-2 border-b flex items-center justify-between gap-2 text-xs shrink-0"
                style={{ borderColor: 'var(--bc-border)' }}
              >
                <div className="flex items-center gap-1.5 font-semibold">
                  <Bug className="w-3.5 h-3.5 text-[#818CF8]" />
                  <span>Debug Snapshot</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setDebugStepIdx((s) => Math.max(0, s - 1))}
                    disabled={debugStepIdx <= 0}
                    className="p-1 rounded border disabled:opacity-35"
                    style={{ borderColor: 'var(--bc-border)' }}
                  >
                    <SkipBack className="w-3.5 h-3.5" />
                  </button>
                  <span className="font-mono-code tabular-nums">
                    {debugStepIdx + 1}/{debugSteps.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setDebugStepIdx((s) => Math.min(debugSteps.length - 1, s + 1))}
                    disabled={debugStepIdx >= debugSteps.length - 1}
                    className="p-1 rounded border disabled:opacity-35"
                    style={{ borderColor: 'var(--bc-border)' }}
                  >
                    <SkipForward className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div
                className="px-3 py-1.5 border-b flex items-center gap-2 shrink-0"
                style={{ backgroundColor: 'var(--bc-bg)', borderColor: 'var(--bc-border)' }}
              >
                <input
                  type="range"
                  min={0}
                  max={debugSteps.length - 1}
                  value={debugStepIdx}
                  onChange={(e) => setDebugStepIdx(Number(e.target.value))}
                  className="flex-1 accent-[#4F46E5] h-1.5 cursor-pointer"
                />
              </div>
              <div
                className="px-3 py-2 border-b text-xs shrink-0"
                style={{ backgroundColor: 'rgba(79,70,229,0.08)', borderColor: 'var(--bc-border)' }}
              >
                {currDebugStep?.explanation}
              </div>
              <div className="flex-1 min-h-0">
                <DebugVisualizer
                  steps={debugSteps}
                  stepIndex={debugStepIdx}
                  code={data.code}
                  onStepForward={() => setDebugStepIdx((s) => Math.min(debugSteps.length - 1, s + 1))}
                  onStepBackward={() => setDebugStepIdx((s) => Math.max(0, s - 1))}
                />
              </div>
            </div>
          ) : (
            <>
              <div
                className="px-3 py-2 border-b flex items-center justify-between text-xs shrink-0"
                style={{ borderColor: 'var(--bc-border)' }}
              >
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4" strokeWidth={1.5} style={{ color: 'var(--bc-text-secondary)' }} />
                  <span className="font-semibold uppercase">Saved Output</span>
                </div>
                {data.exitCode !== null && (
                  <span
                    className="px-2 py-0.5 rounded-full font-mono-code"
                    style={{
                      backgroundColor:
                        data.exitCode === 0 ? 'rgba(52,211,153,0.14)' : 'rgba(248,113,113,0.14)',
                      color: data.exitCode === 0 ? 'var(--bc-success)' : 'var(--bc-error)',
                    }}
                  >
                    Exit {data.exitCode} {data.execTimeMs !== null ? `· ${data.execTimeMs}ms` : ''}
                  </span>
                )}
              </div>
              <div className="flex-1 overflow-y-auto p-3 font-mono-code text-[13px] space-y-2">
                {data.stdout && <pre className="whitespace-pre-wrap break-words m-0">{data.stdout}</pre>}
                {data.stderr && (
                  <pre className="whitespace-pre-wrap break-words m-0 text-[#F87171]">{data.stderr}</pre>
                )}
                {!data.stdout && !data.stderr && (
                  <p className="text-xs font-sans" style={{ color: 'var(--bc-text-secondary)' }}>
                    No output captured. Tap &ldquo;Fork to Editor&rdquo; to run it yourself.
                  </p>
                )}

                {(data.isBugHunt || (data.forks && data.forks.length > 0)) && (
                  <div
                    className="mt-4 pt-3 border-t font-sans space-y-2"
                    style={{ borderColor: 'var(--bc-border)' }}
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-[#FBBF24]">
                        Fork &amp; Fix · Bug Hunt
                      </span>
                      {data.forks && (
                        <span className="text-[11px]" style={{ color: 'var(--bc-text-secondary)' }}>
                          {data.forks.filter((f) => f.fork_passed === 1).length} fixed ·{' '}
                          {data.forks.length} total forks
                        </span>
                      )}
                    </div>
                    {data.expectedStdout && (
                      <div
                        className="p-2 rounded-lg border text-xs font-mono-code"
                        style={{ backgroundColor: 'var(--bc-bg)', borderColor: 'var(--bc-border)' }}
                      >
                        Expected stdout: {data.expectedStdout}
                      </div>
                    )}
                    {data.forks && data.forks.length > 0 && (
                      <div className="space-y-1">
                        {data.forks.map((f) => (
                          <Link
                            key={f.id}
                            to={`/s/${f.id}`}
                            className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs hover:bg-white/5"
                            style={{ borderColor: 'var(--bc-border)' }}
                          >
                            <span className="truncate">{f.title}</span>
                            <span
                              className="text-[11px] font-mono-code shrink-0"
                              style={{
                                color:
                                  f.fork_passed === 1
                                    ? 'var(--bc-success)'
                                    : f.fork_passed === 0
                                      ? 'var(--bc-error)'
                                      : 'var(--bc-text-secondary)',
                              }}
                            >
                              {f.fork_passed === 1 ? '✓ Fixed' : f.fork_passed === 0 ? '✗ Still buggy' : 'Fork'}
                            </span>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
      {showSaveWs && data && (
        <WorkspacePickerModal
          mode="save"
          initialFileName={`${(data.title || 'shared').toLowerCase().replace(/[^a-z0-9]+/g, '_').slice(0, 24)}.${meta.extension}`}
          initialLanguage={LANGUAGES[data.language] ? data.language : 'python'}
          initialContent={data.code || ''}
          initialFolder="shared"
          onClose={() => setShowSaveWs(false)}
          onSavedFile={() => {
            setSavedWs(true);
            setTimeout(() => setSavedWs(false), 2000);
          }}
        />
      )}
    </div>
  );
}
