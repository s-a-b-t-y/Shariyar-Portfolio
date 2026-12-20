'use client';

import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowUpRight,
  Camera,
  Check,
  CheckCircle2,
  Loader2,
  Pencil,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { upload as uploadToVercelBlob } from '@vercel/blob/client';
import { formatByteSize, toStreamableMediaSrc } from '@/lib/media/media-url';
import { PHOTOGRAPHY_SERIES_OPTIONS } from '@/lib/photography-projects';

function sanitizeBlobClientPhotoName(rawName: string): string {
  const base = rawName.split(/[\\/]/).pop() ?? '';
  const dotIdx = base.lastIndexOf('.');
  const rawExt = dotIdx > 0 ? base.slice(dotIdx).toLowerCase() : '.jpg';
  const stem = (dotIdx > 0 ? base.slice(0, dotIdx) : base)
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  return `${stem || `photo-${Date.now()}`}${rawExt}`;
}

export interface AdminPhotographyItem {
  filename: string;
  publicPath: string;
  title: string;
  series: string;
  description: string;
  filterKey: 'portrait' | 'on-set' | 'location-still';
  caption: string;
  sizeBytes: number;
}

interface PhotoUploadProgressState {
  uploadId: string | null;
  filename: string;
  bytesUploaded: number;
  totalBytes: number;
  chunkIndex: number;
  totalChunks: number;
  phase: 'initializing' | 'uploading' | 'finalizing';
}

interface AdminPhotographyPanelProps {
  authToken: string;
  storageMode: 'blob' | 'local';
  photos: AdminPhotographyItem[];
  loading: boolean;
  onUnauthorized: () => void;
  onReloadPhotos: () => Promise<void>;
}

const CLIENT_CHUNK_SIZE = 2 * 1024 * 1024; // 2 MiB chunks

