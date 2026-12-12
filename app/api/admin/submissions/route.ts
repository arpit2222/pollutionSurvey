import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { getStorageMode, listAllSubmissions } from '@/lib/db';

export const runtime = 'nodejs';

export async function GET() {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const rows = await listAllSubmissions();
    const stats = {
      total_visits: rows.length,
      visited_only: rows.filter((r) => r.stage === 'visited').length,
      leads_captured: rows.filter((r) => Boolean(r.phone)).length,
      surveys_completed: rows.filter((r) => r.q1_outdoor_air !== null).length,
      gps_granted: rows.filter((r) => r.gps_permission === 'granted').length,
      hot_leads: rows.filter((r) => r.lead_score === 'HOT').length,
    };
    return NextResponse.json({
      storage_mode: getStorageMode(),
      stats,
      submissions: rows,
    });
  } catch (err) {
    console.error('GET /api/admin/submissions error:', err);
    return NextResponse.json({ error: 'Failed to load submissions' }, { status: 500 });
  }
}
