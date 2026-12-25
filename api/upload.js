import { put } from '@vercel/blob';
import { createRemoteJWKSet, jwtVerify } from 'jose';

const JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'));

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'POST only' });
  try {
    const token = (req.headers.authorization || '').replace(/^Bearer /, '');
    const pid = process.env.FIREBASE_PROJECT_ID;
    const admin = (process.env.ADMIN_EMAIL || '').toLowerCase();
    if (!pid || !admin) return res.status(500).json({ error: 'Server not configured: set FIREBASE_PROJECT_ID and ADMIN_EMAIL in Vercel.' });
    if (!token) return res.status(401).json({ error: 'Sign in as admin first.' });
    const { payload } = await jwtVerify(token, JWKS, { issuer: 'https://securetoken.google.com/' + pid, audience: pid });
    const email = String(payload.email || '').toLowerCase();
    let ok = !!payload.email_verified && (email === admin || email === 'ogheats1@gmail.com' || email === 'ibnusufiyan16@gmail.com');
    if (!ok && payload.email_verified && email) {
      // Extra admins added in the panel; Firestore rules let a user read only their own entry.
      const r = await fetch(`https://firestore.googleapis.com/v1/projects/${pid}/databases/(default)/documents/admins/${encodeURIComponent(email)}`, { headers: { Authorization: 'Bearer ' + token } });
      ok = r.ok;
    }
    if (!ok) return res.status(403).json({ error: 'Admin only.' });
    const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec((req.body && req.body.img) || '');
    if (!m) return res.status(400).json({ error: 'Send a JPEG, PNG or WebP image.' });
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 3.5 * 1024 * 1024) return res.status(413).json({ error: 'Image too big (max 3.5 MB).' });
    const blob = await put('photos/' + Date.now() + '.' + m[1].split('/')[1], buf, { access: 'public', contentType: m[1], addRandomSuffix: true });
    return res.status(200).json({ url: blob.url });
  } catch (e) {
    if (String(e.code || '').startsWith('ERR_J')) return res.status(401).json({ error: 'Sign in again as admin (' + e.message + ').' });
    return res.status(500).json({ error: e.message });
  }
}
