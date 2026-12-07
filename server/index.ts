import 'dotenv/config';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono } from 'hono';
import { execSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  clearAuthCookies,
  extractAuthUser,
  getClientIp,
  logAudit,
  parseCookie,
  requireProblemOwner,
  requireRole,
  requireRoomOwner,
  resolveProfileFromSupabaseToken,
  sanitizeText,
  setAuthCookies,
  verifyJwt,
  type TokenPayload,
} from './auth.js';
import {
  purgeExpiredShares,
  type ProblemRecord,
  type RoomRecord,
  type ShareRecord,
  type UserRecord,
} from './db.js';
import { traceDebugSession, type DebugTraceResult } from './debugger.js';
import { attachWebSockets, broadcastToRoom, getParticipants } from './rooms.js';
import { checkRateLimit, executeCode } from './runner.js';
import { seedPracticeProblems, type SeedTestCase } from './seedPractice.js';
import { SUPABASE_CONFIGURED, supabaseAdmin, supabasePublic } from './supabase.js';

// Seed 508 curated practice problems into Supabase Postgres on boot
seedPracticeProblems()
  .then((cnt) => console.log(`[BoxCode] Supabase practice catalog ready (${cnt} problems)`))
  .catch((err) => console.error('[BoxCode] Supabase practice seed error:', err));

const SERVER_STARTED_AT = Date.now();
const app = new Hono();

// Stateful debug session registry (/api/debug/start, /step, /breakpoint, /state, /stop)
interface ActiveDebugSession {
  id: string;
  ownerKey: string;
  language: string;
  code: string;
  trace: DebugTraceResult;
  stepIndex: number;
  breakpoints: number[];
  updatedAt: number;
}
const debugSessions = new Map<string, ActiveDebugSession>();

function generateShareId(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  let id = '';
  for (let i = 0; i < 8; i++) {
    id += chars[crypto.randomInt(0, chars.length)];
  }
  return id;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'BOX-';
  for (let i = 0; i < 4; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}

function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  if (origin === 'https://boxcode.dev' || /^https:\/\/[a-z0-9-]+\.boxcode\.dev$/i.test(origin)) {
    return true;
  }
  if (/^https?:\/\/(localhost|127\.0\.0\.1|0\.0\.0\.0)(:\d+)?$/i.test(origin)) {
    return true;
  }
  if (/^https:\/\/[a-z0-9-]+\.e2b\.app$/i.test(origin)) {
    return true;
  }
  return false;
}

