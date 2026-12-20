import { revalidatePath } from 'next/cache';
import { NextResponse } from 'next/server';
import { requireAdminAuthAsync } from '@/lib/admin-auth';
import { commitBlobUpload, type CommitBlobUploadInput } from '@/lib/blob-storage';
import { scanPortfolioCatalog } from '@/lib/media/sync';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  const auth = await requireAdminAuthAsync(request);
  if (!auth.ok) return auth.response;

  let body: Partial<CommitBlobUploadInput> = {};
  try {
    body = (await request.json()) as Partial<CommitBlobUploadInput>;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON payload.' }, { status: 400 });
  }

  const targetType = body.targetType;
  if (
    targetType !== 'shoot' &&
    targetType !== 'showreel' &&
    targetType !== 'photography' &&
    targetType !== 'cover'
  ) {
    return NextResponse.json({ ok: false, error: 'Invalid upload target.' }, { status: 400 });
  }

  if (typeof body.url !== 'string' || typeof body.pathname !== 'string') {
    return NextResponse.json(
      { ok: false, error: 'Uploaded Blob URL and pathname are required.' },
      { status: 400 },
    );
  }

  try {
    const localSlugs = scanPortfolioCatalog().catalog.shoots.map((s) => s.slug);
    const result = await commitBlobUpload({
      targetType,
      url: body.url,
      pathname: body.pathname,
      filename: typeof body.filename === 'string' ? body.filename : body.pathname,
      sizeBytes: typeof body.sizeBytes === 'number' ? body.sizeBytes : 0,
      shootMode: body.shootMode === 'append' ? 'append' : 'create',
      shootSlug: typeof body.shootSlug === 'string' ? body.shootSlug : undefined,
      title: typeof body.title === 'string' ? body.title : undefined,
      category: typeof body.category === 'string' ? body.category : undefined,
      year: typeof body.year === 'string' ? body.year : undefined,
      role: typeof body.role === 'string' ? body.role : undefined,
      description: typeof body.description === 'string' ? body.description : undefined,
      caption: typeof body.caption === 'string' ? body.caption : undefined,
      altText: typeof body.altText === 'string' ? body.altText : undefined,
      existingSlugs: localSlugs,
    });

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
      // Cache revalidation errors should not hide a saved Blob upload
    }

    return NextResponse.json({
      ok: true,
      targetType: result.targetType,
      slug: result.slug,
      filename: result.filename,
      publicPath: result.url,
    });
  } catch (error) {
    console.error('Blob commit error:', error);
    return NextResponse.json(
      { ok: false, error: 'File uploaded to Blob, but failed to update portfolio catalog.' },
      { status: 500 },
    );
  }
}
