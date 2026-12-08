'use strict';
const {identity, binding, trusted, fail, TTL} = require('./security.cjs');
// Transactions return errors as values so failed attempts are committed before throwing.
function createService({store, security: s, accounts, mail, now = Date.now, qr}) {
  const ref = (collection, id) => store.doc(`${collection}/${id}`);
  const expireAt = time => new Date(time);
  async function rate(key, maximum, windowMs = 15 * 60 * 1000) {
    const target = ref('authRateLimits', s.digest(`rate:${key}`)), time = now();
    const allowed = await store.runTransaction(async tx => {
      const old = (await tx.get(target)).data(), fresh = !old || old.until <= time;
      if (!fresh && old.count >= maximum) return false;
      tx.set(target, {count: fresh ? 1 : old.count + 1, until: fresh ? time + windowMs : old.until, expireAt: expireAt(time + windowMs)});
      return true;
    });
    if (!allowed) fail('resource-exhausted');
  }
  async function begin(data, ip) {
    const input = identity(data);
    await rate(`ip:${ip}`, 30); await rate(`email:${input.email}`, 8);
    const account = await accounts.password(input);
    if (account.disabled || !account.providerData.some(p => p.providerId === 'password')) fail('unauthenticated');
    const factor = (await ref('authFactors', account.uid).get()).data();
    if (input.method === 'totp' && (!account.emailVerified || !factor?.enabled)) fail('failed-precondition');
    const item = s.newChallenge(account.uid, input.email, input.method, now(), account.tokensValidAfterTime || '');
    await store.runTransaction(async tx => {
      tx.set(ref('authChallenges', item.id), {...item.record, expireAt: expireAt(item.record.expires)});
      tx.set(ref('authCurrent', account.uid), {id: item.id, expireAt: expireAt(item.record.expires)});
    });
    if (input.method === 'email') {
      try { await mail(input.email, item.code); }
      catch { await ref('authChallenges', item.id).update({used: true}); fail('unavailable'); }
    }
    return {challengeId: item.id, challengeSecret: item.secret, method: input.method, expiresAt: item.record.expires, resendAt: item.record.createdAt + 60000};
  }
  async function verify(data, ip) {
    const {id, secret} = binding(data), code = String(data.code || '').replace(/\s/g, '');
    await rate(`verify:${ip}`, 60);
    const challengeRef = ref('authChallenges', id), preliminary = (await challengeRef.get()).data();
    s.checkChallenge(preliminary, secret, now());
    const account = await accounts.get(preliminary.uid);
    if (account.disabled || account.email?.toLowerCase() !== preliminary.email || (account.tokensValidAfterTime || '') !== preliminary.validAfter) fail('unauthenticated');
    const result = await store.runTransaction(async tx => {
      const record = (await tx.get(challengeRef)).data();
      const current = (await tx.get(ref('authCurrent', preliminary.uid))).data();
      const factorRef = ref('authFactors', preliminary.uid), factor = (await tx.get(factorRef)).data();
      try { s.checkChallenge(record, secret, now()); } catch (e) { return {error: e.code}; }
      if (current?.id !== id) return {error: 'deadline-exceeded'};
      const step = s.matchCode(record, id, code, factor, now());
      if (step === null) { tx.update(challengeRef, {attempts: record.attempts + 1}); return {error: 'unauthenticated'}; }
      tx.update(challengeRef, {used: true});
      if (record.method === 'totp') tx.update(factorRef, {lastStep: step});
      return {uid: record.uid, method: record.method};
    });
    if (result.error) fail(result.error);
    if (result.method === 'email' && !account.emailVerified) await accounts.verifyEmail(result.uid);
    // No permanent user claim: only this completed two-step sign-in gets the proof.
    return {token: await accounts.token(result.uid, {cyberilo_second_factor: result.method})};
  }
  async function resend(data, ip) {
    const {id, secret} = binding(data); await rate(`resend:${ip}`, 15);
    const code = String(require('node:crypto').randomInt(0, 1000000)).padStart(6, '0'), target = ref('authChallenges', id);
    const result = await store.runTransaction(async tx => {
      const record = (await tx.get(target)).data();
      try { s.checkChallenge(record, secret, now()); } catch (e) { return {error: e.code}; }
      const current = (await tx.get(ref('authCurrent', record.uid))).data();
      if (current?.id !== id || record.method !== 'email') return {error: 'deadline-exceeded'};
      if (record.lastSent + 60000 > now() || record.sends >= 3) return {error: 'resource-exhausted'};
      tx.update(target, {codeHash: s.digest(`code:${id}:${code}`), lastSent: now(), sends: record.sends + 1});
      return {email: record.email, resendAt: now() + 60000};
    });
    if (result.error) fail(result.error);
    try { await mail(result.email, code); } catch { fail('unavailable'); }
    return {resendAt: result.resendAt};
  }
  function recent(auth) {
    if (!auth || !trusted(auth.token)) fail('unauthenticated');
    if (!Number.isFinite(auth.token.auth_time) || now() / 1000 - auth.token.auth_time > 300 || auth.token.auth_time > now() / 1000 + 30) fail('failed-precondition');
    return auth.uid;
  }
  async function status(auth) {
    if (!auth || !trusted(auth.token)) fail('unauthenticated');
    const account = await accounts.get(auth.uid), factor = (await ref('authFactors', auth.uid).get()).data();
    return {totpEnabled: !!factor?.enabled, passwordEnabled: account.providerData.some(p => p.providerId === 'password')};
  }
  async function enroll(auth) {
    const uid = recent(auth), account = await accounts.get(uid);
    if (!account.emailVerified || !account.providerData.some(p => p.providerId === 'password')) fail('failed-precondition');
    await rate(`enroll:${uid}`, 5);
    const factor = (await ref('authFactors', uid).get()).data();
    // Replacing an existing factor requires a separate removal with proof from that factor.
    if (factor?.enabled) fail('already-exists');
    const otp = s.totp(undefined, account.email), secret = otp.secret.base32, expires = now() + TTL;
    await ref('authPendingFactors', uid).set({secret: s.encrypt(secret, uid), expires, attempts: 0, expireAt: expireAt(expires)});
    return {secret, qr: await qr(otp.toString()), expiresAt: expires};
  }
  async function confirmEnrollment(auth, data) {
    const uid = recent(auth); await rate(`enroll-confirm:${uid}`, 10);
    const result = await store.runTransaction(async tx => {
      const pendingRef = ref('authPendingFactors', uid), pending = (await tx.get(pendingRef)).data();
      const factorRef = ref('authFactors', uid), existing = (await tx.get(factorRef)).data();
      if (!pending || pending.expires <= now() || pending.attempts >= 5 || existing?.enabled) return {error: 'deadline-exceeded'};
      const step = s.matchCode({method: 'totp', uid, email: ''}, '', String(data?.code || '').replace(/\s/g, ''), {enabled: true, secret: pending.secret}, now());
      if (step === null) { tx.update(pendingRef, {attempts: pending.attempts + 1}); return {error: 'unauthenticated'}; }
      tx.set(factorRef, {enabled: true, secret: pending.secret, lastStep: step}); tx.delete(pendingRef);
      return {enabled: true};
    });
    if (result.error) fail(result.error); return result;
  }
  async function remove(auth, data) {
    const uid = recent(auth); await rate(`remove:${uid}`, 10);
    const result = await store.runTransaction(async tx => {
      const target = ref('authFactors', uid), factor = (await tx.get(target)).data();
      if (!factor?.enabled) return {removed: true};
      const step = s.matchCode({method: 'totp', uid, email: ''}, '', String(data?.code || '').replace(/\s/g, ''), factor, now());
      if (step === null) return {error: 'unauthenticated'};
      tx.delete(target); tx.delete(ref('authPendingFactors', uid)); return {removed: true};
    });
    if (result.error) fail(result.error); return result;
  }
  async function deleteAccount(auth) {
    const uid = recent(auth);
    // Delete credentials first; Admin SDK deletion invalidates refresh tokens.
    await accounts.delete(uid);
    await Promise.all(['authFactors','authPendingFactors','authCurrent'].map(c => ref(c, uid).delete()));
    return {deleted: true};
  }
  return {begin, verify, resend, status, enroll, confirmEnrollment, remove, deleteAccount};
}
module.exports = {createService};
