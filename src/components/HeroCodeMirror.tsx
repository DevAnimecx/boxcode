import React, { useEffect, useRef } from 'react';
import { cpp } from '@codemirror/lang-cpp';
import { go } from '@codemirror/lang-go';
import { javascript } from '@codemirror/lang-javascript';
import { python } from '@codemirror/lang-python';
import { rust } from '@codemirror/lang-rust';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { EditorState } from '@codemirror/state';
import { EditorView, lineNumbers } from '@codemirror/view';
import { tags } from '@lezer/highlight';

const heroHighlight = HighlightStyle.define([
  { tag: tags.keyword, color: '#C084FC' },
  { tag: tags.comment, color: '#64748B', fontStyle: 'italic' },
  { tag: tags.string, color: '#34D399' },
  { tag: tags.number, color: '#FBBF24' },
  { tag: tags.function(tags.variableName), color: '#818CF8' },
  { tag: tags.typeName, color: '#38BDF8' },
]);

const heroTheme = EditorView.theme(
  {
    '&': {
      backgroundColor: 'var(--bc-bg)',
      color: 'var(--bc-text)',
      fontSize: '13px',
      fontFamily: "'JetBrains Mono', ui-monospace, monospace",
    },
    '.cm-content': {
      padding: '14px 12px',
      minHeight: '215px',
    },
    '.cm-gutters': {
      backgroundColor: 'var(--bc-bg)',
      color: '#475569',
      border: 'none',
      paddingLeft: '4px',
    },
    '.cm-activeLine, .cm-activeLineGutter': {
      backgroundColor: 'transparent',
    },
    '&.cm-focused': {
      outline: 'none',
    },
  },
  { dark: true }
);

export function HeroCodeMirror({
  code,
  language,
}: {
  code: string;
  language: 'c' | 'rust' | 'go' | 'python' | 'js';
}) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const viewRef = useRef<EditorView | null>(null);

  useEffect(() => {
    if (!hostRef.current) return;
    const langExt =
      language === 'c'
        ? cpp()
        : language === 'rust'
          ? rust()
          : language === 'go'
            ? go()
            : language === 'python'
              ? python()
              : javascript();

    const state = EditorState.create({
      doc: code,
      extensions: [
        lineNumbers(),
        langExt,
        syntaxHighlighting(heroHighlight),
        heroTheme,
        EditorState.readOnly.of(true),
        EditorView.editable.of(false),
      ],
    });

    const view = new EditorView({ state, parent: hostRef.current });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
    // Recreate cleanly on language switch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [language]);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const curr = view.state.doc.toString();
    if (curr !== code) {
      view.dispatch({
        changes: { from: 0, to: curr.length, insert: code },
      });
    }
  }, [code]);

  return <div ref={hostRef} className="w-full overflow-x-auto" />;
}
