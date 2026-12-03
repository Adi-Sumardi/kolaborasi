'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Bell, Menu, CheckCircle2, AlertCircle, Loader2, Clock, CheckSquare, BarChart3, MessageSquare } from 'lucide-react';
import {
  getUser,
  removeToken,
  removeUser,
  authAPI,
  jobdeskAPI,
  notificationAPI,
  workSessionAPI
} from '@/lib/api';
import { toast } from 'sonner';
import { initSocket, disconnectSocket } from '@/lib/socket-client';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { canAccess, findPage, pageLabel, parsePath, pathFor } from '@/lib/navigation';
import AppSidebar from './AppSidebar';

// Import page components
import KaryawanHome from './dashboard/KaryawanHome';
import AdminHome from './dashboard/AdminHome';
import WorkPage from './work/WorkPage';
import ClientsPage from './clients/ClientsPage';
import ChatPage from './pages/ChatPage';
import SettingsPage from './pages/SettingsPage';
import EmployeeWarningPage from './pages/EmployeeWarningPage';
import KPIPageV2 from './pages/KPIPageV2';
import ScreenMonitorPage from './monitor/ScreenMonitorPage';
import WorkHoursPage from './pages/WorkHoursPage';
import RekapJobdeskPage from './pages/RekapJobdeskPage';
import BillingPage from './billing/BillingPage';
import StaffOutputMonitorPage from './pages/StaffOutputMonitorPage';
import SuratDJPPage from './djp/SuratDJPPage';
import PenggunaDivisiPage from './pages/PenggunaDivisiPage';
import ActivityTracker from './ActivityTracker';
import WelcomeWorkModal from './WelcomeWorkModal';

const WORKER_ROLES = ['karyawan', 'sdm'];

// Pengingat otomatis menyimpan penanda anti-duplikat "[REM:…]" di pesan
// (lihat lib/scheduler.js). Penanda itu bukan untuk dibaca pengguna.
const cleanMessage = (msg) => String(msg || '').replace(/\s*\[REM:[^\]]*\]/g, '');

const fmtTime = (d) => new Date(d).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });

function fmtElapsed(since) {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(since).getTime()) / 60000));
  return `${Math.floor(mins / 60)} j ${mins % 60} m`;
}

// Status jam kerja yang selalu terlihat — sebelumnya clock-in gagal hanya
// tercatat di console sehingga karyawan tidak tahu jam kerjanya hilang.
function WorkStatus({ state, since, onRetry }) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 60000);
    return () => clearInterval(t);
  }, []);

  if (state === 'saving') {
    return (
      <span className="inline-flex items-center gap-2 rounded-full bg-secondary px-3 py-1.5 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Menyimpan jam masuk…
      </span>
    );
  }
  if (state === 'failed') {
    return (
      <span role="alert" className="inline-flex flex-wrap items-center gap-2 rounded-full border border-[#E9B8B0] bg-[#FDF0EE] py-1 pl-3 pr-1 text-sm text-[#7A1A10]">
        <AlertCircle className="h-4 w-4" aria-hidden="true" />
        Jam masuk belum tersimpan
        <button type="button" onClick={onRetry} className="rounded-full bg-[#1A1D21] px-3 py-1 text-xs font-semibold text-white">
          Coba lagi
        </button>
      </span>
    );
  }
  if (state === 'saved' && since) {
    return (
      <span className="inline-flex items-center gap-2 rounded-full bg-[#E2F0EE] px-3 py-1.5 text-sm text-[#0B4F4A]">
        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
        <span>
          Bekerja sejak {fmtTime(since)} · {fmtElapsed(since)}
          <span className="sr-only">, tercatat di server</span>
        </span>
      </span>
    );
  }
  return null;
}

// Navigasi bawah khusus karyawan di HP (sesuai desain Mobile — Hari Ini)
const MOBILE_TABS = [
  { id: 'home', label: 'Hari Ini', icon: Clock },
  { id: 'jobdesk', label: 'Pekerjaan', icon: CheckSquare },
  { id: 'kpi', label: 'KPI', icon: BarChart3 },
  { id: 'chat', label: 'Pesan', icon: MessageSquare },
];

