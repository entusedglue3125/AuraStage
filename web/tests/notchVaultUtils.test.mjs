import test from 'node:test';
import assert from 'node:assert/strict';

import {
  generatePassword,
  parseOtpAuthUri,
  strengthBits,
  strengthLabel,
} from '../src/services/notchVaultUtils.ts';

test('generatePassword obeys length and character set options', () => {
  const pw = generatePassword({ length: 20, digits: true, symbols: true });
  assert.equal(pw.length, 20);
  assert.ok(/[a-z]/.test(pw));
  assert.ok(/[A-Z]/.test(pw));
  assert.ok(/\d/.test(pw));
  assert.ok(/[^a-zA-Z\d]/.test(pw));

  const bits = strengthBits(pw);
  assert.ok(bits >= 90);
  assert.equal(strengthLabel(bits).label, 'Strong');

  const lettersOnly = generatePassword({ length: 12, digits: false, symbols: false });
  assert.equal(lettersOnly.length, 12);
  assert.equal(/\d/.test(lettersOnly), false);
});

test('parseOtpAuthUri parses valid TOTP URIs and rejects invalid ones', () => {
  const parsed = parseOtpAuthUri('otpauth://totp/GitHub:alice@example.com?secret=JBSWY3DPEHPK3PXP&issuer=GitHub&digits=6&period=30');
  assert.ok(parsed);
  assert.equal(parsed.issuer, 'GitHub');
  assert.equal(parsed.label, 'alice@example.com');
  assert.equal(parsed.secret, 'JBSWY3DPEHPK3PXP');
  assert.equal(parsed.digits, 6);
  assert.equal(parsed.period, 30);

  assert.equal(parseOtpAuthUri('https://example.com'), null);
  assert.equal(parseOtpAuthUri('otpauth://hotp/Test?secret=ABC'), null);
  assert.equal(parseOtpAuthUri('otpauth://totp/NoSecret'), null);
});
