import { NextResponse } from 'next/server';
import { requireAdminAuthAsync } from '@/lib/admin-auth';
import {
  getBlobStorageMode,
  isBlobStorageEnabled,
  loadBlobManifest,
  mergeBlobShootsInventory,
} from '@/lib/blob-storage';
import { listAdminShootsInventory } from '@/lib/shoot-admin';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = await requireAdminAuthAsync(request);
  if (!auth.ok) return auth.response;

  const localInventory = listAdminShootsInventory();
  const storageMode = getBlobStorageMode();
  const inventory = isBlobStorageEnabled()
    ? mergeBlobShootsInventory(localInventory, await loadBlobManifest({ bypassCache: true }))
    : localInventory;

  return NextResponse.json({
    ok: true,
    storageMode,
    showreel: inventory.showreel,
    shoots: inventory.shoots,
  });
}
