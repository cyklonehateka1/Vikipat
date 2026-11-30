import { createHmac, timingSafeEqual } from 'crypto';

/** A link-sized proof that the holder was given this order's receipt, so no login is needed to open it. */
export function receiptToken(orderId: string): string {
  const secret = process.env.TRACKING_OTP_SECRET || process.env.JWT_SECRET || 'development-only';
  return createHmac('sha256', secret).update(`receipt:${orderId}`).digest('hex').slice(0, 32);
}

export function validReceiptToken(orderId: string, token: string | undefined): boolean {
  if (!token) return false;
  const expected = Buffer.from(receiptToken(orderId));
  const given = Buffer.from(token);
  return expected.length === given.length && timingSafeEqual(expected, given);
}
