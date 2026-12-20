import { NextResponse } from 'next/server';
import {
  getClientIpAddress,
  isAdminAuthRateLimited,
  issueAdminTokenAsync,
  resetAdminPasswordWithRecoveryKeyAsync,
} from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const ip = getClientIpAddress(request);
  if (isAdminAuthRateLimited(`reset-password:${ip}`, 6, 15 * 60 * 1000)) {
    return NextResponse.json(
      { ok: false, error: 'Too many reset attempts. Please wait 15 minutes and try again.' },
      { status: 429 },
    );
  }

  let body: { recoveryKey?: unknown; newPassword?: unknown } = {};
  try {
    body = (await request.json()) as { recoveryKey?: unknown; newPassword?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  try {
    const result = await resetAdminPasswordWithRecoveryKeyAsync(body.recoveryKey, body.newPassword);
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    }

    const token = await issueAdminTokenAsync(result.username);
    return NextResponse.json({
      ok: true,
      username: result.username,
      token,
      recoveryKey: result.recoveryKey,
      hasRecoveryKey: true,
    });
  } catch (error) {
    console.error('Admin password reset error:', error);
    return NextResponse.json(
      { ok: false, error: 'Unable to reset password right now. Please try again.' },
      { status: 500 },
    );
  }
}
