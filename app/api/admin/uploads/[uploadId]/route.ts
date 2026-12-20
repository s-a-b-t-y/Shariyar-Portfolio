import { NextResponse } from 'next/server';
import { requireAdminAuthAsync } from '@/lib/admin-auth';
import { abortVideoUpload, appendVideoUploadChunk } from '@/lib/video-upload';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function PUT(
  request: Request,
  context: { params: Promise<{ uploadId: string }> },
) {
  const auth = await requireAdminAuthAsync(request);
  if (!auth.ok) return auth.response;

  const { uploadId } = await context.params;
  const rawChunkIndex = request.headers.get('x-chunk-index');
  const chunkIndex = rawChunkIndex !== null ? Number(rawChunkIndex) : NaN;

  if (!Number.isSafeInteger(chunkIndex) || chunkIndex < 0) {
    return NextResponse.json(
      { ok: false, error: 'Missing or invalid x-chunk-index header.' },
      { status: 400 },
    );
  }

  try {
    const chunkBytes = Buffer.from(await request.arrayBuffer());
    const result = await appendVideoUploadChunk(uploadId, chunkIndex, chunkBytes);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status },
      );
    }

    return NextResponse.json({
      ok: true,
      bytesWritten: result.meta.bytesWritten,
      nextChunkIndex: result.meta.nextChunkIndex,
    });
  } catch (error) {
    console.error('Upload chunk error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to store uploaded video chunk.' },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ uploadId: string }> },
) {
  const auth = await requireAdminAuthAsync(request);
  if (!auth.ok) return auth.response;

  const { uploadId } = await context.params;
  try {
    await abortVideoUpload(uploadId);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Upload abort error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to clean up upload session.' },
      { status: 500 },
    );
  }
}
