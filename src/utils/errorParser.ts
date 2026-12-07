export interface ParsedErrorSegment {
  text: string;
  line?: number;
  column?: number;
}

const LINE_PATTERNS = [
  // main.c:4:12: or Main.java:5: or main.cpp:8:5:
  /(?:main\.c|main\.cpp|Main\.java|[A-Za-z_][A-Za-z0-9_]*\.java|main\.js):(\d+)(?::(\d+))?/g,
  // File "main.py", line 4
  /line\s+(\d+)/gi,
];

export function parseErrorLineRefs(text: string): ParsedErrorSegment[] {
  if (!text) return [];
  const matches: Array<{ start: number; end: number; line: number; column?: number }> = [];

  for (const regex of LINE_PATTERNS) {
    regex.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(text)) !== null) {
      const start = m.index;
      const end = start + m[0].length;
      const overlaps = matches.some((x) => !(end <= x.start || start >= x.end));
      if (!overlaps) {
        matches.push({
          start,
          end,
          line: Number(m[1]),
          column: m[2] ? Number(m[2]) : undefined,
        });
      }
    }
  }

  matches.sort((a, b) => a.start - b.start);

  const segments: ParsedErrorSegment[] = [];
  let cursor = 0;
  for (const m of matches) {
    if (m.start > cursor) {
      segments.push({ text: text.slice(cursor, m.start) });
    }
    segments.push({
      text: text.slice(m.start, m.end),
      line: m.line,
      column: m.column,
    });
    cursor = m.end;
  }
  if (cursor < text.length) {
    segments.push({ text: text.slice(cursor) });
  }
  return segments;
}

export function extractFirstErrorLine(text: string): number | null {
  const segs = parseErrorLineRefs(text);
  const found = segs.find((s) => typeof s.line === 'number');
  return found?.line ?? null;
}
