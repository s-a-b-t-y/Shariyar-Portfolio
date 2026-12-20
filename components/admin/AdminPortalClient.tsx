'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  ArrowUpRight,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Film,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { upload as uploadToVercelBlob } from '@vercel/blob/client';
import { formatByteSize, toStreamableMediaSrc } from '@/lib/media/media-url';
import { VIDEO_ACCEPT_ATTR } from '@/lib/media/constants';
import {
  AdminPhotographyPanel,
  type AdminPhotographyItem,
} from './AdminPhotographyPanel';

function sanitizeBlobClientFilename(rawName: string, fallbackExt: string): string {
  const base = rawName.split(/[\\/]/).pop() ?? '';
  const dotIdx = base.lastIndexOf('.');
  const rawExt = dotIdx > 0 ? base.slice(dotIdx).toLowerCase() : fallbackExt;
  const stem = (dotIdx > 0 ? base.slice(0, dotIdx) : base)
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
  return `${stem || `media-${Date.now()}`}${rawExt}`;
}

function slugifyClientShootTitle(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80)
      .replace(/-+$/g, '') || 'shoot-video'
  );
}

type AuthViewState = 'loading' | 'unclaimed' | 'unauthenticated' | 'authenticated';

interface AdminVideoItem {
  filename: string;
  publicPath: string;
  caption: string;
  alt: string;
  sizeBytes: number;
}

interface AdminShootItem {
  slug: string;
  title: string;
  category: string;
  year: string;
  role: string;
  description: string;
  published: boolean;
  coverPath: string | null;
  videos: AdminVideoItem[];
}

interface AdminShowreelItem {
  filename: string;
  publicPath: string;
  caption: string;
  alt: string;
  sizeBytes: number;
}

interface UploadProgressState {
  uploadId: string | null;
  filename: string;
  bytesUploaded: number;
  totalBytes: number;
  chunkIndex: number;
  totalChunks: number;
  phase: 'initializing' | 'uploading' | 'finalizing' | 'cover';
}

const CLIENT_CHUNK_SIZE = 2 * 1024 * 1024; // 2 MiB chunks

