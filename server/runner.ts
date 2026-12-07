import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import ts from 'typescript';

export type SupportedLanguage =
  | 'c'
  | 'cpp'
  | 'rust'
  | 'go'
  | 'python'
  | 'js'
  | 'ts'
  | 'java'
  | 'ruby'
  | 'php'
  | 'lua'
  | 'perl'
  | 'bash'
  | 'sql';

export interface RunRequest {
  language: string;
  code: string;
  stdin?: string;
}

export interface RunResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  execTimeMs: number;
  stage: 'compile' | 'run';
  engine: 'piston' | 'local';
}

export interface StreamCallbacks {
  onPhase?: (phase: 'compiling' | 'running') => void;
  onStdout?: (chunk: string) => void;
  onStderr?: (chunk: string) => void;
}

const MAX_OUTPUT_BYTES = 64 * 1024;
const COMPILE_TIMEOUT_MS = 15_000;
const RUN_TIMEOUT_MS = 5_000;

// Sliding-window RBAC rate limiter (Guest: 5/min, Student: 10/min, Teacher: 30/min, Admin: unlimited)
const rateBuckets = new Map<string, number[]>();

const ROLE_LIMITS: Record<'guest' | 'student' | 'teacher' | 'admin', number> = {
  guest: Number(process.env.RATE_LIMIT_GUEST || 5),
  student: Number(process.env.RATE_LIMIT_STUDENT || 10),
  teacher: Number(process.env.RATE_LIMIT_TEACHER || 30),
  admin: Number.POSITIVE_INFINITY,
};

export function checkRateLimit(
  key: string,
  role: 'guest' | 'student' | 'teacher' | 'admin' = 'guest'
): { allowed: boolean; retryAfterSec?: number; limit: number } {
  const limit = ROLE_LIMITS[role] ?? ROLE_LIMITS.guest;
  if (!Number.isFinite(limit)) {
    return { allowed: true, limit };
  }
  const bucketKey = `${role}:${key}`;
  const now = Date.now();
  const windowStart = now - 60_000;
  const timestamps = (rateBuckets.get(bucketKey) || []).filter((t) => t > windowStart);
  if (timestamps.length >= limit) {
    const oldest = timestamps[0];
    return {
      allowed: false,
      retryAfterSec: Math.max(1, Math.ceil((oldest + 60_000 - now) / 1000)),
      limit,
    };
  }
  timestamps.push(now);
  rateBuckets.set(bucketKey, timestamps);
  return { allowed: true, limit };
}

function normalizeLanguage(lang: string): SupportedLanguage | null {
  const l = lang.toLowerCase().trim();
  if (l === 'c') return 'c';
  if (l === 'cpp' || l === 'c++') return 'cpp';
  if (l === 'rust' || l === 'rs') return 'rust';
  if (l === 'go' || l === 'golang' || l === 'goland') return 'go';
  if (l === 'python' || l === 'py' || l === 'python3') return 'python';
  if (l === 'js' || l === 'javascript' || l === 'node') return 'js';
  if (l === 'ts' || l === 'typescript') return 'ts';
  if (l === 'java') return 'java';
  if (l === 'ruby' || l === 'rb') return 'ruby';
  if (l === 'php' || l === 'php8') return 'php';
  if (l === 'lua' || l === 'lua5.4') return 'lua';
  if (l === 'perl' || l === 'pl') return 'perl';
  if (l === 'bash' || l === 'sh' || l === 'shell') return 'bash';
  if (l === 'sql' || l === 'sqlite') return 'sql';
  return null;
}

