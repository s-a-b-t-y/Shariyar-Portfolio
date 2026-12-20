import { NextResponse } from 'next/server';
import {
  getClientIpAddress,
  isAdminAuthRateLimited,
  issueAdminTokenAsync,
  setupInitialAdminPasswordAsync,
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

  let body: { password?: unknown } = {};
  try {
    body = (await request.json()) as { password?: unknown };
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON body.' }, { status: 400 });
  }

  try {
    const result = await setupInitialAdminPasswordAsync(body.password);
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
    return NextResponse.json(
      {
        ok: false,
        error:
          error instanceof Error
            ? `Unable to initialize admin password: ${error.message}`
            : 'Unable to initialize admin password.',
      },
      { status: 500 },
    );
  }
}
