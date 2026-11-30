import { Injectable } from '@nestjs/common';

/** A phone number in the form SMS providers expect: country code first, digits only, no plus sign. */
export function normalizePhone(raw: string | null | undefined): string | null {
  let digits = (raw ?? '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0233')) digits = digits.slice(1);
  if (digits.startsWith('0') && digits.length === 10) return `233${digits.slice(1)}`;
  if (digits.length === 9) return `233${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

/** Sends one text message. Arkesel by default; SMS_API_URL points it at another provider with the same request shape. */
@Injectable()
export class SmsService {
  get configured(): boolean {
    return Boolean(process.env.SMS_API_KEY);
  }

  async send(to: string, message: string): Promise<void> {
    const apiKey = process.env.SMS_API_KEY;
    if (!apiKey) throw new Error('SMS is not set up on the server');
    const recipient = normalizePhone(to);
    if (!recipient) throw new Error('The phone number is not valid for SMS');
    const response = await fetch(process.env.SMS_API_URL || 'https://sms.arkesel.com/api/v2/sms/send', {
      method: 'POST',
      headers: { 'api-key': apiKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ sender: process.env.SMS_SENDER_ID || 'Vikipat', message, recipients: [recipient] }),
    });
    const body = (await response.json().catch(() => ({}))) as { status?: string; message?: string };
    if (!response.ok || body.status === 'error') throw new Error(`SMS provider refused the message: ${body.message || response.status}`);
  }
}
