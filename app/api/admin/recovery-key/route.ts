import { NextResponse } from 'next/server';
import {
  getClientIpAddress,
  isAdminAuthRateLimited,
  regenerateAdminRecoveryKeyAsync,
  requireAdminAuthAsync,
} from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await requireAdminAuthAsync(request);
  if (!auth.ok) {
    return auth.response;
  }

  const ip = getClientIpAddress(request);
  if (isAdminAuthRateLimited(`recovery-rotate:${ip}`, 8, 10 * 60 * 1000)) {
    return NextResponse.json(
      { ok: false, error: 'Too many recovery key requests. Please wait a few minutes.' },
      { status: 429 },
    );
  }

  let body: { currentPassword?: unknown } = {};
  try {
    body = (await request.json()) as { currentPassword?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  try {
    const result = await regenerateAdminRecoveryKeyAsync(body.currentPassword);
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    }

    return NextResponse.json({
      ok: true,
      recoveryKey: result.recoveryKey,
      hasRecoveryKey: true,
    });
  } catch (error) {
    console.error('Admin recovery key error:', error);
    return NextResponse.json(
      { ok: false, error: 'Unable to generate a recovery key right now.' },
      { status: 500 },
    );
  }
}
