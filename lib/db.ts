import fs from 'node:fs';
import path from 'node:path';
import { getSupabaseAdmin, isSupabaseConfigured } from './supabase';
import type { SubmissionRecord } from './types';

function hasSupabaseConfig(): boolean {
  return isSupabaseConfigured();
}

function getSupabase() {
  return getSupabaseAdmin();
}

// Local SQLite fallback when SUPABASE_URL is not configured (great for local dev!)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let sqliteDb: any = null;
function getSqlite() {
  if (sqliteDb) return sqliteDb;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DatabaseSync } = require('node:sqlite');
  const dataDir = path.join(process.cwd(), 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  sqliteDb = new DatabaseSync(path.join(dataDir, 'survey.db'));
  sqliteDb.exec('PRAGMA journal_mode = WAL;');
  sqliteDb.exec(`
    CREATE TABLE IF NOT EXISTS submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      session_id TEXT UNIQUE NOT NULL,
      stage TEXT NOT NULL DEFAULT 'visited',
      lead_score TEXT NOT NULL DEFAULT 'VISITOR_ONLY',
      pollution_risk_score INTEGER,
      opened_at TEXT NOT NULL,
      lead_submitted_at TEXT,
      survey_completed_at TEXT,
      gps_updated_at TEXT,
      last_seen_at TEXT NOT NULL,
      ip_address TEXT,
      ip_city TEXT,
      ip_region TEXT,
      ip_country TEXT,
      ip_country_code TEXT,
      ip_postal TEXT,
      ip_isp TEXT,
      ip_lat REAL,
      ip_lng REAL,
      ip_aqi INTEGER,
      ip_pm25 REAL,
      client_local_time TEXT,
      timezone TEXT,
      language TEXT,
      languages TEXT,
      user_agent TEXT,
      platform TEXT,
      device_type TEXT,
      browser_name TEXT,
      os_name TEXT,
      screen_resolution TEXT,
      viewport_size TEXT,
      device_pixel_ratio REAL,
      touch_points INTEGER,
      hardware_concurrency INTEGER,
      device_memory REAL,
      connection_type TEXT,
      connection_downlink REAL,
      cookies_enabled INTEGER DEFAULT 0,
      do_not_track TEXT,
      color_scheme TEXT,
      referrer TEXT,
      landing_url TEXT,
      utm_source TEXT,
      utm_medium TEXT,
      utm_campaign TEXT,
      utm_term TEXT,
      utm_content TEXT,
      full_name TEXT,
      phone TEXT,
      consent_accepted INTEGER DEFAULT 0,
      q1_outdoor_air INTEGER,
      q2_indoor_air INTEGER,
      q3_water_quality INTEGER,
      q4_health_impact INTEGER,
      q5_urgency INTEGER,
      survey_duration_sec INTEGER,
      gps_permission TEXT NOT NULL DEFAULT 'pending',
      gps_lat REAL,
      gps_lng REAL,
      gps_accuracy_m REAL,
      gps_altitude_m REAL,
      gps_address TEXT,
      gps_locality TEXT,
      gps_city TEXT,
      gps_state TEXT,
      gps_postal TEXT,
      gps_country TEXT,
      gps_aqi INTEGER,
      gps_pm25 REAL,
      gps_pm10 REAL
    );
  `);
  return sqliteDb;
}

export function getStorageMode(): 'supabase' | 'sqlite-local' {
  return hasSupabaseConfig() ? 'supabase' : 'sqlite-local';
}

export async function getSubmissionBySessionId(sessionId: string): Promise<SubmissionRecord | null> {
  if (hasSupabaseConfig()) {
    const { data, error } = await getSupabase()
      .from('submissions')
      .select('*')
      .eq('session_id', sessionId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as SubmissionRecord) || null;
  }
  const db = getSqlite();
  const row = db.prepare('SELECT * FROM submissions WHERE session_id = ?').get(sessionId);
  return (row as SubmissionRecord) || null;
}

export async function insertSubmission(record: Partial<SubmissionRecord>): Promise<SubmissionRecord> {
  if (hasSupabaseConfig()) {
    const { data, error } = await getSupabase()
      .from('submissions')
      .insert(record)
      .select('*')
      .single();
    if (error) throw new Error(error.message);
    return data as SubmissionRecord;
  }

  const db = getSqlite();
  const keys = Object.keys(record);
  const placeholders = keys.map(() => '?').join(', ');
  const values = keys.map((k) => {
    const v = (record as Record<string, unknown>)[k];
    if (typeof v === 'boolean') return v ? 1 : 0;
    return v === undefined ? null : v;
  });
  db.prepare(`INSERT INTO submissions (${keys.join(', ')}) VALUES (${placeholders})`).run(...values);
  return db.prepare('SELECT * FROM submissions WHERE session_id = ?').get(record.session_id) as SubmissionRecord;
}

export async function updateSubmissionBySessionId(
  sessionId: string,
  patch: Partial<SubmissionRecord>
): Promise<SubmissionRecord | null> {
  if (hasSupabaseConfig()) {
    const { data, error } = await getSupabase()
      .from('submissions')
      .update(patch)
      .eq('session_id', sessionId)
      .select('*')
      .maybeSingle();
    if (error) throw new Error(error.message);
    return (data as SubmissionRecord) || null;
  }

  const db = getSqlite();
  const keys = Object.keys(patch);
  if (keys.length === 0) return getSubmissionBySessionId(sessionId);
  const assignments = keys.map((k) => `${k} = ?`).join(', ');
  const values = keys.map((k) => {
    const v = (patch as Record<string, unknown>)[k];
    if (typeof v === 'boolean') return v ? 1 : 0;
    return v === undefined ? null : v;
  });
  db.prepare(`UPDATE submissions SET ${assignments} WHERE session_id = ?`).run(...values, sessionId);
  return db.prepare('SELECT * FROM submissions WHERE session_id = ?').get(sessionId) as SubmissionRecord;
}

export async function listAllSubmissions(): Promise<SubmissionRecord[]> {
  if (hasSupabaseConfig()) {
    const { data, error } = await getSupabase()
      .from('submissions')
      .select('*')
      .order('opened_at', { ascending: false });
    if (error) throw new Error(error.message);
    return (data as SubmissionRecord[]) || [];
  }

  const db = getSqlite();
  return db.prepare('SELECT * FROM submissions ORDER BY opened_at DESC').all() as SubmissionRecord[];
}

export async function deleteSubmissionById(id: number): Promise<void> {
  if (hasSupabaseConfig()) {
    const { error } = await getSupabase().from('submissions').delete().eq('id', id);
    if (error) throw new Error(error.message);
    return;
  }

  const db = getSqlite();
  db.prepare('DELETE FROM submissions WHERE id = ?').run(id);
}
