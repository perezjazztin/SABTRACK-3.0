import type { Metadata } from 'next';
import { Figtree, Bricolage_Grotesque } from 'next/font/google';
import { AuthProvider } from '@/lib/auth-context';
import { Header } from '@/components/Header';
import { Footer } from '@/components/Footer';
import { EcoBotWidget } from '@/components/EcoBotWidget';
import { EcoBotSlotProvider } from '@/components/auth/EcoBotSlot';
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
  title: 'SABTRACK 3.0 — A Digital Solid Waste Management and Community Engagement Platform for Barangay Sabang',
  description:
    'A Digital Solid Waste Management and Community Engagement Platform for Barangay Sabang, Lipa City, Batangas.',
};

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
