import type { Metadata } from 'next';
import { AuthProvider } from '@/lib/auth';
import { Providers } from './providers';
import { Header } from '@/components/header';
import { Footer } from '@/components/footer';
import './globals.css';

export const metadata: Metadata = {
  title: {
    default: 'StreamSphere — Stories in motion',
    template: '%s · StreamSphere'
  },
  description:
    'StreamSphere is an OTT streaming platform: discover films and series, manage playlists, and stream with subscription-aware playback authorization.'
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-ink-950">
        <Providers>
          <AuthProvider>
            <a
              href="#main"
              className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-ember-500 focus:px-4 focus:py-2 focus:text-ink-950"
            >
              Skip to content
            </a>
            <Header />
            <main id="main" className="min-h-[70vh] pb-20">
              {children}
            </main>
            <Footer />
          </AuthProvider>
        </Providers>
      </body>
    </html>
  );
}
