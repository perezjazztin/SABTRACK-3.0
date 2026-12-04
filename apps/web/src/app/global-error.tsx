'use client';

import { useEffect } from 'react';
import { Figtree } from 'next/font/google';
import { SystemErrorState } from '@/components/ui/SystemStates';
import {
  SABTRACK_APPLE_ICON, SABTRACK_BROWSER_ICON, SABTRACK_DESCRIPTION, SABTRACK_FAVICON, SABTRACK_NAME, SABTRACK_THEME_COLOR,
} from '@/lib/branding';
import './globals.css';

const figtree = Figtree({ subsets: ['latin'], variable: '--font-sans' });

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => {
    if (process.env.NODE_ENV === 'development') console.error('Fatal SABTRACK application error:', error);
  }, [error]);

  return (
    <html lang="en" className={figtree.variable}>
      <head>
        <title>{SABTRACK_NAME}</title>
        <meta name="application-name" content={SABTRACK_NAME} />
        <meta name="description" content={SABTRACK_DESCRIPTION} />
        <meta name="theme-color" content={SABTRACK_THEME_COLOR} />
        <link rel="icon" href={SABTRACK_BROWSER_ICON} type="image/png" sizes="512x512" />
        <link rel="icon" href={SABTRACK_FAVICON} type="image/x-icon" sizes="16x16 32x32 48x48" />
        <link rel="apple-touch-icon" href={SABTRACK_APPLE_ICON} sizes="180x180" />
      </head>
      <body className="min-h-screen bg-civic-sand font-sans antialiased">
        <main className="grid min-h-screen place-items-center px-4 py-8">
          <SystemErrorState
            page
            hardNavigation
            title="Unexpected system error"
            message="SABTRACK could not start. Reload this page or return to the home page."
            onRetry={() => window.location.reload()}
          />
        </main>
      </body>
    </html>
  );
}