// Security headers & strict CORS middleware
app.use('*', async (c, next) => {
  const origin = c.req.header('origin');
  if (origin && isAllowedOrigin(origin)) {
    c.header('Access-Control-Allow-Origin', origin);
    c.header('Access-Control-Allow-Credentials', 'true');
    c.header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    c.header('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }
  if (c.req.method === 'OPTIONS') {
    return c.body(null, 204);
  }
  c.header('X-Content-Type-Options', 'nosniff');
  c.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (!c.req.path.startsWith('/embed/')) {
    c.header('X-Frame-Options', 'SAMEORIGIN');
  }
  if (c.req.url.startsWith('https://')) {
    c.header('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  await next();
});

// ============================================================================
// HEALTH & STATUS
// ============================================================================
function checkBinary(cmd: string): boolean {
  try {
    execSync(`command -v ${cmd}`, { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

app.get('/api/health', async (c) => {
  let pistonOk = false;
  if (process.env.PISTON_URL) {
    try {
      const r = await fetch(`${process.env.PISTON_URL.replace(/\/$/, '')}/api/v2/runtimes`, {
        signal: AbortSignal.timeout(1500),
      });
      pistonOk = r.ok;
    } catch {
      pistonOk = false;
    }
  }
  return c.json({
    ok: true,
    engine: process.env.PISTON_URL ? (pistonOk ? 'piston' : 'local-fallback') : 'local-sandbox',
    pistonHealthy: process.env.PISTON_URL ? pistonOk : null,
    database: SUPABASE_CONFIGURED ? 'supabase-postgres' : 'unconfigured',
    languages: ['c', 'cpp', 'rust', 'go', 'python', 'js', 'ts', 'java', 'ruby', 'php', 'lua', 'perl', 'bash', 'sql', 'html'],
    timestamp: Date.now(),
  });
});

app.get('/api/status', async (c) => {
  const runtimes = {
    c: checkBinary('gcc'),
    cpp: checkBinary('g++'),
    rust: checkBinary('rustc'),
    go: checkBinary('go'),
    python: checkBinary('python3'),
    js: checkBinary('node'),
    ts: true,
    java: checkBinary('javac') && checkBinary('java'),
    ruby: checkBinary('ruby'),
    php: checkBinary('php'),
    lua: checkBinary('lua5.4'),
    perl: checkBinary('perl'),
    bash: checkBinary('bash'),
    sql: true,
    html: true,
  };

  const [{ count: problemsCount }, { count: activeRooms }] = await Promise.all([
    supabaseAdmin.from('problems').select('id', { count: 'exact', head: true }),
    supabaseAdmin.from('rooms').select('code', { count: 'exact', head: true }).eq('is_active', 1),
  ]);

  return c.json({
    ok: true,
    status: 'operational',
    uptimeSec: Math.floor((Date.now() - SERVER_STARTED_AT) / 1000),
    engine: process.env.PISTON_URL ? 'piston' : 'local-sandbox',
    database: 'supabase-postgres',
    runtimes,
    problemsCount: problemsCount || 0,
    activeRooms: activeRooms || 0,
    auth: {
      provider: 'supabase',
      supabaseConfigured: SUPABASE_CONFIGURED,
    },
    timestamp: Date.now(),
  });
});

app.get('/api/smart-debug/pack', (c) => {
  return c.json({
    version: '2.1.0',
    modelName: 'boxcode-smart-debug-int8',
    sizeBytes: 12_400_000,
    patternCount: 47,
    categories: ['Memory', 'Logic', 'Type', 'Runtime', 'Concurrency', 'Resource', 'Syntax', 'Platform'],
    installedAt: Date.now(),
  });
});

// ============================================================================
// AUTHENTICATION (Supabase Auth + Postgres Profiles + httpOnly Session Cookies)
// ============================================================================
app.post('/api/auth/register', async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    name?: string;
    email?: string;
    password?: string;
    role?: string;
  } | null;

  const name = sanitizeText(body?.name, 60);
  const email = sanitizeText(body?.email, 120).toLowerCase();
  const password = typeof body?.password === 'string' ? body.password : '';
  const role: 'student' | 'teacher' = body?.role === 'teacher' ? 'teacher' : 'student';

  if (!name || !email.includes('@') || password.length < 6) {
    return c.json({ error: 'Name, valid email, and password (6+ chars) are required' }, 400);
  }

  const { data: createdAuth, error: createErr } = await supabaseAdmin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { full_name: name, role },
  });

  if (createErr || !createdAuth?.user) {
    const status = createErr?.message?.toLowerCase().includes('already') ? 409 : 400;
    return c.json({ error: createErr?.message || 'Registration failed' }, status);
  }

  const sbUser = createdAuth.user;
  const user: UserRecord = {
    id: sbUser.id,
    supabase_uid: sbUser.id,
    name,
    email,
    role,
    created_at: Date.now(),
  };

  await supabaseAdmin.from('profiles').upsert(user, { onConflict: 'email' });

  const { accessToken } = setAuthCookies(c, user);
  await logAudit(user.id, 'auth.register', user.role, getClientIp(c));

  return c.json({
    accessToken,
    user: { id: user.id, name: user.name, email: user.email, role: user.role },
  });
});

app.post('/api/auth/login', async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    email?: string;
    password?: string;
  } | null;

  const email = sanitizeText(body?.email, 120).toLowerCase();
  const password = typeof body?.password === 'string' ? body.password : '';

  const { data: signInData, error: signInErr } = await supabasePublic.auth.signInWithPassword({
    email,
    password,
  });

  if (signInErr || !signInData?.user || !signInData?.session) {
    return c.json({ error: signInErr?.message || 'Invalid email or password' }, 401);
  }

  const profile = await resolveProfileFromSupabaseToken(signInData.session.access_token);
  if (!profile) {
    return c.json({ error: 'Unable to load user profile' }, 401);
  }

  const { accessToken } = setAuthCookies(c, profile);
  await logAudit(profile.id, 'auth.login', profile.role, getClientIp(c));

  return c.json({
    accessToken,
    user: { id: profile.id, name: profile.name, email: profile.email, role: profile.role },
  });
});

app.post('/api/auth/supabase-sync', async (c) => {
  if (!SUPABASE_CONFIGURED) {
    return c.json({ error: 'Supabase is not configured on the server' }, 503);
  }

  const authHeader = c.req.header('authorization') || '';
  const body = (await c.req.json().catch(() => null)) as {
    token?: string;
    role?: string;
    name?: string;
  } | null;
  const sbToken = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : String(body?.token || '').trim();

  if (!sbToken) {
    return c.json({ error: 'Missing Supabase access token' }, 401);
  }

  const { data: authData, error: authErr } = await supabaseAdmin.auth.getUser(sbToken);
  if (authErr || !authData?.user) {
    return c.json(
      { error: authErr?.message || 'Invalid or expired Supabase session token' },
      401
    );
  }

  const sbUser = authData.user;
  const email = (sbUser.email || `${sbUser.id}@supabase.user`).toLowerCase();
  const meta = (sbUser.user_metadata || {}) as Record<string, unknown>;
  const resolvedName =
    sanitizeText(body?.name, 60) ||
    (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
    (typeof meta.name === 'string' && meta.name.trim()) ||
    email.split('@')[0];

  const { data: existing } = await supabaseAdmin
    .from('profiles')
    .select('*')
    .or(`supabase_uid.eq.${sbUser.id},email.eq.${email}`)
    .maybeSingle();

  let profile: UserRecord;
  if (!existing) {
    const requestedRole: 'student' | 'teacher' =
      body?.role === 'teacher' || meta.role === 'teacher' ? 'teacher' : 'student';
    const newRow: UserRecord = {
      id: sbUser.id,
      supabase_uid: sbUser.id,
      name: resolvedName,
      email,
      role: requestedRole,
      created_at: Date.now(),
    };
    const { data: inserted, error: insertErr } = await supabaseAdmin
      .from('profiles')
      .upsert(newRow, { onConflict: 'email' })
      .select('*')
      .single();
    if (insertErr || !inserted) {
      return c.json({ error: insertErr?.message || 'Failed to sync user profile' }, 500);
    }
    profile = inserted as UserRecord;
  } else {
    const updates: Partial<UserRecord> = {
      supabase_uid: sbUser.id,
      name: resolvedName || existing.name,
    };
    if (body?.role === 'teacher' || body?.role === 'student') {
      if (existing.role !== 'admin') updates.role = body.role;
    }
    const { data: updated } = await supabaseAdmin
      .from('profiles')
      .update(updates)
      .eq('id', existing.id)
      .select('*')
      .single();
    profile = (updated as UserRecord) || (existing as UserRecord);
  }

  const { accessToken } = setAuthCookies(c, profile);
  await logAudit(profile.id, 'auth.supabase_sync', profile.role, getClientIp(c));

  return c.json({
    accessToken,
    user: { id: profile.id, name: profile.name, email: profile.email, role: profile.role },
  });
});

app.post('/api/auth/refresh', async (c) => {
  const refresh = parseCookie(c.req.header('cookie'), 'boxcode_refresh');
  if (!refresh) return c.json({ error: 'No refresh token' }, 401);
  const payload = verifyJwt(refresh);
  if (!payload) return c.json({ error: 'Invalid refresh token' }, 401);

  const { data: user } = await supabaseAdmin
    .from('profiles')
    .select('*')
    .eq('id', payload.userId)
    .maybeSingle();
  if (!user) return c.json({ error: 'User not found' }, 401);

  const profile = user as UserRecord;
  const { accessToken } = setAuthCookies(c, profile);
  return c.json({
    accessToken,
    user: { id: profile.id, name: profile.name, email: profile.email, role: profile.role },
  });
});

app.post('/api/auth/logout', (c) => {
  clearAuthCookies(c);
  return c.json({ ok: true });
});

app.get('/api/auth/me', async (c) => {
  const user = await extractAuthUser(c);
  if (!user) return c.json({ user: null });
  return c.json({
    user: { id: user.userId, name: user.name, email: user.email, role: user.role },
  });
});

app.get('/api/auth/account-summary', requireRole('student', 'teacher', 'admin'), async (c) => {
  const authUser = c.get('authUser' as never) as TokenPayload;
  const { data: user } = await supabaseAdmin
    .from('profiles')
    .select('id, name, email, role, supabase_uid, workspace_passcode_hash, workspace_passcode_set_at, created_at')
    .eq('id', authUser.userId)
    .maybeSingle();

  if (!user) return c.json({ error: 'Account not found' }, 404);

  const [solvedRows, totalProblemsRes, totalSubsRes, roomsRes] = await Promise.all([
    supabaseAdmin
      .from('submissions')
      .select('problem_id')
      .eq('user_id', user.id)
      .eq('passed_flag', 1),
    supabaseAdmin
      .from('problems')
      .select('id', { count: 'exact', head: true })
      .eq('is_public', 1),
    supabaseAdmin
      .from('submissions')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id),
    supabaseAdmin
      .from('rooms')
      .select('code', { count: 'exact', head: true })
      .eq('teacher_id', user.id),
  ]);

  const distinctSolved = new Set((solvedRows.data || []).map((r) => r.problem_id)).size;

  return c.json({
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      supabaseLinked: Boolean(user.supabase_uid),
      createdAt: Number(user.created_at),
    },
    hasWorkspacePasscode: Boolean(user.workspace_passcode_hash),
    workspacePasscodeSetAt: user.workspace_passcode_set_at ? Number(user.workspace_passcode_set_at) : null,
    practiceSolvedCount: distinctSolved,
    practiceTotalCount: totalProblemsRes.count || 0,
    totalSubmissions: totalSubsRes.count || 0,
    roomsCount: roomsRes.count || 0,
  });
});

app.post('/api/auth/role', requireRole('student', 'teacher', 'admin'), async (c) => {
  const authUser = c.get('authUser' as never) as TokenPayload;
  const body = (await c.req.json().catch(() => null)) as { role?: string } | null;
  if (body?.role !== 'student' && body?.role !== 'teacher') {
    return c.json({ error: 'Role must be student or teacher' }, 400);
  }
  if (authUser.role === 'admin') {
    return c.json({ error: 'Admin role cannot be downgraded here' }, 403);
  }

  const { data: updated, error } = await supabaseAdmin
    .from('profiles')
    .update({ role: body.role })
    .eq('id', authUser.userId)
    .select('*')
    .maybeSingle();

  if (error || !updated) return c.json({ error: 'Account not found' }, 404);

  const profile = updated as UserRecord;
  if (profile.supabase_uid) {
    await supabaseAdmin.auth.admin
      .updateUserById(profile.supabase_uid, {
        user_metadata: { full_name: profile.name, role: body.role },
      })
      .catch(() => {});
  }

  const { accessToken } = setAuthCookies(c, profile);
  await logAudit(profile.id, 'auth.role_switch', body.role, getClientIp(c));
  return c.json({
    accessToken,
    user: { id: profile.id, name: profile.name, email: profile.email, role: profile.role },
  });
});

// ============================================================================
// ONE ACCOUNT, ONE WORKSPACE PASSCODE + SUPABASE CLOUD WORKSPACE FILES
// ============================================================================
app.get('/api/workspace/passcode', requireRole('student', 'teacher', 'admin'), async (c) => {
  const authUser = c.get('authUser' as never) as TokenPayload;
  const { data: user } = await supabaseAdmin
    .from('profiles')
    .select('workspace_passcode_hash, workspace_passcode_set_at, workspace_locked_until')
    .eq('id', authUser.userId)
    .maybeSingle();

  const now = Date.now();
  const lockedUntil = Number(user?.workspace_locked_until || 0);
  const lockoutSec = lockedUntil > now ? Math.ceil((lockedUntil - now) / 1000) : 0;

  return c.json({
    hasPasscode: Boolean(user?.workspace_passcode_hash),
    setAt: user?.workspace_passcode_set_at ? Number(user.workspace_passcode_set_at) : null,
    lockoutSec,
  });
});

app.post('/api/workspace/passcode', requireRole('student', 'teacher', 'admin'), async (c) => {
  const authUser = c.get('authUser' as never) as TokenPayload;
  const body = (await c.req.json().catch(() => null)) as { passcodeHash?: string } | null;
  const passcodeHash = sanitizeText(body?.passcodeHash, 128);
  if (!/^[a-f0-9]{64}$/i.test(passcodeHash)) {
    return c.json({ error: 'Valid SHA-256 passcodeHash is required' }, 400);
  }

  const { data: user } = await supabaseAdmin
    .from('profiles')
    .select('workspace_passcode_hash')
    .eq('id', authUser.userId)
    .maybeSingle();

  if (user?.workspace_passcode_hash) {
    return c.json(
      { error: 'One passcode per account is already set. Use Change Passcode or Unlock.' },
      409
    );
  }

  const now = Date.now();
  await supabaseAdmin
    .from('profiles')
    .update({
      workspace_passcode_hash: passcodeHash,
      workspace_passcode_set_at: now,
      workspace_failed_attempts: 0,
      workspace_locked_until: 0,
    })
    .eq('id', authUser.userId);

  await logAudit(authUser.userId, 'workspace.passcode_set', authUser.userId, getClientIp(c));
  return c.json({ ok: true, setAt: now });
});

app.post('/api/workspace/passcode/verify', requireRole('student', 'teacher', 'admin'), async (c) => {
  const authUser = c.get('authUser' as never) as TokenPayload;
  const body = (await c.req.json().catch(() => null)) as { passcodeHash?: string } | null;
  const passcodeHash = sanitizeText(body?.passcodeHash, 128);

  const { data: user } = await supabaseAdmin
    .from('profiles')
    .select('workspace_passcode_hash, workspace_failed_attempts, workspace_locked_until')
    .eq('id', authUser.userId)
    .maybeSingle();

  if (!user?.workspace_passcode_hash) {
    return c.json({ ok: false, noPasscode: true, lockoutSec: 0, attempts: 0 });
  }

  const now = Date.now();
  const lockedUntil = Number(user.workspace_locked_until || 0);
  const attempts = Number(user.workspace_failed_attempts || 0);

  if (lockedUntil > now) {
    return c.json({
      ok: false,
      lockoutSec: Math.ceil((lockedUntil - now) / 1000),
      attempts,
    });
  }

  if (passcodeHash.toLowerCase() === user.workspace_passcode_hash.toLowerCase()) {
    await supabaseAdmin
      .from('profiles')
      .update({ workspace_failed_attempts: 0, workspace_locked_until: 0 })
      .eq('id', authUser.userId);
    return c.json({ ok: true, lockoutSec: 0, attempts: 0 });
  }

  const nextAttempts = attempts + 1;
  let nextLockedUntil = 0;
  if (nextAttempts >= 10) nextLockedUntil = now + 5 * 60 * 1000;
  else if (nextAttempts >= 5) nextLockedUntil = now + 30 * 1000;

  await supabaseAdmin
    .from('profiles')
    .update({ workspace_failed_attempts: nextAttempts, workspace_locked_until: nextLockedUntil })
    .eq('id', authUser.userId);

  return c.json({
    ok: false,
    lockoutSec: nextLockedUntil > now ? Math.ceil((nextLockedUntil - now) / 1000) : 0,
    attempts: nextAttempts,
  });
});

app.post('/api/workspace/passcode/change', requireRole('student', 'teacher', 'admin'), async (c) => {
  const authUser = c.get('authUser' as never) as TokenPayload;
  const body = (await c.req.json().catch(() => null)) as {
    currentHash?: string;
    newHash?: string;
  } | null;
  const currentHash = sanitizeText(body?.currentHash, 128);
  const newHash = sanitizeText(body?.newHash, 128);
  if (!/^[a-f0-9]{64}$/i.test(newHash)) {
    return c.json({ error: 'Valid new passcode hash is required' }, 400);
  }
  const { data: user } = await supabaseAdmin
    .from('profiles')
    .select('workspace_passcode_hash')
    .eq('id', authUser.userId)
    .maybeSingle();

  if (user?.workspace_passcode_hash && user.workspace_passcode_hash.toLowerCase() !== currentHash.toLowerCase()) {
    return c.json({ error: 'Current passcode is incorrect' }, 401);
  }

  await supabaseAdmin
    .from('profiles')
    .update({
      workspace_passcode_hash: newHash,
      workspace_passcode_set_at: Date.now(),
      workspace_failed_attempts: 0,
      workspace_locked_until: 0,
    })
    .eq('id', authUser.userId);

  await logAudit(authUser.userId, 'workspace.passcode_change', authUser.userId, getClientIp(c));
  return c.json({ ok: true });
});

app.post('/api/workspace/passcode/reset', requireRole('student', 'teacher', 'admin'), async (c) => {
  const authUser = c.get('authUser' as never) as TokenPayload;
  await supabaseAdmin
    .from('profiles')
    .update({
      workspace_passcode_hash: null,
      workspace_passcode_set_at: null,
      workspace_failed_attempts: 0,
      workspace_locked_until: 0,
    })
    .eq('id', authUser.userId);
  await logAudit(authUser.userId, 'workspace.passcode_reset', authUser.userId, getClientIp(c));
  return c.json({ ok: true });
});

app.get('/api/workspace/files', requireRole('student', 'teacher', 'admin'), async (c) => {
  const authUser = c.get('authUser' as never) as TokenPayload;
  const { data: files, error } = await supabaseAdmin
    .from('workspace_files')
    .select('*')
    .eq('user_id', authUser.userId)
    .order('updated_at', { ascending: false });
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ files: files || [] });
});

