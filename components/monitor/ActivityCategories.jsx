'use client';

// Pengaturan kategori aplikasi & situs (desain canvas "Pengaturan — kategori").

import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { activityAPI } from '@/lib/api';
import { CATS, field } from './activity-common';

const LISTS = [
  ['work', 'Dihitung sebagai waktu produktif.'],
  ['fun', 'Dijumlahkan per situs; masuk “Kejadian penting” bila ≥ 5 menit.'],
  ['neutral', 'Bisa kerja, bisa pribadi. Tidak dihitung kerja maupun hiburan.'],
];
const TITLES = { work: 'Kerja', fun: 'Hiburan & media sosial', neutral: 'Netral' };

function Keywords({ items, onRemove, label }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.length === 0 && <span className="text-sm text-muted-foreground">Kosong</span>}
      {items.map((kw) => (
        <span key={kw} className="inline-flex items-center gap-1 rounded-full border border-border bg-white py-1 pl-3 pr-1 text-sm">
          {kw}
          <button type="button" aria-label={`Hapus ${kw} dari ${label}`} onClick={() => onRemove(kw)}
            className="flex h-7 w-7 items-center justify-center rounded-full text-base text-muted-foreground hover:bg-secondary hover:text-foreground">×</button>
        </span>
      ))}
    </div>
  );
}

