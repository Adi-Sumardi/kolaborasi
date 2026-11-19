'use client';

import { isUuid } from '@/components/work/common';
import ClientList from './ClientList';
import ClientDetail from './ClientDetail';

// /klien → daftar, /klien/<id> → detail (kalender kewajiban pajak)
export default function ClientsPage({ user, sub, onNavigate }) {
  if (isUuid(sub)) return <ClientDetail key={sub} id={sub} user={user} onNavigate={onNavigate} />;
  return <ClientList user={user} onNavigate={onNavigate} />;
}