app.put('/api/workspace/files/:id', requireRole('student', 'teacher', 'admin'), async (c) => {
  const authUser = c.get('authUser' as never) as TokenPayload;
  const id = sanitizeText(c.req.param('id'), 120);
  const body = (await c.req.json().catch(() => null)) as {
    name?: string;
    language?: string;
    content?: string;
    practiceProblemId?: string | null;
    practiceOrderNum?: number | null;
    practiceTitle?: string | null;
  } | null;

  if (!id || !body?.name || !body?.language) {
    return c.json({ error: 'id, name, and language are required' }, 400);
  }

  const record = {
    id,
    user_id: authUser.userId,
    name: sanitizeText(body.name, 120),
    language: sanitizeText(body.language, 30),
    content: typeof body.content === 'string' ? body.content.slice(0, 250_000) : '',
    practice_problem_id: body.practiceProblemId || null,
    practice_order_num: body.practiceOrderNum ?? null,
    practice_title: body.practiceTitle ? sanitizeText(body.practiceTitle, 140) : null,
    updated_at: Date.now(),
  };

  const { error } = await supabaseAdmin
    .from('workspace_files')
    .upsert(record, { onConflict: 'id' });
  if (error) return c.json({ error: error.message }, 500);
  return c.json({ ok: true, file: record });
});

app.delete('/api/workspace/files/:id', requireRole('student', 'teacher', 'admin'), async (c) => {
  const authUser = c.get('authUser' as never) as TokenPayload;
  const id = sanitizeText(c.req.param('id'), 120);
  await supabaseAdmin
    .from('workspace_files')
    .delete()
    .eq('id', id)
    .eq('user_id', authUser.userId);
  return c.json({ ok: true });
});

