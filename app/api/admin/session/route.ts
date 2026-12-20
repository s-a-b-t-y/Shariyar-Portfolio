import { NextResponse } from 'next/server';
import {
  extractBearerToken,
  getAdminCredentialStateAsync,
  verifyAdminTokenAsync,
} from '@/lib/admin-auth';
import { getBlobStorageMode } from '@/lib/blob-storage';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  const storageMode = getBlobStorageMode();
  const state = await getAdminCredentialStateAsync();
  if (state.mode === 'unclaimed') {
    return NextResponse.json({
      ok: true,
      mode: 'unclaimed',
      status: 'unclaimed',
      authenticated: false,
      username: null,
      hasRecoveryKey: false,
      requiresUsername: false,
      storageMode,
    });
  }

  const token = extractBearerToken(request);
  const claims = token ? await verifyAdminTokenAsync(token) : null;

  if (!claims) {
    return NextResponse.json({
      ok: true,
      mode: state.mode,
      status: 'unauthenticated',
      authenticated: false,
      username: null,
      hasRecoveryKey: state.hasRecoveryKey,
      requiresUsername: state.requiresUsername,
      storageMode,
    });
  }

  return NextResponse.json({
    ok: true,
    mode: state.mode,
    status: 'authenticated',
    authenticated: true,
    username: claims.sub,
    hasRecoveryKey: state.hasRecoveryKey,
    requiresUsername: state.requiresUsername,
    storageMode,
  });
}
