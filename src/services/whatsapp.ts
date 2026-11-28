/**
 * Sanitizes a phone number into international digits-only format (no '+', spaces, or dashes).
 * Automatically converts local Israeli mobile numbers starting with '05' to '9725...'.
 */
export function normalizePhoneNumber(raw: string): string {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('05') && digits.length === 10) {
    return `972${digits.slice(1)}`;
  }
  return digits;
}

export function isValidWhatsAppPhone(raw: string): boolean {
  const clean = normalizePhoneNumber(raw);
  return clean.length >= 9 && clean.length <= 15;
}

export function buildWhatsAppUrl(phone: string, message: string): string {
  const cleanPhone = normalizePhoneNumber(phone);
  const encoded = encodeURIComponent(message.trim());
  if (cleanPhone) {
    return `https://wa.me/${cleanPhone}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}
