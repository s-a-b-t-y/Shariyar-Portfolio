import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { requireAdminAuthAsync } from '@/lib/admin-auth';
import { finalizeVideoUpload } from '@/lib/video-upload';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(
  request: Request,
  context: { params: Promise<{ uploadId: string }> },
) {
  const auth = await requireAdminAuthAsync(request);
  if (!auth.ok) return auth.response;

  const { uploadId } = await context.params;

  try {
    const result = await finalizeVideoUpload(uploadId);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status },
      );
    }

    try {
      revalidatePath('/');
      revalidatePath('/shoot');
      revalidatePath('/photography');
    } catch {
      // Cache revalidation failure should not invalidate an already saved video
    }

    return NextResponse.json({
      ok: true,
      targetType: result.targetType,
      slug: result.slug,
      filename: result.filename,
      publicPath: result.publicPath,
      sizeBytes: result.sizeBytes,
    });
  } catch (error) {
    console.error('Upload finalize error:', error);
    const code = (error as NodeJS.ErrnoException)?.code;
    const message =
      code === 'EACCES' || code === 'EROFS' || code === 'EPERM'
        ? `Server media storage is read-only (${code}). This host does not allow saving files to disk.`
        : code === 'ENOSPC'
          ? 'Not enough disk space on the server to save this video.'
          : 'Failed to finalize uploaded video. Please try uploading again.';
    return NextResponse.json(
      { ok: false, error: message },
      { status: 500 },
    );
  }
}
