'use client';

import { useEffect, useState } from 'react';
import { authAPI, getToken, setToken, setUser, getUser, notifyElectronAuth } from '@/lib/api';
import { toast } from 'sonner';
import { Loader2, Eye, EyeOff, Monitor, Download } from 'lucide-react';
import DashboardApp from '@/components/DashboardApp';
import InstallPrompt from '@/components/InstallPrompt';
import OnlineStatus from '@/components/OnlineStatus';
import { registerServiceWorker } from '@/lib/pwa-utils';

function DesktopDownloadSection() {
  const [downloads, setDownloads] = useState(null);
  const [detected, setDetected] = useState(null);
  const [showGuide, setShowGuide] = useState(false);

  useEffect(() => {
    fetch('/api/download/desktop')
      .then(r => r.json())
      .then(data => {
        setDownloads(data.downloads);
        setDetected(data.detected);
      })
      .catch(() => {});
  }, []);

  const platformInfo = {
    windows: { label: 'Windows', icon: '🪟', ext: '.exe' },
    mac: { label: 'macOS', icon: '🍎', ext: '.dmg' },
    linux: { label: 'Linux', icon: '🐧', ext: '.AppImage' },
  };

  const detectedPlatform = detected || 'windows';
  const primary = downloads?.[detectedPlatform];
  const otherPlatforms = downloads
    ? Object.entries(downloads).filter(([k, v]) => k !== detectedPlatform && v)
    : [];

  // Tampilan ringkas: satu tombol unduh sesuai OS + panduan bila dibutuhkan
  return (
    <div className="mt-8 rounded-xl border border-white/15 bg-white/5 p-4 text-[#CDE7E3]">
      <div className="flex items-start gap-3">
        <Monitor className="mt-0.5 h-5 w-5 flex-none text-white" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-white">Aplikasi desktop</p>
          <p className="text-sm">Wajib dipasang karyawan: mencatat jam kerja otomatis selama jam kerja.</p>
          {primary ? (
            <>
              <a
                href={primary.url}
                download
                className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-[10px] bg-white px-4 text-sm font-semibold text-[#0F3D3A] hover:bg-[#E2F0EE]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                Unduh untuk {platformInfo[detectedPlatform]?.label}
              </a>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                {otherPlatforms.map(([platform, info]) => (
                  <a key={platform} href={info.url} download className="underline hover:text-white">
                    {platformInfo[platform]?.label}
                  </a>
                ))}
                <button type="button" onClick={() => setShowGuide(!showGuide)} className="underline hover:text-white" aria-expanded={showGuide}>
                  {showGuide ? 'Tutup panduan' : 'Panduan instalasi'}
                </button>
              </div>
              {showGuide && (
                <div className="mt-3 space-y-2 rounded-lg bg-black/20 p-3 text-xs">
                  <p className="font-semibold text-white">Windows</p>
                  <ol className="list-inside list-decimal space-y-1">
                    <li>Buka file .exe yang sudah diunduh</li>
                    <li>Jika muncul &quot;Windows protected your PC&quot;, klik <strong className="text-white">More info</strong> lalu <strong className="text-white">Run anyway</strong></li>
                  </ol>
                  <p className="pt-1 font-semibold text-white">macOS</p>
                  <ol className="list-inside list-decimal space-y-1">
                    <li>Buka file .dmg dan seret aplikasi ke folder Applications</li>
                    <li>Jika muncul &quot;app is damaged&quot;, jalankan di Terminal: <code className="rounded bg-black/30 px-1">xattr -cr /Applications/KKP\ Anwar\ KPI.app</code></li>
                  </ol>
                </div>
              )}
            </>
          ) : (
            <p className="mt-2 text-sm">Installer belum tersedia. Hubungi admin.</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loginForm, setLoginForm] = useState({ email: '', password: '', rememberMe: false });
  const [need2FA, setNeed2FA] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loginError, setLoginError] = useState('');

  useEffect(() => {
    // Register Service Worker for PWA
    registerServiceWorker();
    
    // Check if already logged in
    const token = getToken();
    const user = getUser();
    if (token && user) {
      setIsLoggedIn(true);
      // Notify Electron app to start agent (auto-login on app restart)
      notifyElectronAuth(token, user);
    }
    setLoading(false);
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setIsLoggingIn(true);
    setLoginError('');

    try {
      const response = await authAPI.login({
        email: loginForm.email,
        password: loginForm.password,
        twoFactorCode: need2FA ? twoFactorCode : undefined,
        rememberMe: loginForm.rememberMe || !!window.electronAPI?.isElectron
      });

      if (response.require2FA) {
        setNeed2FA(true);
        toast.info('Masukkan kode 2FA dari aplikasi authenticator Anda');
      } else {
        setToken(response.token);
        setUser(response.user);
        setIsLoggedIn(true);
        // Notify Electron app to start agent after login
        notifyElectronAuth(response.token, response.user);
        toast.success('Login berhasil!');
      }
    } catch (error) {
      setLoginError(error.message || 'Login gagal');
    } finally {
      setIsLoggingIn(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (isLoggedIn) {
    return (
      <>
        <DashboardApp setIsLoggedIn={setIsLoggedIn} />
        <OnlineStatus />
        <InstallPrompt />
      </>
    );
  }

  const isElectron = typeof window !== 'undefined' && !!window.electronAPI?.isElectron;
  const field = 'w-full min-h-[48px] rounded-[10px] border border-input bg-white px-3.5 text-[15px] focus:outline-none focus:ring-2 focus:ring-ring disabled:bg-secondary disabled:text-muted-foreground';

  return (
    <>
      <OnlineStatus />
      <InstallPrompt />
      <div className="flex min-h-screen flex-wrap bg-background text-foreground">
        {/* Kiri: identitas & penjelasan singkat */}
        <section className="order-2 flex flex-[1_1_420px] flex-col justify-between gap-10 bg-[#0F3D3A] p-8 text-white sm:p-12 lg:order-1 lg:p-16">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-[9px] bg-white font-display text-[17px] font-bold text-[#0F3D3A]">K</div>
            <span className="font-display text-[19px] font-semibold">Kolaborasi</span>
          </div>
          <div>
            <h1 className="max-w-[520px] font-display text-[34px] font-bold leading-tight sm:text-[42px]">
              Pekerjaan pajak klien, tenggat, dan kinerja tim di satu tempat.
            </h1>
            <p className="mt-4 max-w-[460px] text-base leading-relaxed text-[#CDE7E3]">
              Masuk untuk melihat apa yang perlu dikerjakan hari ini.
            </p>
            {!isElectron && <DesktopDownloadSection />}
          </div>
          <p className="text-sm text-[#9ED8D0]">Akun dibuat oleh admin kantor. Belum punya akun? Hubungi SDM.</p>
        </section>

        {/* Kanan: form masuk */}
        <section className="order-1 flex flex-[1_1_420px] items-center justify-center p-8 sm:p-12 lg:order-2 lg:p-16">
          <form onSubmit={handleLogin} className="w-full max-w-[400px]" aria-label="Masuk">
            <h2 className="font-display text-[30px] font-bold">{need2FA ? 'Verifikasi 2 langkah' : 'Masuk'}</h2>
            {need2FA && (
              <p className="mt-1 text-sm text-muted-foreground">Masukkan 6 digit kode dari aplikasi authenticator Anda.</p>
            )}

            <label htmlFor="email" className="mb-1.5 mt-6 block text-sm font-semibold">Email</label>
            <input
              id="email"
              type="email"
              className={field}
              placeholder="nama@kantor.com"
              autoComplete="username"
              value={loginForm.email}
              onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
              required
              disabled={need2FA}
            />

            <label htmlFor="password" className="mb-1.5 mt-4 block text-sm font-semibold">Password</label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? 'text' : 'password'}
                className={`${field} pr-12`}
                autoComplete="current-password"
                value={loginForm.password}
                onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                required
                disabled={need2FA}
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className="absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary"
                aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>

            {need2FA && (
              <>
                <label htmlFor="otp" className="mb-1.5 mt-4 block text-sm font-semibold">Kode 2FA</label>
                <input
                  id="otp"
                  className={`${field} tracking-[0.3em]`}
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="123456"
                  maxLength={6}
                  value={twoFactorCode}
                  onChange={(e) => setTwoFactorCode(e.target.value.replace(/\D/g, ''))}
                  required
                  autoFocus
                />
              </>
            )}

            {!need2FA && (
              <label className="mt-4 flex min-h-[44px] cursor-pointer items-center gap-2.5 text-sm">
                <input
                  type="checkbox"
                  className="h-[18px] w-[18px] accent-[#0F766E]"
                  checked={loginForm.rememberMe}
                  onChange={(e) => setLoginForm({ ...loginForm, rememberMe: e.target.checked })}
                />
                Ingat saya di perangkat ini (30 hari)
              </label>
            )}

            {loginError && (
              <div role="alert" className="mt-3 rounded-[10px] border border-[#E9B8B0] bg-[#FDF0EE] px-3.5 py-3 text-sm text-[#7A1A10]">
                {loginError}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoggingIn}
              className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-[10px] bg-primary text-base font-semibold text-primary-foreground hover:bg-[#115E59] disabled:opacity-70"
            >
              {isLoggingIn ? <><Loader2 className="h-4 w-4 animate-spin" /> Memproses…</> : need2FA ? 'Verifikasi' : 'Masuk'}
            </button>

            {need2FA && (
              <button
                type="button"
                onClick={() => { setNeed2FA(false); setTwoFactorCode(''); setLoginError(''); }}
                className="mt-2 min-h-[44px] w-full rounded-[10px] text-sm font-semibold text-muted-foreground hover:bg-secondary"
              >
                ← Kembali
              </button>
            )}
          </form>
        </section>
      </div>
    </>
  );
}
