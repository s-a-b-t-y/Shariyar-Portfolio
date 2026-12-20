import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { requireAdminAuthAsync } from '@/lib/admin-auth';
import { saveAdminShootCoverImage } from '@/lib/shoot-admin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const auth = await requireAdminAuthAsync(request);
  if (!auth.ok) return auth.response;

  const { slug } = await context.params;

  try {
    const formData = await request.formData();
    const uploaded = formData.get('file');
    if (!(uploaded instanceof File)) {
      return NextResponse.json(
        { ok: false, error: 'Cover image file is required.' },
        { status: 400 },
      );
    }

    const bytes = Buffer.from(await uploaded.arrayBuffer());
    const result = await saveAdminShootCoverImage(slug, uploaded.name || 'cover.jpg', bytes);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status },
      );
    }

    revalidatePath('/');
    revalidatePath('/shoot');
    return NextResponse.json({
      ok: true,
      publicPath: result.publicPath,
    });
  } catch (error) {
    console.error('Cover upload error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to store cover image.' },
      { status: 500 },
    );
  }
}
