'use client';

import PageTabs from '@/components/PageTabs';
import SP2DKPage from './SP2DKPage';
import WarningLettersPage from './WarningLettersPage';

const TABS = [
  { id: 'sp2dk', label: 'SP2DK' },
  { id: 'teguran', label: 'Surat Teguran' },
];

// Surat dari kantor pajak untuk klien: SP2DK + Surat Teguran DJP dalam satu tempat.
export default function SuratDJPPage({ user, sub, onSubChange }) {
  const active = TABS.some((t) => t.id === sub) ? sub : 'sp2dk';
  return (
    <div>
      <PageTabs tabs={TABS} active={active} onChange={onSubChange} label="Jenis surat DJP" />
      {active === 'sp2dk' ? <SP2DKPage user={user} /> : <WarningLettersPage user={user} />}
    </div>
  );
}
