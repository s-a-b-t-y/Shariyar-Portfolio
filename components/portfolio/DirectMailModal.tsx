'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { CheckCircle2, ExternalLink, Mail, Send, X } from 'lucide-react';
import {
  buildGmailComposeUrl,
  buildMailtoHref,
  validateContactFormPayload,
  type ContactFormDraft,
} from '@/lib/contact-channels';
import { submitVisitorInquiryToFirestore } from '@/lib/firebase/inquiries';

interface DirectMailModalProps {
  open: boolean;
  recipientEmail: string;
  recipientName: string;
  onClose: () => void;
}

type FieldErrors = Partial<Record<keyof ContactFormDraft, string>>;

const EMPTY_DRAFT: ContactFormDraft = {
  email: '',
  subject: '',
  message: '',
};

export function DirectMailModal({
  open,
  recipientEmail,
  recipientName,
  onClose,
}: DirectMailModalProps) {
  const [draft, setDraft] = useState<ContactFormDraft>(EMPTY_DRAFT);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [sentConfirmation, setSentConfirmation] = useState(false);

  const emailInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;

    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const focusTimer = window.setTimeout(() => {
      emailInputRef.current?.focus();
    }, 30);

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const formattedBody = [
    draft.message.trim(),
    draft.email.trim() ? `\n\n—\n${draft.email.trim()}` : '',
  ]
    .join('')
    .trim();

  const gmailUrl = buildGmailComposeUrl({
    to: recipientEmail,
    subject: draft.subject,
    body: formattedBody,
  });
  const mailtoHref = buildMailtoHref(recipientEmail, {
    subject: draft.subject,
    body: formattedBody,
  });

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (submitting) return;

    setFieldErrors({});
    setFormError(null);
    setSentConfirmation(false);

    const validation = validateContactFormPayload(draft);
    if (!validation.ok) {
      setFieldErrors(validation.fieldErrors);
      setFormError(validation.error);
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(validation.data),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        fieldErrors?: FieldErrors;
      };

      if (!response.ok || !payload.ok) {
        setFieldErrors(payload.fieldErrors ?? {});
        setFormError(payload.error || 'Could not send message. Please check your details.');
        return;
      }

      setSentConfirmation(true);
      setDraft(EMPTY_DRAFT);

      if (recipientEmail) {
        const localPart = (validation.data.email.split('@')[0] || 'Visitor').slice(0, 100);
        const senderName = localPart.length >= 2 ? localPart : `${localPart}_visitor`;
        void submitVisitorInquiryToFirestore(
          {
            senderName,
            senderEmail: validation.data.email,
            subject: validation.data.subject,
            message: validation.data.message,
          },
          recipientEmail,
        ).catch(() => {
          // Best-effort secondary Firestore log.
        });
      }
    } catch {
      setFormError('Network error while sending. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setSentConfirmation(false);
    setFieldErrors({});
    setFormError(null);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="direct-mail-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#16171A]/85 p-4 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="surface-panel-matte max-h-[92vh] w-full max-w-2xl overflow-y-auto"
        onClick={(event) => event.stopPropagation()}
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border-hairline)] px-6 py-5 sm:px-8">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-[11px] font-medium tracking-[0.2em] text-[var(--text-muted)] uppercase">
              <Mail className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Direct Mail</span>
            </p>
            <h2
              id="direct-mail-modal-title"
              className="mt-2 font-[family-name:var(--font-display)] text-xl font-semibold tracking-tight text-[var(--text-primary)] uppercase sm:text-2xl"
            >
              Message {recipientName}
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close direct mail composer"
            className="btn-water btn-water--surface inline-flex min-h-[40px] shrink-0 items-center gap-1.5 border border-[var(--border-hairline)] px-3.5 py-2 text-xs tracking-[0.14em] uppercase"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            <span>Close</span>
          </button>
        </div>

        {/* Body */}
        {sentConfirmation ? (
          <div role="status" className="px-6 py-8 sm:px-8 sm:py-10">
            <div className="flex items-start gap-4">
              <span
                aria-hidden="true"
                className="inline-flex h-11 w-11 shrink-0 items-center justify-center border border-[var(--border-strong)] bg-[var(--ui-solid-bg)] text-[var(--ui-solid-ink)]"
              >
                <CheckCircle2 className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <h3 className="font-[family-name:var(--font-display)] text-xl font-semibold tracking-tight text-[var(--text-primary)] uppercase">
                  Message sent
                </h3>
                <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                  Your message has been delivered.
                </p>
              </div>
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-3 border-t border-[var(--border-hairline)] pt-6">
              <button
                type="button"
                onClick={handleReset}
                className="btn-water btn-water--muted inline-flex min-h-[44px] items-center gap-2 border px-5 py-2.5 text-xs font-medium tracking-[0.14em] uppercase whitespace-nowrap"
              >
                <span>Write Another</span>
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-5 px-6 py-6 sm:px-8 sm:py-7">
            {formError ? (
              <div
                role="alert"
                className="border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-4 py-3 text-xs leading-relaxed text-[var(--text-primary)]"
              >
                {formError}
              </div>
            ) : null}

            <div>
              <label
                htmlFor="mail-sender-email"
                className="block text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase"
              >
                Your Email
              </label>
              <input
                ref={emailInputRef}
                id="mail-sender-email"
                name="email"
                type="email"
                required
                maxLength={200}
                value={draft.email}
                onChange={(e) => setDraft((prev) => ({ ...prev, email: e.target.value }))}
                placeholder="you@domain.com"
                aria-invalid={Boolean(fieldErrors.email)}
                className="mt-2 block w-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
              />
              {fieldErrors.email ? (
                <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                  {fieldErrors.email}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="mail-subject"
                className="block text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase"
              >
                Subject
              </label>
              <input
                id="mail-subject"
                name="subject"
                type="text"
                required
                maxLength={140}
                value={draft.subject}
                onChange={(e) => setDraft((prev) => ({ ...prev, subject: e.target.value }))}
                placeholder="Project inquiry, shoot dates, or editorial collaboration"
                aria-invalid={Boolean(fieldErrors.subject)}
                className="mt-2 block w-full border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
              />
              {fieldErrors.subject ? (
                <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                  {fieldErrors.subject}
                </p>
              ) : null}
            </div>

            <div>
              <label
                htmlFor="mail-message"
                className="block text-[11px] font-medium tracking-[0.18em] text-[var(--text-muted)] uppercase"
              >
                Message
              </label>
              <textarea
                id="mail-message"
                name="message"
                rows={5}
                required
                maxLength={3000}
                value={draft.message}
                onChange={(e) => setDraft((prev) => ({ ...prev, message: e.target.value }))}
                placeholder="Write your message, shoot timeline, or production notes..."
                aria-invalid={Boolean(fieldErrors.message)}
                className="mt-2 block w-full resize-y border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-sm leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--text-primary)] focus:outline-none"
              />
              {fieldErrors.message ? (
                <p className="mt-1.5 text-xs text-[var(--text-secondary)]">
                  {fieldErrors.message}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-3 border-t border-[var(--border-hairline)] pt-5 sm:flex-row sm:items-center sm:justify-between">
              <button
                type="submit"
                disabled={submitting}
                className="btn-water btn-water--solid inline-flex min-h-[44px] items-center justify-center gap-2.5 px-6 py-2.5 text-xs font-semibold tracking-[0.16em] uppercase disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{submitting ? 'Sending...' : 'Send Message'}</span>
              </button>

              <div className="flex flex-wrap items-center gap-2.5">
                {gmailUrl ? (
                  <a
                    href={gmailUrl}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="btn-water btn-water--muted inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 border px-4 py-2.5 text-xs font-medium tracking-[0.14em] uppercase whitespace-nowrap sm:flex-none"
                  >
                    <span>Open in Gmail</span>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                ) : null}

                {mailtoHref ? (
                  <a
                    href={mailtoHref}
                    className="btn-water btn-water--muted inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 border px-4 py-2.5 text-xs font-medium tracking-[0.14em] uppercase whitespace-nowrap sm:flex-none"
                  >
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Mail App</span>
                  </a>
                ) : null}
              </div>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
