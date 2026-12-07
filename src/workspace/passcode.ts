import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { getActiveAuthHeaders, getActiveWorkspaceScope, openWorkspaceDB } from './db';

const SALT = 'boxcode_workspace_v1';

function settingsKeyFor(scopeKey: string): string {
  return `meta_${scopeKey}`;
}

export function hashPasscode(passcode: string, scopeKey = getActiveWorkspaceScope()): string {
  const digest = sha256(utf8ToBytes(`${SALT}:${scopeKey}:${passcode}`));
  return bytesToHex(digest);
}

export async function hasPasscode(scopeKey = getActiveWorkspaceScope()): Promise<boolean> {
  if (scopeKey !== 'guest') {
    try {
      const res = await fetch('/api/workspace/passcode', {
        headers: getActiveAuthHeaders(),
        credentials: 'include',
      });
      if (res.ok) {
        const d = await res.json();
        if (d.hasPasscode) return true;
        // If server explicitly says this account has no passcode yet, check if local cache exists to avoid false lock
        return false;
      }
    } catch {
      // offline fallback to local IndexedDB
    }
  }

  const db = await openWorkspaceDB();
  const meta = await db.get('settings', settingsKeyFor(scopeKey));
  return Boolean(meta?.passcodeHash);
}

export async function getLockoutRemainingSec(scopeKey = getActiveWorkspaceScope()): Promise<number> {
  if (scopeKey !== 'guest') {
    try {
      const res = await fetch('/api/workspace/passcode', {
        headers: getActiveAuthHeaders(),
        credentials: 'include',
      });
      if (res.ok) {
        const d = await res.json();
        if (typeof d.lockoutSec === 'number') return d.lockoutSec;
      }
    } catch {
      // fallback
    }
  }

  const db = await openWorkspaceDB();
  const meta = await db.get('settings', settingsKeyFor(scopeKey));
  if (!meta?.lockedUntil) return 0;
  const remMs = meta.lockedUntil - Date.now();
  return remMs > 0 ? Math.ceil(remMs / 1000) : 0;
}

export async function setPasscode(
  passcode: string,
  scopeKey = getActiveWorkspaceScope()
): Promise<void> {
  if (passcode.length < 4 || passcode.length > 6) {
    throw new Error('Passcode must be 4 to 6 digits');
  }
  if (!/^\d+$/.test(passcode)) {
    throw new Error('Digits only (0-9)');
  }
  const hash = hashPasscode(passcode, scopeKey);

  if (scopeKey !== 'guest') {
    const res = await fetch('/api/workspace/passcode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getActiveAuthHeaders() },
      credentials: 'include',
      body: JSON.stringify({ passcodeHash: hash }),
    });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(d.error || 'Could not set account workspace passcode');
    }
  }

  const db = await openWorkspaceDB();
  await db.put(
    'settings',
    {
      passcodeHash: hash,
      createdAt: Date.now(),
      failedAttempts: 0,
      lockedUntil: 0,
    },
    settingsKeyFor(scopeKey)
  );
}

export async function verifyPasscode(
  passcode: string,
  scopeKey = getActiveWorkspaceScope()
): Promise<{ ok: boolean; lockoutSec: number; attempts: number }> {
  const hash = hashPasscode(passcode, scopeKey);

  if (scopeKey !== 'guest') {
    try {
      const res = await fetch('/api/workspace/passcode/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getActiveAuthHeaders() },
        credentials: 'include',
        body: JSON.stringify({ passcodeHash: hash }),
      });
      if (res.ok) {
        const d = await res.json();
        if (d.ok) {
          const db = await openWorkspaceDB();
          await db.put(
            'settings',
            { passcodeHash: hash, createdAt: Date.now(), failedAttempts: 0, lockedUntil: 0 },
            settingsKeyFor(scopeKey)
          );
        }
        return {
          ok: Boolean(d.ok),
          lockoutSec: d.lockoutSec || 0,
          attempts: d.attempts || 0,
        };
      }
    } catch {
      // offline fallback below
    }
  }

  const db = await openWorkspaceDB();
  const key = settingsKeyFor(scopeKey);
  const meta = await db.get('settings', key);
  if (!meta?.passcodeHash) return { ok: false, lockoutSec: 0, attempts: 0 };

  const now = Date.now();
  if (meta.lockedUntil && meta.lockedUntil > now) {
    return {
      ok: false,
      lockoutSec: Math.ceil((meta.lockedUntil - now) / 1000),
      attempts: meta.failedAttempts || 0,
    };
  }

  if (hash === meta.passcodeHash) {
    await db.put('settings', { ...meta, failedAttempts: 0, lockedUntil: 0 }, key);
    return { ok: true, lockoutSec: 0, attempts: 0 };
  }

  const nextAttempts = (meta.failedAttempts || 0) + 1;
  let lockedUntil = 0;
  if (nextAttempts >= 10) {
    lockedUntil = now + 5 * 60 * 1000;
  } else if (nextAttempts >= 5) {
    lockedUntil = now + 30 * 1000;
  }

  await db.put('settings', { ...meta, failedAttempts: nextAttempts, lockedUntil }, key);

  return {
    ok: false,
    lockoutSec: lockedUntil > now ? Math.ceil((lockedUntil - now) / 1000) : 0,
    attempts: nextAttempts,
  };
}

export async function changePasscode(
  current: string,
  next: string,
  scopeKey = getActiveWorkspaceScope()
): Promise<void> {
  if (next.length < 4 || next.length > 6 || !/^\d+$/.test(next)) {
    throw new Error('New passcode must be 4 to 6 digits');
  }
  const check = await verifyPasscode(current, scopeKey);
  if (!check.ok) {
    throw new Error(
      check.lockoutSec > 0 ? `Locked for ${check.lockoutSec}s` : 'Current passcode is incorrect'
    );
  }
  const currentHash = hashPasscode(current, scopeKey);
  const newHash = hashPasscode(next, scopeKey);

  if (scopeKey !== 'guest') {
    const res = await fetch('/api/workspace/passcode/change', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...getActiveAuthHeaders() },
      credentials: 'include',
      body: JSON.stringify({ currentHash, newHash }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      throw new Error(d.error || 'Failed to update passcode');
    }
  }

  const db = await openWorkspaceDB();
  await db.put(
    'settings',
    { passcodeHash: newHash, createdAt: Date.now(), failedAttempts: 0, lockedUntil: 0 },
    settingsKeyFor(scopeKey)
  );
}

export async function resetWorkspaceLocal(scopeKey = getActiveWorkspaceScope()): Promise<void> {
  if (scopeKey !== 'guest') {
    try {
      await fetch('/api/workspace/passcode/reset', {
        method: 'POST',
        headers: getActiveAuthHeaders(),
        credentials: 'include',
      });
    } catch {
      // ignore offline
    }
  }

  const db = await openWorkspaceDB();
  await db.delete('settings', settingsKeyFor(scopeKey));
  await db.delete('handles', `exportDir_${scopeKey}`);
  const allFiles = await db.getAll('files');
  for (const f of allFiles) {
    if ((f.scopeKey || 'guest') === scopeKey) {
      await db.delete('files', f.id);
    }
  }
  try {
    if (navigator?.storage?.getDirectory) {
      const root = await navigator.storage.getDirectory();
      const ws = await root.getDirectoryHandle('workspace');
      await ws.removeEntry(scopeKey, { recursive: true });
    }
  } catch {
    // ignore if workspace dir doesn't exist
  }
}
