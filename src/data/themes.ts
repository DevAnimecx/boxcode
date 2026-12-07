export interface ThemePalette {
  id: string;
  name: string;
  isLight: boolean;
  bg: string;
  surface: string;
  text: string;
  keyword: string;
  string: string;
  number: string;
  comment: string;
  function: string;
  variable: string;
  accent: string;
}

export const BUILTIN_THEMES: ThemePalette[] = [
  {
    id: 'obsidian-dark',
    name: 'Obsidian Dark',
    isLight: false,
    bg: '#0F0F14',
    surface: '#16161E',
    text: '#F5F5F5',
    keyword: '#A5B4FC',
    string: '#FBBF24',
    number: '#34D399',
    comment: '#6B7280',
    function: '#60A5FA',
    variable: '#E2E8F0',
    accent: '#4F46E5',
  },
  {
    id: 'midnight-indigo',
    name: 'Midnight Indigo',
    isLight: false,
    bg: '#0B1021',
    surface: '#131A33',
    text: '#EDF2FF',
    keyword: '#818CF8',
    string: '#FDE047',
    number: '#2DD4BF',
    comment: '#64748B',
    function: '#38BDF8',
    variable: '#E2E8F0',
    accent: '#6366F1',
  },
  {
    id: 'tokyo-night',
    name: 'Tokyo Night',
    isLight: false,
    bg: '#1A1B26',
    surface: '#24283B',
    text: '#C0CAF5',
    keyword: '#BB9AF7',
    string: '#9ECE6A',
    number: '#FF9E64',
    comment: '#565F89',
    function: '#7AA2F7',
    variable: '#C0CAF5',
    accent: '#7AA2F7',
  },
  {
    id: 'dracula',
    name: 'Dracula',
    isLight: false,
    bg: '#282A36',
    surface: '#1E1F29',
    text: '#F8F8F2',
    keyword: '#FF79C6',
    string: '#F1FA8C',
    number: '#BD93F9',
    comment: '#6272A4',
    function: '#50FA7B',
    variable: '#F8F8F2',
    accent: '#BD93F9',
  },
  {
    id: 'monokai-pro',
    name: 'Monokai Pro',
    isLight: false,
    bg: '#2D2A2E',
    surface: '#221F22',
    text: '#FCFCFA',
    keyword: '#FF6188',
    string: '#FFD866',
    number: '#AB9DF2',
    comment: '#727072',
    function: '#A9DC76',
    variable: '#FCFCFA',
    accent: '#FF6188',
  },
  {
    id: 'nord',
    name: 'Nord Frost',
    isLight: false,
    bg: '#2E3440',
    surface: '#3B4252',
    text: '#ECEFF4',
    keyword: '#81A1C1',
    string: '#A3BE8C',
    number: '#B48EAD',
    comment: '#616E88',
    function: '#88C0D0',
    variable: '#D8DEE9',
    accent: '#5E81AC',
  },
  {
    id: 'solarized-dark',
    name: 'Solarized Dark',
    isLight: false,
    bg: '#002B36',
    surface: '#073642',
    text: '#EEE8D5',
    keyword: '#859900',
    string: '#2AA198',
    number: '#D33682',
    comment: '#586E75',
    function: '#268BD2',
    variable: '#93A1A1',
    accent: '#268BD2',
  },
  {
    id: 'github-dark',
    name: 'GitHub Dark',
    isLight: false,
    bg: '#0D1117',
    surface: '#161B22',
    text: '#E6EDF3',
    keyword: '#FF7B72',
    string: '#A5D6FF',
    number: '#79C0FF',
    comment: '#8B949E',
    function: '#D2A8FF',
    variable: '#FFA657',
    accent: '#2F81F7',
  },
  {
    id: 'clean-light',
    name: 'Clean Light',
    isLight: true,
    bg: '#FAFAFA',
    surface: '#FFFFFF',
    text: '#1A1A1A',
    keyword: '#4F46E5',
    string: '#047857',
    number: '#B45309',
    comment: '#6B7280',
    function: '#1D4ED8',
    variable: '#1F2937',
    accent: '#4F46E5',
  },
  {
    id: 'solarized-light',
    name: 'Solarized Light',
    isLight: true,
    bg: '#FDF6E3',
    surface: '#EEE8D5',
    text: '#586E75',
    keyword: '#859900',
    string: '#2AA198',
    number: '#D33682',
    comment: '#93A1A1',
    function: '#268BD2',
    variable: '#657B83',
    accent: '#268BD2',
  },
  {
    id: 'paper-ink',
    name: 'Paper & Ink',
    isLight: true,
    bg: '#F4F1EA',
    surface: '#EAE5DA',
    text: '#1C1917',
    keyword: '#9333EA',
    string: '#15803D',
    number: '#C2410C',
    comment: '#78716C',
    function: '#0369A1',
    variable: '#292524',
    accent: '#7C3AED',
  },
  {
    id: 'high-contrast',
    name: 'High Contrast',
    isLight: false,
    bg: '#000000',
    surface: '#0A0A0A',
    text: '#FFFFFF',
    keyword: '#93C5FD',
    string: '#FCA5A5',
    number: '#4ADE80',
    comment: '#A1A1AA',
    function: '#FDE047',
    variable: '#FFFFFF',
    accent: '#2563EB',
  },
];

export function encodeThemeConfig(palette: ThemePalette): string {
  try {
    return btoa(unescape(encodeURIComponent(JSON.stringify(palette))));
  } catch {
    return '';
  }
}

export function decodeThemeConfig(raw: string): ThemePalette | null {
  try {
    const json = decodeURIComponent(escape(atob(raw)));
    const parsed = JSON.parse(json) as ThemePalette;
    if (parsed && parsed.bg && parsed.text && parsed.keyword) return parsed;
    return null;
  } catch {
    return null;
  }
}