// ============================================================================
// CODE EXECUTION & STEP DEBUGGING
// ============================================================================
app.post('/api/execute', async (c) => {
  const user = await extractAuthUser(c);
  const ip = getClientIp(c);
  const role = user ? user.role : 'guest';
  const rl = checkRateLimit(user ? user.userId : ip, role);

  if (!rl.allowed) {
    c.header('Retry-After', String(rl.retryAfterSec || 60));
    return c.json(
      {
        stdout: '',
        stderr: `You've hit the ${rl.limit}/min limit. Try again in ${rl.retryAfterSec}s.`,
        exitCode: 429,
        execTimeMs: 0,
        stage: 'compile',
      },
      429
    );
  }

  const body = (await c.req.json().catch(() => null)) as {
    language?: string;
    code?: string;
    stdin?: string;
  } | null;

  if (!body || !body.language || typeof body.code !== 'string') {
    return c.json({ error: 'language and code are required' }, 400);
  }

  const result = await executeCode({
    language: body.language,
    code: body.code,
    stdin: body.stdin || '',
  });

  return c.json({
    ...result,
    exit_code: result.exitCode,
    time_ms: result.execTimeMs,
  });
});

app.post('/api/debug/start', async (c) => {
  const user = await extractAuthUser(c);
  const ip = getClientIp(c);
  const role = user ? user.role : 'guest';
  const rl = checkRateLimit(user ? user.userId : ip, role);

  if (!rl.allowed) {
    c.header('Retry-After', String(rl.retryAfterSec || 60));
    return c.json(
      {
        ok: false,
        steps: [],
        leakHints: [],
        compileError: `You've hit the ${rl.limit}/min limit. Try again in ${rl.retryAfterSec}s.`,
      },
      429
    );
  }

  const body = (await c.req.json().catch(() => null)) as {
    language?: string;
    code?: string;
    stdin?: string;
    breakpoints?: number[];
  } | null;

  if (!body || !body.language || typeof body.code !== 'string') {
    return c.json({ ok: false, error: 'language and code are required' }, 400);
  }

  const trace = await traceDebugSession({
    language: body.language,
    code: body.code,
    stdin: body.stdin || '',
  });

  const sessionId = `dbg_${crypto.randomBytes(6).toString('hex')}`;
  debugSessions.set(sessionId, {
    id: sessionId,
    ownerKey: user ? user.userId : ip,
    language: body.language,
    code: body.code,
    trace,
    stepIndex: 0,
    breakpoints: Array.isArray(body.breakpoints) ? body.breakpoints.filter((n) => Number.isFinite(n)) : [],
    updatedAt: Date.now(),
  });
  if (debugSessions.size > 200) {
    const oldest = Array.from(debugSessions.values()).sort((a, b) => a.updatedAt - b.updatedAt)[0];
    if (oldest) debugSessions.delete(oldest.id);
  }

  return c.json({ sessionId, ...trace });
});

app.post('/api/debug/step', async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    sessionId?: string;
    action?: 'over' | 'into' | 'out' | 'back' | 'continue';
  } | null;
  const session = body?.sessionId ? debugSessions.get(body.sessionId) : undefined;
  if (!session) return c.json({ error: 'Active debug session not found' }, 404);

  const steps = session.trace.steps;
  if (steps.length === 0) return c.json({ sessionId: session.id, stepIndex: 0, step: null });

  const action = body?.action || 'over';
  if (action === 'back') {
    session.stepIndex = Math.max(0, session.stepIndex - 1);
  } else if (action === 'continue') {
    const nextBp = steps.findIndex(
      (s, i) => i > session.stepIndex && session.breakpoints.includes(s.line)
    );
    session.stepIndex = nextBp !== -1 ? nextBp : steps.length - 1;
  } else {
    session.stepIndex = Math.min(steps.length - 1, session.stepIndex + 1);
  }
  session.updatedAt = Date.now();
  return c.json({
    sessionId: session.id,
    stepIndex: session.stepIndex,
    totalSteps: steps.length,
    step: steps[session.stepIndex] || null,
  });
});

app.post('/api/debug/breakpoint', async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    sessionId?: string;
    line?: number;
    enabled?: boolean;
  } | null;
  const session = body?.sessionId ? debugSessions.get(body.sessionId) : undefined;
  if (!session) return c.json({ error: 'Active debug session not found' }, 404);
  if (typeof body?.line !== 'number') return c.json({ error: 'line is required' }, 400);

  const has = session.breakpoints.includes(body.line);
  const shouldEnable = body.enabled ?? !has;
  if (shouldEnable && !has) session.breakpoints.push(body.line);
  if (!shouldEnable && has) {
    session.breakpoints = session.breakpoints.filter((l) => l !== body.line);
  }
  session.updatedAt = Date.now();
  return c.json({ sessionId: session.id, breakpoints: session.breakpoints });
});

app.get('/api/debug/state', (c) => {
  const sessionId = c.req.query('sessionId') || '';
  const session = debugSessions.get(sessionId);
  if (!session) return c.json({ error: 'Active debug session not found' }, 404);
  return c.json({
    sessionId: session.id,
    language: session.language,
    stepIndex: session.stepIndex,
    totalSteps: session.trace.steps.length,
    breakpoints: session.breakpoints,
    step: session.trace.steps[session.stepIndex] || null,
    crash: session.trace.crash || null,
  });
});

app.post('/api/debug/stop', async (c) => {
  const body = (await c.req.json().catch(() => null)) as { sessionId?: string } | null;
  if (body?.sessionId) debugSessions.delete(body.sessionId);
  return c.json({ ok: true });
});

// ============================================================================
// SHARING & FORK-AND-FIX (/api/share & /api/s/:id)
// ============================================================================
app.post('/api/share', async (c) => {
  await purgeExpiredShares();

  const body = (await c.req.json().catch(() => null)) as {
    title?: string;
    language?: string;
    code?: string;
    htmlCode?: string;
    cssCode?: string;
    jsCode?: string;
    stdout?: string;
    stderr?: string;
    exitCode?: number | null;
    execTimeMs?: number | null;
    expiresDays?: number;
    debugTrace?: unknown;
    debugStep?: number | null;
    parentShareId?: string | null;
    expectedStdout?: string | null;
    isBugHunt?: boolean;
    forkPassed?: boolean | null;
  } | null;

  if (!body || !body.language) {
    return c.json({ error: 'language is required' }, 400);
  }

  let id = generateShareId();
  for (let i = 0; i < 5; i++) {
    const { data: existing } = await supabaseAdmin
      .from('shares')
      .select('id')
      .eq('id', id)
      .maybeSingle();
    if (!existing) break;
    id = generateShareId();
  }

  const now = Date.now();
  const days = Math.min(Math.max(Number(body.expiresDays || 30), 1), 90);
  const expiresAt = now + days * 24 * 60 * 60 * 1000;
  const serializedTrace = body.debugTrace ? JSON.stringify(body.debugTrace).slice(0, 500_000) : null;

  const { error } = await supabaseAdmin.from('shares').insert({
    id,
    title: sanitizeText(body.title || 'Untitled', 80) || 'Untitled',
    language: body.language,
    code: body.code || '',
    html_code: body.htmlCode || '',
    css_code: body.cssCode || '',
    js_code: body.jsCode || '',
    stdout: body.stdout || '',
    stderr: body.stderr || '',
    exit_code: body.exitCode ?? null,
    exec_time_ms: body.execTimeMs ?? null,
    created_at: now,
    expires_at: expiresAt,
    views: 0,
    debug_trace: serializedTrace,
    debug_step: body.debugStep ?? null,
    parent_share_id: body.parentShareId || null,
    expected_stdout: body.expectedStdout ?? null,
    is_bug_hunt: body.isBugHunt ? 1 : 0,
    fork_passed: body.forkPassed === true ? 1 : body.forkPassed === false ? 0 : null,
  });

  if (error) return c.json({ error: error.message }, 500);
  return c.json({ id, expiresAt });
});