const PISTON_LANG_MAP: Record<SupportedLanguage, { language: string; version: string; file: string }> = {
  c: { language: 'c', version: '*', file: 'main.c' },
  cpp: { language: 'c++', version: '*', file: 'main.cpp' },
  rust: { language: 'rust', version: '*', file: 'main.rs' },
  go: { language: 'go', version: '*', file: 'main.go' },
  python: { language: 'python', version: '*', file: 'main.py' },
  js: { language: 'javascript', version: '*', file: 'main.js' },
  ts: { language: 'typescript', version: '*', file: 'main.ts' },
  java: { language: 'java', version: '*', file: 'Main.java' },
  ruby: { language: 'ruby', version: '*', file: 'main.rb' },
  php: { language: 'php', version: '*', file: 'main.php' },
  lua: { language: 'lua', version: '*', file: 'main.lua' },
  perl: { language: 'perl', version: '*', file: 'main.pl' },
  bash: { language: 'bash', version: '*', file: 'main.sh' },
  sql: { language: 'sqlite3', version: '*', file: 'main.sql' },
};

async function executeViaPiston(
  pistonUrl: string,
  lang: SupportedLanguage,
  code: string,
  stdin: string,
  callbacks?: StreamCallbacks
): Promise<RunResult> {
  const spec = PISTON_LANG_MAP[lang];
  const started = Date.now();
  callbacks?.onPhase?.('running');

  const res = await fetch(`${pistonUrl.replace(/\/$/, '')}/api/v2/execute`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      language: spec.language,
      version: spec.version,
      files: [{ name: spec.file, content: code }],
      stdin,
      compile_timeout: COMPILE_TIMEOUT_MS,
      run_timeout: RUN_TIMEOUT_MS,
      compile_memory_limit: 256 * 1024 * 1024,
      run_memory_limit: 256 * 1024 * 1024,
    }),
  });

  if (!res.ok) {
    throw new Error(`Piston error (${res.status}): ${await res.text()}`);
  }

  const data = (await res.json()) as {
    compile?: { stdout?: string; stderr?: string; code?: number };
    run?: { stdout?: string; stderr?: string; code?: number };
  };

  const execTimeMs = Date.now() - started;

  if (data.compile && data.compile.code && data.compile.code !== 0) {
    const stderr = data.compile.stderr || data.compile.stdout || 'Compilation failed';
    callbacks?.onStderr?.(stderr);
    return {
      stdout: data.compile.stdout || '',
      stderr,
      exitCode: data.compile.code,
      execTimeMs,
      stage: 'compile',
      engine: 'piston',
    };
  }

  const stdout = data.run?.stdout || '';
  const stderr = data.run?.stderr || '';
  if (stdout) callbacks?.onStdout?.(stdout);
  if (stderr) callbacks?.onStderr?.(stderr);

  return {
    stdout,
    stderr,
    exitCode: data.run?.code ?? 0,
    execTimeMs,
    stage: 'run',
    engine: 'piston',
  };
}

function runCommand(
  cmd: string,
  args: string[],
  options: {
    cwd: string;
    stdin?: string;
    timeoutMs: number;
    extraEnv?: Record<string, string>;
    onStdout?: (chunk: string) => void;
    onStderr?: (chunk: string) => void;
  }
): Promise<{ stdout: string; stderr: string; exitCode: number; timedOut: boolean }> {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let totalBytes = 0;
    let truncated = false;
    let timedOut = false;
    let settled = false;

    const child = spawn(cmd, args, {
      cwd: options.cwd,
      env: {
        PATH: process.env.PATH || '/usr/local/bin:/usr/bin:/bin',
        HOME: options.cwd,
        LANG: 'C.UTF-8',
        ...(options.extraEnv || {}),
      },
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
    }, options.timeoutMs);

    const finish = (code: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (timedOut) {
        const msg = `\n[Execution timed out after ${options.timeoutMs / 1000}s]`;
        stderr += msg;
        options.onStderr?.(msg);
      }
      resolve({
        stdout,
        stderr,
        exitCode: timedOut ? 124 : code,
        timedOut,
      });
    };

    child.stdout.on('data', (buf: Buffer) => {
      if (truncated) return;
      totalBytes += buf.length;
      if (totalBytes > MAX_OUTPUT_BYTES) {
        truncated = true;
        const text = buf.toString('utf8').slice(0, 512) + '\n[Output truncated at 64KB limit]\n';
        stdout += text;
        options.onStdout?.(text);
        child.kill('SIGKILL');
        return;
      }
      const text = buf.toString('utf8');
      stdout += text;
      options.onStdout?.(text);
    });

    child.stderr.on('data', (buf: Buffer) => {
      if (truncated) return;
      totalBytes += buf.length;
      if (totalBytes > MAX_OUTPUT_BYTES) {
        truncated = true;
        const text = buf.toString('utf8').slice(0, 512) + '\n[Output truncated at 64KB limit]\n';
        stderr += text;
        options.onStderr?.(text);
        child.kill('SIGKILL');
        return;
      }
      const text = buf.toString('utf8');
      stderr += text;
      options.onStderr?.(text);
    });

    child.on('error', (err) => {
      const msg = err.message;
      stderr += msg;
      options.onStderr?.(msg);
      finish(1);
    });

    child.on('close', (code) => {
      finish(code ?? 1);
    });

    if (options.stdin !== undefined && options.stdin.length > 0) {
      child.stdin.write(options.stdin);
    }
    child.stdin.end();
  });
}

