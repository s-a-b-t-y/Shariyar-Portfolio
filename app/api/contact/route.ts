import { NextResponse } from 'next/server';
import { createDatabaseClient } from '@/lib/db/client';
import { getSiteSettings } from '@/lib/db/queries';
import { contactInquiries } from '@/lib/db/schema';
import {
  escapeHtmlText,
  isValidEmailAddress,
  validateDirectMailPayload,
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

async function tryDeliverViaResend(params: {
  recipientEmail: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  message: string;
}): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY?.trim() ?? '';
  const fromAddress = process.env.RESEND_FROM_EMAIL?.trim() ?? '';
  if (!apiKey || !fromAddress) {
    return false;
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [params.recipientEmail],
        reply_to: params.senderEmail,
        subject: `[Portfolio Inquiry] ${params.subject}`,
        text: [
          `From: ${params.senderName} <${params.senderEmail}>`,
          `Subject: ${params.subject}`,
          '',
          params.message,
        ].join('\n'),
        html: [
          `<p><strong>From:</strong> ${escapeHtmlText(params.senderName)} &lt;${escapeHtmlText(params.senderEmail)}&gt;</p>`,
          `<p><strong>Subject:</strong> ${escapeHtmlText(params.subject)}</p>`,
          `<hr />`,
          `<p style="white-space:pre-line">${escapeHtmlText(params.message)}</p>`,
        ].join(''),
      }),
    });
    return response.ok;
  } catch {
    return false;
  }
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
      { ok: false, error: 'Too many messages sent recently. Please try again shortly.' },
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

  const validation = validateDirectMailPayload(parsedBody);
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

  const site = getSiteSettings();
  const recipientEmail = site.contactEmail.trim();
  if (!isValidEmailAddress(recipientEmail)) {
    return NextResponse.json(
      { ok: false, error: 'Recipient email address is not configured.' },
      { status: 503 },
    );
  }

  const { senderName, senderEmail, subject, message } = validation.data;
  const sentViaResend = await tryDeliverViaResend({
    recipientEmail,
    senderName,
    senderEmail,
    subject,
    message,
  });
  const deliveryChannel: 'stored' | 'resend' = sentViaResend ? 'resend' : 'stored';

  const { db, sqlite } = createDatabaseClient();
  try {
    sqlite.exec(`
      CREATE TABLE IF NOT EXISTS contact_inquiries (
        id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL,
        recipient_email TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        sender_email TEXT NOT NULL,
        subject TEXT NOT NULL,
        message TEXT NOT NULL,
        delivery_channel TEXT DEFAULT 'stored' NOT NULL,
        created_at TEXT NOT NULL
      );
    `);

    const inserted = db
      .insert(contactInquiries)
      .values({
        recipientEmail,
        senderName,
        senderEmail,
        subject,
        message,
        deliveryChannel,
        createdAt: new Date().toISOString(),
      })
      .returning({ id: contactInquiries.id })
      .get();

    return NextResponse.json({
      ok: true,
      inquiryId: inserted.id,
      deliveryChannel,
      recipientEmail,
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: 'Unable to save message right now. Please try Gmail or your mail app.' },
      { status: 500 },
    );
  } finally {
    sqlite.close();
  }
}
