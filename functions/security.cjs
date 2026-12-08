'use strict';
const crypto = require('node:crypto');
const OTPAuth = require('otpauth');
const TTL = 10 * 60 * 1000;
class AuthError extends Error {
  constructor(code) { super(code); this.code = code; }
}
const fail = code => { throw new AuthError(code); };
function createSecurity(base64Key) {
  const root = Buffer.from(base64Key, 'base64');
  if (root.length !== 32) throw new Error('AUTH_SECRET must be 32 random bytes, base64 encoded');
  const key = Buffer.from(crypto.hkdfSync('sha256', root, Buffer.alloc(0), 'Cyberilo/TOTP/encryption/v1', 32));
  const hmacKey = Buffer.from(crypto.hkdfSync('sha256', root, Buffer.alloc(0), 'Cyberilo/OTP/HMAC/v1', 32));
  function digest(value) { return crypto.createHmac('sha256', hmacKey).update(value).digest('hex'); }
  function equal(a, b) {
    if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
    return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
  }
  function encrypt(secret, uid) {
    const iv = crypto.randomBytes(12), cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    cipher.setAAD(Buffer.from(uid));
    return {iv: iv.toString('base64'), ciphertext: Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]).toString('base64'), tag: cipher.getAuthTag().toString('base64')};
  }
  function decrypt(value, uid) {
    const cipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(value.iv, 'base64'));
    cipher.setAAD(Buffer.from(uid)); cipher.setAuthTag(Buffer.from(value.tag, 'base64'));
    return Buffer.concat([cipher.update(Buffer.from(value.ciphertext, 'base64')), cipher.final()]).toString('utf8');
  }
  function totp(secret, email) { return new OTPAuth.TOTP({issuer: 'Cyberilo', label: email, algorithm: 'SHA1', digits: 6, period: 30, secret}); }
  function newChallenge(uid, email, method, now, validAfter) {
    const id = crypto.randomBytes(24).toString('hex'), secret = crypto.randomBytes(32).toString('hex');
    const code = crypto.randomInt(0, 1000000).toString().padStart(6, '0');
    return {id, secret, code, record: {uid, email, method, binding: digest(`binding:${secret}`), codeHash: digest(`code:${id}:${code}`), createdAt: now, expires: now + TTL, attempts: 0, used: false, validAfter, lastSent: now, sends: 1}};
  }
  function checkChallenge(record, secret, now) {
    if (!record || !equal(record.binding, digest(`binding:${secret}`))) fail('unauthenticated');
    if (record.used || record.expires <= now || record.attempts >= 5) fail('deadline-exceeded');
  }
  function matchCode(record, id, code, factor, now) {
    if (!/^\d{6}$/.test(code)) return null;
    if (record.method === 'email') return equal(record.codeHash, digest(`code:${id}:${code}`)) ? 0 : null;
    if (!factor?.enabled) return null;
    const otp = totp(decrypt(factor.secret, record.uid), record.email);
    const delta = otp.validate({token: code, timestamp: now, window: 1});
    if (delta === null) return null;
    const step = Math.floor(now / 30000) + delta;
    return step > (factor.lastStep ?? -1) ? step : null;
  }
  return {digest, equal, encrypt, decrypt, totp, newChallenge, checkChallenge, matchCode};
}
function identity(data) {
  const email = String(data?.email || '').trim().toLowerCase(), password = data?.password;
  if (email.length > 254 || !/^[a-z0-9.!#$%&'*+/=?^_\x60{|}~-]+@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/.test(email) || email.split('@')[0].length > 64 || email.startsWith('.') || email.includes('..') || email.includes('.@') || typeof password !== 'string' || !password.length || password.length > 4096) fail('invalid-argument');
  if (data.mode !== 'login' && data.mode !== 'signup') fail('invalid-argument');
  if (data.mode === 'signup' && (password.length < 12 || password.length > 128)) fail('invalid-argument');
  const method = data.method || 'email';
  if (!['email', 'totp'].includes(method) || (data.mode === 'signup' && method !== 'email')) fail('invalid-argument');
  return {email, password, method, mode: data.mode, displayName: String(data.displayName || '').trim().slice(0, 80)};
}
function binding(data) {
  if (!/^[a-f0-9]{48}$/.test(data?.challengeId || '') || !/^[a-f0-9]{64}$/.test(data?.challengeSecret || '')) fail('invalid-argument');
  return {id: data.challengeId, secret: data.challengeSecret};
}
function trusted(token) {
  return token?.firebase?.sign_in_provider === 'google.com' || (token?.firebase?.sign_in_provider === 'custom' && token.email_verified === true && ['email', 'totp'].includes(token.cyberilo_second_factor));
}
module.exports = {createSecurity, identity, binding, trusted, AuthError, fail, TTL};
