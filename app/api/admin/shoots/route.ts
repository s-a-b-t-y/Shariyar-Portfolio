import { NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/admin-auth';
import { listAdminShootsInventory } from '@/lib/shoot-admin';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) return auth.response;

  const inventory = listAdminShootsInventory();
  return NextResponse.json({
    ok: true,
    showreel: inventory.showreel,
    shoots: inventory.shoots,
  });
}
