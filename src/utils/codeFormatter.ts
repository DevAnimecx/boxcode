import type { LanguageId } from '../data/languages';

export function formatSourceCode(code: string, language: LanguageId): string {
  const normalized = code.replace(/\r\n/g, '\n').replace(/\t/g, '    ');
  const rawLines = normalized.split('\n');

  if (
    language === 'python' ||
    language === 'bash' ||
    language === 'sql' ||
    language === 'ruby' ||
    language === 'lua'
  ) {
    // Normalize trailing whitespace and collapse 3+ consecutive blank lines
    const out: string[] = [];
    let blanks = 0;
    for (const line of rawLines) {
      const trimmedEnd = line.replace(/\s+$/, '');
      if (trimmedEnd === '') {
        blanks++;
        if (blanks <= 2) out.push('');
      } else {
        blanks = 0;
        out.push(trimmedEnd);
      }
    }
    return out.join('\n').trimEnd() + '\n';
  }

  // Brace-based languages: c, cpp, rust, go, java, js, ts, php, perl, html
  const unit = language === 'go' ? '\t' : '    ';
  const out: string[] = [];
  let indent = 0;
  let blanks = 0;

  for (const raw of rawLines) {
    const line = raw.trim();
    if (!line) {
      blanks++;
      if (blanks <= 1 && out.length > 0) out.push('');
      continue;
    }
    blanks = 0;

    if (line.startsWith('}') || line.startsWith(')') || line.startsWith(']')) {
      indent = Math.max(0, indent - 1);
    }

    out.push(unit.repeat(indent) + line);

    const opens = (line.match(/\{/g) || []).length;
    const closes = (line.match(/\}/g) || []).length;
    const net = opens - closes;
    if (line.startsWith('}')) {
      indent = Math.max(0, indent + Math.max(0, net + 1));
    } else {
      indent = Math.max(0, indent + net);
    }
  }

  return out.join('\n').trimEnd() + '\n';
}