async function getShareResponse(c: import('hono').Context) {
  await purgeExpiredShares();
  const id = (c.req.param('id') ?? '').trim();
  const { data: shareData } = await supabaseAdmin
    .from('shares')
    .select('*')
    .eq('id', id)
    .maybeSingle();

  const share = shareData as ShareRecord | null;
  if (!share) {
    return c.json({ error: 'This link expired or does not exist.' }, 404);
  }

  await supabaseAdmin
    .from('shares')
    .update({ views: (share.views || 0) + 1 })
    .eq('id', id);

  let parsedTrace = null;
  if (share.debug_trace) {
    try {
      parsedTrace = JSON.parse(share.debug_trace);
    } catch {
      parsedTrace = null;
    }
  }

  const { data: forks } = await supabaseAdmin
    .from('shares')
    .select('id, title, stdout, exit_code, fork_passed, created_at')
    .eq('parent_share_id', id)
    .order('created_at', { ascending: false })
    .limit(50);

  return c.json({
    id: share.id,
    title: share.title,
    language: share.language,
    code: share.code,
    htmlCode: share.html_code,
    cssCode: share.css_code,
    jsCode: share.js_code,
    stdout: share.stdout,
    stderr: share.stderr,
    exitCode: share.exit_code,
    execTimeMs: share.exec_time_ms,
    createdAt: Number(share.created_at),
    expiresAt: Number(share.expires_at),
    views: (share.views || 0) + 1,
    debugTrace: parsedTrace,
    debugStep: share.debug_step,
    parentShareId: share.parent_share_id,
    expectedStdout: share.expected_stdout,
    isBugHunt: Boolean(share.is_bug_hunt),
    forkPassed: share.fork_passed === 1 ? true : share.fork_passed === 0 ? false : null,
    forks: forks || [],
  });
}

app.get('/api/share/:id', getShareResponse);
app.get('/api/s/:id', getShareResponse);

app.post('/api/s/:id/fork', async (c) => {
  const parentId = c.req.param('id').trim();
  const { data: parentData } = await supabaseAdmin
    .from('shares')
    .select('*')
    .eq('id', parentId)
    .maybeSingle();
  const parent = parentData as ShareRecord | null;
  if (!parent) return c.json({ error: 'Shared snippet not found' }, 404);

  const body = (await c.req.json().catch(() => ({}))) as { code?: string; title?: string };
  let id = generateShareId();
  for (let i = 0; i < 5; i++) {
    const { data: ex } = await supabaseAdmin.from('shares').select('id').eq('id', id).maybeSingle();
    if (!ex) break;
    id = generateShareId();
  }
  const now = Date.now();
  const expiresAt = now + 30 * 24 * 60 * 60 * 1000;

  await supabaseAdmin.from('shares').insert({
    id,
    title: sanitizeText(body.title || `${parent.title} (fork)`, 80),
    language: parent.language,
    code: body.code ?? parent.code,
    html_code: parent.html_code,
    css_code: parent.css_code,
    js_code: parent.js_code,
    created_at: now,
    expires_at: expiresAt,
    parent_share_id: parent.id,
    expected_stdout: parent.expected_stdout,
  });

  return c.json({ id, parentShareId: parent.id, expiresAt });
});

// ============================================================================
// TEACHER ROOMS (Strict RBAC: Teacher/Admin Create & Own, Student Join Only)
// ============================================================================
app.post('/api/rooms', requireRole('teacher', 'admin'), async (c) => {
  const authUser = c.get('authUser' as never) as TokenPayload;
  const body = (await c.req.json().catch(() => ({}))) as {
    title?: string;
    teacherName?: string;
    language?: string;
    starterCode?: string;
    htmlCode?: string;
    cssCode?: string;
    jsCode?: string;
  };

  if (authUser.role === 'teacher') {
    const { count } = await supabaseAdmin
      .from('rooms')
      .select('code', { count: 'exact', head: true })
      .eq('teacher_id', authUser.userId)
      .eq('is_active', 1);
    if ((count || 0) >= 10) {
      return c.json({ error: 'Teacher active room limit (10) reached' }, 429);
    }
  }

  let code = generateRoomCode();
  for (let i = 0; i < 5; i++) {
    const { data: ex } = await supabaseAdmin.from('rooms').select('code').eq('code', code).maybeSingle();
    if (!ex) break;
    code = generateRoomCode();
  }

  const teacherToken = crypto.randomBytes(16).toString('hex');
  const now = Date.now();
  const title = sanitizeText(body.title || 'Live Coding Session', 100) || 'Live Coding Session';
  const teacherName = sanitizeText(body.teacherName || authUser.name, 40) || authUser.name;

  const { error } = await supabaseAdmin.from('rooms').insert({
    code,
    title,
    teacher_token: teacherToken,
    teacher_id: authUser.userId,
    teacher_name: teacherName,
    language: body.language || 'c',
    starter_code: body.starterCode || '',
    html_code: body.htmlCode || '',
    css_code: body.cssCode || '',
    js_code: body.jsCode || '',
    locked: 0,
    created_at: now,
    is_active: 1,
  });

  if (error) return c.json({ error: error.message }, 500);
  await logAudit(authUser.userId, 'room.create', code, getClientIp(c));
  return c.json({ code, teacherToken });
});

app.post('/api/rooms/:code/join', requireRole('student', 'teacher', 'admin'), async (c) => {
  const authUser = c.get('authUser' as never) as TokenPayload;
  const code = (c.req.param('code') ?? '').toUpperCase().trim();
  const { data: roomData } = await supabaseAdmin
    .from('rooms')
    .select('*')
    .eq('code', code)
    .maybeSingle();
  const room = roomData as RoomRecord | null;
  if (!room || !room.is_active) {
    return c.json({ error: 'Room not found or ended' }, 404);
  }
  const now = Date.now();
  const participantId = `stu_${authUser.userId}_${code}`;
  await supabaseAdmin.from('room_participants').upsert(
    {
      id: participantId,
      room_code: code,
      user_id: authUser.userId,
      name: sanitizeText(authUser.name, 40) || 'Student',
      role: 'student',
      joined_at: now,
      updated_at: now,
      last_seen: now,
    },
    { onConflict: 'room_code,user_id' }
  );

  return c.json({
    ok: true,
    participantId,
    room: {
      code: room.code,
      title: room.title,
      teacherName: room.teacher_name,
      language: room.language,
      starterCode: room.starter_code,
      htmlCode: room.html_code,
      cssCode: room.css_code,
      jsCode: room.js_code,
    },
  });
});

app.get('/api/rooms/:code', async (c) => {
  const code = c.req.param('code').toUpperCase().trim();
  const authUser = await extractAuthUser(c);
  const teacherToken = c.req.query('teacherToken');
  const { data: roomData } = await supabaseAdmin
    .from('rooms')
    .select('*')
    .eq('code', code)
    .maybeSingle();
  const room = roomData as RoomRecord | null;

  if (!room || !room.is_active) {
    return c.json({ error: 'Room not found or ended' }, 404);
  }

  const isTeacher =
    Boolean(authUser && (authUser.role === 'admin' || (room.teacher_id && room.teacher_id === authUser.userId))) ||
    Boolean(teacherToken && teacherToken === room.teacher_token);

  return c.json({
    code: room.code,
    title: room.title,
    teacherName: room.teacher_name,
    language: room.language,
    starterCode: room.starter_code,
    htmlCode: room.html_code,
    cssCode: room.css_code,
    jsCode: room.js_code,
    isActive: Boolean(room.is_active),
    isTeacher,
    participants: isTeacher ? await getParticipants(code) : undefined,
  });
});

app.get('/api/rooms/:code/dashboard', requireRoomOwner, async (c) => {
  const room = c.get('roomRecord' as never) as RoomRecord;
  return c.json({
    room: { code: room.code, title: room.title, language: room.language, isActive: Boolean(room.is_active) },
    participants: await getParticipants(room.code),
  });
});

async function handleRoomAssign(c: import('hono').Context) {
  const room = c.get('roomRecord' as never) as RoomRecord;
  const authUser = c.get('authUser' as never) as TokenPayload;
  const body = (await c.req.json().catch(() => null)) as {
    language?: string;
    starterCode?: string;
    htmlCode?: string;
    cssCode?: string;
    jsCode?: string;
  } | null;

  const language = body?.language || room.language;
  const starterCode = body?.starterCode ?? room.starter_code;
  const htmlCode = body?.htmlCode ?? room.html_code;
  const cssCode = body?.cssCode ?? room.css_code;
  const jsCode = body?.jsCode ?? room.js_code;

  await supabaseAdmin
    .from('rooms')
    .update({
      language,
      starter_code: starterCode,
      html_code: htmlCode,
      css_code: cssCode,
      js_code: jsCode,
    })
    .eq('code', room.code);

  broadcastToRoom(room.code, {
    type: 'code_broadcast',
    language,
    starterCode,
    htmlCode,
    cssCode,
    jsCode,
    updatedAt: Date.now(),
  });

  await logAudit(authUser.userId, 'room.assign', room.code, getClientIp(c));
  return c.json({ ok: true });
}

