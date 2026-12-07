import React from 'react';
import { BookOpen, Code2, Compass, FolderLock, Home } from 'lucide-react';
import { Link } from '../utils/router';
import { openCommandPalette } from './CommandPalette';

interface MobileTabBarProps {
  active: 'home' | 'compiler' | 'practice' | 'workspace' | 'explore';
}

export function MobileTabBar({ active }: MobileTabBarProps) {
  return (
    <nav
      aria-label="Mobile navigation"
      className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-[#0D0D14]/90 backdrop-blur-xl pb-[env(safe-area-inset-bottom,0px)]"
    >
      <div className="grid grid-cols-5 h-[58px] px-1.5 items-center">
        <Link
          to="/"
          className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl transition-all active:scale-95 ${
            active === 'home' ? 'text-indigo-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <span
            className={`px-3 py-0.5 rounded-full transition-colors ${
              active === 'home' ? 'bg-indigo-500/20' : ''
            }`}
          >
            <Home className="w-[18px] h-[18px]" strokeWidth={active === 'home' ? 2.2 : 1.7} />
          </span>
          <span className="text-[10px] font-semibold tracking-tight">Home</span>
        </Link>

        <Link
          to="/editor"
          className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl transition-all active:scale-95 ${
            active === 'compiler' ? 'text-indigo-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <span
            className={`px-3 py-0.5 rounded-full transition-colors ${
              active === 'compiler' ? 'bg-indigo-500/20' : ''
            }`}
          >
            <Code2 className="w-[18px] h-[18px]" strokeWidth={active === 'compiler' ? 2.2 : 1.7} />
          </span>
          <span className="text-[10px] font-semibold tracking-tight">Compiler</span>
        </Link>

        <Link
          to="/practice"
          className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl transition-all active:scale-95 ${
            active === 'practice' ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <span
            className={`px-3 py-0.5 rounded-full transition-colors ${
              active === 'practice' ? 'bg-emerald-500/20' : ''
            }`}
          >
            <BookOpen
              className="w-[18px] h-[18px]"
              strokeWidth={active === 'practice' ? 2.2 : 1.7}
            />
          </span>
          <span className="text-[10px] font-semibold tracking-tight">Practice</span>
        </Link>

        <Link
          to="/workspace"
          className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl transition-all active:scale-95 ${
            active === 'workspace' ? 'text-amber-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <span
            className={`px-3 py-0.5 rounded-full transition-colors ${
              active === 'workspace' ? 'bg-amber-500/20' : ''
            }`}
          >
            <FolderLock
              className="w-[18px] h-[18px]"
              strokeWidth={active === 'workspace' ? 2.2 : 1.7}
            />
          </span>
          <span className="text-[10px] font-semibold tracking-tight">Vault</span>
        </Link>

        <button
          type="button"
          onClick={openCommandPalette}
          className={`flex flex-col items-center justify-center gap-0.5 py-1 rounded-xl transition-all active:scale-95 ${
            active === 'explore' ? 'text-sky-400' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <span
            className={`px-3 py-0.5 rounded-full transition-colors ${
              active === 'explore' ? 'bg-sky-500/20' : ''
            }`}
          >
            <Compass className="w-[18px] h-[18px]" strokeWidth={1.8} />
          </span>
          <span className="text-[10px] font-semibold tracking-tight">Explore</span>
        </button>
      </div>
    </nav>
  );
}
