import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import { BRAND_PRODUCT_NAME, BRAND_TAGLINE } from '@/lib/brand';
import './globals.css';
import { Providers } from './providers';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

export const metadata: Metadata = {
  title: { default: BRAND_PRODUCT_NAME, template: `%s · ${BRAND_PRODUCT_NAME}` },
  description: `${BRAND_TAGLINE} Client growth and pipeline CRM for ${BRAND_PRODUCT_NAME.replace(' CRM', '')}.`,
  metadataBase: new URL('https://blueorbithq.com'),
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
