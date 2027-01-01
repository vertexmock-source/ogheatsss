// POST /api/verify-payment  { razorpay_order_id, razorpay_payment_id, razorpay_signature }
import crypto from 'crypto';

export default function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST' });
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return res.status(500).json({ error: 'Payment keys are not set on the server' });
  const { razorpay_order_id: o, razorpay_payment_id: p, razorpay_signature: s } = req.body || {};
  if (![o, p, s].every(x => typeof x === 'string' && x)) return res.status(400).json({ error: 'Missing payment details' });
  const a = Buffer.from(crypto.createHmac('sha256', secret).update(o + '|' + p).digest('hex'));
  const b = Buffer.from(s);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.status(400).json({ error: 'Payment could not be verified' });
  return res.status(200).json({ success: true, payment_id: p });
}
