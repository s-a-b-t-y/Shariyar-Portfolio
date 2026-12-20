import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { requireAdminAuthAsync } from '@/lib/admin-auth';
import { deleteBlobShowreel, isBlobStorageEnabled } from '@/lib/blob-storage';
import { deleteAdminShowreelVideo } from '@/lib/shoot-admin';

export const dynamic = 'force-dynamic';

export async function DELETE(request: Request) {
  const auth = await requireAdminAuthAsync(request);
  if (!auth.ok) return auth.response;

  const blobHandled = isBlobStorageEnabled() ? (await deleteBlobShowreel()).handled : false;
  if (!blobHandled) {
    await deleteAdminShowreelVideo().catch(() => undefined);
  }

  try {
    revalidatePath('/');
    revalidatePath('/shoot');
  } catch {
    // Ignore revalidation errors
  }
  return NextResponse.json({ ok: true });
}
