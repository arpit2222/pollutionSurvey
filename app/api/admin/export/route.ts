import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { listAllSubmissions } from '@/lib/db';
import type { SubmissionRecord } from '@/lib/types';

export const runtime = 'nodejs';

function csvEscape(val: unknown): string {
  if (val === null || val === undefined) return '';
  const s = String(val);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const rows = await listAllSubmissions();
    const columns: (keyof SubmissionRecord)[] = [
      'id', 'session_id', 'stage', 'lead_score', 'pollution_risk_score',
      'opened_at', 'lead_submitted_at', 'survey_completed_at', 'gps_updated_at',
      'full_name', 'phone', 'consent_accepted',
      'q1_outdoor_air', 'q2_indoor_air', 'q3_water_quality', 'q4_health_impact', 'q5_urgency', 'survey_duration_sec',
      'ip_address', 'ip_city', 'ip_region', 'ip_country', 'ip_postal', 'ip_isp', 'ip_lat', 'ip_lng', 'ip_aqi', 'ip_pm25',
      'gps_permission', 'gps_lat', 'gps_lng', 'gps_accuracy_m', 'gps_locality', 'gps_city', 'gps_state', 'gps_postal', 'gps_country', 'gps_address', 'gps_aqi', 'gps_pm25', 'gps_pm10',
      'client_local_time', 'timezone', 'language', 'device_type', 'os_name', 'browser_name',
      'screen_resolution', 'viewport_size', 'connection_type', 'referrer', 'utm_source', 'utm_medium', 'utm_campaign', 'user_agent',
    ];

    const lines = [columns.join(',')];
    for (const row of rows) {
      lines.push(columns.map((c) => csvEscape(row[c])).join(','));
    }

    return new NextResponse(lines.join('\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="pollution-survey-export.csv"',
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('GET /api/admin/export error:', err);
    return NextResponse.json({ error: 'Export failed' }, { status: 500 });
  }
}
