import { supabaseAdmin } from './supabase.js';

export interface ShareRecord {
  id: string;
  title: string;
  language: string;
  code: string;
  html_code: string;
  css_code: string;
  js_code: string;
  stdout: string;
  stderr: string;
  exit_code: number | null;
  exec_time_ms: number | null;
  created_at: number;
  expires_at: number;
  views: number;
  debug_trace: string | null;
  debug_step: number | null;
  parent_share_id: string | null;
  expected_stdout: string | null;
  is_bug_hunt: number;
  fork_passed: number | null;
}

export interface RoomRecord {
  code: string;
  title: string;
  teacher_token: string;
  teacher_id: string | null;
  teacher_name: string;
  language: string;
  starter_code: string;
  html_code: string;
  css_code: string;
  js_code: string;
  locked: number;
  created_at: number;
  is_active: number;
}

export interface UserRecord {
  id: string;
  supabase_uid?: string | null;
  name: string;
  email: string;
  role: 'student' | 'teacher' | 'admin';
  created_at: number;
  workspace_passcode_hash?: string | null;
  workspace_passcode_set_at?: number | null;
  workspace_failed_attempts?: number;
  workspace_locked_until?: number;
}

export interface ProblemRecord {
  id: string;
  title: string;
  description: string;
  language: string;
  difficulty: 'easy' | 'medium' | 'hard';
  starter: string;
  test_cases_json: unknown;
  hints_json: unknown;
  solution: string;
  time_limit: number;
  memory_limit: number;
  created_by: string | null;
  room_id: string | null;
  is_public: number;
  is_daily: number;
  created_at: number;
  level: string;
  level_name: string;
  topic: string;
  pattern: string;
  companies_json: unknown;
  frequency: string;
  constraints_json: unknown;
  examples_json: unknown;
  starter_code_json: unknown;
  solution_approach: string;
  time_complexity?: string | null;
  space_complexity?: string | null;
  interview_tips_json: unknown;
  tags_json: unknown;
  order_num: number;
  slug: string;
}

export interface SubmissionRecord {
  id: string;
  problem_id: string;
  user_id: string;
  language: string;
  code: string;
  verdict: string;
  passed: number;
  total: number;
  runtime_ms: number;
  submitted_at: number;
  stdin?: string;
  stdout?: string;
  stderr?: string;
  exit_code?: number | null;
  passed_flag?: number;
  memory_kb?: number;
}

export interface ParticipantRecord {
  id: string;
  room_code: string;
  user_id: string;
  name: string;
  role: string;
  joined_at: number;
  updated_at: number;
  last_seen: number;
  has_run: number;
  last_run_at: number | null;
  last_code: string;
  last_stdout: string;
  last_stderr: string;
  last_exit_code: number | null;
  last_exec_time_ms: number | null;
}

export async function purgeExpiredShares(): Promise<void> {
  try {
    await supabaseAdmin
      .from('shares')
      .delete()
      .gt('expires_at', 0)
      .lt('expires_at', Date.now());
  } catch {
    // non-fatal cleanup error
  }
}
