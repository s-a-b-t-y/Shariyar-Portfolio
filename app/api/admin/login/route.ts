import { NextResponse } from 'next/server';
import {
  getClientIpAddress,
  isAdminAuthRateLimited,
  issueAdminToken,
  verifyAdminCredentials,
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

  const verified = verifyAdminCredentials(body.username, body.password);
  if (!verified.ok) {
    return NextResponse.json({ ok: false, error: verified.error }, { status: verified.status });
  }

  const token = issueAdminToken(verified.username);
  return NextResponse.json({
    ok: true,
    username: verified.username,
    token,
  });
}
