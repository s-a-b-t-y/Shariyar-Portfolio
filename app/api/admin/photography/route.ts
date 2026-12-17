import { NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/admin-auth';
import { listAdminPhotographyInventory } from '@/lib/photography-admin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(request: Request) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) return auth.response;

  const photos = listAdminPhotographyInventory();
  return NextResponse.json({
    ok: true,
    photos,
  });
}
