import { NextRequest, NextResponse } from 'next/server';
import { getSubmissionBySessionId, updateSubmissionBySessionId } from '@/lib/db';
import { computeScores } from '@/lib/enrichment';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const sessionId = String(body.session_id || '').trim();
    const ratings = {
      q1_outdoor_air: Number(body.q1_outdoor_air),
      q2_indoor_air: Number(body.q2_indoor_air),
      q3_water_quality: Number(body.q3_water_quality),
      q4_health_impact: Number(body.q4_health_impact),
      q5_urgency: Number(body.q5_urgency),
    };

    for (const [k, v] of Object.entries(ratings)) {
      if (!Number.isInteger(v) || v < 1 || v > 5) {
        return NextResponse.json({ error: `Please answer all 5 questions (${k}).` }, { status: 400 });
      }
    }

    const existing = await getSubmissionBySessionId(sessionId);
    if (!existing) {
      return NextResponse.json({ error: 'Session not found.' }, { status: 404 });
    }

    const now = new Date().toISOString();
    const durationSec = Number.isFinite(Number(body.survey_duration_sec))
      ? Math.max(0, Math.round(Number(body.survey_duration_sec)))
      : null;

    const merged = { ...existing, ...ratings };
    const { pollutionRiskScore, leadScore } = computeScores(merged);
    const nextStage = existing.gps_permission === 'granted' ? 'gps_granted' : 'survey_completed';

    await updateSubmissionBySessionId(sessionId, {
      ...ratings,
      survey_duration_sec: durationSec,
      pollution_risk_score: pollutionRiskScore,
      lead_score: leadScore,
      stage: nextStage,
      survey_completed_at: now,
      last_seen_at: now,
    });

    return NextResponse.json({
      ok: true,
      stage: nextStage,
      pollution_risk_score: pollutionRiskScore,
      lead_score: leadScore,
    });
  } catch (err) {
    console.error('POST /api/survey error:', err);
    return NextResponse.json({ error: 'Failed to save survey answers' }, { status: 500 });
  }
}
