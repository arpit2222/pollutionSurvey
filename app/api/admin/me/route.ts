import { NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { getStorageMode } from '@/lib/db';

export const runtime = 'nodejs';

export async function GET() {
  const authenticated = await isAdminAuthenticated();
  return NextResponse.json({
    authenticated,
    storage_mode: authenticated ? getStorageMode() : undefined,
  });
}
