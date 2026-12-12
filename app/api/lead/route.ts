import { NextRequest, NextResponse } from 'next/server';
import { getSubmissionBySessionId, updateSubmissionBySessionId } from '@/lib/db';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const sessionId = String(body.session_id || '').trim();
    const fullName = String(body.full_name || '').trim();
    const phone = String(body.phone || '').trim();
    const consent = Boolean(body.consent_accepted);

    if (!sessionId || !fullName || !phone) {
      return NextResponse.json({ error: 'Name and phone number are required.' }, { status: 400 });
    }
    if (phone.replace(/\D/g, '').length < 7) {
      return NextResponse.json({ error: 'Please enter a valid phone number.' }, { status: 400 });
    }

    const existing = await getSubmissionBySessionId(sessionId);
    if (!existing) {
      return NextResponse.json({ error: 'Session not found. Please refresh the page.' }, { status: 404 });
    }

    const now = new Date().toISOString();
    const nextStage = existing.stage === 'visited' ? 'lead_captured' : existing.stage;
    const nextLeadScore = existing.lead_score === 'VISITOR_ONLY' ? 'WARM' : existing.lead_score;

    await updateSubmissionBySessionId(sessionId, {
      full_name: fullName,
      phone,
      consent_accepted: consent,
      stage: nextStage,
      lead_score: nextLeadScore,
      lead_submitted_at: existing.lead_submitted_at || now,
      last_seen_at: now,
    });

    return NextResponse.json({ ok: true, stage: nextStage });
  } catch (err) {
    console.error('POST /api/lead error:', err);
    return NextResponse.json({ error: 'Failed to save contact details' }, { status: 500 });
  }
}
