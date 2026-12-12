import { NextRequest, NextResponse } from 'next/server';
import { isAdminAuthenticated } from '@/lib/auth';
import { deleteSubmissionById } from '@/lib/db';

export const runtime = 'nodejs';

export async function DELETE(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await isAdminAuthenticated())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const { id } = await context.params;
  const numId = Number(id);
  if (!Number.isInteger(numId) || numId <= 0) {
    return NextResponse.json({ error: 'Invalid ID' }, { status: 400 });
  }

  try {
    await deleteSubmissionById(numId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error('DELETE /api/admin/submissions/[id] error:', err);
    return NextResponse.json({ error: 'Failed to delete entry' }, { status: 500 });
  }
}
