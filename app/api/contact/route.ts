import { NextResponse } from 'next/server';
import {
  escapeHtmlText,
  isValidEmailAddress,
  isValidSenderAddress,
  validateContactFormPayload,
} from '@/lib/contact-channels';

const MAX_BODY_BYTES = 32_768;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX = 8;

const ipSubmissionTimestamps = new Map<string, number[]>();

function getClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  return realIp || 'unknown';
}

function isRateLimited(ip: string, now: number): boolean {
  const cutoff = now - RATE_WINDOW_MS;
  const recent = (ipSubmissionTimestamps.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (recent.length >= RATE_LIMIT_MAX) {
    ipSubmissionTimestamps.set(ip, recent);
    return true;
  }
  recent.push(now);
  ipSubmissionTimestamps.set(ip, recent);
  return false;
}

function readServerResendConfig():
  | {
      ok: true;
      apiKey: string;
      fromAddress: string;
      toAddress: string;
    }
  | {
      ok: false;
      error: string;
      missingSecrets: string[];
    } {
  const apiKey = process.env.RESEND_API_KEY?.trim() ?? '';
  const fromAddress = (process.env.RESEND_FROM_EMAIL ?? '').replace(/[\r\n\0]+/g, ' ').trim();
  const toAddress = (process.env.CONTACT_TO_EMAIL ?? '').replace(/[\r\n\0]+/g, ' ').trim();

  const missingSecrets: string[] = [];
  if (!apiKey) missingSecrets.push('RESEND_API_KEY');
  if (!fromAddress) missingSecrets.push('RESEND_FROM_EMAIL');
  if (!toAddress) missingSecrets.push('CONTACT_TO_EMAIL');

  if (missingSecrets.length > 0) {
    return {
      ok: false,
      missingSecrets,
      error: `Email delivery is not configured yet. Missing server secret(s): ${missingSecrets.join(', ')}.`,
    };
  }

  if (!isValidSenderAddress(fromAddress)) {
    return {
      ok: false,
      missingSecrets: [],
      error: 'Configured RESEND_FROM_EMAIL format is invalid.',
    };
  }

  if (!isValidEmailAddress(toAddress)) {
    return {
      ok: false,
      missingSecrets: [],
      error: 'Configured CONTACT_TO_EMAIL address is invalid.',
    };
  }

  return {
    ok: true,
    apiKey,
    fromAddress,
    toAddress,
  };
}

export async function POST(request: Request) {
  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
    return NextResponse.json(
      { ok: false, error: 'Message payload is too large.' },
      { status: 413 },
    );
  }

  const clientIp = getClientIp(request);
  const nowMs = Date.now();
  if (isRateLimited(clientIp, nowMs)) {
    return NextResponse.json(
      { ok: false, error: 'Too many messages sent recently. Please wait a few minutes and try again.' },
      { status: 429 },
    );
  }

  let rawText = '';
  try {
    rawText = await request.text();
  } catch {
    return NextResponse.json({ ok: false, error: 'Unable to read request.' }, { status: 400 });
  }

  if (Buffer.byteLength(rawText, 'utf8') > MAX_BODY_BYTES) {
    return NextResponse.json(
      { ok: false, error: 'Message payload is too large.' },
      { status: 413 },
    );
  }

  let parsedBody: unknown;
  try {
    parsedBody = JSON.parse(rawText);
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON request.' }, { status: 400 });
  }

  const validation = validateContactFormPayload(parsedBody);
  if (!validation.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: validation.error,
        fieldErrors: validation.fieldErrors,
      },
      { status: 400 },
    );
  }

  const serverConfig = readServerResendConfig();
  if (!serverConfig.ok) {
    return NextResponse.json(
      {
        ok: false,
        error: serverConfig.error,
        missingSecrets: serverConfig.missingSecrets,
      },
      { status: 503 },
    );
  }

  const { email, subject, message } = validation.data;

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${serverConfig.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: serverConfig.fromAddress,
        to: [serverConfig.toAddress],
        reply_to: email,
        subject,
        text: [`Visitor Email: ${email}`, `Subject: ${subject}`, '', message].join('\n'),
        html: [
          `<p><strong>Visitor Email:</strong> ${escapeHtmlText(email)}</p>`,
          `<p><strong>Subject:</strong> ${escapeHtmlText(subject)}</p>`,
          `<hr />`,
          `<p style="white-space:pre-line">${escapeHtmlText(message)}</p>`,
        ].join(''),
      }),
    });

    if (!response.ok) {
      let providerMessage = 'Email service could not send the message right now.';
      try {
        const errBody = (await response.json()) as { message?: unknown };
        if (typeof errBody.message === 'string' && errBody.message.trim().length > 0) {
          providerMessage = errBody.message.trim();
        }
      } catch {
        // Use generic failure message when provider response is non-JSON.
      }
      return NextResponse.json(
        { ok: false, error: providerMessage },
        { status: 502 },
      );
    }

    const result = (await response.json().catch(() => null)) as { id?: unknown } | null;
    return NextResponse.json({
      ok: true,
      message: 'Message sent',
      id: typeof result?.id === 'string' ? result.id : null,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Unable to reach email service right now. Please try again.' },
      { status: 502 },
    );
  }
}
