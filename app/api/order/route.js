export async function POST(req) {
  const { RAZORPAY_KEY_ID: key, RAZORPAY_KEY_SECRET: secret } = process.env;
  if (!key || !secret) return Response.json({ error: 'Payments are not set up yet.' }, { status: 503 });
  const amount = Number((await req.json().catch(() => ({}))).amount);
  if (!Number.isInteger(amount) || amount < 10 || amount > 50000) {
    return Response.json({ error: 'Choose between ₹10 and ₹50,000.' }, { status: 400 });
  }
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${key}:${secret}`).toString('base64'),
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ amount: amount * 100, currency: 'INR' }),
  });
  if (!res.ok) return Response.json({ error: 'Razorpay refused the order.' }, { status: 502 });
  const order = await res.json();
  return Response.json({ key, id: order.id, amount: order.amount });
}
