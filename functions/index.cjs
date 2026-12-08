'use strict';
const {initializeApp} = require('firebase-admin/app');
const {getAuth} = require('firebase-admin/auth');
const {getFirestore} = require('firebase-admin/firestore');
const {onCall, HttpsError} = require('firebase-functions/v2/https');
const {defineSecret, defineString, defineInt} = require('firebase-functions/params');
const nodemailer = require('nodemailer'), QRCode = require('qrcode');
const {createSecurity, AuthError, fail} = require('./security.cjs');
const {createService} = require('./service.cjs');
initializeApp();
const AUTH_SECRET = defineSecret('AUTH_SECRET'), SMTP_USER = defineSecret('SMTP_USER'), SMTP_PASSWORD = defineSecret('SMTP_PASSWORD');
const API_KEY = defineString('AUTH_API_KEY'), SMTP_HOST = defineString('SMTP_HOST'), SMTP_PORT = defineInt('SMTP_PORT', {default: 465});
const SMTP_FROM = defineString('SMTP_FROM');
let cached;
function service() {
  if (cached) return cached;
  const auth = getAuth(), transport = nodemailer.createTransport({host: SMTP_HOST.value(), port: SMTP_PORT.value(), secure: SMTP_PORT.value() === 465, requireTLS: true, auth: {user: SMTP_USER.value(), pass: SMTP_PASSWORD.value()}, connectionTimeout: 10000, socketTimeout: 15000, logger: false, debug: false});
  cached = createService({store: getFirestore(), security: createSecurity(AUTH_SECRET.value()), qr: uri => QRCode.toDataURL(uri, {errorCorrectionLevel:'M', margin:2, width:256}),
    accounts: {
      async password(input) {
        if (input.mode === 'signup') {
          try { return await auth.createUser({email: input.email, password: input.password, displayName: input.displayName || undefined, emailVerified: false}); }
          catch (e) { if (e.code === 'auth/email-already-exists') fail('already-exists'); fail('invalid-argument'); }
        }
        let response;
        try {
          response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(API_KEY.value())}`, {method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify({email:input.email, password:input.password, returnSecureToken:true}), signal:AbortSignal.timeout(10000)});
        } catch { fail('unavailable'); }
        if (!response.ok) fail('unauthenticated');
        const result = await response.json();
        // Native ID/refresh tokens never leave this server and never grant data access.
        if (!result.localId || result.mfaPendingCredential) fail('unauthenticated');
        return auth.getUser(result.localId);
      },
      get: uid => auth.getUser(uid),
      verifyEmail: uid => auth.updateUser(uid, {emailVerified:true}),
      token: (uid, claims) => auth.createCustomToken(uid, claims),
      delete: uid => auth.deleteUser(uid)
    },
    async mail(email, code) {
      await transport.sendMail({from:SMTP_FROM.value(), to:{address:email}, subject:'Votre code de connexion Cyberilo', text:`Votre code Cyberilo : ${code}\n\nIl expire dans 10 minutes au plus et ne fonctionne qu’une fois. Ne le partagez avec personne. Si vous n’avez pas demandé ce code, ignorez ce message.`, disableFileAccess:true, disableUrlAccess:true});
    }
  });
  return cached;
}
const options = {region:'europe-west1', enforceAppCheck:true, secrets:[AUTH_SECRET, SMTP_USER, SMTP_PASSWORD], maxInstances:5, timeoutSeconds:30, memory:'256MiB'};
function endpoint(action) {
  return onCall(options, async request => {
    try { return await action(service(), request); }
    catch (e) {
      if (e instanceof AuthError) throw new HttpsError(e.code, e.code);
      // Do not log credentials, OTP, challenge bindings, tokens or provider errors.
      throw new HttpsError('unavailable', 'Authentication is temporarily unavailable');
    }
  });
}
exports.authBegin = endpoint((s,r) => s.begin(r.data,r.rawRequest.ip || 'unknown'));
exports.authVerify = endpoint((s,r) => s.verify(r.data,r.rawRequest.ip || 'unknown'));
exports.authResend = endpoint((s,r) => s.resend(r.data,r.rawRequest.ip || 'unknown'));
exports.authFactorStatus = endpoint((s,r) => s.status(r.auth));
exports.authEnrollTotp = endpoint((s,r) => s.enroll(r.auth));
exports.authConfirmTotp = endpoint((s,r) => s.confirmEnrollment(r.auth,r.data));
exports.authRemoveTotp = endpoint((s,r) => s.remove(r.auth,r.data));
exports.authDeleteAccount = endpoint((s,r) => s.deleteAccount(r.auth));
