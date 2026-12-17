import { NextResponse } from 'next/server';
import {
  extractBearerToken,
  getAdminCredentialState,
  verifyAdminToken,
} from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const state = getAdminCredentialState();
  if (state.mode === 'unclaimed') {
    return NextResponse.json({
      ok: true,
      mode: 'unclaimed',
      status: 'unclaimed',
      authenticated: false,
      username: null,
    });
  }

  const token = extractBearerToken(request);
  const claims = token ? verifyAdminToken(token) : null;

  if (!claims) {
    return NextResponse.json({
      ok: true,
      mode: state.mode,
      status: 'unauthenticated',
      authenticated: false,
      username: null,
    });
  }

  return NextResponse.json({
    ok: true,
    mode: state.mode,
    status: 'authenticated',
    authenticated: true,
    username: claims.sub,
  });
}
