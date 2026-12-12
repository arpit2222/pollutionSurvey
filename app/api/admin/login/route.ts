import { NextRequest, NextResponse } from 'next/server';
import {
  ADMIN_COOKIE_NAME,
  createSignedSessionToken,
  getSessionCookieOptions,
  verifyAdminPassword,
} from '@/lib/auth';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  if (!verifyAdminPassword(String(body.password || ''))) {
    return NextResponse.json({ error: 'Incorrect password' }, { status: 401 });
  }

  const token = createSignedSessionToken();
  const res = NextResponse.json({ ok: true });
  res.cookies.set(ADMIN_COOKIE_NAME, token, getSessionCookieOptions());
  return res;
}
