import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { requireAdminAuthAsync } from '@/lib/admin-auth';
import {
  deleteBlobPhotography,
  isBlobStorageEnabled,
  updateBlobPhotography,
} from '@/lib/blob-storage';
import {
  deleteAdminPhotographyItem,
  updateAdminPhotographyItem,
  type PhotographyUpdatePatch,
} from '@/lib/photography-admin';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function PATCH(
  request: Request,
  context: { params: Promise<{ filename: string }> },
) {
  const auth = await requireAdminAuthAsync(request);
  if (!auth.ok) return auth.response;

  const { filename } = await context.params;
  let decoded = filename;
  try {
    decoded = decodeURIComponent(filename);
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid filename encoding.' }, { status: 400 });
  }

  let body: PhotographyUpdatePatch = {};
  try {
    body = (await request.json()) as PhotographyUpdatePatch;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON payload.' }, { status: 400 });
  }

  try {
    if (isBlobStorageEnabled()) {
      const blobRes = await updateBlobPhotography(decoded, body);
      if (blobRes.handled) {
        try {
          revalidatePath('/');
          revalidatePath('/photography');
        } catch {
          // Ignore revalidation errors
        }
        return NextResponse.json({ ok: true, photo: blobRes.photo });
      }
    }

    const result = updateAdminPhotographyItem(decoded, body);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status },
      );
    }

    try {
      revalidatePath('/');
      revalidatePath('/photography');
    } catch {
      // Ignore revalidation errors
    }
    return NextResponse.json({ ok: true, photo: result.photo });
  } catch (error) {
    console.error('Photography update error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to update photography item.' },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ filename: string }> },
) {
  const auth = await requireAdminAuthAsync(request);
  if (!auth.ok) return auth.response;

  const { filename } = await context.params;
  let decoded = filename;
  try {
    decoded = decodeURIComponent(filename);
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid filename encoding.' }, { status: 400 });
  }

  try {
    if (isBlobStorageEnabled()) {
      const blobRes = await deleteBlobPhotography(decoded);
      if (blobRes.handled) {
        try {
          revalidatePath('/');
          revalidatePath('/photography');
        } catch {
          // Ignore revalidation errors
        }
        return NextResponse.json({ ok: true });
      }
    }

    const result = await deleteAdminPhotographyItem(decoded);
    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error },
        { status: result.status },
      );
    }

    try {
      revalidatePath('/');
      revalidatePath('/photography');
    } catch {
      // Ignore revalidation errors
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Photography delete error:', error);
    return NextResponse.json(
      { ok: false, error: 'Failed to delete photography item.' },
      { status: 500 },
    );
  }
}
