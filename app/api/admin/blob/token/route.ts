import path from 'node:path';
import { NextResponse } from 'next/server';
import { handleUpload, type HandleUploadBody } from '@vercel/blob/client';
import { requireAdminAuthAsync } from '@/lib/admin-auth';
import {
  BLOB_MAX_IMAGE_BYTES,
  BLOB_MAX_VIDEO_BYTES,
  BLOB_MEDIA_PREFIX,
  getAllowedBlobContentTypes,
  isBlobStorageEnabled,
  isValidBlobMediaPathname,
} from '@/lib/blob-storage';
import { IMAGE_EXTENSIONS, VIDEO_EXTENSIONS } from '@/lib/media/constants';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function POST(request: Request) {
  if (!isBlobStorageEnabled()) {
    return NextResponse.json(
      { ok: false, error: 'Vercel Blob storage is not configured on this server.' },
      { status: 503 },
    );
  }

  let body: HandleUploadBody;
  try {
    body = (await request.json()) as HandleUploadBody;
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid upload request payload.' }, { status: 400 });
  }

  // Only mint client upload tokens for authenticated admins.
  // Webhook callbacks (blob.upload-completed) are cryptographically verified by handleUpload().
  if (body.type === 'blob.generate-client-token') {
    const auth = await requireAdminAuthAsync(request);
    if (!auth.ok) return auth.response;
  }

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        if (!isValidBlobMediaPathname(pathname) || !pathname.startsWith(BLOB_MEDIA_PREFIX)) {
          throw new Error('Invalid destination media pathname.');
        }

        let parsedKind: 'video' | 'image' = 'video';
        try {
          if (clientPayload) {
            const parsed = JSON.parse(clientPayload) as { kind?: unknown };
            if (parsed.kind === 'image') parsedKind = 'image';
          }
        } catch {
          parsedKind = 'video';
        }

        const ext = path.posix.extname(pathname).toLowerCase();
        if (parsedKind === 'image') {
          if (!IMAGE_EXTENSIONS.has(ext)) {
            throw new Error(`Unsupported image format "${ext || '(none)'}".`);
          }
        } else if (!VIDEO_EXTENSIONS.has(ext)) {
          throw new Error(`Unsupported video format "${ext || '(none)'}".`);
        }

        return {
          allowedContentTypes: getAllowedBlobContentTypes(parsedKind),
          maximumSizeInBytes: parsedKind === 'image' ? BLOB_MAX_IMAGE_BYTES : BLOB_MAX_VIDEO_BYTES,
          addRandomSuffix: true,
          tokenPayload: JSON.stringify({ kind: parsedKind }),
        };
      },
      onUploadCompleted: async () => {
        // Catalog manifest commit is performed synchronously by the authenticated client
        // via POST /api/admin/blob/commit so updates show up immediately on /shoot and /photography.
      },
    });

    return NextResponse.json(jsonResponse);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unable to authorize Blob upload.';
    const status = message.toLowerCase().includes('unsupported') || message.toLowerCase().includes('invalid')
      ? 400
      : 500;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