export default function ActivityCategories() {
  const [s, setS] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [kw, setKw] = useState('');
  const [kat, setKat] = useState('fun');
  const [priv, setPriv] = useState('');

  useEffect(() => {
    activityAPI.getSettings().then((r) => setS(r.settings)).catch((e) => toast.error(e.message || 'Gagal memuat pengaturan'));
  }, []);

  const update = (patch) => { setS((x) => ({ ...x, ...patch })); setDirty(true); };

  const add = (e) => {
    e.preventDefault();
    const v = kw.trim();
    if (!v) return;
    // satu kata kunci hanya di satu kategori
    const lower = v.toLowerCase();
    const strip = (list) => list.filter((x) => x.toLowerCase() !== lower);
    update({ work: strip(s.work), fun: strip(s.fun), neutral: strip(s.neutral), [kat]: [...strip(s[kat]), v] });
    setKw('');
  };

  const addPrivate = (e) => {
    e.preventDefault();
    const v = priv.trim();
    if (!v || s.privateKeywords.some((x) => x.toLowerCase() === v.toLowerCase())) return setPriv('');
    update({ privateKeywords: [...s.privateKeywords, v] });
    setPriv('');
  };

  const save = async () => {
    setSaving(true);
    try {
      const r = await activityAPI.saveSettings(s);
      setS(r.settings);
      setDirty(false);
      toast.success('Pengaturan disimpan. Berlaku juga untuk data hari-hari sebelumnya.');
    } catch (e) {
      toast.error(e.message || 'Gagal menyimpan');
    } finally {
      setSaving(false);
    }
  };

  if (!s) return <p className="text-sm text-muted-foreground">Memuat pengaturan…</p>;

  return (
    <div>
      <p className="max-w-3xl text-[15px] text-[#4A4F57]">
        Agent membaca nama aplikasi dan judul tab browser yang sedang tampil. Kata kunci di bawah menentukan kategorinya
        (dicocokkan di awal kata, huruf besar/kecil tidak berpengaruh). Yang tidak cocok dengan kata kunci mana pun masuk <b>Netral</b>.
      </p>

      <form className="mt-5 flex flex-wrap items-end gap-2.5" onSubmit={add} aria-label="Tambah kata kunci">
        <div className="min-w-[220px] flex-[2_1_260px]">
          <label htmlFor="ak-kw" className="mb-1.5 block text-sm font-semibold">Kata kunci</label>
          <input id="ak-kw" className={`${field} w-full`} value={kw} onChange={(e) => setKw(e.target.value)} placeholder="mis. netflix, shopee, e-faktur" />
        </div>
        <div className="flex-[1_1_160px]">
          <label htmlFor="ak-kat" className="mb-1.5 block text-sm font-semibold">Kategori</label>
          <select id="ak-kat" className={`${field} w-full`} value={kat} onChange={(e) => setKat(e.target.value)}>
            <option value="fun">Hiburan</option>
            <option value="work">Kerja</option>
            <option value="neutral">Netral</option>
          </select>
        </div>
        <Button type="submit" className="min-h-[44px]">Tambah</Button>
      </form>

      <div className="mt-5 flex flex-wrap items-start gap-4">
        {LISTS.map(([k, hint]) => (
          <section key={k} className={`min-w-0 flex-[1_1_280px] rounded-[14px] border bg-card px-5 py-4 ${k === 'fun' ? 'border-[#F0C9A8]' : 'border-border'}`} aria-label={TITLES[k]}>
            <h2 className="flex items-center gap-2 text-lg font-semibold"><i className="inline-block h-3 w-3 rounded-[3px]" style={{ background: CATS[k].color }} />{TITLES[k]}</h2>
            <p className="mb-3 mt-1 text-[13px] text-muted-foreground">{hint}</p>
            <Keywords items={s[k]} label={TITLES[k]} onRemove={(x) => update({ [k]: s[k].filter((y) => y !== x) })} />
          </section>
        ))}
      </div>

      <section className="mt-4 max-w-4xl rounded-[14px] border border-border bg-card px-5 py-5" aria-label="Aturan pencatatan">
        <h2 className="text-lg font-semibold">Aturan pencatatan</h2>
        <div className="mt-3 flex flex-wrap gap-4">
          <div className="flex-[1_1_200px]">
            <label htmlFor="ak-lim" className="mb-1.5 block text-sm font-semibold">Batas wajar hiburan per hari</label>
            <select id="ak-lim" className={`${field} w-full`} value={s.funLimitMin} onChange={(e) => update({ funLimitMin: Number(e.target.value) })}>
              {[0, 15, 30, 45, 60, 90].map((m) => <option key={m} value={m}>{m === 0 ? 'Tanpa batas' : `${m} menit`}</option>)}
            </select>
          </div>
          <div className="flex-[1_1_200px]">
            <p className="mb-1.5 text-sm font-semibold">Dianggap idle setelah</p>
            <p className="flex min-h-[44px] items-center text-[15px] text-[#4A4F57]">2 menit tanpa keyboard &amp; mouse</p>
          </div>
        </div>

        <label className="mt-4 flex items-start gap-2.5 text-sm">
          <input type="checkbox" className="mt-0.5 h-[18px] w-[18px] accent-[#0F766E]" checked={s.maskPrivate} onChange={(e) => update({ maskPrivate: e.target.checked })} />
          <span><b>Jangan simpan judul tab perbankan &amp; kesehatan</b><br />
            <span className="text-muted-foreground">Hanya durasinya yang tercatat, judulnya diganti “(pribadi)” sejak disimpan.</span></span>
        </label>
        {s.maskPrivate && (
          <div className="ml-7 mt-3">
            <Keywords items={s.privateKeywords} label="kata kunci pribadi" onRemove={(x) => update({ privateKeywords: s.privateKeywords.filter((y) => y !== x) })} />
            <form className="mt-2 flex gap-2" onSubmit={addPrivate}>
              <label className="flex-1"><span className="sr-only">Kata kunci pribadi</span>
                <input className={`${field} w-full`} value={priv} onChange={(e) => setPriv(e.target.value)} placeholder="Tambah kata kunci pribadi" /></label>
              <Button type="submit" variant="outline" className="min-h-[44px]">Tambah</Button>
            </form>
          </div>
        )}
        <p className="mt-4 text-[13px] text-muted-foreground">Pencatatan hanya berjalan selama karyawan login di Desktop Agent (clock-in). Data disimpan 90 hari.</p>
      </section>

      <div className="sticky bottom-0 mt-5 flex items-center gap-3 border-t border-border bg-background/95 py-3 backdrop-blur">
        <Button onClick={save} disabled={!dirty || saving}>{saving ? 'Menyimpan…' : 'Simpan pengaturan'}</Button>
        {dirty && <span className="text-sm text-[#7A4100]">Ada perubahan yang belum disimpan</span>}
      </div>
    </div>
  );
}
