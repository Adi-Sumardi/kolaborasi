'use client';

import PageTabs from '@/components/PageTabs';
import UserManagementPage from './UserManagementPage';
import DivisionPage from './DivisionPage';

// Hak akses sama dengan menu lama: SDM hanya mengelola divisi.
const TABS = [
  { id: 'pengguna', label: 'Pengguna', roles: ['super_admin', 'owner', 'pengurus'] },
  { id: 'divisi', label: 'Divisi', roles: ['super_admin', 'owner', 'pengurus', 'sdm'] },
];

export default function PenggunaDivisiPage({ user, sub, onSubChange }) {
  const tabs = TABS.filter((t) => t.roles.includes(user.role));
  const active = tabs.some((t) => t.id === sub) ? sub : tabs[0]?.id;

  return (
    <div>
      {tabs.length > 1 && (
        <PageTabs tabs={tabs} active={active} onChange={onSubChange} label="Pengguna dan divisi" />
      )}
      {active === 'pengguna' ? <UserManagementPage user={user} /> : <DivisionPage user={user} />}
    </div>
  );
}
