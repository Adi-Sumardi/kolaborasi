'use client';

// Monitor Layar: layar langsung + Aktivitas PC (per karyawan, rekap tim, kategori).
// Tab tersinkron dengan URL: /monitor-layar, /monitor-layar/aktivitas, /rekap, /kategori

import { useEffect, useState } from 'react';
import PageTabs from '@/components/PageTabs';
import { userAPI } from '@/lib/api';
import ScreenMonitorPage from './ScreenMonitorPage';
import ActivityDay from './ActivityDay';
import ActivityTeam from './ActivityTeam';
import ActivityCategories from './ActivityCategories';
import { todayWib } from './activity-common';

const TABS = [
  { id: 'langsung', label: 'Layar langsung' },
  { id: 'aktivitas', label: 'Aktivitas PC' },
  { id: 'rekap', label: 'Rekap tim' },
  { id: 'kategori', label: 'Kategori' },
];

export default function MonitorPage({ user, sub, onSubChange }) {
  const tab = TABS.some((t) => t.id === sub) ? sub : 'langsung';
  const [people, setPeople] = useState([]);
  const [pick, setPick] = useState({ userId: null, date: todayWib() });

  useEffect(() => {
    userAPI.getAll()
      .then((r) => {
        const list = (r.users || []).filter((u) => ['karyawan', 'sdm'].includes(u.role) && u.isActive !== false)
          .sort((a, b) => a.name.localeCompare(b.name));
        setPeople(list);
        setPick((p) => (p.userId ? p : { ...p, userId: list[0]?.id || null }));
      })
      .catch(() => setPeople([]));
  }, []);

  const go = (id) => onSubChange(id === 'langsung' ? null : id);

  return (
    <div className="mx-auto max-w-7xl">
      <PageTabs tabs={TABS} active={tab} onChange={go} label="Monitor" />
      {tab === 'langsung' && <ScreenMonitorPage user={user} />}
      {tab === 'aktivitas' && <ActivityDay people={people} userId={pick.userId} date={pick.date} onChange={setPick} />}
      {tab === 'rekap' && (
        <ActivityTeam
          onOpenPerson={(userId, date) => { setPick({ userId, date }); go('aktivitas'); }}
          onOpenSettings={() => go('kategori')}
        />
      )}
      {tab === 'kategori' && <ActivityCategories />}
    </div>
  );
}