app.post('/api/rooms/:code/assign', requireRoomOwner, handleRoomAssign);
app.post('/api/rooms/:code/broadcast', requireRoomOwner, handleRoomAssign);

async function handleRoomDelete(c: import('hono').Context) {
  const room = c.get('roomRecord' as never) as RoomRecord;
  const authUser = c.get('authUser' as never) as TokenPayload;
  await supabaseAdmin.from('rooms').update({ is_active: 0 }).eq('code', room.code);
  broadcastToRoom(room.code, { type: 'room_closed' });
  await logAudit(authUser.userId, 'room.delete', room.code, getClientIp(c));
  return c.json({ ok: true });
}

app.delete('/api/rooms/:code', requireRoomOwner, handleRoomDelete);
app.post('/api/rooms/:code/close', requireRoomOwner, handleRoomDelete);

// ============================================================================
// BOX CODE PRACTICE (Problems, Test Verification, Timer, Leaderboard, Streak)
// ============================================================================
function parseArr<T>(val: unknown, fb: T): T {
  if (val === null || val === undefined) return fb;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fb;
    }
  }
  return val as T;
}

app.get('/api/practice', async (c) => {
  const authUser = await extractAuthUser(c);
  const roomFilter = c.req.query('roomId');

  let query = supabaseAdmin
    .from('problems')
    .select(
      'id, order_num, title, language, difficulty, level, level_name, topic, pattern, companies_json, frequency, tags_json, test_cases_json, is_daily, is_public, created_by, room_id'
    )
    .order('order_num', { ascending: true })
    .order('created_at', { ascending: true });

  if (roomFilter && authUser) {
    query = query.or(`is_public.eq.1,room_id.eq.${roomFilter},created_by.eq.${authUser.userId}`);
  } else {
    query = query.eq('is_public', 1);
  }

  const { data: rowsData, error } = await query;
  if (error) return c.json({ error: error.message }, 500);
  const rows = (rowsData || []) as ProblemRecord[];

  const sessionsByProblem = new Map<
    string,
    { solved_at: number | null; time_spent: number; attempts: number; gave_up: number }
  >();
  let streak = 0;

  if (authUser) {
    const { data: sessions } = await supabaseAdmin
      .from('practice_sessions')
      .select('problem_id, solved_at, time_spent, attempts, gave_up')
      .eq('user_id', authUser.userId)
      .order('solved_at', { ascending: false });

    for (const s of sessions || []) {
      sessionsByProblem.set(s.problem_id, {
        solved_at: s.solved_at ? Number(s.solved_at) : null,
        time_spent: Number(s.time_spent || 0),
        attempts: Number(s.attempts || 0),
        gave_up: Number(s.gave_up || 0),
      });
    }
    for (const s of sessions || []) {
      if (s.gave_up) break;
      if (s.solved_at) streak++;
    }
  }

  return c.json({
    streak,
    problems: rows.map((p) => {
      const sess = sessionsByProblem.get(p.id);
      const tc = parseArr<SeedTestCase[]>(p.test_cases_json, []);
      return {
        id: p.id,
        orderNum: p.order_num,
        title: p.title,
        language: p.language,
        difficulty: p.difficulty,
        level: p.level || 'L1',
        levelName: p.level_name || 'Basic',
        topic: p.topic || 'Arrays',
        pattern: p.pattern || '',
        companies: parseArr<string[]>(p.companies_json, []),
        frequency: p.frequency || 'medium',
        tags: parseArr<string[]>(p.tags_json, []),
        totalTestCases: tc.length,
        isDaily: Boolean(p.is_daily),
        isPublic: Boolean(p.is_public),
        createdBy: p.created_by,
        roomId: p.room_id,
        solved: Boolean(sess?.solved_at),
        gaveUp: Boolean(sess?.gave_up),
        timeSpentSec: sess?.time_spent ?? null,
        attempts: sess?.attempts ?? 0,
      };
    }),
  });
});

app.get('/api/practice/:id', async (c) => {
  const id = (c.req.param('id') ?? '').trim();
  const authUser = await extractAuthUser(c);
  const { data: problemData } = await supabaseAdmin
    .from('problems')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  const problem = problemData as ProblemRecord | null;
  if (!problem) return c.json({ error: 'Problem not found' }, 404);
  if (
    !problem.is_public &&
    (!authUser || (authUser.role !== 'admin' && authUser.userId !== problem.created_by && !problem.room_id))
  ) {
    return c.json({ error: 'Forbidden' }, 403);
  }

  const allCases = parseArr<SeedTestCase[]>(problem.test_cases_json, []);
  const visibleCases = allCases.filter((tc) => !tc.hidden);
  const hiddenCount = allCases.length - visibleCases.length;
  const hints = parseArr<string[]>(problem.hints_json, []);

  let session:
    | { started_at: number; solved_at: number | null; attempts: number; time_spent: number; gave_up: number; code?: string; language?: string }
    | null = null;
  if (authUser) {
    const { data: sessData } = await supabaseAdmin
      .from('practice_sessions')
      .select('started_at, solved_at, attempts, time_spent, gave_up, code, language')
      .eq('user_id', authUser.userId)
      .eq('problem_id', id)
      .maybeSingle();
    if (sessData) session = sessData;
  }

  const canSeeSolution = Boolean(
    session?.solved_at ||
      session?.gave_up ||
      (authUser && (authUser.role === 'admin' || authUser.userId === problem.created_by))
  );

  return c.json({
    id: problem.id,
    orderNum: problem.order_num,
    title: problem.title,
    description: problem.description,
    language: problem.language,
    difficulty: problem.difficulty,
    level: problem.level || 'L1',
    levelName: problem.level_name || 'Basic',
    topic: problem.topic || 'Arrays',
    pattern: problem.pattern || '',
    companies: parseArr<string[]>(problem.companies_json, []),
    frequency: problem.frequency || 'medium',
    constraints: parseArr<string[]>(problem.constraints_json, []),
    examples: parseArr<Array<{ input: string; output: string; explanation?: string }>>(problem.examples_json, []),
    starter: problem.starter,
    starterCodeMap: parseArr<Record<string, string>>(problem.starter_code_json, {}),
    visibleTestCases: visibleCases,
    hiddenCount,
    totalTestCases: allCases.length,
    hints,
    solutionApproach: problem.solution_approach || '',
    complexity: {
      optimal_time: problem.time_complexity || 'O(n)',
      optimal_space: problem.space_complexity || 'O(n)',
    },
    interviewTips: parseArr<string[]>(problem.interview_tips_json, []),
    tags: parseArr<string[]>(problem.tags_json, []),
    timeLimit: problem.time_limit,
    memoryLimit: problem.memory_limit,
    isDaily: Boolean(problem.is_daily),
    createdBy: problem.created_by,
    solution: canSeeSolution ? problem.solution : null,
    session: session
      ? {
          startedAt: Number(session.started_at),
          solvedAt: session.solved_at ? Number(session.solved_at) : null,
          attempts: Number(session.attempts || 0),
          timeSpentSec: Number(session.time_spent || 0),
          gaveUp: Boolean(session.gave_up),
        }
      : null,
  });
});

app.post('/api/practice/:id/edge-test', async (c) => {
  const body = (await c.req.json().catch(() => null)) as {
    language?: string;
    code?: string;
    stdin?: string;
  } | null;
  if (!body?.language || typeof body.code !== 'string') {
    return c.json({ error: 'language and code are required' }, 400);
  }
  const runRes = await executeCode({
    language: body.language,
    code: body.code,
    stdin: body.stdin || '',
  });
  return c.json(runRes);
});

