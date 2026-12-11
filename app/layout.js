import { Karla, Newsreader } from 'next/font/google';
import './globals.css';

const body = Karla({ subsets: ['latin'], variable: '--body' });
const head = Newsreader({ subsets: ['latin'], variable: '--head' });

export const metadata = {
  title: 'Elsewhere: text chat with a stranger',
  description: 'Anonymous text chat with people from around the world. No account, no history.',
};
export const viewport = { width: 'device-width', initialScale: 1, interactiveWidget: 'resizes-content' };

export default function Layout({ children }) {
  return (
    <html lang="en" className={`${body.variable} ${head.variable}`}>
      <body>{children}</body>
    </html>
  );
}
