import crypto from 'node:crypto';
import type { Context, Next } from 'hono';
import type { ProblemRecord, RoomRecord, UserRecord } from './db.js';
import { supabaseAdmin } from './supabase.js';

export type UserRole = 'student' | 'teacher' | 'admin';

export interface TokenPayload {
  userId: string;
  role: UserRole;
  name: string;
  email: string;
  iat: number;
  exp: number;
}

const JWT_SECRET =
  process.env.BOXCODE_JWT_SECRET ||
  process.env.JWT_SECRET ||
  crypto.createHash('sha256').update(`boxcode_supabase_v3_${process.cwd()}`).digest('hex');

const ACCESS_TTL_SEC = 24 * 60 * 60; // 24h
const REFRESH_TTL_SEC = 7 * 24 * 60 * 60; // 7d

function b64url(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function unb64url(input: string): string {
  const pad = input.length % 4 ? '='.repeat(4 - (input.length % 4)) : '';
  return Buffer.from(input.replace(/-/g, '+').replace(/_/g, '/') + pad, 'base64').toString('utf8');
}

export function signJwt(
  payload: Omit<TokenPayload, 'iat' | 'exp'>,
  ttlSec = ACCESS_TTL_SEC
): string {
  const iat = Math.floor(Date.now() / 1000);
  const full: TokenPayload = { ...payload, iat, exp: iat + ttlSec };
  const header = b64url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const body = b64url(JSON.stringify(full));
  const sig = b64url(crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest());
  return `${header}.${body}.${sig}`;
}

export function verifyJwt(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = b64url(
      crypto.createHmac('sha256', JWT_SECRET).update(`${header}.${body}`).digest()
    );
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const parsed = JSON.parse(unb64url(body)) as TokenPayload;
    if (!parsed.userId || !parsed.role || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    if (parsed.role !== 'student' && parsed.role !== 'teacher' && parsed.role !== 'admin') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookie(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [k, ...rest] = part.trim().split('=');
    if (k === name) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export async function resolveProfileFromSupabaseToken(
  sbToken: string
): Promise<UserRecord | null> {
  try {
    const { data, error } = await supabaseAdmin.auth.getUser(sbToken);
    if (error || !data?.user) return null;
    const sbUser = data.user;
    const email = (sbUser.email || `${sbUser.id}@supabase.user`).toLowerCase();
    const meta = (sbUser.user_metadata || {}) as Record<string, unknown>;
    const name =
      (typeof meta.full_name === 'string' && meta.full_name.trim()) ||
      (typeof meta.name === 'string' && meta.name.trim()) ||
      email.split('@')[0];
    const requestedRole: 'student' | 'teacher' =
      meta.role === 'teacher' ? 'teacher' : 'student';

    const { data: existing } = await supabaseAdmin
      .from('profiles')
      .select('*')
      .or(`supabase_uid.eq.${sbUser.id},email.eq.${email}`)
      .maybeSingle();

    if (existing) {
      if (!existing.supabase_uid) {
        await supabaseAdmin
          .from('profiles')
          .update({ supabase_uid: sbUser.id, name })
          .eq('id', existing.id);
      }
      return existing as UserRecord;
    }

    const created: UserRecord = {
      id: sbUser.id,
      supabase_uid: sbUser.id,
      name,
      email,
      role: requestedRole,
      created_at: Date.now(),
    };
    const { data: inserted } = await supabaseAdmin
      .from('profiles')
      .upsert(created, { onConflict: 'email' })
      .select('*')
      .single();
    return (inserted as UserRecord) || created;
  } catch {
    return null;
  }
}

export async function extractAuthUser(c: Context): Promise<TokenPayload | null> {
  const authHeader = c.req.header('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.slice(7).trim();
    const localVerified = verifyJwt(token);
    if (localVerified) return localVerified;

    const sbProfile = await resolveProfileFromSupabaseToken(token);
    if (sbProfile) {
      const iat = Math.floor(Date.now() / 1000);
      return {
        userId: sbProfile.id,
        role: sbProfile.role,
        name: sbProfile.name,
        email: sbProfile.email,
        iat,
        exp: iat + ACCESS_TTL_SEC,
      };
    }
  }
  const cookieToken = parseCookie(c.req.header('cookie'), 'boxcode_token');
  if (cookieToken) {
    return verifyJwt(cookieToken);
  }
  return null;
}

export async function verifyWsAuthToken(token: string | null | undefined): Promise<TokenPayload | null> {
  if (!token) return null;
  const localVerified = verifyJwt(token);
  if (localVerified) return localVerified;
  const sbProfile = await resolveProfileFromSupabaseToken(token);
  if (!sbProfile) return null;
  const iat = Math.floor(Date.now() / 1000);
  return {
    userId: sbProfile.id,
    role: sbProfile.role,
    name: sbProfile.name,
    email: sbProfile.email,
    iat,
    exp: iat + ACCESS_TTL_SEC,
  };
}

export function getClientIp(c: Context): string {
  return (
    c.req.header('x-forwarded-for')?.split(',')[0].trim() ||
    c.req.header('x-real-ip') ||
    'local'
  );
}

export function sanitizeText(value: unknown, maxLen = 500): string {
  if (typeof value !== 'string') return '';
  return value.replace(/<[^>]*>/g, '').trim().slice(0, maxLen);
}

export async function logAudit(
  userId: string,
  action: string,
  target: string,
  ip: string
): Promise<void> {
  try {
    await supabaseAdmin.from('audit_logs').insert({
      user_id: userId,
      action,
      target: target.slice(0, 200),
      ip: ip.slice(0, 64),
      created_at: Date.now(),
    });
  } catch {
    // non-fatal audit failure
  }
}

export function setAuthCookies(c: Context, user: UserRecord): { accessToken: string } {
  const payload = {
    userId: user.id,
    role: user.role,
    name: user.name,
    email: user.email,
  };
  const accessToken = signJwt(payload, ACCESS_TTL_SEC);
  const refreshToken = signJwt(payload, REFRESH_TTL_SEC);
  const isHttps =
    c.req.url.startsWith('https://') ||
    c.req.header('x-forwarded-proto')?.split(',')[0].trim().toLowerCase() === 'https';
  const secureFlag = isHttps ? '; Secure' : '';
  c.header(
    'Set-Cookie',
    `boxcode_token=${encodeURIComponent(accessToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${ACCESS_TTL_SEC}${secureFlag}`,
    { append: true }
  );
  c.header(
    'Set-Cookie',
    `boxcode_refresh=${encodeURIComponent(refreshToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${REFRESH_TTL_SEC}${secureFlag}`,
    { append: true }
  );
  return { accessToken };
}

export function clearAuthCookies(c: Context): void {
  const isHttps =
    c.req.url.startsWith('https://') ||
    c.req.header('x-forwarded-proto')?.split(',')[0].trim().toLowerCase() === 'https';
  const secureFlag = isHttps ? '; Secure' : '';
  c.header('Set-Cookie', `boxcode_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`, {
    append: true,
  });
  c.header('Set-Cookie', `boxcode_refresh=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureFlag}`, {
    append: true,
  });
}

export function requireRole(...roles: UserRole[]) {
  return async (c: Context, next: Next) => {
    const user = await extractAuthUser(c);
    if (!user) {
      return c.json({ error: 'Authentication required' }, 401);
    }
    if (!roles.includes(user.role)) {
      return c.json({ error: `Forbidden: requires ${roles.join(' or ')} role` }, 403);
    }
    c.set('authUser' as never, user as never);
    await next();
  };
}

export async function requireRoomOwner(c: Context, next: Next) {
  const user = await extractAuthUser(c);
  if (!user) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  const code = (c.req.param('code') || c.req.param('id') || '').toUpperCase().trim();
  const { data: room } = await supabaseAdmin
    .from('rooms')
    .select('*')
    .eq('code', code)
    .maybeSingle();
  if (!room) {
    return c.json({ error: 'Room not found' }, 404);
  }
  if (user.role !== 'admin' && room.teacher_id !== user.userId) {
    return c.json({ error: 'Forbidden: only the room owner can perform this action' }, 403);
  }
  c.set('authUser' as never, user as never);
  c.set('roomRecord' as never, room as RoomRecord as never);
  await next();
}

export async function requireProblemOwner(c: Context, next: Next) {
  const user = await extractAuthUser(c);
  if (!user) {
    return c.json({ error: 'Authentication required' }, 401);
  }
  const id = (c.req.param('id') || '').trim();
  const { data: problem } = await supabaseAdmin
    .from('problems')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (!problem) {
    return c.json({ error: 'Problem not found' }, 404);
  }
  if (user.role !== 'admin' && problem.created_by !== user.userId) {
    return c.json({ error: 'Forbidden: only the problem creator can access this' }, 403);
  }
  c.set('authUser' as never, user as never);
  c.set('problemRecord' as never, problem as ProblemRecord as never);
  await next();
}