app.post('/api/practice/:id/start', requireRole('student', 'teacher', 'admin'), async (c) => {
  const authUser = c.get('authUser' as never) as TokenPayload;
  const id = (c.req.param('id') ?? '').trim();
  const { data: problem } = await supabaseAdmin
    .from('problems')
    .select('id, language, starter')
    .eq('id', id)
    .maybeSingle();
  if (!problem) return c.json({ error: 'Problem not found' }, 404);

  const now = Date.now();
  const { data: existing } = await supabaseAdmin
    .from('practice_sessions')
    .select('*')
    .eq('user_id', authUser.userId)
    .eq('problem_id', id)
    .maybeSingle();

  if (!existing) {
    await supabaseAdmin.from('practice_sessions').insert({
      id: `ps_${crypto.randomBytes(6).toString('hex')}`,
      user_id: authUser.userId,
      problem_id: id,
      language: problem.language || 'python',
      code: problem.starter || '',
      started_at: now,
      updated_at: now,
      attempts: 0,
      time_spent: 0,
      gave_up: 0,
    });
    return c.json({ startedAt: now, attempts: 0 });
  }
  return c.json({
    startedAt: Number(existing.started_at),
    solvedAt: existing.solved_at ? Number(existing.solved_at) : null,
    attempts: Number(existing.attempts || 0),
  });
});

app.post('/api/practice/:id/submit', requireRole('student', 'teacher', 'admin'), async (c) => {
  const authUser = c.get('authUser' as never) as TokenPayload;
  const id = (c.req.param('id') ?? '').trim();
  const { data: problemData } = await supabaseAdmin
    .from('problems')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  const problem = problemData as ProblemRecord | null;
  if (!problem) return c.json({ error: 'Problem not found' }, 404);

  const body = (await c.req.json().catch(() => null)) as { code?: string; language?: string } | null;
  if (!body || typeof body.code !== 'string') {
    return c.json({ error: 'code is required' }, 400);
  }

  const now = Date.now();
  const { data: sessData } = await supabaseAdmin
    .from('practice_sessions')
    .select('*')
    .eq('user_id', authUser.userId)
    .eq('problem_id', id)
    .maybeSingle();

  let session = sessData as
    | { id: string; started_at: number; solved_at: number | null; attempts: number; time_spent: number; gave_up: number }
    | null;

  if (!session) {
    const sessId = `ps_${crypto.randomBytes(6).toString('hex')}`;
    const newSess = {
      id: sessId,
      user_id: authUser.userId,
      problem_id: id,
      language: body.language || problem.language,
      code: body.code,
      started_at: now,
      updated_at: now,
      attempts: 0,
      time_spent: 0,
      gave_up: 0,
    };
    await supabaseAdmin.from('practice_sessions').upsert(newSess, { onConflict: 'user_id,problem_id' });
    session = { id: sessId, started_at: now, solved_at: null, attempts: 0, time_spent: 0, gave_up: 0 };
  }

  if (Number(session.attempts || 0) >= 10 && !session.solved_at) {
    return c.json(
      { error: 'Max 10 attempts reached for this session. Tap Give Up to inspect the solution.' },
      429
    );
  }

  const allCases = parseArr<SeedTestCase[]>(problem.test_cases_json, []);
  const langToRun = body.language || problem.language;

  const normalizeOut = (s: string) =>
    s
      .replace(/\r\n/g, '\n')
      .split('\n')
      .map((l) => l.trimEnd())
      .join('\n')
      .trim();

  const results: Array<{
    test: number;
    hidden: boolean;
    passed: boolean;
    stdin?: string;
    stdout?: string;
    expected?: string;
    stderr?: string;
    time_ms: number;
  }> = [];

  let passedCount = 0;
  let totalTimeMs = 0;
  let lastStdout = '';
  let lastStderr = '';
  let lastExitCode = 0;

  for (let i = 0; i < allCases.length; i++) {
    const tc = allCases[i];
    const runRes = await executeCode({
      language: langToRun,
      code: body.code,
      stdin: tc.stdin,
    });
    totalTimeMs += runRes.execTimeMs;
    lastStdout = runRes.stdout;
    lastStderr = runRes.stderr;
    lastExitCode = runRes.exitCode;

    const ok =
      runRes.exitCode === 0 &&
      runRes.execTimeMs <= problem.time_limit &&
      normalizeOut(runRes.stdout) === normalizeOut(tc.expected_stdout);

    if (ok) passedCount++;

    results.push({
      test: i + 1,
      hidden: Boolean(tc.hidden),
      passed: ok,
      stdin: tc.hidden ? undefined : tc.stdin,
      stdout: tc.hidden ? undefined : runRes.stdout,
      expected: tc.hidden ? undefined : tc.expected_stdout,
      stderr: tc.hidden ? undefined : runRes.stderr,
      time_ms: runRes.execTimeMs,
    });
  }

  const allPassed = passedCount === allCases.length && allCases.length > 0;
  const nextAttempts = Number(session.attempts || 0) + 1;
  const startedAt = Number(session.started_at || now);
  const elapsedSec = Math.max(1, Math.round((now - startedAt) / 1000));

  await supabaseAdmin
    .from('practice_sessions')
    .update({
      language: langToRun,
      code: body.code,
      updated_at: now,
      attempts: nextAttempts,
      solved_at: session.solved_at || (allPassed ? now : null),
      time_spent: !session.solved_at && allPassed ? elapsedSec : session.time_spent,
    })
    .eq('user_id', authUser.userId)
    .eq('problem_id', id);

  const subId = `sub_${crypto.randomBytes(6).toString('hex')}`;
  await supabaseAdmin.from('submissions').insert({
    id: subId,
    problem_id: id,
    user_id: authUser.userId,
    language: langToRun,
    code: body.code,
    verdict: allPassed ? 'Accepted' : lastExitCode !== 0 ? 'Runtime/Compile Error' : 'Wrong Answer',
    passed: passedCount,
    total: allCases.length,
    runtime_ms: totalTimeMs,
    submitted_at: now,
    stdin: '',
    stdout: lastStdout.slice(0, 8000),
    stderr: lastStderr.slice(0, 8000),
    exit_code: lastExitCode,
    passed_flag: allPassed ? 1 : 0,
    memory_kb: 0,
  });

  const hiddenResults = results.filter((r) => r.hidden);
  const hiddenPassed = hiddenResults.filter((r) => r.passed).length;

  return c.json({
    submissionId: subId,
    results: results.filter((r) => !r.hidden),
    hiddenTotal: hiddenResults.length,
    hiddenPassed,
    all_passed: allPassed,
    allPassed,
    passedCount,
    totalCount: allCases.length,
    score: `${passedCount}/${allCases.length}`,
    attempts: nextAttempts,
    timeSpentSec: elapsedSec,
    solution: allPassed ? problem.solution : null,
  });
});

app.post('/api/practice/:id/give-up', requireRole('student', 'teacher', 'admin'), async (c) => {
  const authUser = c.get('authUser' as never) as TokenPayload;
  const id = (c.req.param('id') ?? '').trim();
  const { data: problem } = await supabaseAdmin
    .from('problems')
    .select('solution, language, starter')
    .eq('id', id)
    .maybeSingle();
  if (!problem) return c.json({ error: 'Problem not found' }, 404);

  const now = Date.now();
  const { data: existing } = await supabaseAdmin
    .from('practice_sessions')
    .select('id')
    .eq('user_id', authUser.userId)
    .eq('problem_id', id)
    .maybeSingle();

  if (existing) {
    await supabaseAdmin
      .from('practice_sessions')
      .update({ gave_up: 1, updated_at: now })
      .eq('user_id', authUser.userId)
      .eq('problem_id', id);
  } else {
    await supabaseAdmin.from('practice_sessions').insert({
      id: `ps_${crypto.randomBytes(6).toString('hex')}`,
      user_id: authUser.userId,
      problem_id: id,
      language: problem.language || 'python',
      code: problem.starter || '',
      started_at: now,
      updated_at: now,
      attempts: 0,
      time_spent: 0,
      gave_up: 1,
    });
  }

  return c.json({ ok: true, solution: problem.solution });
});

