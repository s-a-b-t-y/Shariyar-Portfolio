import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/admin-auth';
import { deleteAdminShowreelVideo } from '@/lib/shoot-admin';

export const dynamic = 'force-dynamic';

export async function DELETE(request: Request) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) return auth.response;

  await deleteAdminShowreelVideo();
  revalidatePath('/');
  revalidatePath('/shoot');
  return NextResponse.json({ ok: true });
}
