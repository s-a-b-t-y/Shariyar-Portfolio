import { NextResponse } from 'next/server';
import {
  getClientIpAddress,
  isAdminAuthRateLimited,
  issueAdminToken,
  setupInitialAdminCredentials,
} from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const ip = getClientIpAddress(request);
  if (isAdminAuthRateLimited(`setup:${ip}`, 10, 10 * 60 * 1000)) {
    return NextResponse.json(
      { ok: false, error: 'Too many setup attempts. Please wait a few minutes.' },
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
    const result = setupInitialAdminCredentials(body.username, body.password);
    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
    }

    const token = issueAdminToken(result.username);
    return NextResponse.json({
      ok: true,
      username: result.username,
      token,
    });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? `Unable to initialize admin credentials: ${error.message}`
            : 'Unable to initialize admin credentials.',
      },
      { status: 500 },
    );
  }
}