export default function DashboardApp({ setIsLoggedIn }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [route, setRoute] = useState({ id: 'home', sub: null });
  const [socket, setSocket] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [showNotifications, setShowNotifications] = useState(false);
  const [showJobdeskModal, setShowJobdeskModal] = useState(false);
  const [checkingJobdesks, setCheckingJobdesks] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Jam kerja: 'unknown' (sedang dicek) | 'none' | 'saving' | 'saved' | 'failed'
  const [workState, setWorkState] = useState('unknown');
  const [workStartTime, setWorkStartTime] = useState(null);

  // --- Routing berbasis URL -------------------------------------------------

  const applyPath = useCallback((role) => {
    const { page, sub } = parsePath(window.location.pathname);
    if (!page) {
      window.history.replaceState(null, '', '/');
      setRoute({ id: 'home', sub: null });
      return;
    }
    if (role && !canAccess(page, role)) {
      toast.error('Anda tidak punya akses ke halaman itu');
      window.history.replaceState(null, '', '/');
      setRoute({ id: 'home', sub: null });
      return;
    }
    setRoute({ id: page.id, sub });
  }, []);

  const navigate = useCallback((id, sub = null) => {
    const page = findPage(id);
    if (!page) return;
    const path = pathFor(id, sub);
    if (path !== window.location.pathname) window.history.pushState(null, '', path);
    setRoute({ id: page.id, sub: parsePath(path).sub });
    setMobileMenuOpen(false);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    const onPop = () => applyPath(currentUser?.role);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [applyPath, currentUser?.role]);

  // --- Inisialisasi ---------------------------------------------------------

  useEffect(() => {
    const user = getUser();
    setCurrentUser(user);
    applyPath(user?.role);

    authAPI.getMe().then(userData => {
      setCurrentUser(userData);
    }).catch(err => {
      console.error('Failed to fetch user:', err);
    });

    // Initialize Socket.io with delay to avoid connection spam
    const socketTimer = setTimeout(() => {
      try {
        const socketInstance = initSocket();
        if (socketInstance) {
          setSocket(socketInstance);

          socketInstance.on('notification', (notification) => {
            setNotifications(prev => [notification, ...prev]);
            toast.info(notification.title, { description: cleanMessage(notification.message) });
          });

          // Activity tracking for karyawan/sdm
          if (user && WORKER_ROLES.includes(user.role)) {
            const emitActivity = () => {
              socketInstance.emit('activity:online', {
                userId: user.id,
                page: 'home',
                pageLabel: 'Dashboard'
              });
              socketInstance.emit('monitor:screen-available', { userId: user.id });
            };
            if (socketInstance.connected) {
              emitActivity();
            }
            socketInstance.on('connect', emitActivity);
          }
        }
      } catch (error) {
        console.warn('Socket.io not available, continuing without real-time features');
      }
    }, 1000);

    notificationAPI.getAll().then(data => {
      setNotifications(data.notifications || []);
    }).catch(err => {
      console.error('Failed to fetch notifications:', err);
    });

    // Sudah clock-in sebelumnya (mis. refresh halaman)? Jangan tanya ulang.
    if (user && WORKER_ROLES.includes(user.role)) {
      const today = new Date();
      const yesterday = new Date(Date.now() - 86400000);
      const iso = (d) => d.toLocaleDateString('en-CA');
      workSessionAPI.getSessions({ startDate: iso(yesterday), endDate: iso(today) })
        .then(data => {
          if (data.activeSession) {
            setWorkStartTime(data.activeSession.clock_in);
            setWorkState('saved');
          } else {
            setWorkState('none');
          }
        })
        .catch(() => setWorkState('none'));
    } else {
      setWorkState('none');
    }

    if (user && user.role === 'karyawan') {
      jobdeskAPI.getAll().then(data => {
        const jobdesks = data.jobdesks || [];
        setCheckingJobdesks(false);
        if (jobdesks.length === 0) {
          setShowJobdeskModal(true);
        }
      }).catch(err => {
        console.error('Failed to check jobdesks:', err);
        setCheckingJobdesks(false);
      });
    } else {
      setCheckingJobdesks(false);
    }

    return () => {
      clearTimeout(socketTimer);
      disconnectSocket();
    };
  }, [applyPath]);

  // --- Jam kerja ------------------------------------------------------------

  const saveClockIn = useCallback(async (mood) => {
    setWorkState('saving');
    try {
      const res = await workSessionAPI.clockIn({ mood, source: 'browser' });
      setWorkStartTime(res?.session?.clock_in || new Date().toISOString());
      setWorkState('saved');
    } catch (err) {
      console.error('Clock-in error:', err);
      setWorkStartTime((t) => t || new Date().toISOString());
      setWorkState('failed');
      toast.error('Jam masuk belum tersimpan', {
        description: 'Periksa koneksi internet, lalu tekan "Coba lagi".',
      });
    }
  }, []);

  const handleStartWork = (mood) => {
    const sock = initSocket();
    if (sock?.connected) {
      sock.emit('activity:start-working', { mood });
    } else if (sock) {
      sock.once('connect', () => {
        sock.emit('activity:start-working', { mood });
      });
    }
    saveClockIn(mood);
  };

  const handleLogout = () => {
    removeToken();
    removeUser();
    disconnectSocket();
    window.history.replaceState(null, '', '/');
    setIsLoggedIn(false);
    toast.success('Logout berhasil');
  };

  const unreadCount = notifications.filter(n => !n.read).length;
  const currentPage = useMemo(() => findPage(route.id), [route.id]);

  const blocked = !!(currentUser && currentPage && !canAccess(currentPage, currentUser.role));

  useEffect(() => {
    if (currentUser && currentPage) {
      document.title = `${pageLabel(currentPage, currentUser.role)} · Kolaborasi`;
    }
  }, [currentUser, currentPage]);

  // Peran bisa berubah setelah getMe() — keluarkan dari halaman yang tak diizinkan
  useEffect(() => {
    if (blocked) navigate('home');
  }, [blocked, navigate]);

  const renderPage = () => {
    const user = currentUser;
    const subProps = { sub: route.sub, onSubChange: (s) => navigate(route.id, s) };
    switch (route.id) {
      case 'jobdesk': return <WorkPage user={user} onNavigate={navigate} {...subProps} />;
      case 'klien': return <ClientsPage user={user} onNavigate={navigate} {...subProps} />;
      case 'rekap-jobdesk': return <RekapJobdeskPage user={user} />;
      case 'staff-output': return <StaffOutputMonitorPage user={user} />;
      case 'surat-djp': return <SuratDJPPage user={user} {...subProps} />;
      case 'billing': return <BillingPage user={user} />;
      case 'kpi': return <KPIPageV2 user={user} />;
      case 'work-hours': return <WorkHoursPage user={user} />;
      case 'monitor': return <ScreenMonitorPage user={user} />;
      case 'employee-warnings': return <EmployeeWarningPage user={user} />;
      case 'chat': return <ChatPage user={user} socket={socket} />;
      case 'pengguna': return <PenggunaDivisiPage user={user} {...subProps} />;
      case 'settings': return <SettingsPage user={user} />;
      default:
        return user.role === 'karyawan'
          ? <KaryawanHome user={user} onNavigate={navigate} />
          : <AdminHome user={user} onNavigate={navigate} />;
    }
  };

  if (!currentUser || checkingJobdesks) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <div className="animate-pulse text-muted-foreground">Memuat...</div>
      </div>
    );
  }

  if (blocked) return null;

  const isWorker = WORKER_ROLES.includes(currentUser.role);
  const title = currentPage ? pageLabel(currentPage, currentUser.role) : 'Kolaborasi';
  const sidebar = (
    <AppSidebar
      user={currentUser}
      currentId={route.id}
      onNavigate={navigate}
      onLogout={handleLogout}
    />
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Sidebar tetap di layar besar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r border-border lg:block">
        {sidebar}
      </aside>

      {/* Sidebar sebagai laci di layar kecil */}
      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent side="left" className="w-72 max-w-[85vw] p-0">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          {sidebar}
        </SheetContent>
      </Sheet>

      <div className="lg:pl-64">
        <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur">
          <div className="flex min-h-16 flex-wrap items-center gap-3 px-4 py-2 sm:px-6 lg:px-8">
            <Button
              variant="ghost"
              size="icon"
              className="lg:hidden"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Buka menu"
            >
              <Menu className="h-5 w-5" />
            </Button>
            <h1 className="min-w-0 flex-1 truncate font-display text-lg font-semibold sm:text-xl">{title}</h1>

            {isWorker && (
              <div className="order-last w-full sm:order-none sm:w-auto">
                <WorkStatus state={workState} since={workStartTime} onRetry={() => saveClockIn(null)} />
              </div>
            )}

            <DropdownMenu open={showNotifications} onOpenChange={setShowNotifications}>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="relative"
                  aria-label={unreadCount > 0 ? `Notifikasi, ${unreadCount} belum dibaca` : 'Notifikasi'}
                >
                  <Bell className="h-5 w-5" />
                  {unreadCount > 0 && (
                    <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#B42318] px-1 text-xs text-white">
                      {unreadCount}
                    </span>
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-80">
                <DropdownMenuLabel>Notifikasi</DropdownMenuLabel>
                <DropdownMenuSeparator />
                <div className="max-h-96 overflow-y-auto">
                  {notifications.length === 0 ? (
                    <div className="p-4 text-center text-sm text-muted-foreground">
                      Tidak ada notifikasi
                    </div>
                  ) : (
                    notifications.slice(0, 10).map(notif => (
                      <DropdownMenuItem
                        key={notif.id}
                        className="flex cursor-pointer flex-col items-start p-3"
                        onClick={() => {
                          if (!notif.read) {
                            notificationAPI.markAsRead(notif.id).catch(err => {
                              console.error('Failed to mark as read:', err);
                            });
                            setNotifications(prev =>
                              prev.map(n => n.id === notif.id ? { ...n, read: true } : n)
                            );
                          }
                        }}
                      >
                        <div className="flex w-full items-start justify-between">
                          <p className="text-sm font-semibold">{notif.title}</p>
                          {!notif.read && (
                            <div className="mt-1 h-2 w-2 rounded-full bg-primary" />
                          )}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">{cleanMessage(notif.message)}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {new Date(notif.createdAt).toLocaleString('id-ID')}
                        </p>
                      </DropdownMenuItem>
                    ))
                  )}
                </div>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </header>

        <main className={`p-4 sm:p-6 lg:p-8 ${currentUser.role === 'karyawan' ? 'pb-24 lg:pb-8' : ''}`}>
          {renderPage()}
        </main>
      </div>

      {/* Navigasi bawah untuk karyawan di HP */}
      {currentUser.role === 'karyawan' && (
        <nav aria-label="Menu cepat" className="fixed inset-x-0 bottom-0 z-20 flex border-t border-border bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
          {MOBILE_TABS.map(({ id, label, icon: Icon }) => {
            const on = route.id === id;
            return (
              <a
                key={id}
                href={pathFor(id)}
                onClick={(e) => { e.preventDefault(); navigate(id); }}
                aria-current={on ? 'page' : undefined}
                className={`flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 text-xs ${
                  on ? 'font-semibold text-[#0B4F4A]' : 'text-muted-foreground'
                }`}
              >
                <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
                {label}
              </a>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex min-h-[56px] flex-1 flex-col items-center justify-center gap-1 text-xs text-muted-foreground"
          >
            <Menu className="h-[22px] w-[22px]" aria-hidden="true" />
            Lainnya
          </button>
        </nav>
      )}

      {/* Jobdesk Modal untuk Karyawan */}
      {currentUser.role === 'karyawan' && (
        <Dialog open={showJobdeskModal} onOpenChange={setShowJobdeskModal}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Selamat Datang!</DialogTitle>
              <DialogDescription>
                Anda belum memiliki pekerjaan. Silakan hubungi pengurus atau admin untuk mendapatkan pekerjaan Anda.
              </DialogDescription>
            </DialogHeader>
            <div className="mt-4 flex justify-end space-x-2">
              <Button onClick={() => setShowJobdeskModal(false)}>
                Mengerti
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      )}

      {/* Modal mulai kerja — hanya bila belum ada sesi kerja terbuka */}
      {isWorker && workState === 'none' && (
        <WelcomeWorkModal user={currentUser} onStartWork={handleStartWork} />
      )}

      <ActivityTracker user={currentUser} currentPage={route.id} pageLabel={title} />
    </div>
  );
}
