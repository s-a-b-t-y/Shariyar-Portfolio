import { NextResponse } from 'next/server';
import {
  getClientIpAddress,
  isAdminAuthRateLimited,
  issueAdminTokenAsync,
  verifyAdminPasswordAsync,
} from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const ip = getClientIpAddress(request);
  if (isAdminAuthRateLimited(`login:${ip}`, 12, 10 * 60 * 1000)) {
    return NextResponse.json(
      { ok: false, error: 'Too many login attempts. Please wait a few minutes and try again.' },
      { status: 429 },
    );
  }

  let body: { username?: unknown; password?: unknown } = {};
  try {
    body = (await request.json()) as { username?: unknown; password?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  try {
    const verified = await verifyAdminPasswordAsync(body.password, undefined, body.username);
    if (!verified.ok) {
      return NextResponse.json({ ok: false, error: verified.error }, { status: verified.status });
    }

    const token = await issueAdminTokenAsync(verified.username);
    return NextResponse.json({
      ok: true,
      username: verified.username,
      token,
    });
  } catch (error) {
    console.error('Admin login error:', error);
    return NextResponse.json(
      { ok: false, error: 'Unable to sign in right now. Please try again.' },
      { status: 500 },
    );
  }
}
