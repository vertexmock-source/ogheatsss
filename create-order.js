// POST /api/create-order  { ids: ["p1"], receipt: "OGH-XXXXXX" }
// The amount is worked out here from Firestore, so a customer cannot change the price.
const FS = `https://firestore.googleapis.com/v1/projects/${process.env.FIREBASE_PROJECT_ID || 'testing-f309e'}/databases/(default)/documents/`;
const val = v => v == null ? undefined : 'integerValue' in v ? Number(v.integerValue) : 'doubleValue' in v ? v.doubleValue : v.stringValue;
async function doc(path) {
  const r = await fetch(FS + path);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('Firestore ' + r.status);
  const f = (await r.json()).fields || {};
  return Object.fromEntries(Object.keys(f).map(k => [k, val(f[k])]));
}
const num = (v, d) => v === undefined || v === '' || isNaN(v) ? d : Number(v);

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  const { RAZORPAY_KEY_ID: id, RAZORPAY_KEY_SECRET: secret } = process.env;
  if (!id || !secret) return res.status(500).json({ error: 'Payment keys are not set on the server' });
  const { ids, receipt } = req.body || {};
  if (!Array.isArray(ids) || !ids.length || ids.length > 30 || !ids.every(x => /^[\w-]{1,60}$/.test(x)))
    return res.status(400).json({ error: 'Your bag is empty or invalid' });
  try {
    const list = [...new Set(ids)];
    const [items, cfg] = await Promise.all([Promise.all(list.map(x => doc('products/' + x))), doc('config/store')]);
    if (items.some(p => !p || !(num(p.stock, 0) > 0) || !(num(p.price, 0) > 0)))
      return res.status(400).json({ error: 'An item is sold out or not available. Refresh and try again.' });
    const c = cfg || {};
    const sub = items.reduce((a, p) => a + num(p.price, 0), 0);
    const ship = sub >= num(c.free, 1500) ? 0 : num(c.ship1, 69) + num(c.ship2, 10) * (items.length - 1);
    const amount = Math.round((sub + ship) * 100);
    if (amount < 100) return res.status(400).json({ error: 'Minimum payment is ₹1' });
    const r = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Basic ' + Buffer.from(id + ':' + secret).toString('base64') },
      body: JSON.stringify({ amount, currency: 'INR', receipt: String(receipt || Date.now()).slice(0, 40) })
    });
    if (r.status === 401) return res.status(401).json({ error: 'Razorpay rejected the API keys' });
    if (!r.ok) return res.status(500).json({ error: 'Razorpay could not create the order' });
    const o = await r.json();
    return res.status(200).json({ order_id: o.id, amount: o.amount, currency: o.currency, key_id: id });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Could not start the payment. Try again.' });
  }
}
