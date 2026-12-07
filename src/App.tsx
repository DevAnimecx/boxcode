import React, { useEffect } from 'react';
import { AuthRoutePage } from './auth/supabaseAuth';
import { CommandPalette } from './components/CommandPalette';
import { EditorPage } from './pages/EditorPage';
import { LandingPage } from './pages/LandingPage';
import { PracticePage } from './pages/PracticePage';
import { RoomPage } from './pages/RoomPage';
import { SharePage } from './pages/SharePage';
import { AboutPage, PrivacyPage, StatusPage } from './pages/StaticPages';
import { TemplatesPage } from './pages/TemplatesPage';
import { WorkspacePage } from './pages/WorkspacePage';
import { useAuthStore } from './store/useAuthStore';
import { resolveTheme, useEditorStore } from './store/useEditorStore';
import { useLocationPath } from './utils/router';

export function App() {
  const path = useLocationPath();
  const theme = useEditorStore((s) => s.theme);
  const hydrateAuth = useAuthStore((s) => s.hydrate);

  useEffect(() => {
    hydrateAuth();
  }, [hydrateAuth]);

  useEffect(() => {
    const apply = () => {
      const resolved = resolveTheme(theme);
      document.documentElement.setAttribute('data-theme', resolved);
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        meta.setAttribute('content', resolved === 'light' ? '#FAFAFA' : '#0F0F14');
      }
    };

    apply();
    if (theme === 'auto' && window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: light)');
      mq.addEventListener('change', apply);
      return () => mq.removeEventListener('change', apply);
    }
  }, [theme]);

  const renderRoute = () => {
    if (path === '/' || path === '') return <LandingPage />;
    if (path === '/editor' || path === '/editor/') return <EditorPage />;
    if (path.startsWith('/editor/')) {
      const lang = path.slice('/editor/'.length).split('/')[0];
      return <EditorPage initialLang={lang} />;
    }
    if (path.startsWith('/s/')) {
      const id = path.slice('/s/'.length).split('/')[0];
      return <SharePage shareId={id} />;
    }
    if (path.startsWith('/embed/')) {
      const id = path.slice('/embed/'.length).split('/')[0];
      return <SharePage shareId={id} isEmbed />;
    }
    if (path === '/room' || path === '/room/') return <RoomPage />;
    if (path.startsWith('/room/')) {
      const code = decodeURIComponent(path.slice('/room/'.length).split('/')[0]);
      return <RoomPage roomCode={code} />;
    }
    if (path === '/templates') return <TemplatesPage />;
    if (path === '/practice' || path === '/practice/') return <PracticePage />;
    if (path.startsWith('/practice/')) {
      const id = decodeURIComponent(path.slice('/practice/'.length).split('/')[0]);
      return <PracticePage problemId={id} />;
    }
    if (path === '/workspace' || path === '/workspace/') return <WorkspacePage />;
    if (path.startsWith('/workspace/')) {
      const folder = decodeURIComponent(path.slice('/workspace/'.length).split('/')[0]);
      return <WorkspacePage initialFolder={folder} />;
    }
    if (path === '/sign-in' || path.startsWith('/sign-in/')) return <AuthRoutePage mode="sign-in" />;
    if (path === '/sign-up' || path.startsWith('/sign-up/')) return <AuthRoutePage mode="sign-up" />;
    if (path === '/status') return <StatusPage />;
    if (path === '/about') return <AboutPage />;
    if (path === '/privacy') return <PrivacyPage />;
    return <LandingPage />;
  };

  return (
    <>
      {renderRoute()}
      <CommandPalette />
    </>
  );
}
