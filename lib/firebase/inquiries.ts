'use client';

import { addDoc, collection, serverTimestamp } from 'firebase/firestore';
import {
  isValidEmailAddress,
  validateDirectMailPayload,
  type DirectMailDraft,
} from '@/lib/contact-channels';
import { db } from './client';
import { handleFirestoreError, OperationType } from './errors';

export interface VisitorInquiryWriteResult {
  inquiryId: string;
  recipientEmail: string;
  data: DirectMailDraft;
}

export async function submitVisitorInquiryToFirestore(
  rawDraft: DirectMailDraft,
  rawRecipientEmail: string,
): Promise<VisitorInquiryWriteResult> {
  const recipientEmail = rawRecipientEmail.trim();
  if (!isValidEmailAddress(recipientEmail)) {
    throw new Error('Recipient email address is not configured.');
  }

  const validated = validateDirectMailPayload(rawDraft);
  if (!validated.ok) {
    throw new Error(validated.error);
  }

  const { senderName, senderEmail, subject, message } = validated.data;
  const path = 'contactInquiries';

  try {
    const docRef = await addDoc(collection(db, path), {
      recipientEmail,
      senderName,
      senderEmail,
      subject,
      message,
      status: 'new',
      createdAt: serverTimestamp(),
    });

    return {
      inquiryId: docRef.id,
      recipientEmail,
      data: validated.data,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