export async function executeCode(req: RunRequest, callbacks?: StreamCallbacks): Promise<RunResult> {
  const lang = normalizeLanguage(req.language);
  if (!lang) {
    return {
      stdout: '',
      stderr: `Unsupported execution language: ${req.language}`,
      exitCode: 1,
      execTimeMs: 0,
      stage: 'compile',
      engine: 'local',
    };
  }

  const pistonUrl = process.env.PISTON_URL?.trim();
  if (pistonUrl) {
    return executeViaPiston(pistonUrl, lang, req.code, req.stdin || '', callbacks);
  }

  const runId = crypto.randomBytes(6).toString('hex');
  const workDir = await fs.mkdtemp(path.join(os.tmpdir(), `boxcode-${runId}-`));
  const started = Date.now();

  try {
    if (lang === 'python') {
      const file = path.join(workDir, 'main.py');
      await fs.writeFile(file, req.code, 'utf8');
      callbacks?.onPhase?.('running');
      const res = await runCommand('python3', ['-u', 'main.py'], {
        cwd: workDir,
        stdin: req.stdin,
        timeoutMs: RUN_TIMEOUT_MS,
        onStdout: callbacks?.onStdout,
        onStderr: callbacks?.onStderr,
      });
      return {
        stdout: res.stdout,
        stderr: res.stderr,
        exitCode: res.exitCode,
        execTimeMs: Date.now() - started,
        stage: 'run',
        engine: 'local',
      };
    }

    if (lang === 'js') {
      const file = path.join(workDir, 'main.js');
      await fs.writeFile(file, req.code, 'utf8');
      callbacks?.onPhase?.('running');
      const res = await runCommand('node', ['main.js'], {
        cwd: workDir,
        stdin: req.stdin,
        timeoutMs: RUN_TIMEOUT_MS,
        onStdout: callbacks?.onStdout,
        onStderr: callbacks?.onStderr,
      });
      return {
        stdout: res.stdout,
        stderr: res.stderr,
        exitCode: res.exitCode,
        execTimeMs: Date.now() - started,
        stage: 'run',
        engine: 'local',
      };
    }

    if (lang === 'ts') {
      callbacks?.onPhase?.('compiling');
      const trans = ts.transpileModule(req.code, {
        reportDiagnostics: true,
        compilerOptions: {
          target: ts.ScriptTarget.ES2022,
          module: ts.ModuleKind.CommonJS,
        },
      });
      const diags = trans.diagnostics || [];
      if (diags.length > 0) {
        const msg = diags
          .map((d) => {
            const pos = d.file && d.start !== undefined
              ? d.file.getLineAndCharacterOfPosition(d.start)
              : null;
            const lineInfo = pos ? `main.ts:${pos.line + 1}:${pos.character + 1}: ` : '';
            return `${lineInfo}error: ${ts.flattenDiagnosticMessageText(d.messageText, '\n')}`;
          })
          .join('\n');
        callbacks?.onStderr?.(msg);
        return {
          stdout: '',
          stderr: msg,
          exitCode: 1,
          execTimeMs: Date.now() - started,
          stage: 'compile',
          engine: 'local',
        };
      }

      await fs.writeFile(path.join(workDir, 'main.js'), trans.outputText, 'utf8');
      callbacks?.onPhase?.('running');
      const res = await runCommand('node', ['main.js'], {
        cwd: workDir,
        stdin: req.stdin,
        timeoutMs: RUN_TIMEOUT_MS,
        onStdout: callbacks?.onStdout,
        onStderr: callbacks?.onStderr,
      });
      return {
        stdout: res.stdout,
        stderr: res.stderr,
        exitCode: res.exitCode,
        execTimeMs: Date.now() - started,
        stage: 'run',
        engine: 'local',
      };
    }

    if (lang === 'bash') {
      const file = path.join(workDir, 'main.sh');
      await fs.writeFile(file, req.code, 'utf8');
      callbacks?.onPhase?.('running');
      const res = await runCommand('bash', ['main.sh'], {
        cwd: workDir,
        stdin: req.stdin,
        timeoutMs: RUN_TIMEOUT_MS,
        onStdout: callbacks?.onStdout,
        onStderr: callbacks?.onStderr,
      });
      return {
        stdout: res.stdout,
        stderr: res.stderr,
        exitCode: res.exitCode,
        execTimeMs: Date.now() - started,
        stage: 'run',
        engine: 'local',
      };
    }

    if (lang === 'sql') {
      callbacks?.onPhase?.('running');
      const memDb = new Database(':memory:');
      let out = '';
      let errOut = '';
      let exitCode = 0;
      try {
        const stmts = splitSqlStatements(req.code);
        for (const s of stmts) {
          const trimmed = s.text.trim();
          if (!trimmed) continue;
          const stmt = memDb.prepare(trimmed);
          if (stmt.reader) {
            const rows = stmt.all() as Array<Record<string, unknown>>;
            out += formatSqlTable(rows) + '\n';
          } else {
            const info = stmt.run();
            out += `OK (${info.changes} row${info.changes === 1 ? '' : 's'} affected)\n`;
          }
        }
      } catch (err) {
        errOut = err instanceof Error ? err.message : String(err);
        exitCode = 1;
      } finally {
        memDb.close();
      }
      if (out) callbacks?.onStdout?.(out);
      if (errOut) callbacks?.onStderr?.(errOut);
      return {
        stdout: out,
        stderr: errOut,
        exitCode,
        execTimeMs: Date.now() - started,
        stage: 'run',
        engine: 'local',
      };
    }

    if (lang === 'rust') {
      await fs.writeFile(path.join(workDir, 'main.rs'), req.code, 'utf8');
      callbacks?.onPhase?.('compiling');
      const comp = await runCommand('rustc', ['main.rs', '-o', 'main'], {
        cwd: workDir,
        timeoutMs: COMPILE_TIMEOUT_MS,
        onStderr: callbacks?.onStderr,
      });

      if (comp.exitCode !== 0) {
        return {
          stdout: comp.stdout,
          stderr: comp.stderr || 'Rust compilation failed',
          exitCode: comp.exitCode,
          execTimeMs: Date.now() - started,
          stage: 'compile',
          engine: 'local',
        };
      }

      callbacks?.onPhase?.('running');
      const run = await runCommand(path.join(workDir, 'main'), [], {
        cwd: workDir,
        stdin: req.stdin,
        timeoutMs: RUN_TIMEOUT_MS,
        onStdout: callbacks?.onStdout,
        onStderr: callbacks?.onStderr,
      });

      return {
        stdout: run.stdout,
        stderr: run.stderr,
        exitCode: run.exitCode,
        execTimeMs: Date.now() - started,
        stage: 'run',
        engine: 'local',
      };
    }

    if (lang === 'go') {
      await fs.writeFile(path.join(workDir, 'main.go'), req.code, 'utf8');
      callbacks?.onPhase?.('compiling');
      const goEnv = {
        GOCACHE: '/tmp/boxcode-gocache',
        GOPATH: '/tmp/boxcode-gopath',
        GO111MODULE: 'off',
      };
      const comp = await runCommand('go', ['build', '-o', 'main', 'main.go'], {
        cwd: workDir,
        timeoutMs: COMPILE_TIMEOUT_MS,
        extraEnv: goEnv,
        onStderr: callbacks?.onStderr,
      });

      if (comp.exitCode !== 0) {
        return {
          stdout: comp.stdout,
          stderr: comp.stderr || 'Go build failed',
          exitCode: comp.exitCode,
          execTimeMs: Date.now() - started,
          stage: 'compile',
          engine: 'local',
        };
      }

      callbacks?.onPhase?.('running');
      const run = await runCommand(path.join(workDir, 'main'), [], {
        cwd: workDir,
        stdin: req.stdin,
        timeoutMs: RUN_TIMEOUT_MS,
        extraEnv: goEnv,
        onStdout: callbacks?.onStdout,
        onStderr: callbacks?.onStderr,
      });

      return {
        stdout: run.stdout,
        stderr: run.stderr,
        exitCode: run.exitCode,
        execTimeMs: Date.now() - started,
        stage: 'run',
        engine: 'local',
      };
    }

    if (lang === 'ruby' || lang === 'php' || lang === 'lua' || lang === 'perl') {
      const spec: Record<'ruby' | 'php' | 'lua' | 'perl', { file: string; cmd: string; args: string[] }> = {
        ruby: { file: 'main.rb', cmd: 'ruby', args: ['main.rb'] },
        php: { file: 'main.php', cmd: 'php', args: ['-f', 'main.php'] },
        lua: { file: 'main.lua', cmd: 'lua5.4', args: ['main.lua'] },
        perl: { file: 'main.pl', cmd: 'perl', args: ['main.pl'] },
      };
      const s = spec[lang];
      await fs.writeFile(path.join(workDir, s.file), req.code, 'utf8');
      callbacks?.onPhase?.('running');
      const res = await runCommand(s.cmd, s.args, {
        cwd: workDir,
        stdin: req.stdin,
        timeoutMs: RUN_TIMEOUT_MS,
        onStdout: callbacks?.onStdout,
        onStderr: callbacks?.onStderr,
      });
      return {
        stdout: res.stdout,
        stderr: res.stderr,
        exitCode: res.exitCode,
        execTimeMs: Date.now() - started,
        stage: 'run',
        engine: 'local',
      };
    }

    if (lang === 'c' || lang === 'cpp') {
      const srcName = lang === 'c' ? 'main.c' : 'main.cpp';
      const compiler = lang === 'c' ? 'gcc' : 'g++';
      const compilerArgs =
        lang === 'c'
          ? [srcName, '-O2', '-Wall', '-lm', '-o', 'main']
          : [srcName, '-std=c++17', '-O2', '-Wall', '-o', 'main'];

      await fs.writeFile(path.join(workDir, srcName), req.code, 'utf8');
      callbacks?.onPhase?.('compiling');
      const comp = await runCommand(compiler, compilerArgs, {
        cwd: workDir,
        timeoutMs: COMPILE_TIMEOUT_MS,
        onStderr: callbacks?.onStderr,
      });

      if (comp.exitCode !== 0) {
        return {
          stdout: comp.stdout,
          stderr: comp.stderr || 'Compilation failed',
          exitCode: comp.exitCode,
          execTimeMs: Date.now() - started,
          stage: 'compile',
          engine: 'local',
        };
      }

      callbacks?.onPhase?.('running');
      const run = await runCommand(path.join(workDir, 'main'), [], {
        cwd: workDir,
        stdin: req.stdin,
        timeoutMs: RUN_TIMEOUT_MS,
        onStdout: callbacks?.onStdout,
        onStderr: callbacks?.onStderr,
      });

      return {
        stdout: run.stdout,
        stderr: run.stderr,
        exitCode: run.exitCode,
        execTimeMs: Date.now() - started,
        stage: 'run',
        engine: 'local',
      };
    }

    // Java
    const match = req.code.match(/public\s+class\s+([A-Za-z_][A-Za-z0-9_]*)/);
    const className = match ? match[1] : 'Main';
    const javaFile = `${className}.java`;
    await fs.writeFile(path.join(workDir, javaFile), req.code, 'utf8');

    callbacks?.onPhase?.('compiling');
    const comp = await runCommand('javac', [javaFile], {
      cwd: workDir,
      timeoutMs: COMPILE_TIMEOUT_MS,
      onStderr: callbacks?.onStderr,
    });

    if (comp.exitCode !== 0) {
      return {
        stdout: comp.stdout,
        stderr: comp.stderr || 'Compilation failed',
        exitCode: comp.exitCode,
        execTimeMs: Date.now() - started,
        stage: 'compile',
        engine: 'local',
      };
    }

    callbacks?.onPhase?.('running');
    const run = await runCommand('java', ['-Xmx192m', className], {
      cwd: workDir,
      stdin: req.stdin,
      timeoutMs: RUN_TIMEOUT_MS,
      onStdout: callbacks?.onStdout,
      onStderr: callbacks?.onStderr,
    });

    return {
      stdout: run.stdout,
      stderr: run.stderr,
      exitCode: run.exitCode,
      execTimeMs: Date.now() - started,
      stage: 'run',
      engine: 'local',
    };
  } finally {
    await fs.rm(workDir, { recursive: true, force: true }).catch(() => undefined);
  }
}

