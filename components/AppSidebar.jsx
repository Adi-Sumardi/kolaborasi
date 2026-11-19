'use client';

import { LogOut } from 'lucide-react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { navFor, pageIcon, pageLabel, pathFor, ROLE_LABELS } from '@/lib/navigation';

/**
 * Sidebar berlabel, dikelompokkan per pekerjaan, disaring per peran.
 * Item adalah <a href> sungguhan (bisa dibuka di tab baru); klik biasa
 * ditangani client-side lewat onNavigate.
 */
export default function AppSidebar({ user, currentId, onNavigate, onLogout, badges = {} }) {
  const groups = navFor(user.role);

  const handleClick = (e, id) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return; // biarkan buka tab baru
    e.preventDefault();
    onNavigate(id);
  };

  return (
    <div className="flex h-full flex-col bg-[#FBFAF7]">
      <div className="flex items-center gap-2.5 px-5 pt-6 pb-4">
        <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary font-display text-[15px] font-bold text-primary-foreground">
          K
        </div>
        <span className="font-display text-[17px] font-semibold text-foreground">Kolaborasi</span>
      </div>

      <nav aria-label="Menu utama" className="flex-1 overflow-y-auto px-3 pb-4">
        {groups.map(({ group, items }) => (
          <div key={group || 'utama'}>
            {group && (
              <p className="mx-3 mt-5 mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {group}
              </p>
            )}
            <ul className="space-y-0.5">
              {items.map((page) => {
                const Icon = pageIcon(page, user.role);
                const active = currentId === page.id;
                const badge = badges[page.id];
                return (
                  <li key={page.id}>
                    <a
                      href={pathFor(page.id)}
                      onClick={(e) => handleClick(e, page.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`flex min-h-[42px] items-center gap-2.5 rounded-lg px-3 text-[15px] transition-colors ${
                        active
                          ? 'bg-[#E2F0EE] font-semibold text-[#0B4F4A]'
                          : 'text-[#3A3F46] hover:bg-secondary hover:text-foreground'
                      }`}
                    >
                      <Icon className="h-[18px] w-[18px] flex-none" aria-hidden="true" />
                      <span className="flex-1 truncate">{pageLabel(page, user.role)}</span>
                      {badge ? (
                        <span className="rounded-full bg-[#FCE7C8] px-2 py-px text-xs font-semibold text-[#7A4100]">
                          {badge}
                        </span>
                      ) : null}
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="flex items-center gap-2 border-t border-border p-3">
        <a
          href={pathFor('settings')}
          onClick={(e) => handleClick(e, 'settings')}
          className={`flex min-w-0 flex-1 items-center gap-2.5 rounded-lg p-2 hover:bg-secondary ${
            currentId === 'settings' ? 'bg-secondary' : ''
          }`}
        >
          <Avatar className="h-9 w-9">
            <AvatarImage src={user.profilePhoto} alt="" />
            <AvatarFallback className="bg-[#D9E8E5] text-sm font-semibold text-[#0B4F4A]">
              {user.name?.charAt(0).toUpperCase() || 'U'}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-foreground">{user.name}</p>
            <p className="truncate text-xs text-muted-foreground">{ROLE_LABELS[user.role] || user.role} · Pengaturan</p>
          </div>
        </a>
        <button
          type="button"
          onClick={onLogout}
          aria-label="Keluar"
          title="Keluar"
          className="flex h-10 w-10 flex-none items-center justify-center rounded-lg text-muted-foreground hover:bg-secondary hover:text-[#7A1A10]"
        >
          <LogOut className="h-[18px] w-[18px]" />
        </button>
      </div>
    </div>
  );
}
