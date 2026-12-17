import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { NextResponse } from 'next/server';
import { resolveInsideRoot } from '@/lib/media/paths';
import { getMimeTypeForExt, parseHttpByteRange } from '@/lib/video-upload';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function resolveMediaFile(rawSegments: string[]): string | null {
  if (!Array.isArray(rawSegments) || rawSegments.length === 0) {
    return null;
  }

  const decodedSegments: string[] = [];
  for (const seg of rawSegments) {
    let decoded: string;
    try {
      decoded = decodeURIComponent(seg);
    } catch {
      return null;
    }
    if (
      !decoded ||
      decoded === '.' ||
      decoded === '..' ||
      decoded.startsWith('.') ||
      decoded.includes('/') ||
      decoded.includes('\\') ||
      decoded.includes('\0')
    ) {
      return null;
    }
    decodedSegments.push(decoded);
  }

  const mediaRoot = path.resolve(path.join(process.cwd(), 'public', 'media'));
  try {
    const absPath = resolveInsideRoot(mediaRoot, ...decodedSegments);
    if (!fs.existsSync(absPath)) return null;
    const lstat = fs.lstatSync(absPath);
    if (lstat.isSymbolicLink() || !lstat.isFile()) return null;
    return absPath;
  } catch {
    return null;
  }
}

function createSafeFileResponse(
  absPath: string,
  request: Request,
  headOnly: boolean,
): Response {
  const stat = fs.statSync(absPath);
  const totalSize = stat.size;
  const contentType = getMimeTypeForExt(path.extname(absPath));
  const rangeHeader = request.headers.get('range');
  const parsedRange = parseHttpByteRange(rangeHeader, totalSize);

  const baseHeaders: Record<string, string> = {
    'Accept-Ranges': 'bytes',
    'Content-Type': contentType,
    'Cache-Control': 'public, max-age=3600',
  };

  if (parsedRange.type === 'unsatisfiable') {
    return new NextResponse(null, {
      status: 416,
      headers: {
        ...baseHeaders,
        'Content-Range': `bytes */${totalSize}`,
      },
    });
  }

  if (parsedRange.type === 'satisfiable') {
    const { start, end } = parsedRange;
    const length = end - start + 1;
    const headers = {
      ...baseHeaders,
      'Content-Range': `bytes ${start}-${end}/${totalSize}`,
      'Content-Length': String(length),
    };

    if (headOnly) {
      return new NextResponse(null, { status: 206, headers });
    }

    const nodeStream = fs.createReadStream(absPath, { start, end });
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
    return new NextResponse(webStream, { status: 206, headers });
  }

  const headers = {
    ...baseHeaders,
    'Content-Length': String(totalSize),
  };

  if (headOnly) {
    return new NextResponse(null, { status: 200, headers });
  }

  const nodeStream = fs.createReadStream(absPath);
  const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;
  return new NextResponse(webStream, { status: 200, headers });
}

export async function GET(
  request: Request,
  context: { params: Promise<{ segments: string[] }> },
) {
  const { segments } = await context.params;
  const absPath = resolveMediaFile(segments);
  if (!absPath) {
    return NextResponse.json({ ok: false, error: 'Media file not found.' }, { status: 404 });
  }
  return createSafeFileResponse(absPath, request, false);
}

export async function HEAD(
  request: Request,
  context: { params: Promise<{ segments: string[] }> },
) {
  const { segments } = await context.params;
  const absPath = resolveMediaFile(segments);
  if (!absPath) {
    return new NextResponse(null, { status: 404 });
  }
  return createSafeFileResponse(absPath, request, true);
}
