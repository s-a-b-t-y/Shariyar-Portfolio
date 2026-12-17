import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/admin-auth';
import { finalizeVideoUpload } from '@/lib/video-upload';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(
  request: Request,
  context: { params: Promise<{ uploadId: string }> },
) {
  const auth = requireAdminAuth(request);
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

    revalidatePath('/');
    revalidatePath('/shoot');
    revalidatePath('/photography');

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
    return NextResponse.json(
      { ok: false, error: 'Failed to finalize uploaded video.' },
      { status: 500 },
    );
  }
}
