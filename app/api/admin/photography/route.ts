import { NextResponse } from 'next/server';
import { requireAdminAuthAsync } from '@/lib/admin-auth';
import {
  isBlobStorageEnabled,
  loadBlobManifest,
  mergeBlobPhotographyInventory,
} from '@/lib/blob-storage';
import { listAdminPhotographyInventory } from '@/lib/photography-admin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  const auth = await requireAdminAuthAsync(request);
  if (!auth.ok) return auth.response;

  const localPhotos = listAdminPhotographyInventory();
  const photos = isBlobStorageEnabled()
    ? mergeBlobPhotographyInventory(localPhotos, await loadBlobManifest({ bypassCache: true }))
    : localPhotos;

  return NextResponse.json({
    ok: true,
    photos,
  });
}