export function AdminPortalClient() {
  // Keep admin session token strictly in React memory (never localStorage/sessionStorage)
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [authState, setAuthState] = useState<AuthViewState>('loading');
  const [credentialMode, setCredentialMode] = useState<'env' | 'claimed' | 'unclaimed'>('unclaimed');
  const [hasRecoveryKey, setHasRecoveryKey] = useState(false);
  const [requiresUsername, setRequiresUsername] = useState(false);
  const [storageMode, setStorageMode] = useState<'blob' | 'local'>('local');

  // Setup, Login & Forgot Password form state
  const [formUsername, setFormUsername] = useState('');
  const [formPassword, setFormPassword] = useState('');
  const [formConfirmPassword, setFormConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [showResetForm, setShowResetForm] = useState(false);
  const [resetRecoveryKey, setResetRecoveryKey] = useState('');
  const [resetNewPassword, setResetNewPassword] = useState('');
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [issuedRecoveryKey, setIssuedRecoveryKey] = useState<string | null>(null);
  const [copiedRecoveryKey, setCopiedRecoveryKey] = useState(false);

  // Change Password / Security panel (when signed in)
  const [showSecurityPanel, setShowSecurityPanel] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showChangePasswords, setShowChangePasswords] = useState(false);
  const [securityBusy, setSecurityBusy] = useState(false);
  const [securityError, setSecurityError] = useState<string | null>(null);
  const [securitySuccess, setSecuritySuccess] = useState<string | null>(null);
  const [panelRecoveryKey, setPanelRecoveryKey] = useState<string | null>(null);

  // Inventory state
  const [studioTab, setStudioTab] = useState<'shoot' | 'photography'>('shoot');
  const [inventoryLoading, setInventoryLoading] = useState(false);
  const [showreel, setShowreel] = useState<AdminShowreelItem | null>(null);
  const [shoots, setShoots] = useState<AdminShootItem[]>([]);
  const [photosLoading, setPhotosLoading] = useState(false);
  const [photos, setPhotos] = useState<AdminPhotographyItem[]>([]);

  // Upload form state
  const [targetType, setTargetType] = useState<'shoot' | 'showreel'>('shoot');
  const [shootMode, setShootMode] = useState<'create' | 'append'>('create');
  const [selectedExistingSlug, setSelectedExistingSlug] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [projectCategory, setProjectCategory] = useState('Cinematography');
  const [projectYear, setProjectYear] = useState(() => String(new Date().getFullYear()));
  const [projectRole, setProjectRole] = useState('Cinematographer & Editor');
  const [projectDescription, setProjectDescription] = useState('');
  const [videoCaption, setVideoCaption] = useState('');
  const [selectedVideoFile, setSelectedVideoFile] = useState<File | null>(null);
  const [selectedCoverFile, setSelectedCoverFile] = useState<File | null>(null);

  const [uploadProgress, setUploadProgress] = useState<UploadProgressState | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<{
    message: string;
    slug: string | null;
  } | null>(null);

  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [actionBusyKey, setActionBusyKey] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [editingShootSlug, setEditingShootSlug] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editYear, setEditYear] = useState('');
  const [editRole, setEditRole] = useState('');
  const [editDescription, setEditDescription] = useState('');

  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const coverInputRef = useRef<HTMLInputElement | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const activeUploadIdRef = useRef<string | null>(null);

  const loadSessionStatus = useCallback(async (tokenOverride?: string | null) => {
    try {
      const headers: Record<string, string> = {};
      if (tokenOverride) {
        headers.Authorization = `Bearer ${tokenOverride}`;
      }
      const res = await fetch('/api/admin/session', {
        method: 'GET',
        headers,
        cache: 'no-store',
      });
      const data = (await res.json()) as {
        mode?: 'env' | 'claimed' | 'unclaimed';
        status?: AuthViewState;
        hasRecoveryKey?: boolean;
        requiresUsername?: boolean;
        storageMode?: 'blob' | 'local';
      };
      if (data.mode) {
        setCredentialMode(data.mode);
        if (data.mode === 'env') {
          setShowResetForm(false);
          setShowSecurityPanel(false);
        }
      }
      if (data.storageMode === 'blob' || data.storageMode === 'local') {
        setStorageMode(data.storageMode);
      }
      setRequiresUsername(Boolean(data.requiresUsername));
      setHasRecoveryKey(Boolean(data.hasRecoveryKey));
      if (data.status === 'unclaimed') {
        setAuthState('unclaimed');
        setAuthToken(null);
      } else if (data.status === 'authenticated') {
        setAuthState('authenticated');
      } else {
        setAuthState('unauthenticated');
        setAuthToken(null);
      }
    } catch {
      setAuthState('unauthenticated');
      setAuthError('Unable to verify admin session status.');
    }
  }, []);

  const loadPhotographyInventory = useCallback(async (token: string) => {
    setPhotosLoading(true);
    try {
      const res = await fetch('/api/admin/photography', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: 'no-store',
      });
      if (res.status === 401) {
        setAuthToken(null);
        setAuthState('unauthenticated');
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        photos?: AdminPhotographyItem[];
      };
      if (res.ok && data.ok && Array.isArray(data.photos)) {
        setPhotos(data.photos);
      }
    } catch {
      // Errors surfaced inline within active tab actions
    } finally {
      setPhotosLoading(false);
    }
  }, []);

  const loadInventory = useCallback(async (token: string) => {
    setInventoryLoading(true);
    setActionError(null);
    try {
      const res = await fetch('/api/admin/shoots', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: 'no-store',
      });
      if (res.status === 401) {
        setAuthToken(null);
        setAuthState('unauthenticated');
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        storageMode?: 'blob' | 'local';
        showreel?: AdminShowreelItem | null;
        shoots?: AdminShootItem[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setActionError(data.error || 'Could not load shoot inventory.');
        return;
      }
      if (data.storageMode === 'blob' || data.storageMode === 'local') {
        setStorageMode(data.storageMode);
      }
      const nextShoots = data.shoots ?? [];
      setShowreel(data.showreel ?? null);
      setShoots(nextShoots);
      setSelectedExistingSlug((prev) => {
        if (prev && nextShoots.some((s) => s.slug === prev)) return prev;
        return nextShoots[0]?.slug ?? '';
      });
    } catch {
      setActionError('Network error while loading shoots.');
    } finally {
      setInventoryLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/session', { method: 'GET', cache: 'no-store' })
      .then((res) => res.json())
      .then((data: {
        mode?: 'env' | 'claimed' | 'unclaimed';
        status?: AuthViewState;
        hasRecoveryKey?: boolean;
        requiresUsername?: boolean;
        storageMode?: 'blob' | 'local';
      }) => {
        if (!active) return;
        if (data.mode) {
          setCredentialMode(data.mode);
          if (data.mode === 'env') {
            setShowResetForm(false);
            setShowSecurityPanel(false);
          }
        }
        if (data.storageMode === 'blob' || data.storageMode === 'local') {
          setStorageMode(data.storageMode);
        }
        setRequiresUsername(Boolean(data.requiresUsername));
        setHasRecoveryKey(Boolean(data.hasRecoveryKey));
        if (data.status === 'unclaimed') {
          setAuthState('unclaimed');
          setAuthToken(null);
        } else if (data.status === 'authenticated') {
          setAuthState('authenticated');
        } else {
          setAuthState('unauthenticated');
          setAuthToken(null);
        }
      })
      .catch(() => {
        if (!active) return;
        setAuthState('unauthenticated');
        setAuthError('Unable to verify admin session status.');
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (authState !== 'authenticated' || !authToken) return;
    let active = true;
    fetch('/api/admin/shoots', {
      method: 'GET',
      headers: { Authorization: `Bearer ${authToken}` },
      cache: 'no-store',
    })
      .then(async (res) => {
        if (!active) return;
        if (res.status === 401) {
          setAuthToken(null);
          setAuthState('unauthenticated');
          return;
        }
        const data = (await res.json()) as {
          ok?: boolean;
          storageMode?: 'blob' | 'local';
          showreel?: AdminShowreelItem | null;
          shoots?: AdminShootItem[];
          error?: string;
        };
        if (!active) return;
        if (!res.ok || !data.ok) {
          setActionError(data.error || 'Could not load shoot inventory.');
          return;
        }
        if (data.storageMode === 'blob' || data.storageMode === 'local') {
          setStorageMode(data.storageMode);
        }
        const nextShoots = data.shoots ?? [];
        setShowreel(data.showreel ?? null);
        setShoots(nextShoots);
        setSelectedExistingSlug((prev) => {
          if (prev && nextShoots.some((s) => s.slug === prev)) return prev;
          return nextShoots[0]?.slug ?? '';
        });
      })
      .catch(() => {
        if (!active) return;
        setActionError('Network error while loading shoots.');
      });

    fetch('/api/admin/photography', {
      method: 'GET',
      headers: { Authorization: `Bearer ${authToken}` },
      cache: 'no-store',
    })
      .then(async (res) => {
        if (!active || !res.ok) return;
        const data = (await res.json()) as {
          ok?: boolean;
          photos?: AdminPhotographyItem[];
        };
        if (active && data.ok && Array.isArray(data.photos)) {
          setPhotos(data.photos);
        }
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [authState, authToken]);

  async function handleCopyKey(keyValue: string) {
    try {
      await navigator.clipboard.writeText(keyValue);
      setCopiedRecoveryKey(true);
      window.setTimeout(() => setCopiedRecoveryKey(false), 2200);
    } catch {
      setCopiedRecoveryKey(false);
    }
  }

  async function handleSetupSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError(null);
    if (formPassword !== formConfirmPassword) {
      setAuthError('Passwords do not match. Please enter the same password in both fields.');
      return;
    }
    setAuthBusy(true);
    try {
      const res = await fetch('/api/admin/setup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: formPassword,
        }),
      });
      const rawText = await res.text();
      let data: {
        ok?: boolean;
        token?: string;
        recoveryKey?: string;
        hasRecoveryKey?: boolean;
        error?: string;
      } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }
      if (!res.ok || !data.ok || !data.token) {
        setAuthError(
          data.error ||
            (res.status >= 500
              ? `Server error (${res.status}) while setting admin password. Please refresh and try again.`
              : 'Could not set admin password.'),
        );
        if (res.status === 409) {
          await loadSessionStatus();
        }
        return;
      }
      setAuthToken(data.token);
      setCredentialMode('claimed');
      setHasRecoveryKey(Boolean(data.hasRecoveryKey ?? true));
      setIssuedRecoveryKey(data.recoveryKey ?? null);
      setAuthState('authenticated');
      setFormPassword('');
      setFormConfirmPassword('');
      setShowPassword(false);
    } catch {
      setAuthError('Could not reach the server to save your admin password. Please try again.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleLoginSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await fetch('/api/admin/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(requiresUsername ? { username: formUsername.trim() } : {}),
          password: formPassword,
        }),
      });
      const rawText = await res.text();
      let data: {
        ok?: boolean;
        token?: string;
        error?: string;
      } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }
      if (!res.ok || !data.ok || !data.token) {
        setAuthError(
          data.error ||
            (res.status >= 500
              ? `Server error (${res.status}) while signing in.`
              : requiresUsername
                ? 'Invalid username or password.'
                : 'Incorrect password.'),
        );
        return;
      }
      setAuthToken(data.token);
      setAuthState('authenticated');
      setFormUsername('');
      setFormPassword('');
      setShowPassword(false);
      setShowResetForm(false);
    } catch {
      setAuthError('Could not reach the server while signing in. Please try again.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleResetSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAuthError(null);
    setAuthBusy(true);
    try {
      const res = await fetch('/api/admin/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recoveryKey: resetRecoveryKey.trim(),
          newPassword: resetNewPassword,
        }),
      });
      const rawText = await res.text();
      let data: {
        ok?: boolean;
        token?: string;
        recoveryKey?: string;
        error?: string;
      } = {};
      try {
        data = rawText ? (JSON.parse(rawText) as typeof data) : {};
      } catch {
        data = {};
      }
      if (!res.ok || !data.ok || !data.token) {
        setAuthError(data.error || 'Invalid recovery key or new password.');
        return;
      }
      setAuthToken(data.token);
      setCredentialMode('claimed');
      setHasRecoveryKey(true);
      setIssuedRecoveryKey(data.recoveryKey ?? null);
      setResetRecoveryKey('');
      setResetNewPassword('');
      setShowResetPassword(false);
      setShowResetForm(false);
      setAuthState('authenticated');
    } catch {
      setAuthError('Could not reach the server to reset your password. Please try again.');
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleChangePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authToken) return;
    setSecurityError(null);
    setSecuritySuccess(null);
    setSecurityBusy(true);
    try {
      const res = await fetch('/api/admin/password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        token?: string;
        error?: string;
      };
      if (res.status === 401 && data.error?.includes('Session')) {
        setAuthToken(null);
        setAuthState('unauthenticated');
        return;
      }
      if (!res.ok || !data.ok || !data.token) {
        setSecurityError(data.error || 'Could not change password.');
        return;
      }
      setAuthToken(data.token);
      setCurrentPassword('');
      setNewPassword('');
      setSecuritySuccess('Admin password updated successfully.');
    } catch {
      setSecurityError('Network error while updating password.');
    } finally {
      setSecurityBusy(false);
    }
  }

  async function handleRotateRecoveryKey() {
    if (!authToken) return;
    setSecurityError(null);
    setSecuritySuccess(null);
    if (!currentPassword) {
      setSecurityError('Enter your current password above to generate a new recovery key.');
      return;
    }
    setSecurityBusy(true);
    try {
      const res = await fetch('/api/admin/recovery-key', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ currentPassword }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        recoveryKey?: string;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.recoveryKey) {
        setSecurityError(data.error || 'Could not generate a recovery key.');
        return;
      }
      setHasRecoveryKey(true);
      setPanelRecoveryKey(data.recoveryKey);
      setCurrentPassword('');
      setSecuritySuccess('New recovery key generated. Copy and store it somewhere safe.');
    } catch {
      setSecurityError('Network error while generating recovery key.');
    } finally {
      setSecurityBusy(false);
    }
  }

  function handleSignOut() {
    uploadAbortRef.current?.abort();
    setAuthToken(null);
    setShoots([]);
    setPhotos([]);
    setShowreel(null);
    setIssuedRecoveryKey(null);
    setPanelRecoveryKey(null);
    setShowSecurityPanel(false);
    setCurrentPassword('');
    setNewPassword('');
    setSecurityError(null);
    setSecuritySuccess(null);
    setShowResetForm(false);
    setAuthError(null);
    setAuthState('unauthenticated');
    setUploadSuccess(null);
    setUploadError(null);
    setActionError(null);
  }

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
    setUploadError('Upload canceled.');
  }

  async function handleVideoUploadSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!authToken || uploadProgress) return;

    setUploadError(null);
    setUploadSuccess(null);

    if (!selectedVideoFile) {
      setUploadError('Please select a video file to upload.');
      return;
    }

    if (targetType === 'shoot' && shootMode === 'create' && !projectTitle.trim()) {
      setUploadError('Please enter a shoot project title.');
      return;
    }

    if (targetType === 'shoot' && shootMode === 'append' && !selectedExistingSlug) {
      setUploadError('Please choose an existing shoot project.');
      return;
    }

    const controller = new AbortController();
    uploadAbortRef.current = controller;
    activeUploadIdRef.current = null;

    const totalBytes = selectedVideoFile.size;
    const totalChunks = Math.max(1, Math.ceil(totalBytes / CLIENT_CHUNK_SIZE));

    setUploadProgress({
      uploadId: null,
      filename: selectedVideoFile.name,
      bytesUploaded: 0,
      totalBytes,
      chunkIndex: 0,
      totalChunks,
      phase: 'initializing',
    });

    try {
      if (storageMode === 'blob') {
        const safeVideoName = sanitizeBlobClientFilename(selectedVideoFile.name, '.mp4');
        const resolvedSlug =
          targetType === 'shoot'
            ? shootMode === 'append'
              ? selectedExistingSlug
              : slugifyClientShootTitle(projectTitle.trim())
            : '';
        const blobPathname =
          targetType === 'showreel'
            ? `kts-media/showreel/${safeVideoName}`
            : `kts-media/shoot/${resolvedSlug}/videos/${safeVideoName}`;

        const uploadedBlob = await uploadToVercelBlob(blobPathname, selectedVideoFile, {
          access: 'public',
          multipart: true,
          handleUploadUrl: '/api/admin/blob/token',
          clientPayload: JSON.stringify({ kind: 'video' }),
          headers: { Authorization: `Bearer ${authToken}` },
          abortSignal: controller.signal,
          onUploadProgress: (progress) => {
            setUploadProgress({
              uploadId: null,
              filename: selectedVideoFile.name,
              bytesUploaded: progress.loaded,
              totalBytes: progress.total || totalBytes,
              chunkIndex: Math.min(totalChunks, Math.max(1, Math.ceil((progress.loaded || 0) / CLIENT_CHUNK_SIZE))),
              totalChunks,
              phase: 'uploading',
            });
          },
        });

        setUploadProgress({
          uploadId: null,
          filename: selectedVideoFile.name,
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
            targetType,
            url: uploadedBlob.url,
            pathname: uploadedBlob.pathname,
            filename: safeVideoName,
            sizeBytes: totalBytes,
            shootMode: targetType === 'shoot' ? shootMode : undefined,
            shootSlug: targetType === 'shoot' && shootMode === 'append' ? selectedExistingSlug : resolvedSlug || undefined,
            title: targetType === 'shoot' && shootMode === 'create' ? projectTitle.trim() : undefined,
            category: targetType === 'shoot' && shootMode === 'create' ? projectCategory.trim() : undefined,
            year: targetType === 'shoot' && shootMode === 'create' ? projectYear.trim() : undefined,
            role: targetType === 'shoot' && shootMode === 'create' ? projectRole.trim() : undefined,
            description:
              targetType === 'shoot' && shootMode === 'create'
                ? projectDescription.trim()
                : undefined,
            caption: videoCaption.trim(),
          }),
        });

        const commitData = (await commitRes.json().catch(() => ({}))) as {
          ok?: boolean;
          targetType?: 'shoot' | 'showreel';
          slug?: string | null;
          filename?: string;
          error?: string;
        };

        if (commitRes.status === 401) {
          setAuthToken(null);
          setAuthState('unauthenticated');
          setUploadProgress(null);
          return;
        }
        if (!commitRes.ok || !commitData.ok) {
          throw new Error(commitData.error || 'Could not publish uploaded video.');
        }

        if (commitData.targetType === 'shoot' && commitData.slug && selectedCoverFile) {
          setUploadProgress({
            uploadId: null,
            filename: selectedCoverFile.name,
            bytesUploaded: totalBytes,
            totalBytes,
            chunkIndex: totalChunks,
            totalChunks,
            phase: 'cover',
          });
          const safeCoverName = sanitizeBlobClientFilename(selectedCoverFile.name, '.jpg');
          const coverBlob = await uploadToVercelBlob(
            `kts-media/shoot/${commitData.slug}/posters/${safeCoverName}`,
            selectedCoverFile,
            {
              access: 'public',
              handleUploadUrl: '/api/admin/blob/token',
              clientPayload: JSON.stringify({ kind: 'image' }),
              headers: { Authorization: `Bearer ${authToken}` },
              abortSignal: controller.signal,
            },
          );
          await fetch('/api/admin/blob/commit', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${authToken}`,
            },
            signal: controller.signal,
            body: JSON.stringify({
              targetType: 'cover',
              shootSlug: commitData.slug,
              url: coverBlob.url,
              pathname: coverBlob.pathname,
              filename: safeCoverName,
              sizeBytes: selectedCoverFile.size,
            }),
          });
        }

        activeUploadIdRef.current = null;
        setUploadProgress(null);
        setUploadSuccess({
          message:
            commitData.targetType === 'showreel'
              ? `Showreel video "${commitData.filename || safeVideoName}" published to the Shoot page.`
              : `Video "${commitData.filename || safeVideoName}" published to Shoot project.`,
          slug: commitData.slug ?? null,
        });

        setSelectedVideoFile(null);
        setSelectedCoverFile(null);
        setVideoCaption('');
        if (targetType === 'shoot' && shootMode === 'create') {
          setProjectTitle('');
          setProjectDescription('');
        }
        if (videoInputRef.current) videoInputRef.current.value = '';
        if (coverInputRef.current) coverInputRef.current.value = '';

        await loadInventory(authToken);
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
          targetType,
          shootMode: targetType === 'shoot' ? shootMode : undefined,
          shootSlug:
            targetType === 'shoot' && shootMode === 'append' ? selectedExistingSlug : undefined,
          title: targetType === 'shoot' && shootMode === 'create' ? projectTitle.trim() : undefined,
          category:
            targetType === 'shoot' && shootMode === 'create' ? projectCategory.trim() : undefined,
          year: targetType === 'shoot' && shootMode === 'create' ? projectYear.trim() : undefined,
          role: targetType === 'shoot' && shootMode === 'create' ? projectRole.trim() : undefined,
          description:
            targetType === 'shoot' && shootMode === 'create'
              ? projectDescription.trim()
              : undefined,
          published: true,
          caption: videoCaption.trim(),
          filename: selectedVideoFile.name,
          totalBytes,
          chunkSize: CLIENT_CHUNK_SIZE,
        }),
      });

      const initData = (await initRes.json()) as {
        ok?: boolean;
        uploadId?: string;
        slug?: string;
        chunkSize?: number;
        totalChunks?: number;
        error?: string;
      };

      if (initRes.status === 401) {
        setAuthToken(null);
        setAuthState('unauthenticated');
        setUploadProgress(null);
        return;
      }

      if (!initRes.ok || !initData.ok || !initData.uploadId) {
        throw new Error(initData.error || 'Could not start video upload.');
      }

      const uploadId = initData.uploadId;
      activeUploadIdRef.current = uploadId;
      const chunkBytesSize = initData.chunkSize ?? CLIENT_CHUNK_SIZE;
      const resolvedTotalChunks = initData.totalChunks ?? totalChunks;

      for (let chunkIdx = 0; chunkIdx < resolvedTotalChunks; chunkIdx++) {
        const start = chunkIdx * chunkBytesSize;
        const end = Math.min(totalBytes, start + chunkBytesSize);
        const blobSlice = selectedVideoFile.slice(start, end);

        setUploadProgress({
          uploadId,
          filename: selectedVideoFile.name,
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
          bytesWritten?: number;
          error?: string;
        };

        if (!chunkRes.ok || !chunkData.ok) {
          throw new Error(chunkData.error || `Chunk ${chunkIdx + 1} upload failed.`);
        }
      }

      setUploadProgress({
        uploadId,
        filename: selectedVideoFile.name,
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
        targetType?: 'shoot' | 'showreel';
        slug?: string | null;
        filename?: string;
        error?: string;
      };

      if (!completeRes.ok || !completeData.ok) {
        throw new Error(completeData.error || 'Could not finalize uploaded video.');
      }

      if (
        completeData.targetType === 'shoot' &&
        completeData.slug &&
        selectedCoverFile
      ) {
        setUploadProgress({
          uploadId,
          filename: selectedCoverFile.name,
          bytesUploaded: totalBytes,
          totalBytes,
          chunkIndex: resolvedTotalChunks,
          totalChunks: resolvedTotalChunks,
          phase: 'cover',
        });

        const coverForm = new FormData();
        coverForm.append('file', selectedCoverFile);
        const coverRes = await fetch(
          `/api/admin/shoots/${encodeURIComponent(completeData.slug)}/cover`,
          {
            method: 'POST',
            headers: { Authorization: `Bearer ${authToken}` },
            body: coverForm,
            signal: controller.signal,
          },
        );
        if (!coverRes.ok) {
          const coverErr = (await coverRes.json().catch(() => ({}))) as { error?: string };
          throw new Error(
            coverErr.error || 'Video uploaded, but cover poster image upload failed.',
          );
        }
      }

      activeUploadIdRef.current = null;
      setUploadProgress(null);

      setUploadSuccess({
        message:
          completeData.targetType === 'showreel'
            ? `Showreel video "${completeData.filename}" published to the Shoot page.`
            : `Video "${completeData.filename}" published to Shoot project.`,
        slug: completeData.slug ?? null,
      });

      setSelectedVideoFile(null);
      setSelectedCoverFile(null);
      setVideoCaption('');
      if (targetType === 'shoot' && shootMode === 'create') {
        setProjectTitle('');
        setProjectDescription('');
      }
      if (videoInputRef.current) videoInputRef.current.value = '';
      if (coverInputRef.current) coverInputRef.current.value = '';

      await loadInventory(authToken);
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
        error instanceof Error ? error.message : 'Upload failed. Please try again.',
      );
    } finally {
      uploadAbortRef.current = null;
    }
  }

  async function handleTogglePublish(shoot: AdminShootItem) {
    if (!authToken) return;
    const key = `pub:${shoot.slug}`;
    setActionBusyKey(key);
    setActionError(null);
    try {
      const res = await fetch(`/api/admin/shoots/${encodeURIComponent(shoot.slug)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ published: !shoot.published }),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setActionError(data.error || 'Could not update publish status.');
        return;
      }
      setActionSuccess(null);
      await loadInventory(authToken);
    } catch {
      setActionError('Network error while updating shoot.');
    } finally {
      setActionBusyKey(null);
    }
  }

  function startEditShoot(shoot: AdminShootItem) {
    setConfirmDeleteKey(null);
    setActionError(null);
    setActionSuccess(null);
    setEditingShootSlug(shoot.slug);
    setEditTitle(shoot.title);
    setEditCategory(shoot.category);
    setEditYear(shoot.year);
    setEditRole(shoot.role);
    setEditDescription(shoot.description);
  }

  function cancelEditShoot() {
    setEditingShootSlug(null);
  }

  async function handleSaveShootEdit(slug: string) {
    if (!authToken) return;
    const trimmedTitle = editTitle.trim();
    if (!trimmedTitle) {
      setActionError('Shoot title cannot be empty.');
      return;
    }
    const key = `edit:${slug}`;
    setActionBusyKey(key);
    setActionError(null);
    setActionSuccess(null);
    try {
      const res = await fetch(`/api/admin/shoots/${encodeURIComponent(slug)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          title: trimmedTitle,
          category: editCategory.trim(),
          year: editYear.trim(),
          role: editRole.trim(),
          description: editDescription.trim(),
        }),
      });
      if (res.status === 401) {
        setAuthToken(null);
        setAuthState('unauthenticated');
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        shoot?: Partial<AdminShootItem> & { slug: string };
      };
      if (!res.ok || !data.ok) {
        setActionError(data.error || 'Could not save shoot details.');
        return;
      }
      const savedTitle = data.shoot?.title ?? trimmedTitle;
      const savedCategory = data.shoot?.category ?? editCategory.trim();
      const savedYear = data.shoot?.year ?? editYear.trim();
      const savedRole = data.shoot?.role ?? editRole.trim();
      const savedDescription = data.shoot?.description ?? editDescription.trim();
      setShoots((prev) =>
        prev.map((item) =>
          item.slug === slug
            ? {
                ...item,
                title: savedTitle,
                category: savedCategory,
                year: savedYear,
                role: savedRole,
                description: savedDescription,
              }
            : item,
        ),
      );
      setEditingShootSlug(null);
      setActionSuccess(`Saved changes to "${savedTitle}".`);
      await loadInventory(authToken);
    } catch {
      setActionError('Network error while saving shoot details.');
    } finally {
      setActionBusyKey(null);
    }
  }

  async function handleDeleteShowreel() {
    if (!authToken) return;
    setActionBusyKey('del:showreel');
    setActionError(null);
    try {
      const res = await fetch('/api/admin/showreel', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      if (!res.ok) {
        setActionError('Could not remove showreel video.');
        return;
      }
      setConfirmDeleteKey(null);
      await loadInventory(authToken);
    } catch {
      setActionError('Network error while removing showreel.');
    } finally {
      setActionBusyKey(null);
    }
  }

  async function handleDeleteShootOrVideo(slug: string, videoFilename?: string) {
    if (!authToken) return;
    const key = videoFilename ? `del:${slug}:${videoFilename}` : `del:${slug}`;
    setActionBusyKey(key);
    setActionError(null);
    try {
      const query = videoFilename ? `?video=${encodeURIComponent(videoFilename)}` : '';
      const res = await fetch(`/api/admin/shoots/${encodeURIComponent(slug)}${query}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${authToken}` },
      });
      const data = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setActionError(data.error || 'Could not delete item.');
        return;
      }
      setConfirmDeleteKey(null);
      if (!videoFilename && editingShootSlug === slug) {
        setEditingShootSlug(null);
      }
      await loadInventory(authToken);
    } catch {
      setActionError('Network error while deleting item.');
    } finally {
      setActionBusyKey(null);
    }
  }

  const uploadPercent =
    uploadProgress && uploadProgress.totalBytes > 0
      ? Math.min(100, Math.round((uploadProgress.bytesUploaded / uploadProgress.totalBytes) * 100))
      : 0;

  return (
    <section className="bg-[var(--bg-canvas)]">
      <div className="mx-auto max-w-[1360px] px-6 py-14 md:px-10 lg:py-20">
        <header className="mb-10 border-b border-[var(--border-hairline)] pb-8">
          <p className="text-xs font-medium tracking-[0.22em] text-[var(--text-secondary)] uppercase">
            Shoot &amp; Photography Studio
          </p>
          <div className="mt-4 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
            <h1 className="font-[family-name:var(--font-display)] text-4xl font-bold tracking-tight text-[var(--text-primary)] uppercase sm:text-5xl">
              Admin Panel
            </h1>

            {authState === 'authenticated' ? (
              <div className="flex flex-wrap items-center gap-3">
                {credentialMode !== 'env' ? (
                  <button
                    type="button"
                    onClick={() => {
                      setShowSecurityPanel((prev) => !prev);
                      setSecurityError(null);
                      setSecuritySuccess(null);
                    }}
                    aria-expanded={showSecurityPanel}
                    className="btn-water btn-water--glass inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium tracking-[0.14em] uppercase backdrop-blur-xl backdrop-saturate-150"
                  >
                    <KeyRound className="h-4 w-4" aria-hidden="true" />
                    <span>Password</span>
                  </button>
                ) : null}
                <Link
                  href="/shoot"
                  className="btn-water btn-water--glass inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium tracking-[0.14em] uppercase backdrop-blur-xl backdrop-saturate-150"
                >
                  <span>View Shoot Page</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  href="/photography"
                  className="btn-water btn-water--glass inline-flex min-h-[42px] items-center gap-2 rounded-xl px-4 py-2 text-xs font-medium tracking-[0.14em] uppercase backdrop-blur-xl backdrop-saturate-150"
                >
                  <span>View Photography</span>
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="btn-water btn-water--muted inline-flex min-h-[42px] items-center gap-2 rounded-xl border px-4 py-2 text-xs font-medium tracking-[0.14em] uppercase backdrop-blur-md"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>
            ) : null}
          </div>
        </header>

        {authState === 'loading' ? (
          <div className="surface-panel-matte mx-auto max-w-lg p-8 md:p-10">
            <p className="font-mono text-xs tracking-wider text-[var(--text-secondary)] uppercase">
              Checking admin access...
            </p>
          </div>
        ) : null}

        {authState === 'unclaimed' ? (
          <div className="surface-panel-matte mx-auto max-w-md rounded-2xl p-8 md:p-10">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)]">
                <Lock className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                  One-Time Setup
                </p>
                <h2 className="font-[family-name:var(--font-display)] text-2xl font-semibold text-[var(--text-primary)] uppercase">
                  Set Admin Password
                </h2>
              </div>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)]">
              Create your admin password once. After saving, this setup page disappears permanently and this password will be required every time you sign in as Admin. You&apos;ll also receive a one-time recovery key.
            </p>

            <form onSubmit={handleSetupSubmit} className="mt-6 space-y-5">
              <div>
                <label
                  htmlFor="admin-setup-password"
                  className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase"
                >
                  Password (min. 8 characters)
                </label>
                <div className="relative mt-2">
                  <input
                    id="admin-setup-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    placeholder="Enter your admin password"
                    className="block w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] py-3 pr-12 pl-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div>
                <label
                  htmlFor="admin-setup-confirm-password"
                  className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase"
                >
                  Confirm Password
                </label>
                <div className="relative mt-2">
                  <input
                    id="admin-setup-confirm-password"
                    name="confirmPassword"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    maxLength={128}
                    value={formConfirmPassword}
                    onChange={(e) => setFormConfirmPassword(e.target.value)}
                    placeholder="Re-enter your admin password"
                    className="block w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] py-3 pr-4 pl-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                  />
                </div>
              </div>

              {authError ? (
                <p
                  role="alert"
                  className="rounded-xl border border-red-400/35 bg-red-950/35 px-4 py-3 text-xs leading-relaxed text-red-200"
                >
                  {authError}
                </p>
              ) : null}

              <button
                type="submit"
                disabled={authBusy}
                className="btn-water btn-water--solid inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-6 py-3 text-xs font-semibold tracking-[0.18em] uppercase backdrop-blur-xl backdrop-saturate-150 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span>{authBusy ? 'Saving Password...' : 'Set Admin Password & Enter'}</span>
              </button>
            </form>
          </div>
        ) : null}

        {authState === 'unauthenticated' ? (
          <div className="surface-panel-matte mx-auto max-w-md rounded-2xl p-8 md:p-10">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)]">
                {showResetForm ? (
                  <KeyRound className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <Lock className="h-5 w-5" aria-hidden="true" />
                )}
              </span>
              <div>
                <p className="text-xs font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                  {showResetForm ? 'Password Recovery' : 'Protected Studio Access'}
                </p>
                <h2 className="font-[family-name:var(--font-display)] text-2xl font-semibold text-[var(--text-primary)] uppercase">
                  {showResetForm ? 'Reset Password' : 'Admin Sign In'}
                </h2>
              </div>
            </div>

            {!showResetForm || credentialMode === 'env' ? (
              <form onSubmit={handleLoginSubmit} className="mt-6 space-y-5">
                {requiresUsername ? (
                  <div>
                    <label
                      htmlFor="admin-login-username"
                      className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase"
                    >
                      Username
                    </label>
                    <input
                      id="admin-login-username"
                      name="username"
                      type="text"
                      autoComplete="username"
                      required
                      value={formUsername}
                      onChange={(e) => setFormUsername(e.target.value)}
                      placeholder="Enter admin username"
                      className="mt-2 block w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                    />
                  </div>
                ) : null}

                <div>
                  <label
                    htmlFor="admin-login-password"
                    className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase"
                  >
                    Password
                  </label>
                  <div className="relative mt-2">
                    <input
                      id="admin-login-password"
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={formPassword}
                      onChange={(e) => setFormPassword(e.target.value)}
                      placeholder="Enter admin password"
                      className="block w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] py-3 pr-12 pl-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {authError ? (
                  <p
                    role="alert"
                    className="rounded-xl border border-red-400/35 bg-red-950/35 px-4 py-3 text-xs leading-relaxed text-red-200"
                  >
                    {authError}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="btn-water btn-water--solid inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-6 py-3 text-xs font-semibold tracking-[0.18em] uppercase backdrop-blur-xl backdrop-saturate-150 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span>{authBusy ? 'Signing In...' : 'Sign In'}</span>
                </button>

                {credentialMode === 'env' ? (
                  <p className="pt-1 text-center text-[11px] leading-relaxed text-[var(--text-muted)]">
                    Admin credentials are fixed and can only be changed by the developer in server environment variables.
                  </p>
                ) : (
                  <div className="pt-1 text-center">
                    <button
                      type="button"
                      onClick={() => {
                        setShowResetForm(true);
                        setAuthError(null);
                      }}
                      className="text-xs font-medium tracking-[0.12em] text-[var(--text-secondary)] underline-offset-4 transition hover:text-[var(--text-primary)] hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                )}
              </form>
            ) : (
              <form onSubmit={handleResetSubmit} className="mt-6 space-y-5">
                <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                  Enter the recovery key you saved during setup (or your server <span className="font-mono text-xs">ADMIN_RESET_KEY</span>) and choose a new password.
                </p>

                <div>
                  <label
                    htmlFor="admin-reset-key"
                    className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase"
                  >
                    Recovery Key
                  </label>
                  <input
                    id="admin-reset-key"
                    name="recoveryKey"
                    type="text"
                    autoComplete="off"
                    required
                    value={resetRecoveryKey}
                    onChange={(e) => setResetRecoveryKey(e.target.value)}
                    placeholder="KTS-XXXX-XXXX-XXXX-XXXX"
                    className="mt-2 block w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 font-mono text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                  />
                </div>

                <div>
                  <label
                    htmlFor="admin-reset-password"
                    className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase"
                  >
                    New Password (min. 8 characters)
                  </label>
                  <div className="relative mt-2">
                    <input
                      id="admin-reset-password"
                      name="newPassword"
                      type={showResetPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      minLength={8}
                      maxLength={128}
                      value={resetNewPassword}
                      onChange={(e) => setResetNewPassword(e.target.value)}
                      placeholder="Choose a new password"
                      className="block w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] py-3 pr-12 pl-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPassword((prev) => !prev)}
                      aria-label={showResetPassword ? 'Hide password' : 'Show password'}
                      className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      {showResetPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                {authError ? (
                  <p
                    role="alert"
                    className="rounded-xl border border-red-400/35 bg-red-950/35 px-4 py-3 text-xs leading-relaxed text-red-200"
                  >
                    {authError}
                  </p>
                ) : null}

                <button
                  type="submit"
                  disabled={authBusy}
                  className="btn-water btn-water--solid inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-6 py-3 text-xs font-semibold tracking-[0.18em] uppercase backdrop-blur-xl backdrop-saturate-150 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span>{authBusy ? 'Resetting...' : 'Reset Password'}</span>
                </button>

                <p className="text-center text-[11px] leading-relaxed text-[var(--text-muted)]">
                  Lost your recovery key? Set <span className="font-mono">ADMIN_PASSWORD</span> in your hosting environment settings to regain access immediately.
                </p>

                <div className="pt-1 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setShowResetForm(false);
                      setAuthError(null);
                    }}
                    className="text-xs font-medium tracking-[0.12em] text-[var(--text-secondary)] underline-offset-4 transition hover:text-[var(--text-primary)] hover:underline"
                  >
                    Back to Sign In
                  </button>
                </div>
              </form>
            )}
          </div>
        ) : null}

        {authState === 'authenticated' && issuedRecoveryKey ? (
          <div className="surface-panel-matte mx-auto max-w-lg rounded-2xl p-8 md:p-10">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-emerald-400/35 bg-emerald-950/30 text-emerald-300">
                <KeyRound className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-xs font-medium tracking-[0.18em] text-emerald-300/90 uppercase">
                  Save This Key Once
                </p>
                <h2 className="font-[family-name:var(--font-display)] text-2xl font-semibold text-[var(--text-primary)] uppercase">
                  Your Recovery Key
                </h2>
              </div>
            </div>

            <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)]">
              Keep this recovery key somewhere safe. If you ever forget your admin password, use it on the Sign In screen to reset your password immediately. It is stored hashed and will not be shown again.
            </p>

            <div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3.5">
              <code className="font-mono text-sm tracking-wider text-[var(--text-primary)] select-all sm:text-base">
                {issuedRecoveryKey}
              </code>
              <button
                type="button"
                onClick={() => handleCopyKey(issuedRecoveryKey)}
                className="btn-water btn-water--glass inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-medium tracking-[0.12em] uppercase"
              >
                {copiedRecoveryKey ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIssuedRecoveryKey(null)}
              className="btn-water btn-water--solid mt-6 inline-flex min-h-[48px] w-full items-center justify-center rounded-xl px-6 py-3 text-xs font-semibold tracking-[0.18em] uppercase backdrop-blur-xl backdrop-saturate-150"
            >
              <span>I&apos;ve Saved It — Continue</span>
            </button>
          </div>
        ) : null}

        {authState === 'authenticated' && !issuedRecoveryKey ? (
          <div className="space-y-8">
            {showSecurityPanel ? (
              <div className="surface-panel-matte rounded-2xl p-6 sm:p-8">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--border-hairline)] pb-4">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-primary)]">
                      <KeyRound className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-xs font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                        Studio Security
                      </p>
                      <h2 className="font-[family-name:var(--font-display)] text-xl font-semibold text-[var(--text-primary)] uppercase">
                        Change Password &amp; Recovery Key
                      </h2>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowSecurityPanel(false);
                      setPanelRecoveryKey(null);
                      setSecurityError(null);
                      setSecuritySuccess(null);
                    }}
                    aria-label="Close password settings"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                {credentialMode === 'env' ? (
                  <p className="mt-5 rounded-xl border border-amber-400/30 bg-amber-950/25 px-4 py-3 text-sm leading-relaxed text-amber-100">
                    Your password is managed by the server <span className="font-mono text-xs">ADMIN_PASSWORD</span> environment variable. To change it, update <span className="font-mono text-xs">ADMIN_PASSWORD</span> in your hosting settings (e.g., Vercel Environment Variables).
                  </p>
                ) : (
                  <form onSubmit={handleChangePasswordSubmit} className="mt-5 space-y-4">
                    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                      <div>
                        <label
                          htmlFor="admin-current-password"
                          className="block text-xs font-medium tracking-[0.14em] text-[var(--text-secondary)] uppercase"
                        >
                          Current Password
                        </label>
                        <div className="relative mt-2">
                          <input
                            id="admin-current-password"
                            type={showChangePasswords ? 'text' : 'password'}
                            autoComplete="current-password"
                            required
                            value={currentPassword}
                            onChange={(e) => setCurrentPassword(e.target.value)}
                            placeholder="Enter current password"
                            className="block w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] py-2.5 pr-11 pl-4 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => setShowChangePasswords((prev) => !prev)}
                            aria-label={showChangePasswords ? 'Hide passwords' : 'Show passwords'}
                            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          >
                            {showChangePasswords ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </div>
                      <div>
                        <label
                          htmlFor="admin-new-password"
                          className="block text-xs font-medium tracking-[0.14em] text-[var(--text-secondary)] uppercase"
                        >
                          New Password (min. 8 characters)
                        </label>
                        <input
                          id="admin-new-password"
                          type={showChangePasswords ? 'text' : 'password'}
                          autoComplete="new-password"
                          required
                          minLength={8}
                          maxLength={128}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Choose a new password"
                          className="mt-2 block w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                        />
                      </div>
                    </div>

                    {panelRecoveryKey ? (
                      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-400/35 bg-emerald-950/25 px-4 py-3">
                        <div>
                          <p className="text-[11px] font-medium tracking-[0.14em] text-emerald-300 uppercase">
                            New Recovery Key (save now)
                          </p>
                          <code className="mt-0.5 block font-mono text-sm tracking-wider text-[var(--text-primary)] select-all">
                            {panelRecoveryKey}
                          </code>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyKey(panelRecoveryKey)}
                          className="btn-water btn-water--glass inline-flex min-h-[36px] items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-medium tracking-[0.12em] uppercase"
                        >
                          {copiedRecoveryKey ? (
                            <>
                              <Check className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" />
                              <span>Copied</span>
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Copy</span>
                            </>
                          )}
                        </button>
                      </div>
                    ) : null}

                    {securityError ? (
                      <p
                        role="alert"
                        className="rounded-xl border border-red-400/35 bg-red-950/35 px-4 py-2.5 text-xs text-red-200"
                      >
                        {securityError}
                      </p>
                    ) : null}
                    {securitySuccess ? (
                      <p
                        role="status"
                        className="rounded-xl border border-emerald-400/35 bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-200"
                      >
                        {securitySuccess}
                      </p>
                    ) : null}

                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      <button
                        type="submit"
                        disabled={securityBusy}
                        className="btn-water btn-water--solid inline-flex min-h-[42px] items-center justify-center rounded-xl px-5 py-2 text-xs font-semibold tracking-[0.14em] uppercase disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <span>{securityBusy ? 'Updating...' : 'Update Password'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={securityBusy}
                        onClick={handleRotateRecoveryKey}
                        className="btn-water btn-water--glass inline-flex min-h-[42px] items-center justify-center rounded-xl px-5 py-2 text-xs font-medium tracking-[0.12em] uppercase disabled:cursor-not-allowed disabled:opacity-60"
                      >
                        <span>{hasRecoveryKey ? 'Generate New Recovery Key' : 'Create Recovery Key'}</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : null}
            {/* Studio Destination Switcher: Shoot Videos vs Photography */}
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div
                role="tablist"
                aria-label="Studio upload sections"
                className="filter-dock inline-flex max-w-full flex-wrap items-center gap-1.5 rounded-2xl p-1.5 backdrop-blur-xl backdrop-saturate-150"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={studioTab === 'shoot'}
                  onClick={() => setStudioTab('shoot')}
                  className={`btn-water filter-tab inline-flex min-h-[42px] shrink-0 cursor-pointer items-center gap-2 rounded-xl px-5 py-2 text-xs font-medium tracking-[0.12em] whitespace-nowrap uppercase ${
                    studioTab === 'shoot' ? 'filter-tab--active' : 'filter-tab--idle'
                  }`}
                >
                  <Film className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Shoot Videos</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-70">
                    {String(shoots.length).padStart(2, '0')}
                  </span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={studioTab === 'photography'}
                  onClick={() => setStudioTab('photography')}
                  className={`btn-water filter-tab inline-flex min-h-[42px] shrink-0 cursor-pointer items-center gap-2 rounded-xl px-5 py-2 text-xs font-medium tracking-[0.12em] whitespace-nowrap uppercase ${
                    studioTab === 'photography' ? 'filter-tab--active' : 'filter-tab--idle'
                  }`}
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Photography</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-70">
                    {String(photos.length).padStart(2, '0')}
                  </span>
                </button>
              </div>
            </div>

            {studioTab === 'photography' && authToken ? (
              <AdminPhotographyPanel
                authToken={authToken}
                storageMode={storageMode}
                photos={photos}
                loading={photosLoading}
                onUnauthorized={() => {
                  setAuthToken(null);
                  setAuthState('unauthenticated');
                }}
                onReloadPhotos={() => loadPhotographyInventory(authToken)}
              />
            ) : (
          <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
            {/* Left Column: Chunked Unlimited-Size Video Uploader */}
            <div className="lg:col-span-6">
              <div className="surface-panel-matte p-6 sm:p-8">
                <div className="border-b border-[var(--border-hairline)] pb-5">
                  <p className="text-xs font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                    01. Upload Video
                  </p>
                  <h2 className="mt-2 font-[family-name:var(--font-display)] text-2xl font-semibold text-[var(--text-primary)] uppercase">
                    Publish to Shoot Page
                  </h2>
                  <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    Large files are streamed automatically in 2 MB chunks—any video size (MB or multi-GB) uploads smoothly without browser timeouts.
                  </p>
                </div>

                <form onSubmit={handleVideoUploadSubmit} className="mt-6 space-y-6">
                  {/* Target Type */}
                  <div>
                    <span className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase">
                      Upload Destination
                    </span>
                    <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <button
                        type="button"
                        onClick={() => setTargetType('shoot')}
                        className={`min-h-[44px] border px-4 py-2.5 text-left text-xs font-semibold tracking-[0.12em] uppercase transition-colors ${
                          targetType === 'shoot'
                            ? 'border-[var(--ui-solid-bg)] bg-[var(--ui-solid-bg)] text-[var(--ui-solid-ink)]'
                            : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        Shoot Project Video
                      </button>
                      <button
                        type="button"
                        onClick={() => setTargetType('showreel')}
                        className={`min-h-[44px] border px-4 py-2.5 text-left text-xs font-semibold tracking-[0.12em] uppercase transition-colors ${
                          targetType === 'showreel'
                            ? 'border-[var(--ui-solid-bg)] bg-[var(--ui-solid-bg)] text-[var(--ui-solid-ink)]'
                            : 'border-[var(--border-strong)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                        }`}
                      >
                        Main Showreel Video
                      </button>
                    </div>
                  </div>

                  {/* Shoot Project Selector / Details */}
                  {targetType === 'shoot' ? (
                    <div className="space-y-5 border-t border-[var(--border-hairline)] pt-5">
                      {shoots.length > 0 ? (
                        <div className="flex flex-wrap gap-3">
                          <button
                            type="button"
                            onClick={() => setShootMode('create')}
                            className={`inline-flex min-h-[40px] items-center gap-2 border px-3.5 py-2 text-xs font-medium tracking-[0.12em] uppercase ${
                              shootMode === 'create'
                                ? 'border-[var(--text-primary)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                                : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <Plus className="h-3.5 w-3.5" />
                            <span>New Shoot Project</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setShootMode('append')}
                            className={`inline-flex min-h-[40px] items-center gap-2 border px-3.5 py-2 text-xs font-medium tracking-[0.12em] uppercase ${
                              shootMode === 'append'
                                ? 'border-[var(--text-primary)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                                : 'border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                            }`}
                          >
                            <Film className="h-3.5 w-3.5" />
                            <span>Add to Existing Shoot</span>
                          </button>
                        </div>
                      ) : null}

                      {shootMode === 'append' && shoots.length > 0 ? (
                        <div>
                          <label
                            htmlFor="existing-shoot-select"
                            className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase"
                          >
                            Select Existing Shoot
                          </label>
                          <select
                            id="existing-shoot-select"
                            value={selectedExistingSlug}
                            onChange={(e) => setSelectedExistingSlug(e.target.value)}
                            className="mt-2 block w-full border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-sm text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
                          >
                            {shoots.map((s) => (
                              <option key={s.slug} value={s.slug}>
                                {s.title} ({s.videos.length}{' '}
                                {s.videos.length === 1 ? 'video' : 'videos'})
                              </option>
                            ))}
                          </select>
                        </div>
                      ) : (
                        <div className="space-y-4">
                          <div>
                            <label
                              htmlFor="shoot-title"
                              className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase"
                            >
                              Shoot Title *
                            </label>
                            <input
                              id="shoot-title"
                              type="text"
                              required
                              maxLength={140}
                              value={projectTitle}
                              onChange={(e) => setProjectTitle(e.target.value)}
                              placeholder="e.g. Midnight Rain — Dhaka Commercial"
                              className="mt-2 block w-full border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                            />
                          </div>

                          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                            <div>
                              <label
                                htmlFor="shoot-category"
                                className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase"
                              >
                                Category
                              </label>
                              <input
                                id="shoot-category"
                                type="text"
                                maxLength={80}
                                value={projectCategory}
                                onChange={(e) => setProjectCategory(e.target.value)}
                                placeholder="Narrative / Commercial"
                                className="mt-2 block w-full border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-sm text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
                              />
                            </div>
                            <div>
                              <label
                                htmlFor="shoot-year"
                                className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase"
                              >
                                Year
                              </label>
                              <input
                                id="shoot-year"
                                type="text"
                                maxLength={16}
                                value={projectYear}
                                onChange={(e) => setProjectYear(e.target.value)}
                                placeholder="2026"
                                className="mt-2 block w-full border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-sm text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
                              />
                            </div>
                          </div>

                          <div>
                            <label
                              htmlFor="shoot-role"
                              className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase"
                            >
                              Credit / Role
                            </label>
                            <input
                              id="shoot-role"
                              type="text"
                              maxLength={120}
                              value={projectRole}
                              onChange={(e) => setProjectRole(e.target.value)}
                              placeholder="Director of Photography & Editor"
                              className="mt-2 block w-full border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-sm text-[var(--text-primary)] focus:border-[var(--text-primary)] focus:outline-none"
                            />
                          </div>

                          <div>
                            <label
                              htmlFor="shoot-description"
                              className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase"
                            >
                              Description (Optional)
                            </label>
                            <textarea
                              id="shoot-description"
                              rows={3}
                              maxLength={2500}
                              value={projectDescription}
                              onChange={(e) => setProjectDescription(e.target.value)}
                              placeholder="Brief camera, lens, or production notes..."
                              className="mt-2 block w-full border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  ) : null}

                  {/* Primary Video File Picker & Caption */}
                  <div className="space-y-4 border-t border-[var(--border-hairline)] pt-5">
                    <div>
                      <label
                        htmlFor="shoot-video-file"
                        className="block text-xs font-medium tracking-[0.16em] text-[var(--text-primary)] uppercase"
                      >
                        Video File * (.mp4, .mp5, .mov, .webm, .mkv, .avi, &amp; other video formats)
                      </label>
                      <input
                        ref={videoInputRef}
                        id="shoot-video-file"
                        type="file"
                        required
                        accept={VIDEO_ACCEPT_ATTR}
                        onChange={(e) => {
                          setUploadError(null);
                          setSelectedVideoFile(e.target.files?.[0] ?? null);
                        }}
                        className="mt-2 block w-full cursor-pointer rounded-xl border border-dashed border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-4 text-xs text-[var(--text-secondary)] file:mr-4 file:rounded-lg file:border-0 file:bg-[var(--ui-solid-bg)] file:px-4 file:py-2 file:text-xs file:font-semibold file:text-[var(--ui-solid-ink)]"
                      />
                      <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-muted)]">
                        Supports .mp4, .mp5, .m4v, .mov, .webm, .mkv, .avi, .wmv, .flv, .mpeg, .mpg, .3gp, .ts, .mts, .m2ts, .ogv, .vob, .mxf — any file size.
                      </p>
                      {selectedVideoFile ? (
                        <p className="mt-2 font-mono text-xs text-[var(--text-primary)]">
                          Selected: {selectedVideoFile.name} ·{' '}
                          <span className="text-[var(--text-secondary)]">
                            {formatByteSize(selectedVideoFile.size)}
                          </span>
                        </p>
                      ) : null}
                    </div>

                    <div>
                      <label
                        htmlFor="video-caption"
                        className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase"
                      >
                        Video Caption (Optional)
                      </label>
                      <input
                        id="video-caption"
                        type="text"
                        maxLength={400}
                        value={videoCaption}
                        onChange={(e) => setVideoCaption(e.target.value)}
                        placeholder={
                          targetType === 'showreel'
                            ? 'e.g. 2026 Cinematography & Color Reel'
                            : "e.g. Director's Cut — 4K Master"
                        }
                        className="mt-2 block w-full rounded-xl border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                      />
                    </div>

                    {targetType === 'shoot' && (shootMode === 'create' || shoots.length === 0) ? (
                      <div className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 p-4">
                        <label
                          htmlFor="shoot-cover-file"
                          className="block text-xs font-medium tracking-[0.16em] text-[var(--text-secondary)] uppercase"
                        >
                          Optional Cover / Thumbnail Image (.jpg, .png, .webp, .avif)
                        </label>
                        <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                          Image thumbnail only — leave blank if you just want to upload the video.
                        </p>
                        <input
                          ref={coverInputRef}
                          id="shoot-cover-file"
                          type="file"
                          accept=".jpg,.jpeg,.png,.webp,.avif,image/*"
                          onChange={(e) => setSelectedCoverFile(e.target.files?.[0] ?? null)}
                          className="mt-2.5 block w-full cursor-pointer rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3 py-2.5 text-xs text-[var(--text-secondary)] file:mr-4 file:rounded-md file:border-0 file:bg-[var(--bg-elevated)] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-[var(--text-primary)]"
                        />
                        {selectedCoverFile ? (
                          <p className="mt-2 font-mono text-[11px] text-[var(--text-secondary)]">
                            Thumbnail selected: {selectedCoverFile.name}
                          </p>
                        ) : null}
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
                                    ? 'Finalizing Video'
                                    : uploadProgress.phase === 'cover'
                                      ? 'Uploading Thumbnail'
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
                        aria-label="Video upload progress"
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
                        href={
                          uploadSuccess.slug
                            ? `/shoot?project=${encodeURIComponent(uploadSuccess.slug)}`
                            : '/shoot'
                        }
                        className="inline-flex items-center gap-1.5 font-semibold tracking-[0.12em] text-emerald-200 uppercase underline underline-offset-4"
                      >
                        <span>Open Shoot Page</span>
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
                      {uploadProgress ? 'Uploading Video...' : 'Upload & Publish Video'}
                    </span>
                  </button>
                </form>
              </div>
            </div>

            {/* Right Column: Live Showreel & Shoot Projects Library */}
            <div className="space-y-8 lg:col-span-6">
              <div className="surface-panel-matte p-6 sm:p-8">
                <div className="flex items-baseline justify-between border-b border-[var(--border-hairline)] pb-5">
                  <div>
                    <p className="text-xs font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase">
                      02. Live Catalog
                    </p>
                    <h2 className="mt-2 font-[family-name:var(--font-display)] text-2xl font-semibold text-[var(--text-primary)] uppercase">
                      Shoot Page Videos
                    </h2>
                  </div>
                  <span className="font-mono text-xs text-[var(--text-secondary)] tabular-nums">
                    {shoots.length} {shoots.length === 1 ? 'shoot' : 'shoots'}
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

                {actionSuccess ? (
                  <p
                    role="status"
                    className="mt-4 flex items-center justify-between gap-3 rounded-xl border border-emerald-400/35 bg-emerald-950/35 px-4 py-3 text-xs text-emerald-200"
                  >
                    <span>{actionSuccess}</span>
                    <button
                      type="button"
                      onClick={() => setActionSuccess(null)}
                      aria-label="Dismiss saved notice"
                      className="text-emerald-200/80 hover:text-emerald-100"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </p>
                ) : null}

                {/* Main Showreel Card */}
                <div className="mt-6 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-medium tracking-[0.16em] text-[var(--text-muted)] uppercase">
                        01. Main Showreel
                      </p>
                      <h3 className="mt-1 text-base font-semibold text-[var(--text-primary)]">
                        {showreel ? showreel.filename : 'No Showreel Video Published'}
                      </h3>
                      {showreel ? (
                        <p className="mt-1 font-mono text-xs text-[var(--text-secondary)]">
                          {formatByteSize(showreel.sizeBytes)}
                          {showreel.caption ? ` · ${showreel.caption}` : ''}
                        </p>
                      ) : null}
                    </div>

                    {showreel ? (
                      <div className="flex items-center gap-2">
                        {confirmDeleteKey === 'del:showreel' ? (
                          <>
                            <button
                              type="button"
                              disabled={actionBusyKey === 'del:showreel'}
                              onClick={handleDeleteShowreel}
                              className="min-h-[36px] border border-red-400/60 bg-red-950/60 px-3 py-1.5 text-xs font-semibold text-red-100 hover:bg-red-900/70"
                            >
                              {actionBusyKey === 'del:showreel' ? 'Removing...' : 'Confirm Remove'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteKey(null)}
                              className="min-h-[36px] border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)]"
                            >
                              Cancel
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteKey('del:showreel')}
                            aria-label="Remove Showreel Video"
                            className="inline-flex min-h-[36px] items-center gap-1.5 border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:border-red-400/50 hover:text-red-200"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>Remove</span>
                          </button>
                        )}
                      </div>
                    ) : null}
                  </div>

                  {showreel ? (
                    <video
                      src={toStreamableMediaSrc(showreel.publicPath)}
                      controls
                      preload="metadata"
                      playsInline
                      className="mt-4 block max-h-56 w-full bg-black"
                    />
                  ) : null}
                </div>

                {/* Shoot Projects List */}
                <div className="mt-6 space-y-4">
                  {inventoryLoading && shoots.length === 0 ? (
                    <p className="text-sm text-[var(--text-secondary)]">
                      Loading shoot projects...
                    </p>
                  ) : shoots.length === 0 ? (
                    <p className="border border-dashed border-[var(--border-hairline)] p-6 text-center text-sm text-[var(--text-secondary)]">
                      No shoot projects uploaded yet. Use the form on the left to publish your first video to the Shoot page.
                    </p>
                  ) : (
                    shoots.map((shoot) => {
                      const delShootKey = `del:${shoot.slug}`;
                      const editShootKey = `edit:${shoot.slug}`;
                      const isEditing = editingShootSlug === shoot.slug;
                      return (
                        <article
                          key={shoot.slug}
                          className="rounded-xl border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-5"
                        >
                          {isEditing ? (
                            <div className="space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono text-[11px] tracking-wider text-[var(--text-muted)] uppercase">
                                  Editing /{shoot.slug}
                                </span>
                                <span
                                  className={`px-2 py-0.5 font-mono text-[10px] tracking-wider uppercase ${
                                    shoot.published
                                      ? 'border border-emerald-400/40 bg-emerald-950/40 text-emerald-200'
                                      : 'border border-amber-400/40 bg-amber-950/40 text-amber-200'
                                  }`}
                                >
                                  {shoot.published ? 'Published' : 'Draft'}
                                </span>
                              </div>

                              <div>
                                <label
                                  htmlFor={`edit-shoot-title-${shoot.slug}`}
                                  className="mb-1 block text-[10px] font-medium tracking-[0.14em] text-[var(--text-muted)] uppercase"
                                >
                                  Title *
                                </label>
                                <input
                                  id={`edit-shoot-title-${shoot.slug}`}
                                  type="text"
                                  maxLength={140}
                                  value={editTitle}
                                  onChange={(e) => setEditTitle(e.target.value)}
                                  placeholder="Shoot title"
                                  className="block w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                                />
                              </div>

                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                                <div>
                                  <label
                                    htmlFor={`edit-shoot-category-${shoot.slug}`}
                                    className="mb-1 block text-[10px] font-medium tracking-[0.14em] text-[var(--text-muted)] uppercase"
                                  >
                                    Category
                                  </label>
                                  <input
                                    id={`edit-shoot-category-${shoot.slug}`}
                                    type="text"
                                    maxLength={80}
                                    value={editCategory}
                                    onChange={(e) => setEditCategory(e.target.value)}
                                    placeholder="e.g. Cinematography"
                                    className="block w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                                  />
                                </div>
                                <div>
                                  <label
                                    htmlFor={`edit-shoot-year-${shoot.slug}`}
                                    className="mb-1 block text-[10px] font-medium tracking-[0.14em] text-[var(--text-muted)] uppercase"
                                  >
                                    Year
                                  </label>
                                  <input
                                    id={`edit-shoot-year-${shoot.slug}`}
                                    type="text"
                                    maxLength={16}
                                    value={editYear}
                                    onChange={(e) => setEditYear(e.target.value)}
                                    placeholder="e.g. 2026"
                                    className="block w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                                  />
                                </div>
                              </div>

                              <div>
                                <label
                                  htmlFor={`edit-shoot-role-${shoot.slug}`}
                                  className="mb-1 block text-[10px] font-medium tracking-[0.14em] text-[var(--text-muted)] uppercase"
                                >
                                  Credit / Role
                                </label>
                                <input
                                  id={`edit-shoot-role-${shoot.slug}`}
                                  type="text"
                                  maxLength={140}
                                  value={editRole}
                                  onChange={(e) => setEditRole(e.target.value)}
                                  placeholder="e.g. Cinematographer & Editor"
                                  className="block w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                                />
                              </div>

                              <div>
                                <label
                                  htmlFor={`edit-shoot-desc-${shoot.slug}`}
                                  className="mb-1 block text-[10px] font-medium tracking-[0.14em] text-[var(--text-muted)] uppercase"
                                >
                                  Description (Optional)
                                </label>
                                <textarea
                                  id={`edit-shoot-desc-${shoot.slug}`}
                                  rows={3}
                                  maxLength={1200}
                                  value={editDescription}
                                  onChange={(e) => setEditDescription(e.target.value)}
                                  placeholder="Camera, lens, or production notes..."
                                  className="block w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
                                />
                              </div>

                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <button
                                  type="button"
                                  disabled={actionBusyKey === editShootKey}
                                  onClick={() => handleSaveShootEdit(shoot.slug)}
                                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-emerald-400/50 bg-emerald-950/50 px-3.5 py-1.5 text-xs font-semibold text-emerald-100 hover:bg-emerald-900/60"
                                >
                                  <Check className="h-3.5 w-3.5" />
                                  <span>
                                    {actionBusyKey === editShootKey ? 'Saving...' : 'Save Changes'}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={cancelEditShoot}
                                  className="min-h-[36px] rounded-lg border border-[var(--border-hairline)] px-3.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div>
                              <div className="min-w-0">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span
                                    className={`px-2 py-0.5 font-mono text-[10px] tracking-wider uppercase ${
                                      shoot.published
                                        ? 'border border-emerald-400/40 bg-emerald-950/40 text-emerald-200'
                                        : 'border border-amber-400/40 bg-amber-950/40 text-amber-200'
                                    }`}
                                  >
                                    {shoot.published ? 'Published' : 'Draft'}
                                  </span>
                                  <span className="font-mono text-xs text-[var(--text-muted)]">
                                    /{shoot.slug}
                                  </span>
                                </div>
                                <h3 className="mt-2 font-[family-name:var(--font-display)] text-xl font-semibold text-[var(--text-primary)] uppercase">
                                  {shoot.title}
                                </h3>
                                <p className="mt-1 text-xs text-[var(--text-secondary)]">
                                  {[shoot.role, shoot.category, shoot.year]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                                {shoot.description ? (
                                  <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-[var(--text-muted)]">
                                    {shoot.description}
                                  </p>
                                ) : null}
                              </div>

                              <div className="mt-3.5 flex flex-wrap items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => startEditShoot(shoot)}
                                  aria-label={`Edit shoot ${shoot.title}`}
                                  className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  <span>Edit</span>
                                </button>

                                <button
                                  type="button"
                                  disabled={actionBusyKey === `pub:${shoot.slug}`}
                                  onClick={() => handleTogglePublish(shoot)}
                                  className="min-h-[34px] rounded-lg border border-[var(--border-strong)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
                                >
                                  {shoot.published ? 'Unpublish' : 'Publish'}
                                </button>

                                {confirmDeleteKey === delShootKey ? (
                                  <>
                                    <button
                                      type="button"
                                      disabled={actionBusyKey === delShootKey}
                                      onClick={() => handleDeleteShootOrVideo(shoot.slug)}
                                      className="min-h-[34px] rounded-lg border border-red-400/60 bg-red-950/60 px-3 py-1.5 text-xs font-semibold text-red-100"
                                    >
                                      {actionBusyKey === delShootKey ? 'Deleting...' : 'Confirm Delete'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteKey(null)}
                                      className="min-h-[34px] rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)]"
                                    >
                                      Cancel
                                    </button>
                                  </>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteKey(delShootKey)}
                                    aria-label={`Delete shoot ${shoot.title}`}
                                    className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--border-hairline)] px-3 py-1.5 text-xs text-[var(--text-secondary)] hover:border-red-400/50 hover:text-red-200"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                    <span>Delete Shoot</span>
                                  </button>
                                )}
                              </div>
                            </div>
                          )}

                          {shoot.videos.length > 0 ? (
                            <ul className="mt-4 divide-y divide-[var(--border-hairline)] border-t border-[var(--border-hairline)]">
                              {shoot.videos.map((vid) => {
                                const delVidKey = `del:${shoot.slug}:${vid.filename}`;
                                return (
                                  <li
                                    key={vid.filename}
                                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                                  >
                                    <div className="min-w-0">
                                      <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                                        {vid.filename}
                                      </p>
                                      <p className="font-mono text-[11px] text-[var(--text-muted)]">
                                        {formatByteSize(vid.sizeBytes)}
                                        {vid.caption ? ` · ${vid.caption}` : ''}
                                      </p>
                                    </div>

                                    {confirmDeleteKey === delVidKey ? (
                                      <div className="flex items-center gap-2">
                                        <button
                                          type="button"
                                          disabled={actionBusyKey === delVidKey}
                                          onClick={() =>
                                            handleDeleteShootOrVideo(shoot.slug, vid.filename)
                                          }
                                          className="min-h-[32px] border border-red-400/60 bg-red-950/60 px-2.5 py-1 text-xs font-semibold text-red-100"
                                        >
                                          Confirm
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setConfirmDeleteKey(null)}
                                          className="min-h-[32px] border border-[var(--border-hairline)] px-2.5 py-1 text-xs text-[var(--text-secondary)]"
                                        >
                                          Cancel
                                        </button>
                                      </div>
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteKey(delVidKey)}
                                        aria-label={`Remove video ${vid.filename}`}
                                        className="inline-flex min-h-[32px] items-center gap-1 border border-[var(--border-hairline)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:border-red-400/50 hover:text-red-200"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                        <span>Remove Video</span>
                                      </button>
                                    )}
                                  </li>
                                );
                              })}
                            </ul>
                          ) : (
                            <p className="mt-3 text-xs text-[var(--text-muted)]">
                              No videos in this shoot yet.
                            </p>
                          )}
                        </article>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </div>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
