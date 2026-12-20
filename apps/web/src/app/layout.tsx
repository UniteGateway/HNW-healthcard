import type { Metadata, Viewport } from 'next';
import '@fontsource-variable/inter';
import './globals.css';
import { Providers } from './providers';
import { MobileTabBar, SiteFooter, SiteHeader } from '@/components/site-header';
import { LegalAcceptBanner } from '@/components/legal-banner';
import { A11Y_BOOT, A11yProvider } from '@/components/a11y-provider';
import { AgentCapture } from '@/components/agent-ui';

export const metadata: Metadata = {
  title: { default: 'HNW — Health & Wealth', template: '%s · HNW' },
  description: 'One Card for Health & Wealth Solutions. Healthcare infrastructure marketplace for operation theatres, medical staffing, hospital beds and diagnostic capacity.',
};
export const viewport: Viewport = { themeColor: '#102A46', width: 'device-width', initialScale: 1, viewportFit: 'cover' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: A11Y_BOOT }} /></head>
      <body className="min-h-screen">
        <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-full focus:bg-navy focus:px-4 focus:py-2 focus:text-white">Skip to main content</a>
        <Providers>
          <A11yProvider />
          <AgentCapture />
          <SiteHeader />
          <LegalAcceptBanner />
          <main id="main" className="min-h-[60vh]">{children}</main>
          <SiteFooter />
          <MobileTabBar />
        </Providers>
      </body>
    </html>
  );
}
