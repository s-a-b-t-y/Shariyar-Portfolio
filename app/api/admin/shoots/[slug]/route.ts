import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { requireAdminAuth } from '@/lib/admin-auth';
import {
  deleteAdminShootOrVideo,
  updateAdminShootMetadata,
  type ShootUpdatePatch,
} from '@/lib/shoot-admin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) return auth.response;

  const { slug } = await context.params;
  let body: ShootUpdatePatch = {};
  try {
    body = (await request.json()) as ShootUpdatePatch;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON payload.' }, { status: 400 });
  }

  try {
    const result = updateAdminShootMetadata(slug, body);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status },
      );
    }

    revalidatePath('/');
    revalidatePath('/shoot');
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Shoot update error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to update shoot metadata.' },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const auth = requireAdminAuth(request);
  if (!auth.ok) return auth.response;

  const { slug } = await context.params;
  const videoFilename = new URL(request.url).searchParams.get('video');

  try {
    const result = await deleteAdminShootOrVideo(slug, videoFilename);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status },
      );
    }

    revalidatePath('/');
    revalidatePath('/shoot');
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Shoot delete error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to remove shoot or video.' },
      { status: 500 },
    );
  }
}
