'use strict';
// "Sign in with Google": verifies the ID token (credential) that the Google button gives the browser.
// Uses Google's tokeninfo endpoint, which checks the signature and expiry for us.
//
// Environment:
//   GOOGLE_CLIENT_ID   OAuth client ID (Google Cloud Console → APIs & Services → Credentials → OAuth client ID, type "Web application")

const TOKENINFO_URL = process.env.GOOGLE_TOKENINFO_URL || 'https://oauth2.googleapis.com/tokeninfo';

function enabled() { return !!process.env.GOOGLE_CLIENT_ID; }
function clientId() { return process.env.GOOGLE_CLIENT_ID || null; }

// Resolves to { sub, email, name } or throws an Error with .status = 401
async function verifyCredential(credential) {
  const fail = msg => { const e = new Error(msg); e.status = 401; return e; };
  if (!credential || typeof credential !== 'string' || credential.length > 4096) throw fail('Invalid Google credential');
  const res = await fetch(TOKENINFO_URL + '?id_token=' + encodeURIComponent(credential), { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw fail('Invalid Google credential');
  const info = await res.json();
  if (info.aud !== process.env.GOOGLE_CLIENT_ID) throw fail('Google credential was issued for another app');
  if (info.iss !== 'accounts.google.com' && info.iss !== 'https://accounts.google.com') throw fail('Invalid Google credential');
  if (Number(info.exp) * 1000 < Date.now()) throw fail('Google credential expired');
  if (!(info.email_verified === true || info.email_verified === 'true')) throw fail('Google e-mail is not verified');
  return { sub: String(info.sub), email: String(info.email || '').toLowerCase(), name: String(info.name || info.given_name || '').slice(0, 60) };
}

module.exports = { enabled, clientId, verifyCredential };
