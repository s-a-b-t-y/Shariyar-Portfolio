import { NextResponse } from 'next/server';
import { requireAdminAuthAsync } from '@/lib/admin-auth';
import { initVideoUploadSession, type InitUploadRequestPayload } from '@/lib/video-upload';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const auth = await requireAdminAuthAsync(request);
  if (!auth.ok) return auth.response;

  let body: InitUploadRequestPayload = {};
  try {
    body = (await request.json()) as InitUploadRequestPayload;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const result = initVideoUploadSession(body);
  if (!result.ok) {
    return NextResponse.json({ ok: false, error: result.error }, { status: result.status });
  }

  return NextResponse.json({
    ok: true,
    uploadId: result.meta.uploadId,
    slug: result.meta.slug,
    chunkSize: result.meta.chunkSize,
    totalChunks: result.meta.totalChunks,
    filename: result.meta.safeFilename,
  });
}
