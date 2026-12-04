import type { Metadata, Viewport } from 'next';
import { Figtree, Bricolage_Grotesque } from 'next/font/google';
import { AuthProvider } from '@/lib/auth-context';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { EcoBotWidget } from '@/components/EcoBotWidget';
import { EcoBotSlotProvider } from '@/components/auth/EcoBotSlot';
import {
  SABTRACK_APPLE_ICON, SABTRACK_BROWSER_ICON, SABTRACK_DESCRIPTION, SABTRACK_FAVICON, SABTRACK_NAME, SABTRACK_THEME_COLOR,
} from '@/lib/branding';
import './globals.css';

const figtree = Figtree({
  subsets: ['latin'],
  variable: '--font-sans',
});

const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-display',
  axes: ['opsz'],
});

export const metadata: Metadata = {
  title: { default: SABTRACK_NAME, template: `%s | ${SABTRACK_NAME}` },
  applicationName: SABTRACK_NAME,
  description: SABTRACK_DESCRIPTION,
  icons: {
    icon: [
      { url: SABTRACK_BROWSER_ICON, type: 'image/png', sizes: '512x512' },
      { url: SABTRACK_FAVICON, type: 'image/x-icon', sizes: '16x16 32x32 48x48' },
    ],
    apple: { url: SABTRACK_APPLE_ICON, sizes: '180x180', type: 'image/png' },
  },
};

export const viewport: Viewport = { themeColor: SABTRACK_THEME_COLOR };

// Root application layout injecting global authentication provider and persistent UI chrome.
export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${figtree.variable} ${bricolage.variable}`}>
      <body className="min-h-screen flex flex-col bg-civic-sand font-sans text-slate-800 antialiased">
        {/* Global authentication context provider wrapping all client routes */}
        <AuthProvider>
          <EcoBotSlotProvider>
            <Header />
            <main className="flex-1 w-full flex flex-col">
              {children}
            </main>
            <Footer />
            <EcoBotWidget />
          </EcoBotSlotProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
