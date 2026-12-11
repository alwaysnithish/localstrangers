'use client';
import { useRef, useState } from 'react';

const loadCheckout = () => new Promise((ok, fail) => {
  if (window.Razorpay) return ok();
  const s = document.createElement('script');
  s.src = 'https://checkout.razorpay.com/v1/checkout.js';
  s.onload = ok;
  s.onerror = () => { s.remove(); fail(new Error('Could not load Razorpay.')); };
  document.body.appendChild(s);
});

const post = async (url, body) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || 'Payment failed.');
  return data;
};

export default function Support() {
  const dialog = useRef(null);
  const [amount, setAmount] = useState(99);
  const [message, setMessage] = useState('');

  async function pay() {
    setMessage('');
    try {
      await loadCheckout();
      const order = await post('/api/order', { amount });
      dialog.current.close(); // Razorpay can't sit above a modal dialog
      new window.Razorpay({
        key: order.key, order_id: order.id, amount: order.amount, currency: 'INR',
        name: 'Elsewhere', description: 'Support the site', theme: { color: '#2455a4' },
        handler: async (res) => {
          try { await post('/api/verify', res); setMessage('Thank you. It means a lot.'); }
          catch { setMessage("We couldn't confirm the payment. Check your bank before retrying."); }
          dialog.current.showModal();
        },
      }).open();
    } catch (e) {
      setMessage(e.message);
    }
  }

  return (
    <>
      <button onClick={() => dialog.current.showModal()}>Support us</button>
      <dialog ref={dialog}>
        <h2>Help keep Elsewhere running</h2>
        <div className="tabs">
          {[49, 99, 199].map((n) => <button key={n} aria-pressed={amount === n} onClick={() => setAmount(n)}>₹{n}</button>)}
        </div>
        <label>Other amount (₹)
          <input type="number" min="10" max="50000" value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
        </label>
        <p role="status">{message}</p>
        <button className="primary" onClick={pay}>Pay ₹{amount}</button>{' '}
        <button onClick={() => dialog.current.close()}>Close</button>
      </dialog>
    </>
  );
}
