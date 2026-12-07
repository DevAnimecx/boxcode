import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { EditorState, Compartment, RangeSet, RangeSetBuilder } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  GutterMarker,
  WidgetType,
  gutter,
  keymap,
  lineNumbers,
  highlightActiveLine,
  highlightActiveLineGutter,
  drawSelection,
} from '@codemirror/view';
import type { Breakpoint } from '../store/useDebugStore';
import {
  defaultKeymap,
  history,
  historyKeymap,
  indentWithTab,
  redo,
  selectAll,
  undo,
} from '@codemirror/commands';
import {
  bracketMatching,
  defaultHighlightStyle,
  HighlightStyle,
  indentOnInput,
  syntaxHighlighting,
} from '@codemirror/language';
import { autocompletion, closeBrackets, closeBracketsKeymap, type CompletionContext } from '@codemirror/autocomplete';
import { tags } from '@lezer/highlight';
import { LANGUAGES, type LanguageId } from '../data/languages';
import type { ThemePalette } from '../data/themes';
import type { ResolvedTheme } from '../store/useEditorStore';
import type { PredictiveWarning } from '../utils/smartDebug';

export interface CodeEditorHandle {
  jumpToLine: (line: number) => void;
  insertText: (text: string) => void;
  undo: () => void;
  redo: () => void;
  selectAll: () => void;
  focus: () => void;
}

interface CodeEditorProps {
  value: string;
  language: LanguageId | 'css' | 'html-only';
  theme: ResolvedTheme;
  customPalette?: ThemePalette | null;
  fontSize: number;
  readOnly?: boolean;
  onChange?: (val: string) => void;
  onRun?: () => void;
  onCursorChange?: (pos: { line: number; col: number }) => void;
  breakpoints?: Breakpoint[];
  predictiveWarnings?: PredictiveWarning[];
  debugLine?: number | null;
  hitBreakpointLine?: number | null;
  inlineValues?: Record<string, string>;
  onToggleBreakpoint?: (line: number, shiftKey: boolean) => void;
  onBreakpointMenu?: (line: number, pos: { x: number; y: number }) => void;
  onSelectWarning?: (warning: PredictiveWarning) => void;
}

class BreakpointMarker extends GutterMarker {
  constructor(
    readonly bp: Breakpoint | undefined,
    readonly isHit: boolean,
    readonly isActiveLine: boolean,
    readonly warning?: PredictiveWarning
  ) {
    super();
  }
  toDOM() {
    const el = document.createElement('div');
    el.style.width = '14px';
    el.style.height = '100%';
    el.style.display = 'flex';
    el.style.alignItems = 'center';
    el.style.justifyContent = 'center';
    el.style.cursor = 'pointer';

    if (this.bp) {
      const dot = document.createElement('span');
      dot.style.width = '10px';
      dot.style.height = '10px';
      dot.style.borderRadius = '9999px';
      dot.style.display = 'inline-flex';
      dot.style.alignItems = 'center';
      dot.style.justifyContent = 'center';
      dot.style.fontSize = '8px';
      dot.style.fontWeight = '700';
      dot.style.color = '#fff';
      dot.style.backgroundColor =
        this.bp.type === 'logpoint'
          ? '#FBBF24'
          : this.bp.type === 'temporary'
            ? '#FB923C'
            : '#EF4444';
      if (this.bp.type === 'conditional') {
        dot.textContent = 'i';
      }
      if (this.isHit) {
        dot.style.boxShadow = '0 0 0 3px rgba(239, 68, 68, 0.45)';
      }
      el.appendChild(dot);
    } else if (this.isActiveLine) {
      const arrow = document.createElement('span');
      arrow.textContent = '▶';
      arrow.style.fontSize = '9px';
      arrow.style.color = '#818CF8';
      el.appendChild(arrow);
    } else if (this.warning) {
      const warn = document.createElement('span');
      warn.textContent = '▲';
      warn.title = this.warning.title;
      warn.style.fontSize = '9px';
      warn.style.color = '#FBBF24';
      el.appendChild(warn);
    }
    return el;
  }
}

class InlineValueWidget extends WidgetType {
  constructor(readonly text: string) {
    super();
  }
  toDOM() {
    const span = document.createElement('span');
    span.textContent = `  // ${this.text}`;
    span.style.marginLeft = '12px';
    span.style.padding = '1px 7px';
    span.style.borderRadius = '6px';
    span.style.fontSize = '0.82em';
    span.style.backgroundColor = 'rgba(79, 70, 229, 0.14)';
    span.style.color = '#A5B4FC';
    span.style.pointerEvents = 'none';
    span.style.userSelect = 'none';
    return span;
  }
}

