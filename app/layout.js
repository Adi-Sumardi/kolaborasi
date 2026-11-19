import './globals.css';
import { Toaster } from 'sonner';
import { UpdateNotifier } from '@/components/UpdateNotifier';

export const metadata = {
  title: 'Dashboard Ruang Kerja Kolaborasi',
  description: 'Sistem kolaborasi untuk karyawan',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Workspace',
  },
};

export const viewport = {
  themeColor: '#0F766E',
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <head>
        <meta name="application-name" content="Workspace" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="apple-mobile-web-app-title" content="Workspace" />
        <meta name="format-detection" content="telephone=no" />
        <link rel="manifest" href="/manifest.json" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@500;600;700&display=swap"
        />
        <link rel="apple-touch-icon" href="/icons/icon-192x192.png" />
        <link rel="icon" type="image/png" sizes="192x192" href="/icons/icon-192x192.png" />
      </head>
      <body className="antialiased">
        {children}
        <UpdateNotifier />
        <Toaster position="top-right" richColors closeButton />
      </body>
    </html>
  );
}