export function AdminPhotographyPanel({
  authToken,
  storageMode,
  photos,
  loading,
  onUnauthorized,
  onReloadPhotos,
}: AdminPhotographyPanelProps) {
  const [photoTitle, setPhotoTitle] = useState('');
  const [photoSeries, setPhotoSeries] = useState<string>('Portrait');
  const [photoDescription, setPhotoDescription] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const previewUrl = useMemo(
    () => (selectedFile ? URL.createObjectURL(selectedFile) : null),
    [selectedFile],
  );

  const [uploadProgress, setUploadProgress] = useState<PhotoUploadProgressState | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<{
    message: string;
    filename: string;
  } | null>(null);

  const [editingFilename, setEditingFilename] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSeries, setEditSeries] = useState('On Set');
  const [editDescription, setEditDescription] = useState('');

  const [confirmDeleteFilename, setConfirmDeleteFilename] = useState<string | null>(null);
  const [actionBusyKey, setActionBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const activeUploadIdRef = useRef<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
      }
    };
  }, [previewUrl]);

  useEffect(() => {
    return () => {
      uploadAbortRef.current?.abort();
    };
  }, []);

  async function handleCancelUpload() {
    uploadAbortRef.current?.abort();
    const uploadId = activeUploadIdRef.current;
    if (uploadId && authToken) {
      await fetch(`/api/admin/uploads/${encodeURIComponent(uploadId)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      }).catch(() => undefined);
    }
    activeUploadIdRef.current = null;
    setUploadProgress(null);
    setUploadError('Photo upload canceled.');
  }

  async function handlePhotoUploadSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authToken || uploadProgress) return;

    setUploadError(null);
    setUploadSuccess(null);

    if (!selectedFile) {
      setUploadError('Please select a photo file to upload.');
      return;
    }

    if (!photoTitle.trim()) {
      setUploadError('Please enter a title for the photography project.');
      return;
    }

    const controller = new AbortController();
    uploadAbortRef.current = controller;
    activeUploadIdRef.current = null;

    const totalBytes = selectedFile.size;
    const totalChunks = Math.max(1, Math.ceil(totalBytes / CLIENT_CHUNK_SIZE));

    setUploadProgress({
      uploadId: null,
      filename: selectedFile.name,
      bytesUploaded: 0,
      totalBytes,
      chunkIndex: 0,
      totalChunks,
      phase: 'initializing',
    });

    try {
      if (storageMode === 'blob') {
        const safePhotoName = sanitizeBlobClientPhotoName(selectedFile.name);
        const uploadedBlob = await uploadToVercelBlob(
          `kts-media/photography/${safePhotoName}`,
          selectedFile,
          {
            access: 'public',
            handleUploadUrl: '/api/admin/blob/token',
            clientPayload: JSON.stringify({ kind: 'image' }),
            headers: { Authorization: `Bearer ${authToken}` },
            abortSignal: controller.signal,
            onUploadProgress: (progress) => {
              setUploadProgress({
                uploadId: null,
                filename: selectedFile.name,
                bytesUploaded: progress.loaded,
                totalBytes: progress.total || totalBytes,
                chunkIndex: Math.min(totalChunks, Math.max(1, Math.ceil((progress.loaded || 0) / CLIENT_CHUNK_SIZE))),
                totalChunks,
                phase: 'uploading',
              });
            },
          },
        );

        setUploadProgress({
          uploadId: null,
          filename: selectedFile.name,
          bytesUploaded: totalBytes,
          totalBytes,
          chunkIndex: totalChunks,
          totalChunks,
          phase: 'finalizing',
        });

        const commitRes = await fetch('/api/admin/blob/commit', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          signal: controller.signal,
          body: JSON.stringify({
            targetType: 'photography',
            url: uploadedBlob.url,
            pathname: uploadedBlob.pathname,
            filename: safePhotoName,
            sizeBytes: totalBytes,
            title: photoTitle.trim(),
            category: photoSeries,
            description: photoDescription.trim(),
          }),
        });

        if (commitRes.status === 401) {
          setUploadProgress(null);
          onUnauthorized();
          return;
        }
        const commitData = (await commitRes.json().catch(() => ({}))) as {
          ok?: boolean;
          filename?: string;
          error?: string;
        };
        if (!commitRes.ok || !commitData.ok) {
          throw new Error(commitData.error || 'Could not publish uploaded photo.');
        }

        activeUploadIdRef.current = null;
        setUploadProgress(null);
        setUploadSuccess({
          message: `Photo "${photoTitle.trim()}" published to the Photography page.`,
          filename: commitData.filename || safePhotoName,
        });
        setPhotoTitle('');
        setPhotoDescription('');
        setSelectedFile(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        await onReloadPhotos();
        return;
      }

      const initRes = await fetch('/api/admin/uploads/init', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          targetType: 'photography',
          title: photoTitle.trim(),
          category: photoSeries,
          description: photoDescription.trim(),
          filename: selectedFile.name,
          totalBytes,
          chunkSize: CLIENT_CHUNK_SIZE,
        }),
      });

      const initData = (await initRes.json().catch(() => ({}))) as {
        ok?: boolean;
        uploadId?: string;
        chunkSize?: number;
        totalChunks?: number;
        error?: string;
      };

      if (initRes.status === 401) {
        setUploadProgress(null);
        onUnauthorized();
        return;
      }

      if (!initRes.ok || !initData.ok || !initData.uploadId) {
        throw new Error(initData.error || 'Could not start photo upload.');
      }

      const uploadId = initData.uploadId;
      activeUploadIdRef.current = uploadId;
      const chunkBytesSize = initData.chunkSize ?? CLIENT_CHUNK_SIZE;
      const resolvedTotalChunks = initData.totalChunks ?? totalChunks;

      for (let chunkIdx = 0; chunkIdx < resolvedTotalChunks; chunkIdx++) {
        const start = chunkIdx * chunkBytesSize;
        const end = Math.min(totalBytes, start + chunkBytesSize);
        const blobSlice = selectedFile.slice(start, end);

        setUploadProgress({
          uploadId,
          filename: selectedFile.name,
          bytesUploaded: start,
          totalBytes,
          chunkIndex: chunkIdx + 1,
          totalChunks: resolvedTotalChunks,
          phase: 'uploading',
        });

        const chunkRes = await fetch(`/api/admin/uploads/${encodeURIComponent(uploadId)}`, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${authToken}`,
            'Content-Type': 'application/octet-stream',
            'x-chunk-index': String(chunkIdx),
          },
          body: blobSlice,
          signal: controller.signal,
        });

        const chunkData = (await chunkRes.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
        };

        if (!chunkRes.ok || !chunkData.ok) {
          throw new Error(chunkData.error || `Chunk ${chunkIdx + 1} upload failed.`);
        }
      }

      setUploadProgress({
        uploadId,
        filename: selectedFile.name,
        bytesUploaded: totalBytes,
        totalBytes,
        chunkIndex: resolvedTotalChunks,
        totalChunks: resolvedTotalChunks,
        phase: 'finalizing',
      });

      const completeRes = await fetch(
        `/api/admin/uploads/${encodeURIComponent(uploadId)}/complete`,
        {
          method: 'POST',
          headers: { Authorization: `Bearer ${authToken}` },
          signal: controller.signal,
        },
      );

      const completeData = (await completeRes.json().catch(() => ({}))) as {
        ok?: boolean;
        filename?: string;
        error?: string;
      };

      if (!completeRes.ok || !completeData.ok || !completeData.filename) {
        throw new Error(completeData.error || 'Could not publish uploaded photo.');
      }

      activeUploadIdRef.current = null;
      setUploadProgress(null);

      setUploadSuccess({
        message: `Photo "${photoTitle.trim()}" published to the Photography page.`,
        filename: completeData.filename,
      });

      setPhotoTitle('');
      setPhotoDescription('');
      setSelectedFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';

      await onReloadPhotos();
    } catch (error) {
      if (
        controller.signal.aborted ||
        (error as Error).name === 'AbortError' ||
        (error as Error).name === 'BlobRequestAbortedError'
      ) {
        return;
      }
      const orphanId = activeUploadIdRef.current;
      if (orphanId && authToken) {
        await fetch(`/api/admin/uploads/${encodeURIComponent(orphanId)}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${authToken}` },
        }).catch(() => undefined);
      }
      activeUploadIdRef.current = null;
      setUploadProgress(null);
      setUploadError(
        error instanceof Error ? error.message : 'Photo upload failed. Please try again.',
      );
    } finally {
      uploadAbortRef.current = null;
    }
  }

  function startEdit(photo: AdminPhotographyItem) {
    setEditingFilename(photo.filename);
    setEditTitle(photo.title);
    setEditSeries(
      PHOTOGRAPHY_SERIES_OPTIONS.includes(
        photo.series as (typeof PHOTOGRAPHY_SERIES_OPTIONS)[number],
      )
        ? photo.series
        : 'On Set',
    );
    setEditDescription(photo.description);
    setActionError(null);
  }

  async function handleSaveEdit(filename: string) {
    if (!authToken) return;
    if (!editTitle.trim()) {
      setActionError('Photo title cannot be empty.');
      return;
    }
    const key = `edit:${filename}`;
    setActionBusyKey(key);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/photography/${encodeURIComponent(filename)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          title: editTitle.trim(),
          series: editSeries,
          description: editDescription.trim(),
        }),
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setActionError(data.error || 'Could not save photo details.');
        return;
      }
      setEditingFilename(null);
      await onReloadPhotos();
    } catch {
      setActionError('Network error while updating photo.');
    } finally {
      setActionBusyKey(null);
    }
  }

  async function handleDeletePhoto(filename: string) {
    if (!authToken) return;
    const key = `del:${filename}`;
    setActionBusyKey(key);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/photography/${encodeURIComponent(filename)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (res.status === 401) {
        onUnauthorized();
        return;
      }
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setActionError(data.error || 'Could not delete photo.');
        return;
      }
      setConfirmDeleteFilename(null);
      if (editingFilename === filename) {
        setEditingFilename(null);
      }
      await onReloadPhotos();
    } catch {
      setActionError('Network error while deleting photo.');
    } finally {
      setActionBusyKey(null);
    }
  }

  const uploadPercent =
    uploadProgress && uploadProgress.totalBytes > 0
      ? Math.min(100, Math.round((uploadProgress.bytesUploaded / uploadProgress.totalBytes) * 100))
      : 0;

  return (
    <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
      {/* Left Column: Photo Uploader */}
      <div className="lg:col-span-6">
        <div className="surface-panel-matte p-6 sm:p-8">
          <div className="border-b border-[var(--border-hairline)] pb-5">
            <p className="text-xs font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
              01. Upload Photo
            </p>
            <h2 className="mt-2 font-[family-name:var(--font-display)] text-2xl font-semibold text-[var(--text-primary)] uppercase">
              Publish to Photography Page
            </h2>
            <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
              Upload stills (.jpg, .png, .webp, .avif) of any file size—images stream cleanly in chunks and publish straight to the Photography gallery.
            </p>
          </div>

          <form onSubmit={handlePhotoUploadSubmit} className="mt-6 space-y-5">
            <div>
              <label
                htmlFor="photo-title"
                className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase"
              >
                Photo Title *
              </label>
              <input
                id="photo-title"
                type="text"
                required
                maxLength={140}
                value={photoTitle}
                onChange={(e) => setPhotoTitle(e.target.value)}
                placeholder="e.g. Twilight Courtyard Portrait"
                className="mt-2 block w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="photo-series"
                className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase"
              >
                Photography Category
              </label>
              <select
                id="photo-series"
                value={photoSeries}
                onChange={(e) => setPhotoSeries(e.target.value)}
                className="mt-2 block w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-sm text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
              >
                {PHOTOGRAPHY_SERIES_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="photo-description"
                className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase"
              >
                Caption / Lighting Note (Optional)
              </label>
              <textarea
                id="photo-description"
                rows={3}
                maxLength={320}
                value={photoDescription}
                onChange={(e) => setPhotoDescription(e.target.value)}
                placeholder="e.g. Warm tungsten practical against dusk blue ambient."
                className="mt-2 block w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
              />
            </div>

            <div>
              <label
                htmlFor="photography-file"
                className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase"
              >
                Photo File * (.jpg, .png, .webp, .avif — Any Size)
              </label>
              <input
                ref={fileInputRef}
                id="photography-file"
                type="file"
                required
                accept=".jpg,.jpeg,.png,.webp,.avif,image/*"
                onChange={(e) => {
                  setUploadError(null);
                  setSelectedFile(e.target.files?.[0] ?? null);
                }}
                className="mt-2 block w-full cursor-pointer rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-4 text-xs text-[var(--text-secondary)] file:mr-4 file:rounded-lg file:border-0 file:bg-[var(--ui-solid-bg)] file:px-4 file:py-2 file:text-xs file:font-semibold file:text-[var(--ui-solid-ink)]"
              />

              {selectedFile && previewUrl ? (
                <div className="mt-3 flex items-center gap-4 rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-3">
                  <img
                    src={previewUrl}
                    alt="Selected photography preview"
                    className="h-16 w-20 shrink-0 rounded-lg bg-black object-cover"
                  />
                  <div className="min-w-0">
                    <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                      {selectedFile.name}
                    </p>
                    <p className="mt-1 font-mono text-[11px] text-[var(--text-secondary)]">
                      {formatByteSize(selectedFile.size)}
                    </p>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Live Upload Progress Card */}
            {uploadProgress ? (
              <div
                role="status"
                aria-live="polite"
                className="upload-progress-card space-y-4 p-5"
              >
                <div className="flex items-start justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-300/25 bg-sky-400/10 text-sky-200">
                      <Loader2 className="h-4.5 w-4.5 animate-spin" aria-hidden="true" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span
                          aria-hidden="true"
                          className="upload-status-dot h-1.5 w-1.5 rounded-full bg-sky-300"
                        />
                        <p className="truncate text-xs font-semibold tracking-[0.12em] text-[var(--text-primary)] uppercase">
                          {uploadProgress.phase === 'initializing'
                            ? 'Preparing Upload'
                            : uploadProgress.phase === 'finalizing'
                              ? 'Publishing Photo'
                              : `Uploading Chunk ${uploadProgress.chunkIndex} of ${uploadProgress.totalChunks}`}
                        </p>
                      </div>
                      <p className="mt-0.5 truncate font-mono text-[11px] text-[var(--text-secondary)]">
                        {uploadProgress.filename}
                      </p>
                    </div>
                  </div>

                  <span className="shrink-0 font-mono text-lg font-semibold tracking-tight text-[var(--text-primary)] tabular-nums">
                    {uploadPercent}%
                  </span>
                </div>

                <div
                  role="progressbar"
                  aria-label="Photo upload progress"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={uploadPercent}
                  className="upload-progress-track h-2.5 w-full"
                >
                  <div
                    className="upload-progress-fill h-full"
                    style={{ width: `${Math.max(uploadPercent, 3)}%` }}
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
                  <span className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                    <span className="text-[var(--text-primary)]">
                      {formatByteSize(uploadProgress.bytesUploaded)}
                    </span>{' '}
                    / {formatByteSize(uploadProgress.totalBytes)}
                  </span>
                  <button
                    type="button"
                    onClick={handleCancelUpload}
                    className="btn-cancel-glass inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 px-3.5 py-1.5 text-[11px] font-semibold tracking-[0.12em] uppercase"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Cancel Upload</span>
                  </button>
                </div>
              </div>
            ) : null}

            {uploadError ? (
              <div
                role="alert"
                className="upload-error-card flex items-start justify-between gap-3 p-4"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-red-400/35 bg-red-500/15 text-red-200">
                    <AlertCircle className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold tracking-[0.14em] text-red-200 uppercase">
                      Upload Failed
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-red-100/90">
                      {uploadError}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setUploadError(null)}
                  aria-label="Dismiss error"
                  className="inline-flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-red-300/20 text-red-200/80 transition hover:border-red-200/50 hover:bg-red-500/20 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            ) : null}

            {uploadSuccess ? (
              <div
                role="status"
                className="flex flex-col gap-2 rounded-2xl border border-emerald-400/35 bg-emerald-950/35 px-4 py-3.5 text-xs text-emerald-100 backdrop-blur-md"
              >
                <div className="flex items-center gap-2 font-medium">
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
                  <span>{uploadSuccess.message}</span>
                </div>
                <Link
                  href="/photography"
                  className="inline-flex items-center gap-1.5 font-semibold tracking-[0.12em] text-emerald-200 uppercase underline underline-offset-4"
                >
                  <span>Open Photography Page</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ) : null}

            <button
              type="submit"
              disabled={Boolean(uploadProgress)}
              className="btn-water btn-water--solid btn-cinematic-sheen inline-flex min-h-[50px] w-full cursor-pointer items-center justify-center gap-2.5 rounded-xl px-6 py-3 text-xs font-semibold tracking-[0.18em] uppercase backdrop-blur-xl backdrop-saturate-150 disabled:cursor-not-allowed"
            >
              <span aria-hidden="true" className="btn-sheen-layer" />
              {uploadProgress ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="h-4 w-4" aria-hidden="true" />
              )}
              <span>
                {uploadProgress ? 'Uploading Photo...' : 'Upload & Publish Photo'}
              </span>
            </button>
          </form>
        </div>
      </div>

      {/* Right Column: Live Photography Library */}
      <div className="lg:col-span-6">
        <div className="surface-panel-matte p-6 sm:p-8">
          <div className="flex items-baseline justify-between border-b border-[var(--border-hairline)] pb-5">
            <div>
              <p className="text-xs font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                02. Live Catalog
              </p>
              <h2 className="mt-2 font-[family-name:var(--font-display)] text-2xl font-semibold text-[var(--text-primary)] uppercase">
                Photography Gallery
              </h2>
            </div>
            <span className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
              {photos.length} {photos.length === 1 ? 'photo' : 'photos'}
            </span>
          </div>

          {actionError ? (
            <p
              role="alert"
              className="mt-4 rounded-xl border border-red-400/35 bg-red-950/35 px-4 py-3 text-xs text-red-200"
            >
              {actionError}
            </p>
          ) : null}

          <div className="mt-6 space-y-4">
            {loading && photos.length === 0 ? (
              <p className="text-sm text-[var(--text-secondary)]">
                Loading photography gallery...
              </p>
            ) : photos.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-hairline)] p-6 text-center text-sm text-[var(--text-secondary)]">
                <Camera className="mx-auto mb-2 h-5 w-5 text-[var(--text-muted)]" aria-hidden="true" />
                No photos uploaded yet. Use the form on the left to publish stills to Photography.
              </div>
            ) : (
              photos.map((photo) => {
                const isEditing = editingFilename === photo.filename;
                const isDeleting = confirmDeleteFilename === photo.filename;
                return (
                  <article
                    key={photo.filename}
                    className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-4"
                  >
                    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
                      <img
                        src={toStreamableMediaSrc(photo.publicPath)}
                        alt={photo.title}
                        loading="lazy"
                        className="aspect-[4/3] w-full shrink-0 rounded-lg bg-black object-cover sm:w-28"
                      />

                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="rounded-md border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] tracking-wider text-[var(--text-secondary)] uppercase">
                            {photo.series}
                          </span>
                          <span className="font-mono text-[11px] text-[var(--text-muted)]">
                            {formatByteSize(photo.sizeBytes)}
                          </span>
                        </div>

                        {isEditing ? (
                          <div className="mt-3 space-y-3">
                            <input
                              type="text"
                              aria-label="Edit photo title"
                              maxLength={140}
                              value={editTitle}
                              onChange={(e) => setEditTitle(e.target.value)}
                              className="block w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
                            />
                            <select
                              aria-label="Edit photo category"
                              value={editSeries}
                              onChange={(e) => setEditSeries(e.target.value)}
                              className="block w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
                            >
                              {PHOTOGRAPHY_SERIES_OPTIONS.map((option) => (
                                <option key={option} value={option}>
                                  {option}
                                </option>
                              ))}
                            </select>
                            <textarea
                              rows={2}
                              aria-label="Edit photo caption"
                              maxLength={320}
                              value={editDescription}
                              onChange={(e) => setEditDescription(e.target.value)}
                              placeholder="Optional caption..."
                              className="block w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
                            />
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                disabled={actionBusyKey === `edit:${photo.filename}`}
                                onClick={() => handleSaveEdit(photo.filename)}
                                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-950/50 px-3 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-900/60"
                              >
                                <Check className="h-3.5 w-3.5" />
                                <span>
                                  {actionBusyKey === `edit:${photo.filename}`
                                    ? 'Saving...'
                                    : 'Save'}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingFilename(null)}
                                className="min-h-[34px] rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)]"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <h3 className="mt-2 truncate font-[family-name:var(--font-display)] text-lg font-semibold text-[var(--text-primary)] uppercase">
                              {photo.title}
                            </h3>
                            {photo.description ? (
                              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                                {photo.description}
                              </p>
                            ) : null}
                            <p className="mt-1.5 truncate font-mono text-[11px] text-[var(--text-muted)]">
                              {photo.filename}
                            </p>

                            <div className="mt-3 flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() => startEdit(photo)}
                                aria-label={`Edit photo ${photo.title}`}
                                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                              >
                                <Pencil className="h-3 w-3" />
                                <span>Edit</span>
                              </button>

                              {isDeleting ? (
                                <>
                                  <button
                                    type="button"
                                    disabled={actionBusyKey === `del:${photo.filename}`}
                                    onClick={() => handleDeletePhoto(photo.filename)}
                                    className="min-h-[34px] rounded-lg border border-red-400/60 bg-red-950/60 px-3 py-1.5 text-xs font-semibold text-red-100"
                                  >
                                    {actionBusyKey === `del:${photo.filename}`
                                      ? 'Deleting...'
                                      : 'Confirm Delete'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteFilename(null)}
                                    className="min-h-[34px] rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)]"
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteFilename(photo.filename)}
                                  aria-label={`Remove photo ${photo.title}`}
                                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:border-red-400/50 hover:text-red-200"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                  <span>Remove</span>
                                </button>
                              )}
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
