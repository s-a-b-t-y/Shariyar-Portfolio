import { NextResponse } from 'next/server';
import {
  changeAdminPasswordAsync,
  getClientIpAddress,
  isAdminAuthRateLimited,
  issueAdminTokenAsync,
  requireAdminAuthAsync,
} from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await requireAdminAuthAsync(request);
  if (!auth.ok) {
    return auth.response;
  }

  const ip = getClientIpAddress(request);
  if (isAdminAuthRateLimited(`password-change:${ip}`, 10, 10 * 60 * 1000)) {
    return NextResponse.json(
      { ok: false, error: 'Too many password change attempts. Please wait a few minutes.' },
      { status: 429 },
    );
  }

  let body: { currentPassword?: unknown; newPassword?: unknown } = {};
  try {
    body = (await request.json()) as { currentPassword?: unknown; newPassword?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  try {
    const result = await changeAdminPasswordAsync(body.currentPassword, body.newPassword);
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    }

    const token = await issueAdminTokenAsync(result.username);
    return NextResponse.json({
      ok: true,
      username: result.username,
      token,
    });
  } catch (error) {
    console.error('Admin password change error:', error);
    return NextResponse.json(
      { ok: false, error: 'Unable to update password right now. Please try again.' },
      { status: 500 },
    );
  }
}
