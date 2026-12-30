import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { Providers } from './providers';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Earthempire CRM', template: '%s · Earthempire CRM' },
  description: 'Real estate CRM for Earthempire Realcon Pvt. Ltd.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { themeColor: '#0a1128' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" className={`${inter.variable} h-dvh overflow-hidden`}>
      <body className="h-dvh overflow-hidden font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
