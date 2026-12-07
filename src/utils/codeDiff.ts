export interface DiffLine {
  kind: 'same' | 'add' | 'remove';
  leftNum: number | null;
  rightNum: number | null;
  text: string;
}

export function computeLineDiff(leftCode: string, rightCode: string): DiffLine[] {
  const a = leftCode.split('\n');
  const b = rightCode.split('\n');
  const m = a.length;
  const n = b.length;

  // LCS dynamic programming table (fast for files up to ~1500 lines)
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (a[i] === b[j]) dp[i][j] = dp[i + 1][j + 1] + 1;
      else dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
    }
  }

  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) {
      out.push({ kind: 'same', leftNum: i + 1, rightNum: j + 1, text: a[i] });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ kind: 'remove', leftNum: i + 1, rightNum: null, text: a[i] });
      i++;
    } else {
      out.push({ kind: 'add', leftNum: null, rightNum: j + 1, text: b[j] });
      j++;
    }
  }
  while (i < m) {
    out.push({ kind: 'remove', leftNum: i + 1, rightNum: null, text: a[i] });
    i++;
  }
  while (j < n) {
    out.push({ kind: 'add', leftNum: null, rightNum: j + 1, text: b[j] });
    j++;
  }
  return out;
}