function buildDebugDecorations(
  state: EditorState,
  debugLine?: number | null,
  inlineValues?: Record<string, string>
) {
  const builder = new RangeSetBuilder<Decoration>();
  if (!debugLine || debugLine < 1 || debugLine > state.doc.lines) {
    return builder.finish();
  }

  const varKeys = inlineValues ? Object.keys(inlineValues).filter((k) => !k.startsWith('__')) : [];

  for (let ln = 1; ln <= state.doc.lines; ln++) {
    const lineObj = state.doc.line(ln);
    if (ln === debugLine) {
      builder.add(
        lineObj.from,
        lineObj.from,
        Decoration.line({
          attributes: {
            style:
              'background-color: rgba(79, 70, 229, 0.16); border-left: 2px solid #4F46E5;',
          },
        })
      );
    }

    if (ln <= debugLine && varKeys.length > 0 && lineObj.text.trim().length > 0) {
      const matched: string[] = [];
      for (const k of varKeys) {
        const re = new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`);
        if (re.test(lineObj.text)) {
          matched.push(`${k} = ${inlineValues![k]}`);
          if (matched.length >= 3) break;
        }
      }
      if (matched.length > 0) {
        builder.add(
          lineObj.to,
          lineObj.to,
          Decoration.widget({ widget: new InlineValueWidget(matched.join(', ')), side: 1 })
        );
      }
    }
  }

  return builder.finish();
}

async function loadLangExtension(language: CodeEditorProps['language']) {
  switch (language) {
    case 'c':
    case 'cpp': {
      const { cpp } = await import('@codemirror/lang-cpp');
      return cpp();
    }
    case 'python': {
      const { python } = await import('@codemirror/lang-python');
      return python();
    }
    case 'js': {
      const { javascript } = await import('@codemirror/lang-javascript');
      return javascript();
    }
    case 'ts': {
      const { javascript } = await import('@codemirror/lang-javascript');
      return javascript({ typescript: true });
    }
    case 'html':
    case 'html-only': {
      const { html } = await import('@codemirror/lang-html');
      return html();
    }
    case 'css': {
      const { css } = await import('@codemirror/lang-css');
      return css();
    }
    case 'java': {
      const { java } = await import('@codemirror/lang-java');
      return java();
    }
    case 'rust': {
      const { rust } = await import('@codemirror/lang-rust');
      return rust();
    }
    case 'go': {
      const { go } = await import('@codemirror/lang-go');
      return go();
    }
    case 'php': {
      const { php } = await import('@codemirror/lang-php');
      return php();
    }
    case 'sql': {
      const { sql } = await import('@codemirror/lang-sql');
      return sql();
    }
    case 'ruby': {
      const [{ StreamLanguage }, { ruby }] = await Promise.all([
        import('@codemirror/language'),
        import('@codemirror/legacy-modes/mode/ruby'),
      ]);
      return StreamLanguage.define(ruby);
    }
    case 'lua': {
      const [{ StreamLanguage }, { lua }] = await Promise.all([
        import('@codemirror/language'),
        import('@codemirror/legacy-modes/mode/lua'),
      ]);
      return StreamLanguage.define(lua);
    }
    case 'perl': {
      const [{ StreamLanguage }, { perl }] = await Promise.all([
        import('@codemirror/language'),
        import('@codemirror/legacy-modes/mode/perl'),
      ]);
      return StreamLanguage.define(perl);
    }
    case 'bash': {
      const [{ StreamLanguage }, { shell }] = await Promise.all([
        import('@codemirror/language'),
        import('@codemirror/legacy-modes/mode/shell'),
      ]);
      return StreamLanguage.define(shell);
    }
    default: {
      const { javascript } = await import('@codemirror/lang-javascript');
      return javascript();
    }
  }
}

const darkHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#a5b4fc', fontWeight: '500' },
  { tag: [tags.name, tags.deleted, tags.character, tags.macroName], color: '#e2e8f0' },
  { tag: [tags.function(tags.variableName), tags.labelName], color: '#60a5fa' },
  { tag: [tags.color, tags.constant(tags.name), tags.standard(tags.name)], color: '#f59e0b' },
  { tag: [tags.definition(tags.name), tags.separator], color: '#f5f5f5' },
  { tag: [tags.typeName, tags.className, tags.number, tags.changed, tags.annotation], color: '#34d399' },
  { tag: [tags.operator, tags.operatorKeyword, tags.url, tags.escape, tags.regexp], color: '#c084fc' },
  { tag: [tags.meta, tags.comment], color: '#6b7280', fontStyle: 'italic' },
  { tag: tags.string, color: '#fbbf24' },
  { tag: tags.tagName, color: '#818cf8' },
  { tag: tags.attributeName, color: '#34d399' },
]);

const highContrastHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#93c5fd', fontWeight: '700' },
  { tag: [tags.function(tags.variableName)], color: '#fde047' },
  { tag: [tags.typeName, tags.className, tags.number], color: '#4ade80' },
  { tag: tags.string, color: '#fca5a5' },
  { tag: [tags.comment, tags.meta], color: '#a1a1aa', fontStyle: 'italic' },
  { tag: tags.tagName, color: '#93c5fd', fontWeight: '700' },
  { tag: tags.attributeName, color: '#4ade80' },
]);

function createThemeExtension(
  theme: ResolvedTheme,
  fontSize: number,
  customPalette?: ThemePalette | null
) {
  const isLight = customPalette ? customPalette.isLight : theme === 'light';
  const isHC = !customPalette && theme === 'high-contrast';

  const bg = customPalette ? customPalette.bg : isHC ? '#000000' : isLight ? '#FAFAFA' : '#0F0F14';
  const text = customPalette ? customPalette.text : isHC ? '#FFFFFF' : isLight ? '#1A1A1A' : '#F5F5F5';
  const accent = customPalette ? customPalette.accent : isHC ? '#FFFFFF' : '#4F46E5';

  const baseTheme = EditorView.theme(
    {
      '&': {
        backgroundColor: bg,
        color: text,
        fontSize: `${fontSize}px`,
        height: '100%',
      },
      '.cm-content': {
        caretColor: accent,
        paddingTop: '12px',
        paddingBottom: '96px',
        lineHeight: '1.65',
      },
      '.cm-gutters': {
        backgroundColor: bg,
        color: isHC ? '#A1A1AA' : isLight ? '#9CA3AF' : '#525266',
        borderRight: isHC
          ? '1px solid rgba(255,255,255,0.28)'
          : isLight
            ? '1px solid rgba(0,0,0,0.06)'
            : '1px solid rgba(255,255,255,0.06)',
        userSelect: 'none',
        minWidth: '42px',
      },
      '.cm-lineNumbers .cm-gutterElement': {
        padding: '0 9px 0 7px',
        cursor: 'pointer',
      },
      '.cm-activeLine': {
        backgroundColor: isHC
          ? 'rgba(255,255,255,0.08)'
          : isLight
            ? 'rgba(79, 70, 229, 0.04)'
            : 'rgba(255,255,255,0.03)',
      },
      '.cm-activeLineGutter': {
        backgroundColor: 'transparent',
        color: isHC ? '#FFFFFF' : isLight ? '#4F46E5' : '#A5B4FC',
      },
      '.cm-selectionBackground, ::selection': {
        backgroundColor: 'rgba(79, 70, 229, 0.28) !important',
      },
      '.cm-cursor': {
        borderLeftWidth: '2px',
        borderLeftColor: isHC ? '#FFFFFF' : '#4F46E5',
      },
      '.cm-tooltip.cm-tooltip-autocomplete': {
        backgroundColor: isHC ? '#0A0A0A' : isLight ? '#FFFFFF' : '#1A1A24',
        border: isHC
          ? '1px solid rgba(255,255,255,0.5)'
          : isLight
            ? '1px solid rgba(0,0,0,0.12)'
            : '1px solid rgba(255,255,255,0.12)',
        borderRadius: '8px',
        boxShadow: '0 4px 16px rgba(0,0,0,0.25)',
      },
      '.cm-tooltip-autocomplete ul li[aria-selected]': {
        backgroundColor: '#4F46E5',
        color: '#FFFFFF',
      },
    },
    { dark: !isLight }
  );

  const customHighlight = customPalette
    ? HighlightStyle.define([
        { tag: tags.keyword, color: customPalette.keyword, fontWeight: '500' },
        { tag: [tags.name, tags.deleted, tags.character, tags.macroName], color: customPalette.variable },
        { tag: [tags.function(tags.variableName), tags.labelName], color: customPalette.function },
        { tag: [tags.typeName, tags.className, tags.number, tags.changed, tags.annotation], color: customPalette.number },
        { tag: [tags.meta, tags.comment], color: customPalette.comment, fontStyle: 'italic' },
        { tag: tags.string, color: customPalette.string },
      ])
    : null;

  const highlight = customHighlight
    ? syntaxHighlighting(customHighlight)
    : isHC
      ? syntaxHighlighting(highContrastHighlight)
      : isLight
        ? syntaxHighlighting(defaultHighlightStyle)
        : syntaxHighlighting(darkHighlight);

  return [baseTheme, highlight];
}

// Non-AI local keyword + identifier autocomplete
function createCompletionSource(language: CodeEditorProps['language']) {
  const langKey: LanguageId =
    language === 'css' || language === 'html-only' ? 'html' : language;
  const keywords = LANGUAGES[langKey]?.keywords || [];

  return (context: CompletionContext) => {
    const word = context.matchBefore(/[A-Za-z_][A-Za-z0-9_]*/);
    if (!word || (word.from === word.to && !context.explicit)) return null;

    const docText = context.state.doc.toString();
    const docTokens = new Set<string>();
    const matches = docText.match(/\b[A-Za-z_][A-Za-z0-9_]{1,32}\b/g);
    if (matches) {
      for (const tok of matches) {
        if (tok !== word.text) docTokens.add(tok);
      }
    }

    const options = [
      ...keywords.map((kw) => ({ label: kw, type: 'keyword' })),
      ...Array.from(docTokens)
        .filter((tok) => !keywords.includes(tok))
        .slice(0, 40)
        .map((tok) => ({ label: tok, type: 'variable' })),
    ];

    return {
      from: word.from,
      options,
      validFor: /^[A-Za-z0-9_]*$/,
    };
  };
}

export const CodeEditor = forwardRef<CodeEditorHandle, CodeEditorProps>(
  (
    {
      value,
      language,
      theme,
      customPalette = null,
      fontSize,
      readOnly = false,
      onChange,
      onRun,
      onCursorChange,
      breakpoints = [],
      predictiveWarnings = [],
      debugLine = null,
      hitBreakpointLine = null,
      inlineValues,
      onToggleBreakpoint,
      onBreakpointMenu,
      onSelectWarning,
    },
    ref
  ) => {
    const hostRef = useRef<HTMLDivElement | null>(null);
    const viewRef = useRef<EditorView | null>(null);

    const langCompartment = useRef(new Compartment()).current;
    const themeCompartment = useRef(new Compartment()).current;
    const autoCompartment = useRef(new Compartment()).current;
    const readOnlyCompartment = useRef(new Compartment()).current;
    const debugGutterCompartment = useRef(new Compartment()).current;
    const debugDecorCompartment = useRef(new Compartment()).current;

    const onChangeRef = useRef(onChange);
    const onRunRef = useRef(onRun);
    const onCursorRef = useRef(onCursorChange);
    const onToggleBpRef = useRef(onToggleBreakpoint);
    const onBpMenuRef = useRef(onBreakpointMenu);
    const onSelectWarningRef = useRef(onSelectWarning);
    const warningsRef = useRef(predictiveWarnings);
    onChangeRef.current = onChange;
    onRunRef.current = onRun;
    onCursorRef.current = onCursorChange;
    onToggleBpRef.current = onToggleBreakpoint;
    onBpMenuRef.current = onBreakpointMenu;
    onSelectWarningRef.current = onSelectWarning;
    warningsRef.current = predictiveWarnings;

    const lastTapRef = useRef<{ time: number; line: number }>({ time: 0, line: -1 });
    const bpLongPressRef = useRef<number | null>(null);
    const makeDebugGutterRef = useRef<
      ((
        bps: Breakpoint[],
        activeLn: number | null,
        hitLn: number | null,
        warnings: PredictiveWarning[]
      ) => ReturnType<typeof gutter>) | null
    >(null);

    useImperativeHandle(ref, () => ({
      jumpToLine: (lineNum: number) => {
        const view = viewRef.current;
        if (!view) return;
        const clamped = Math.max(1, Math.min(lineNum, view.state.doc.lines));
        const line = view.state.doc.line(clamped);
        view.dispatch({
          selection: { anchor: line.from, head: line.to },
          scrollIntoView: true,
        });
        view.focus();
      },
      insertText: (text: string) => {
        const view = viewRef.current;
        if (!view || readOnly) return;
        const sel = view.state.selection.main;
        view.dispatch({
          changes: { from: sel.from, to: sel.to, insert: text },
          selection: { anchor: sel.from + text.length },
          scrollIntoView: true,
        });
        view.focus();
      },
      undo: () => {
        const view = viewRef.current;
        if (!view || readOnly) return;
        undo(view);
        view.focus();
      },
      redo: () => {
        const view = viewRef.current;
        if (!view || readOnly) return;
        redo(view);
        view.focus();
      },
      selectAll: () => {
        const view = viewRef.current;
        if (!view) return;
        selectAll(view);
        view.focus();
      },
      focus: () => {
        viewRef.current?.focus();
      },
    }));

    useEffect(() => {
      if (!hostRef.current) return;

      const selectWholeLine = (view: EditorView, pos: number) => {
        const line = view.state.doc.lineAt(pos);
        view.dispatch({
          selection: { anchor: line.from, head: line.to },
        });
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          try {
            navigator.vibrate(10);
          } catch {
            // ignore
          }
        }
      };

      const makeDebugGutter = (
        bps: Breakpoint[],
        activeLn: number | null,
        hitLn: number | null,
        warnings: PredictiveWarning[]
      ) =>
        gutter({
          class: 'cm-breakpoint-gutter',
          markers: (view) => {
            const markers = [];
            const usedLines = new Set<number>();
            for (const bp of bps) {
              if (bp.line >= 1 && bp.line <= view.state.doc.lines) {
                usedLines.add(bp.line);
                const lineInfo = view.state.doc.line(bp.line);
                markers.push(
                  new BreakpointMarker(bp, hitLn === bp.line, activeLn === bp.line).range(
                    lineInfo.from
                  )
                );
              }
            }
            if (activeLn && activeLn >= 1 && activeLn <= view.state.doc.lines && !usedLines.has(activeLn)) {
              usedLines.add(activeLn);
              const lineInfo = view.state.doc.line(activeLn);
              markers.push(new BreakpointMarker(undefined, false, true).range(lineInfo.from));
            }
            for (const w of warnings) {
              if (w.line >= 1 && w.line <= view.state.doc.lines && !usedLines.has(w.line)) {
                usedLines.add(w.line);
                const lineInfo = view.state.doc.line(w.line);
                markers.push(new BreakpointMarker(undefined, false, false, w).range(lineInfo.from));
              }
            }
            markers.sort((a, b) => a.from - b.from);
            return RangeSet.of(markers);
          },
          initialSpacer: () => new BreakpointMarker(undefined, false, false),
          domEventHandlers: {
            mousedown: (view, line, event) => {
              const ln = view.state.doc.lineAt(line.from).number;
              const ev = event as MouseEvent;
              if (ev.button === 2) {
                ev.preventDefault();
                onBpMenuRef.current?.(ln, { x: ev.clientX, y: ev.clientY });
                return true;
              }
              const warn = warningsRef.current.find((w) => w.line === ln);
              if (warn && onSelectWarningRef.current) {
                onSelectWarningRef.current(warn);
                return true;
              }
              onToggleBpRef.current?.(ln, ev.shiftKey);
              if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                try {
                  navigator.vibrate(10);
                } catch {
                  // ignore
                }
              }
              return true;
            },
            contextmenu: (view, line, event) => {
              event.preventDefault();
              const ln = view.state.doc.lineAt(line.from).number;
              const ev = event as MouseEvent;
              onBpMenuRef.current?.(ln, { x: ev.clientX, y: ev.clientY });
              return true;
            },
            touchstart: (view, line, event) => {
              const ev = event as TouchEvent;
              const t = ev.touches[0];
              const ln = view.state.doc.lineAt(line.from).number;
              bpLongPressRef.current = window.setTimeout(() => {
                bpLongPressRef.current = null;
                onBpMenuRef.current?.(ln, { x: t.clientX, y: t.clientY });
              }, 480);
              return false;
            },
            touchend: () => {
              if (bpLongPressRef.current) {
                window.clearTimeout(bpLongPressRef.current);
                bpLongPressRef.current = null;
              }
              return false;
            },
          },
        });

      makeDebugGutterRef.current = makeDebugGutter;

      const startState = EditorState.create({
        doc: value,
        extensions: [
          debugGutterCompartment.of(makeDebugGutter(breakpoints, debugLine, hitBreakpointLine, predictiveWarnings)),
          debugDecorCompartment.of(EditorView.decorations.of(RangeSet.empty)),
          lineNumbers({
            domEventHandlers: {
              dblclick: (view, line) => {
                selectWholeLine(view, line.from);
                return true;
              },
              touchend: (view, line) => {
                const now = Date.now();
                if (lastTapRef.current.line === line.from && now - lastTapRef.current.time < 340) {
                  selectWholeLine(view, line.from);
                  lastTapRef.current = { time: 0, line: -1 };
                  return true;
                }
                lastTapRef.current = { time: now, line: line.from };
                return false;
              },
            },
          }),
          highlightActiveLineGutter(),
          highlightActiveLine(),
          history(),
          drawSelection(),
          indentOnInput(),
          bracketMatching(),
          closeBrackets(),
          keymap.of([
            {
              key: 'Mod-Enter',
              run: () => {
                onRunRef.current?.();
                return true;
              },
            },
            indentWithTab,
            ...closeBracketsKeymap,
            ...defaultKeymap,
            ...historyKeymap,
          ]),
          langCompartment.of([]),
          themeCompartment.of(createThemeExtension(theme, fontSize, customPalette)),
          autoCompartment.of(
            autocompletion({
              override: [createCompletionSource(language)],
              activateOnTyping: true,
              icons: false,
            })
          ),
          readOnlyCompartment.of(EditorState.readOnly.of(readOnly)),
          EditorView.updateListener.of((update) => {
            if (update.docChanged) {
              onChangeRef.current?.(update.state.doc.toString());
            }
            if (update.selectionSet || update.docChanged) {
              const head = update.state.selection.main.head;
              const lineObj = update.state.doc.lineAt(head);
              onCursorRef.current?.({
                line: lineObj.number,
                col: head - lineObj.from + 1,
              });
            }
          }),
        ],
      });

      const view = new EditorView({
        state: startState,
        parent: hostRef.current,
      });

      viewRef.current = view;

      loadLangExtension(language).then((ext) => {
        if (viewRef.current === view) {
          view.dispatch({ effects: langCompartment.reconfigure(ext) });
        }
      });

      return () => {
        view.destroy();
        viewRef.current = null;
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    // Sync external value changes (e.g. switching tab or teacher broadcast)
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const current = view.state.doc.toString();
      if (current !== value) {
        view.dispatch({
          changes: { from: 0, to: current.length, insert: value },
        });
      }
    }, [value]);

    // Update language & autocomplete dynamically
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      let cancelled = false;
      view.dispatch({
        effects: autoCompartment.reconfigure(
          autocompletion({
            override: [createCompletionSource(language)],
            activateOnTyping: true,
            icons: false,
          })
        ),
      });
      loadLangExtension(language).then((ext) => {
        if (!cancelled && viewRef.current === view) {
          view.dispatch({ effects: langCompartment.reconfigure(ext) });
        }
      });
      return () => {
        cancelled = true;
      };
    }, [language, langCompartment, autoCompartment]);

    // Update theme & font size dynamically
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: themeCompartment.reconfigure(createThemeExtension(theme, fontSize, customPalette)),
      });
    }, [theme, customPalette, fontSize, themeCompartment]);

    // Update readOnly dynamically
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      view.dispatch({
        effects: readOnlyCompartment.reconfigure(EditorState.readOnly.of(readOnly)),
      });
    }, [readOnly, readOnlyCompartment]);

    // Update breakpoints, predictive warnings, active debug line highlight, and inline ghost values
    useEffect(() => {
      const view = viewRef.current;
      if (!view) return;
      const effects = [
        debugDecorCompartment.reconfigure(
          EditorView.decorations.of(buildDebugDecorations(view.state, debugLine, inlineValues))
        ),
      ];
      if (makeDebugGutterRef.current) {
        effects.push(
          debugGutterCompartment.reconfigure(
            makeDebugGutterRef.current(breakpoints, debugLine, hitBreakpointLine, predictiveWarnings)
          )
        );
      }
      view.dispatch({ effects });

      if (debugLine && debugLine >= 1 && debugLine <= view.state.doc.lines) {
        const lineInfo = view.state.doc.line(debugLine);
        view.dispatch({
          effects: EditorView.scrollIntoView(lineInfo.from, { y: 'center' }),
        });
      }
    }, [breakpoints, predictiveWarnings, debugLine, hitBreakpointLine, inlineValues, debugDecorCompartment, debugGutterCompartment]);

    return <div ref={hostRef} className="h-full w-full overflow-hidden" />;
  }
);

CodeEditor.displayName = 'CodeEditor';
