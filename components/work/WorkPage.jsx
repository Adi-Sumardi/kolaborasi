'use client';

import { isUuid } from './common';
import WorkList from './WorkList';
import WorkDetail from './WorkDetail';

// /pekerjaan            → daftar
// /pekerjaan/selesai    → daftar, filter selesai (karyawan)
// /pekerjaan/catatan    → catatan pribadi (dulu menu To-Do)
// /pekerjaan/<id>       → detail pekerjaan (bisa dibagikan lewat link)
export default function WorkPage({ user, sub, onSubChange, onNavigate }) {
  if (isUuid(sub)) {
    return <WorkDetail key={sub} id={sub} user={user} onNavigate={onNavigate} />;
  }
  return <WorkList user={user} sub={sub} onSubChange={onSubChange} onNavigate={onNavigate} />;
}
