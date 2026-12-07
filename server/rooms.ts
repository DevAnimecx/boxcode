import type { IncomingMessage } from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import { parseCookie, sanitizeText, verifyWsAuthToken } from './auth.js';
import type { ParticipantRecord, RoomRecord } from './db.js';
import { checkRateLimit, executeCode } from './runner.js';
import { supabaseAdmin } from './supabase.js';

interface RoomClient {
  ws: WebSocket;
  roomCode: string;
  role: 'teacher' | 'student';
  participantId?: string;
}

interface RaceEntry {
  participantId: string;
  name: string;
  solvedAt: number;
  elapsedMs: number;
}

interface RoomRaceState {
  active: boolean;
  prompt: string;
  expectedStdout: string;
  startedAt: number;
  endsAt: number;
  leaderboard: RaceEntry[];
}

const roomClients = new Map<string, Set<RoomClient>>();
const roomRaces = new Map<string, RoomRaceState>();
const roomMirrors = new Map<
  string,
  { language: string; code: string; cursorLine: number; stdout?: string; enabled: boolean }
>();

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

export async function getParticipants(roomCode: string): Promise<ParticipantRecord[]> {
  const { data } = await supabaseAdmin
    .from('room_participants')
    .select('*')
    .eq('room_code', roomCode)
    .order('joined_at', { ascending: true });
  return (data || []) as ParticipantRecord[];
}

export function broadcastToRoom(roomCode: string, payload: unknown, roleFilter?: 'teacher' | 'student'): void {
  const clients = roomClients.get(roomCode);
  if (!clients) return;
  for (const client of clients) {
    if (roleFilter && client.role !== roleFilter) continue;
    sendJson(client.ws, payload);
  }
}

