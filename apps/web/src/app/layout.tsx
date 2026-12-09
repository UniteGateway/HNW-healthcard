import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/plus-jakarta-sans';
import './globals.css';
import { Providers } from './providers';
import { SiteFooter, SiteHeader } from '@/components/site-header';

export const metadata: Metadata = {
  title: { default: 'HNW — Health & Wealth', template: '%s · HNW' },
  description: 'One Card for Health & Wealth Solutions. Healthcare infrastructure marketplace for operation theatres, medical staffing, hospital beds and diagnostic capacity.',
};
export const viewport: Viewport = { themeColor: '#102A46', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="min-h-screen">
        <Providers>
          <SiteHeader />
          <main id="main" className="min-h-[60vh]">{children}</main>
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
