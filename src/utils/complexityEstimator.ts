export interface ComplexityEstimate {
  time: string;
  space: string;
  reason: string;
  matchesOptimal: boolean | null;
}

const RANK: Record<string, number> = {
  'O(1)': 1,
  'O(log n)': 2,
  'O(n)': 3,
  'O(n log n)': 4,
  'O(n²)': 5,
  'O(n^2)': 5,
  'O(n³)': 6,
  'O(2^n)': 7,
};

function normalizeBigO(raw?: string): string {
  if (!raw) return '';
  return raw.replace(/\^2/g, '²').replace(/\s+/g, ' ').trim();
}

export function estimateCodeComplexity(
  code: string,
  language: string,
  optimalTime?: string
): ComplexityEstimate {
  const cleaned = code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .replace(/#.*$/gm, '')
    .replace(/--.*$/gm, '');

  const lines = cleaned.split('\n');
  let maxLoopDepth = 0;
  let currentDepth = 0;
  const indentStack: number[] = [];

  const isIndentBased =
    language === 'python' || language === 'ruby' || language === 'lua';

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    if (isIndentBased) {
      const indent = rawLine.search(/\S/);
      while (indentStack.length > 0 && indent <= indentStack[indentStack.length - 1]) {
        indentStack.pop();
        currentDepth = Math.max(0, currentDepth - 1);
      }
      if (/^(for|while|until)\b|\.(each|times|map)\b/.test(trimmed)) {
        currentDepth++;
        indentStack.push(indent);
        maxLoopDepth = Math.max(maxLoopDepth, currentDepth);
      }
    } else {
      const opens = (trimmed.match(/\{/g) || []).length;
      const closes = (trimmed.match(/\}/g) || []).length;
      // Supports C/C++/Java/JS/TS/PHP/Perl plus Rust (`for x in`, `while`, `loop`) and Go (`for ... {`)
      if (
        /\b(for|while|foreach)\s*\(/.test(trimmed) ||
        (language === 'rust' && /^(for\b.+\bin\b|while\b|loop\b)/.test(trimmed)) ||
        (language === 'go' && /^for\b.*\{/.test(trimmed))
      ) {
        currentDepth++;
        maxLoopDepth = Math.max(maxLoopDepth, currentDepth);
      }
      if (closes > opens) {
        currentDepth = Math.max(0, currentDepth - (closes - opens));
      }
    }
  }

  const hasSort =
    /\b(\.sort\s*\(|sorted\s*\(|Arrays\.sort|std::sort|sort\s*\(|qsort\s*\(|sort\.Ints|sort\.Slice|sort_unstable|\.sort_by)/.test(
      cleaned
    );

  const hasLogHalving =
    /(\/\/=\s*2|>>=\s*1|\/=\s*2|\bmid\s*[:=].*\b(low|left|lo|l)\b)/.test(cleaned);

  let recursiveCalls = 0;
  const fnNames = [
    ...Array.from(cleaned.matchAll(/def\s+([a-zA-Z_]\w*)\s*\(/g)).map((m) => m[1]),
    ...Array.from(cleaned.matchAll(/fn\s+([a-zA-Z_]\w*)\s*\(/g)).map((m) => m[1]),
    ...Array.from(cleaned.matchAll(/func\s+([a-zA-Z_]\w*)\s*\(/g)).map((m) => m[1]),
    ...Array.from(cleaned.matchAll(/function\s+([a-zA-Z_]\w*)\s*\(/g)).map((m) => m[1]),
    ...Array.from(
      cleaned.matchAll(/(?:int|void|long|bool|string|double)\s+([a-zA-Z_]\w*)\s*\([^)]*\)\s*\{/g)
    ).map((m) => m[1]),
  ].filter((n) => n !== 'main');

  for (const fn of fnNames) {
    const calls = (cleaned.match(new RegExp(`\\b${fn}\\s*\\(`, 'g')) || []).length - 1;
    if (calls >= 2) recursiveCalls = Math.max(recursiveCalls, calls);
    else if (calls === 1) recursiveCalls = Math.max(recursiveCalls, 1);
  }

  let time = 'O(1)';
  let reason = 'Constant work without loops or recursion';

  if (recursiveCalls >= 2 && !/\bmemo|dp|cache|lru_cache\b/i.test(cleaned)) {
    time = 'O(2^n)';
    reason = 'Branching recursion detected (no memoization)';
  } else if (maxLoopDepth >= 3) {
    time = 'O(n³)';
    reason = `${maxLoopDepth} nested loop levels detected`;
  } else if (maxLoopDepth === 2) {
    time = 'O(n²)';
    reason = 'Nested loop (depth 2) detected';
  } else if (hasSort && maxLoopDepth <= 1) {
    time = 'O(n log n)';
    reason = 'Comparison sort detected';
  } else if (maxLoopDepth === 1 && hasLogHalving) {
    time = 'O(log n)';
    reason = 'Halving loop / binary search pattern';
  } else if (maxLoopDepth === 1 || recursiveCalls === 1) {
    time = 'O(n)';
    reason = maxLoopDepth === 1 ? 'Single loop pass detected' : 'Linear recursion detected';
  }

  let space = 'O(1)';
  if (/\[\s*\[|\bnew\s+\w+\s*\[.*\]\s*\[|vector\s*<\s*vector|vec!\s*\[\s*vec!/.test(cleaned)) {
    space = 'O(n²)';
  } else if (
    /\b(dict|set|Map|Set|HashMap|HashSet|BTreeMap|Vec|unordered_map|unordered_set|deque|list|ArrayList|vector|dp|memo|make\s*\(\s*map)\b|\{\}|\[\]\s*$/.test(
      cleaned
    ) ||
    recursiveCalls >= 1
  ) {
    space = 'O(n)';
  }

  const opt = normalizeBigO(optimalTime);
  let matchesOptimal: boolean | null = null;
  if (opt && RANK[time] && RANK[opt]) {
    matchesOptimal = RANK[time] <= RANK[opt];
  }

  return { time, space, reason, matchesOptimal };
}
