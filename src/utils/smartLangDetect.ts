import type { LanguageId } from '../data/languages';

const EXT_MAP: Record<string, LanguageId> = {
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  cxx: 'cpp',
  hpp: 'cpp',
  rs: 'rust',
  go: 'go',
  py: 'python',
  js: 'js',
  mjs: 'js',
  cjs: 'js',
  ts: 'ts',
  tsx: 'ts',
  html: 'html',
  htm: 'html',
  java: 'java',
  rb: 'ruby',
  php: 'php',
  lua: 'lua',
  pl: 'perl',
  sh: 'bash',
  bash: 'bash',
  sql: 'sql',
};

export function detectLanguageFromFilename(fileName?: string): LanguageId | null {
  if (!fileName) return null;
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  return EXT_MAP[ext] || null;
}

export function detectLanguageFromCode(code: string, fileName?: string): LanguageId | null {
  const byExt = detectLanguageFromFilename(fileName);
  if (byExt) return byExt;

  const trimmed = code.trim();
  if (!trimmed) return null;

  if (/^<\?php\b/i.test(trimmed)) return 'php';
  if (/\bpackage\s+main\b/.test(trimmed) && /\bfunc\s+main\s*\(/.test(trimmed)) return 'go';
  if (/\bfn\s+main\s*\(/.test(trimmed) || /\bprintln!\s*\(/.test(trimmed) || /\blet\s+mut\s+/.test(trimmed))
    return 'rust';
  if (/#include\s*<iostream>|using\s+namespace\s+std\b|std::cout\b/.test(trimmed)) return 'cpp';
  if (/#include\s*<stdio\.h>|\bprintf\s*\(/.test(trimmed)) return 'c';
  if (/\bpublic\s+class\s+\w+/.test(trimmed) && /\bSystem\.out\.print/.test(trimmed)) return 'java';
  if (/^\s*(SELECT|INSERT|CREATE\s+TABLE|UPDATE|DELETE|WITH)\b/i.test(trimmed)) return 'sql';
  if (/^<!doctype\s+html|<html\b|<div\b/i.test(trimmed)) return 'html';
  if (/^#!.*\bbash\b|^#!.*\bsh\b/.test(trimmed)) return 'bash';
  if (/\buse\s+strict;\s*\n?|\bmy\s+[@$%]\w+/.test(trimmed)) return 'perl';
  if (/\blocal\s+\w+\s*=|\bipairs\s*\(|\bthen\b[\s\S]*\bend\b/.test(trimmed)) return 'lua';
  if (/\bputs\s+["']|\bdef\s+\w+[\s\S]*\bend\b/.test(trimmed)) return 'ruby';
  if (/\binterface\s+\w+\s*\{|:\s*(string|number|boolean)\b/.test(trimmed)) return 'ts';
  if (/^(def\s+\w+\s*\(|import\s+\w+|from\s+\w+\s+import|print\s*\()/m.test(trimmed))
    return 'python';
  if (/\bconsole\.log\s*\(|\bconst\s+\w+\s*=/.test(trimmed)) return 'js';

  return null;
}