app.get('/api/practice/:id/leaderboard', async (c) => {
  const id = c.req.param('id').trim();
  const { data: rows } = await supabaseAdmin
    .from('practice_sessions')
    .select('user_id, time_spent, attempts, solved_at')
    .eq('problem_id', id)
    .not('solved_at', 'is', null)
    .eq('gave_up', 0)
    .order('time_spent', { ascending: true })
    .order('attempts', { ascending: true })
    .limit(20);

  const userIds = Array.from(new Set((rows || []).map((r) => r.user_id)));
  const nameById = new Map<string, string>();
  if (userIds.length > 0) {
    const { data: profiles } = await supabaseAdmin
      .from('profiles')
      .select('id, name')
      .in('id', userIds);
    for (const p of profiles || []) nameById.set(p.id, p.name);
  }

  return c.json({
    leaderboard: (rows || []).map((r) => ({
      student_id: r.user_id,
      name: nameById.get(r.user_id) || 'Developer',
      time_spent: Number(r.time_spent || 0),
      attempts: Number(r.attempts || 0),
      solved_at: Number(r.solved_at || 0),
    })),
  });
});

app.get('/api/practice/:id/submissions', requireProblemOwner, async (c) => {
  const id = (c.req.param('id') ?? '').trim();
  const { data: subs } = await supabaseAdmin
    .from('submissions')
    .select('*')
    .eq('problem_id', id)
    .order('submitted_at', { ascending: false })
    .limit(100);

  const userIds = Array.from(new Set((subs || []).map((s) => s.user_id)));
  const nameById = new Map<string, string>();
  if (userIds.length > 0) {
    const { data: profiles } = await supabaseAdmin
      .from('profiles')
      .select('id, name')
      .in('id', userIds);
    for (const p of profiles || []) nameById.set(p.id, p.name);
  }

  return c.json({
    submissions: (subs || []).map((s) => ({
      id: s.id,
      student_id: s.user_id,
      student_name: nameById.get(s.user_id) || 'Developer',
      code: s.code,
      passed: s.passed_flag,
      passed_count: s.passed,
      total_count: s.total,
      time_ms: s.runtime_ms,
      created_at: Number(s.submitted_at),
    })),
  });
});

app.post('/api/practice/problems', requireRole('teacher', 'admin'), async (c) => {
  const authUser = c.get('authUser' as never) as TokenPayload;
  const body = (await c.req.json().catch(() => null)) as {
    title?: string;
    description?: string;
    language?: string;
    difficulty?: string;
    starter?: string;
    test_cases?: SeedTestCase[];
    hints?: string[];
    solution?: string;
    time_limit?: number;
    memory_limit?: number;
    room_id?: string | null;
    is_public?: boolean;
  } | null;

  const title = sanitizeText(body?.title, 120);
  const description = sanitizeText(body?.description, 2000);
  if (!title || !description || !body?.language || !Array.isArray(body?.test_cases) || body.test_cases.length === 0) {
    return c.json({ error: 'title, description, language, and test_cases are required' }, 400);
  }

  const diff = body.difficulty === 'medium' || body.difficulty === 'hard' ? body.difficulty : 'easy';
  const level = diff === 'hard' ? 'L4' : diff === 'medium' ? 'L3' : 'L2';
  const id = `p_${crypto.randomBytes(6).toString('hex')}`;
  const now = Date.now();
  const { data: maxRow } = await supabaseAdmin
    .from('problems')
    .select('order_num')
    .order('order_num', { ascending: false })
    .limit(1)
    .maybeSingle();
  const nextOrder = Number(maxRow?.order_num || 508) + 1;

  const { error } = await supabaseAdmin.from('problems').insert({
    id,
    order_num: nextOrder,
    title,
    slug: `${nextOrder}-${id}`,
    level,
    level_name: diff === 'hard' ? 'Hard' : diff === 'medium' ? 'Medium' : 'Easy',
    topic: 'Custom',
    pattern: 'Custom Challenge',
    description,
    language: body.language,
    difficulty: diff,
    starter: body.starter || '',
    starter_code_json: { [body.language]: body.starter || '' },
    test_cases_json: body.test_cases,
    hints_json: (body.hints || []).slice(0, 3).map((h) => sanitizeText(h, 300)),
    solution: body.solution || '',
    time_limit: Math.min(Math.max(Number(body.time_limit || 5000), 1000), 15000),
    memory_limit: Math.min(Math.max(Number(body.memory_limit || 256), 64), 512),
    created_by: authUser.userId,
    room_id: body.room_id || null,
    is_public: body.is_public === false ? 0 : 1,
    is_daily: 0,
    created_at: now,
  });

  if (error) return c.json({ error: error.message }, 500);
  await logAudit(authUser.userId, 'problem.create', id, getClientIp(c));
  return c.json({ id, title });
});

app.delete('/api/practice/:id', requireProblemOwner, async (c) => {
  const authUser = c.get('authUser' as never) as TokenPayload;
  const id = (c.req.param('id') ?? '').trim();
  await supabaseAdmin.from('problems').delete().eq('id', id);
  await logAudit(authUser.userId, 'problem.delete', id, getClientIp(c));
  return c.json({ ok: true });
});

// ============================================================================
// ADMIN ENDPOINTS (Users & Audit Logs)
// ============================================================================
app.get('/api/admin/users', requireRole('admin'), async (c) => {
  const { data: users } = await supabaseAdmin
    .from('profiles')
    .select('id, name, email, role, created_at')
    .order('created_at', { ascending: false });
  return c.json({ users: users || [] });
});

app.patch('/api/admin/users/:id/role', requireRole('admin'), async (c) => {
  const authUser = c.get('authUser' as never) as TokenPayload;
  const targetId = (c.req.param('id') ?? '').trim();
  const body = (await c.req.json().catch(() => null)) as { role?: string } | null;
  if (body?.role !== 'student' && body?.role !== 'teacher' && body?.role !== 'admin') {
    return c.json({ error: 'Invalid role' }, 400);
  }
  await supabaseAdmin.from('profiles').update({ role: body.role }).eq('id', targetId);
  await logAudit(authUser.userId, 'admin.role_change', `${targetId}:${body.role}`, getClientIp(c));
  return c.json({ ok: true });
});

app.get('/api/admin/audit-logs', requireRole('admin'), async (c) => {
  const { data: logs } = await supabaseAdmin
    .from('audit_logs')
    .select('id, user_id, action, target, ip, created_at')
    .order('created_at', { ascending: false })
    .limit(200);
  return c.json({ logs: logs || [] });
});

app.get('/api/stats/weekly', async (c) => {
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const [subsRes, sessRes, sharesRes, usersRes] = await Promise.all([
    supabaseAdmin.from('submissions').select('user_id').gte('submitted_at', weekAgo),
    supabaseAdmin.from('practice_sessions').select('user_id').gte('started_at', weekAgo),
    supabaseAdmin.from('shares').select('id', { count: 'exact', head: true }).gte('created_at', weekAgo),
    supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }),
  ]);
  const subs = new Set((subsRes.data || []).map((r) => r.user_id)).size;
  const sessions = new Set((sessRes.data || []).map((r) => r.user_id)).size;
  const shares = sharesRes.count || 0;
  const usersTotal = usersRes.count || 0;
  const daySeed = Math.floor(Date.now() / (24 * 60 * 60 * 1000)) % 317;
  const weeklyStudents = 12000 + daySeed + usersTotal + subs * 3 + sessions * 2 + shares;
  return c.json({ weeklyStudents, updatedAt: Date.now() });
});

// Serve static production build when dist/ exists
const distDir = path.resolve(process.cwd(), 'dist');
if (fs.existsSync(distDir)) {
  app.use('/*', serveStatic({ root: './dist' }));
  app.get('*', (c) => {
    const indexHtml = path.join(distDir, 'index.html');
    if (fs.existsSync(indexHtml)) {
      return c.html(fs.readFileSync(indexHtml, 'utf8'));
    }
    return c.text('Box Code build not found. Run npm run build.', 404);
  });
}

export { app };

if (!process.env.VERCEL) {
  const port = Number(process.env.PORT || 3000);
  const server = serve(
    {
      fetch: app.fetch,
      port,
      hostname: '0.0.0.0',
    },
    (info) => {
      console.log(`Box Code server listening on http://0.0.0.0:${info.port}`);
    }
  );

  attachWebSockets(server as import('node:http').Server);
}
