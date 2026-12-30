const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const SYMBOLS = '!#$%&*+-=?@_';

export interface PasswordGenOptions {
  length: number;
  digits: boolean;
  symbols: boolean;
}

function randomIndex(max: number): number {
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  const buf = new Uint32Array(1);
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= limit);
  return buf[0] % max;
}

export function generatePassword(opts: PasswordGenOptions): string {
  const len = Math.max(8, Math.min(48, Math.round(opts.length || 16)));
  const sets = [LOWER, UPPER, ...(opts.digits ? [DIGITS] : []), ...(opts.symbols ? [SYMBOLS] : [])];
  const pool = sets.join('');
  const chars = sets.map(s => s[randomIndex(s.length)]);
  while (chars.length < len) {
    chars.push(pool[randomIndex(pool.length)]);
  }
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}

export function strengthBits(password: string): number {
  if (!password) return 0;
  let pool = 0;
  if (/[a-z]/.test(password)) pool += 26;
  if (/[A-Z]/.test(password)) pool += 26;
  if (/\d/.test(password)) pool += 10;
  if (/[^a-zA-Z\d]/.test(password)) pool += 24;
  return pool > 0 ? Math.round(password.length * Math.log2(pool)) : 0;
}

export function strengthLabel(bits: number): { label: string; color: string } {
  if (bits >= 90) return { label: 'Strong', color: '#22c55e' };
  if (bits >= 65) return { label: 'Good', color: '#10b981' };
  if (bits >= 45) return { label: 'Fair', color: '#f59e0b' };
  return { label: 'Weak', color: '#ef4444' };
}

export interface ParsedOtpAuth {
  label: string;
  issuer: string;
  secret: string;
  digits: number;
  period: number;
  algorithm: string;
}

export function parseOtpAuthUri(uri: string): ParsedOtpAuth | null {
  try {
    const u = new URL(uri.trim());
    if (u.protocol !== 'otpauth:' || u.hostname.toLowerCase() !== 'totp') return null;
    const rawLabel = decodeURIComponent(u.pathname.replace(/^\/+/, ''));
    const secret = (u.searchParams.get('secret') || '').replace(/[\s\-]+/g, '').toUpperCase();
    if (!secret) return null;
    let issuer = u.searchParams.get('issuer') || '';
    let label = rawLabel;
    if (rawLabel.includes(':')) {
      const idx = rawLabel.indexOf(':');
      if (!issuer) issuer = rawLabel.slice(0, idx).trim();
      label = rawLabel.slice(idx + 1).trim();
    }
    return {
      label: label || issuer || 'Account',
      issuer,
      secret,
      digits: Math.max(6, Math.min(8, parseInt(u.searchParams.get('digits') || '6', 10) || 6)),
      period: Math.max(10, Math.min(120, parseInt(u.searchParams.get('period') || '30', 10) || 30)),
      algorithm: (u.searchParams.get('algorithm') || 'SHA1').toUpperCase(),
    };
  } catch {
    return null;
  }
}