export function splitSqlStatements(sql: string): Array<{ text: string; startLine: number }> {
  const results: Array<{ text: string; startLine: number }> = [];
  let buf = '';
  let line = 1;
  let stmtStartLine = 1;
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;

  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (ch === '\n') {
      line++;
      if (inLineComment) inLineComment = false;
      buf += ch;
      continue;
    }

    if (inLineComment) {
      buf += ch;
      continue;
    }
    if (inBlockComment) {
      buf += ch;
      if (ch === '*' && next === '/') {
        buf += next;
        i++;
        inBlockComment = false;
      }
      continue;
    }

    if (!inSingle && !inDouble) {
      if (ch === '-' && next === '-') {
        inLineComment = true;
        buf += '--';
        i++;
        continue;
      }
      if (ch === '/' && next === '*') {
        inBlockComment = true;
        buf += '/*';
        i++;
        continue;
      }
    }

    if (ch === "'" && !inDouble) inSingle = !inSingle;
    else if (ch === '"' && !inSingle) inDouble = !inDouble;

    if (ch === ';' && !inSingle && !inDouble) {
      if (buf.trim()) {
        results.push({ text: buf, startLine: stmtStartLine });
      }
      buf = '';
      stmtStartLine = line;
    } else {
      if (!buf.trim() && ch.trim()) stmtStartLine = line;
      buf += ch;
    }
  }

  if (buf.trim()) {
    results.push({ text: buf, startLine: stmtStartLine });
  }
  return results;
}

export function formatSqlTable(rows: Array<Record<string, unknown>>): string {
  if (rows.length === 0) return '(0 rows)';
  const cols = Object.keys(rows[0]);
  const widths = cols.map((c) =>
    Math.max(
      c.length,
      ...rows.map((r) => String(r[c] === null ? 'NULL' : r[c]).length)
    )
  );
  const header = cols.map((c, i) => c.padEnd(widths[i])).join(' | ');
  const sep = widths.map((w) => '-'.repeat(w)).join('-+-');
  const body = rows
    .slice(0, 50)
    .map((r) =>
      cols.map((c, i) => String(r[c] === null ? 'NULL' : r[c]).padEnd(widths[i])).join(' | ')
    )
    .join('\n');
  const extra = rows.length > 50 ? `\n... (${rows.length - 50} more rows)` : '';
  return `${header}\n${sep}\n${body}${extra}`;
}

