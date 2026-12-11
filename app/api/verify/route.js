import crypto from 'node:crypto';

export async function POST(req) {
  const b = await req.json().catch(() => ({}));
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!secret) return Response.json({ ok: false }, { status: 503 });
  const expected = crypto.createHmac('sha256', secret)
    .update(`${b.razorpay_order_id}|${b.razorpay_payment_id}`).digest('hex');
  const given = Buffer.from(String(b.razorpay_signature || ''));
  const ok = given.length === expected.length && crypto.timingSafeEqual(given, Buffer.from(expected));
  return Response.json({ ok }, { status: ok ? 200 : 400 });
}