function getClientIp(req: IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string') return fwd.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

export function attachWebSockets(server: import('node:http').Server): void {
  const wssExec = new WebSocketServer({ noServer: true });
  const wssRoom = new WebSocketServer({ noServer: true });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url || '/', 'http://localhost');
    if (url.pathname === '/ws/execute') {
      wssExec.handleUpgrade(req, socket, head, (ws) => {
        wssExec.emit('connection', ws, req);
      });
    } else if (url.pathname === '/ws/room') {
      wssRoom.handleUpgrade(req, socket, head, (ws) => {
        wssRoom.emit('connection', ws, req);
      });
    } else {
      socket.destroy();
    }
  });

  // Streaming execution WebSocket
  wssExec.on('connection', (ws, req) => {
    const ip = getClientIp(req);
    const cookieJwt = parseCookie(req.headers.cookie, 'boxcode_token');

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          runId?: string;
          language?: string;
          code?: string;
          stdin?: string;
          authToken?: string;
        };

        if (msg.type === 'ping') {
          sendJson(ws, { type: 'pong', ts: Date.now() });
          return;
        }

        if (msg.type !== 'run' || !msg.language || typeof msg.code !== 'string') {
          sendJson(ws, { type: 'error', runId: msg.runId, message: 'Invalid run request' });
          return;
        }

        const activeUser =
          (await verifyWsAuthToken(msg.authToken)) ||
          (await verifyWsAuthToken(cookieJwt));
        const rlKey = activeUser ? activeUser.userId : ip;
        const rlRole = activeUser ? activeUser.role : 'guest';
        const rl = checkRateLimit(rlKey, rlRole);
        if (!rl.allowed) {
          sendJson(ws, {
            type: 'done',
            runId: msg.runId,
            stdout: '',
            stderr: `You've hit the ${rl.limit}/min limit for ${rlRole}. Try again in ${rl.retryAfterSec}s.`,
            exitCode: 429,
            execTimeMs: 0,
            stage: 'compile',
          });
          return;
        }

        const result = await executeCode(
          { language: msg.language, code: msg.code, stdin: msg.stdin || '' },
          {
            onPhase: (phase) => sendJson(ws, { type: 'phase', runId: msg.runId, phase }),
            onStdout: (chunk) => sendJson(ws, { type: 'stdout', runId: msg.runId, chunk }),
            onStderr: (chunk) => sendJson(ws, { type: 'stderr', runId: msg.runId, chunk }),
          }
        );

        sendJson(ws, {
          type: 'done',
          runId: msg.runId,
          ...result,
        });
      } catch (err) {
        sendJson(ws, {
          type: 'error',
          message: err instanceof Error ? err.message : 'Execution error',
        });
      }
    });
  });

  // Teacher Mode real-time WebSocket
  wssRoom.on('connection', (ws, req) => {
    let attached: RoomClient | null = null;
    const cookieJwt = parseCookie(req.headers.cookie, 'boxcode_token');

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type: string;
          roomCode?: string;
          teacherToken?: string;
          authToken?: string;
          participantId?: string;
          name?: string;
          language?: string;
          starterCode?: string;
          htmlCode?: string;
          cssCode?: string;
          jsCode?: string;
          code?: string;
          stdout?: string;
          stderr?: string;
          exitCode?: number;
          execTimeMs?: number;
        };

        if (msg.type === 'ping') {
          sendJson(ws, { type: 'pong', ts: Date.now() });
          return;
        }

        if (msg.type === 'join_room') {
          const code = (msg.roomCode || '').toUpperCase().trim();
          const { data: roomData } = await supabaseAdmin
            .from('rooms')
            .select('*')
            .eq('code', code)
            .maybeSingle();
          const room = roomData as RoomRecord | null;

          if (!room || !room.is_active) {
            sendJson(ws, { type: 'room_error', message: 'Room not found or has ended.' });
            return;
          }

          const jwtUser =
            (await verifyWsAuthToken(msg.authToken)) ||
            (await verifyWsAuthToken(cookieJwt));
          const isOwnerByJwt = Boolean(
            jwtUser && (jwtUser.role === 'admin' || (room.teacher_id && room.teacher_id === jwtUser.userId))
          );
          const isTeacher =
            isOwnerByJwt || Boolean(msg.teacherToken && msg.teacherToken === room.teacher_token);
          const role: 'teacher' | 'student' = isTeacher ? 'teacher' : 'student';

          let participantId = msg.participantId;
          if (role === 'student') {
            const studentName =
              sanitizeText(msg.name || jwtUser?.name || 'Student', 40) || 'Student';
            const now = Date.now();
            if (participantId) {
              const { data: existing } = await supabaseAdmin
                .from('room_participants')
                .select('id, user_id')
                .eq('room_code', code)
                .eq('id', participantId)
                .maybeSingle();
              if (existing) {
                await supabaseAdmin
                  .from('room_participants')
                  .update({ name: studentName, last_seen: now, updated_at: now })
                  .eq('room_code', code)
                  .eq('id', participantId);
              } else {
                participantId = undefined;
              }
            }
            if (!participantId) {
              participantId = `stu_${Math.random().toString(36).slice(2, 10)}`;
              const userId = jwtUser?.userId || participantId;
              await supabaseAdmin.from('room_participants').upsert(
                {
                  id: participantId,
                  room_code: code,
                  user_id: userId,
                  name: studentName,
                  role: 'student',
                  joined_at: now,
                  updated_at: now,
                  last_seen: now,
                },
                { onConflict: 'room_code,user_id' }
              );
            }
          }

          attached = { ws, roomCode: code, role, participantId };
          if (!roomClients.has(code)) {
            roomClients.set(code, new Set());
          }
          roomClients.get(code)!.add(attached);

          const participants = isTeacher ? await getParticipants(code) : undefined;
          sendJson(ws, {
            type: 'room_joined',
            role,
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
              isActive: Boolean(room.is_active),
            },
            participants,
            race: roomRaces.get(code) || null,
            mirror: roomMirrors.get(code) || null,
          });

          if (role === 'student') {
            broadcastToRoom(
              code,
              { type: 'participants_updated', participants: await getParticipants(code) },
              'teacher'
            );
          }
          return;
        }

        if (!attached) return;

        if (msg.type === 'teacher_broadcast' && attached.role === 'teacher') {
          const { data: roomData } = await supabaseAdmin
            .from('rooms')
            .select('*')
            .eq('code', attached.roomCode)
            .maybeSingle();
          const room = roomData as RoomRecord | null;
          if (!room) return;

          const language = msg.language || room.language;
          const starterCode = msg.starterCode ?? room.starter_code;
          const htmlCode = msg.htmlCode ?? room.html_code;
          const cssCode = msg.cssCode ?? room.css_code;
          const jsCode = msg.jsCode ?? room.js_code;

          await supabaseAdmin
            .from('rooms')
            .update({
              language,
              starter_code: starterCode,
              html_code: htmlCode,
              css_code: cssCode,
              js_code: jsCode,
            })
            .eq('code', attached.roomCode);

          broadcastToRoom(attached.roomCode, {
            type: 'code_broadcast',
            language,
            starterCode,
            htmlCode,
            cssCode,
            jsCode,
            updatedAt: Date.now(),
          });
          return;
        }

        if (msg.type === 'student_run_report' && attached.role === 'student' && attached.participantId) {
          const now = Date.now();
          await supabaseAdmin
            .from('room_participants')
            .update({
              has_run: 1,
              last_seen: now,
              updated_at: now,
              last_run_at: now,
              last_code: (msg.code || '').slice(0, 32_000),
              code: (msg.code || '').slice(0, 32_000),
              last_stdout: (msg.stdout || '').slice(0, 16_000),
              last_output: (msg.stdout || '').slice(0, 16_000),
              last_stderr: (msg.stderr || '').slice(0, 16_000),
              last_exit_code: msg.exitCode ?? 0,
              last_exec_time_ms: msg.execTimeMs ?? 0,
            })
            .eq('room_code', attached.roomCode)
            .eq('id', attached.participantId);

          broadcastToRoom(
            attached.roomCode,
            { type: 'participants_updated', participants: await getParticipants(attached.roomCode) },
            'teacher'
          );
          return;
        }

        if (msg.type === 'teacher_debug_broadcast' && attached.role === 'teacher') {
          broadcastToRoom(
            attached.roomCode,
            {
              ...(msg as Record<string, unknown>),
              type: 'debug_broadcast',
            },
            'student'
          );
          return;
        }

        if (msg.type === 'teacher_mirror_update' && attached.role === 'teacher') {
          const mirrorState = {
            language: String((msg as { language?: string }).language || 'c'),
            code: String((msg as { code?: string }).code || '').slice(0, 32_000),
            cursorLine: Number((msg as { cursorLine?: number }).cursorLine || 1),
            stdout: String((msg as { stdout?: string }).stdout || '').slice(0, 4000),
            enabled: Boolean((msg as { enabled?: boolean }).enabled),
          };
          roomMirrors.set(attached.roomCode, mirrorState);
          broadcastToRoom(
            attached.roomCode,
            {
              type: 'mirror_update',
              ...mirrorState,
            },
            'student'
          );
          return;
        }

        if (msg.type === 'teacher_start_race' && attached.role === 'teacher') {
          const durationSec = Math.min(Math.max(Number((msg as { durationSec?: number }).durationSec || 300), 30), 1800);
          const now = Date.now();
          const race: RoomRaceState = {
            active: true,
            prompt: String((msg as { prompt?: string }).prompt || 'Print the expected output!').slice(0, 500),
            expectedStdout: String((msg as { expectedStdout?: string }).expectedStdout || '').trim(),
            startedAt: now,
            endsAt: now + durationSec * 1000,
            leaderboard: [],
          };
          roomRaces.set(attached.roomCode, race);
          broadcastToRoom(attached.roomCode, { type: 'race_update', race });
          return;
        }

        if (msg.type === 'teacher_end_race' && attached.role === 'teacher') {
          const existing = roomRaces.get(attached.roomCode);
          if (existing) {
            existing.active = false;
            roomRaces.set(attached.roomCode, existing);
            broadcastToRoom(attached.roomCode, { type: 'race_update', race: existing });
          }
          return;
        }

        if (msg.type === 'student_race_submit' && attached.role === 'student' && attached.participantId) {
          const race = roomRaces.get(attached.roomCode);
          if (!race || !race.active) return;
          const now = Date.now();
          if (now > race.endsAt) return;
          const actual = String((msg as { stdout?: string }).stdout || '').trim();
          const exitCode = Number((msg as { exitCode?: number }).exitCode ?? 0);
          const passed =
            exitCode === 0 &&
            (!race.expectedStdout || actual === race.expectedStdout);
          if (passed) {
            const already = race.leaderboard.some((e) => e.participantId === attached?.participantId);
            if (!already) {
              const { data: pRow } = await supabaseAdmin
                .from('room_participants')
                .select('name')
                .eq('id', attached.participantId)
                .maybeSingle();
              race.leaderboard.push({
                participantId: attached.participantId,
                name: pRow?.name || 'Student',
                solvedAt: now,
                elapsedMs: now - race.startedAt,
              });
              race.leaderboard.sort((a, b) => a.elapsedMs - b.elapsedMs);
              roomRaces.set(attached.roomCode, race);
              broadcastToRoom(attached.roomCode, { type: 'race_update', race });
            }
          }
          return;
        }

        if (msg.type === 'close_room' && attached.role === 'teacher') {
          await supabaseAdmin
            .from('rooms')
            .update({ is_active: 0 })
            .eq('code', attached.roomCode);
          broadcastToRoom(attached.roomCode, { type: 'room_closed' });
        }
      } catch {
        // Ignore malformed WS payloads
      }
    });

    ws.on('close', () => {
      if (!attached) return;
      const set = roomClients.get(attached.roomCode);
      if (set) {
        set.delete(attached);
        if (set.size === 0) roomClients.delete(attached.roomCode);
      }
    });
  });
}
