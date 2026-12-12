import { NextRequest, NextResponse } from 'next/server';
import { getSubmissionBySessionId, updateSubmissionBySessionId } from '@/lib/db';
import { buildRecommendations, computeScores, lookupAirQuality, reverseGeocodeGps } from '@/lib/enrichment';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const sessionId = String(body.session_id || '').trim();
    const permission = String(body.permission || '').trim();

    if (!sessionId || !['granted', 'denied', 'skipped', 'unsupported'].includes(permission)) {
      return NextResponse.json({ error: 'Invalid GPS submission payload.' }, { status: 400 });
    }

    const existing = await getSubmissionBySessionId(sessionId);
    if (!existing) {
      return NextResponse.json({ error: 'Session not found.' }, { status: 404 });
    }

    const now = new Date().toISOString();
    let gpsPatch: Record<string, unknown> = {
      gps_permission: permission,
      gps_updated_at: now,
      last_seen_at: now,
    };

    let gpsAqi: number | null = null;
    if (permission === 'granted' && typeof body.lat === 'number' && typeof body.lng === 'number') {
      const [geo, aq] = await Promise.all([
        reverseGeocodeGps(body.lat, body.lng),
        lookupAirQuality(body.lat, body.lng),
      ]);
      gpsAqi = aq?.aqi ?? null;
      gpsPatch = {
        ...gpsPatch,
        gps_lat: body.lat,
        gps_lng: body.lng,
        gps_accuracy_m: typeof body.accuracy_m === 'number' ? Number(body.accuracy_m.toFixed(1)) : null,
        gps_altitude_m: typeof body.altitude_m === 'number' ? Number(body.altitude_m.toFixed(1)) : null,
        gps_address: geo?.address ?? null,
        gps_locality: geo?.locality ?? null,
        gps_city: geo?.city ?? null,
        gps_state: geo?.state ?? null,
        gps_postal: geo?.postal ?? null,
        gps_country: geo?.country ?? null,
        gps_aqi: aq?.aqi ?? null,
        gps_pm25: aq?.pm25 ?? null,
        gps_pm10: aq?.pm10 ?? null,
      };
    }

    const merged = { ...existing, gps_permission: permission, gps_aqi: gpsAqi };
    const { pollutionRiskScore, leadScore } = computeScores(merged);
    const nextStage = permission === 'granted' ? 'gps_granted' : 'survey_completed';

    const updated = await updateSubmissionBySessionId(sessionId, {
      ...gpsPatch,
      pollution_risk_score: pollutionRiskScore,
      lead_score: leadScore,
      stage: nextStage,
    });

    const row = updated || existing;
    const displayLocation =
      [row.gps_locality, row.gps_city, row.gps_postal].filter(Boolean).join(', ') ||
      [row.ip_city, row.ip_region, row.ip_country].filter(Boolean).join(', ') ||
      'Your Area';

    return NextResponse.json({
      ok: true,
      report: {
        name: row.full_name,
        location_label: displayLocation,
        location_source: row.gps_permission === 'granted' ? 'Exact GPS' : 'Approximate IP',
        aqi: row.gps_aqi ?? row.ip_aqi,
        pm25: row.gps_pm25 ?? row.ip_pm25,
        pm10: row.gps_pm10,
        pollution_risk_score: row.pollution_risk_score,
        recommendations: buildRecommendations(row),
      },
    });
  } catch (err) {
    console.error('POST /api/gps error:', err);
    return NextResponse.json({ error: 'Failed to finalize location report' }, { status: 500 });
  }
}
