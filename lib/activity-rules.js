// Aturan kategori Aktivitas PC (Desktop Agent). Dipakai server.js (masking judul
// pribadi saat disimpan) dan API (lib/activity.js) — CommonJS supaya bisa
// di-require keduanya, sama seperti lib/task-deadline-rule.js.
//
// Agent hanya tahu nama aplikasi + judul jendela depan. Untuk browser, judul
// jendela = judul tab aktif, mis. "Highlight bola - YouTube - Google Chrome";
// bagian terakhir sebelum nama browser dianggap nama situs.

const DEFAULT_ACTIVITY_SETTINGS = {
  work: ['Excel', 'Word', 'PowerPoint', 'Coretax', 'DJP Online', 'pajak.go.id', 'e-Faktur', 'e-Bupot', 'Kolaborasi', 'KKP Anwar', 'Accurate', 'Zahir', 'Acrobat', 'PDF'],
  fun: ['YouTube', 'TikTok', 'Instagram', 'Facebook', 'Netflix', 'Twitter', 'Shopee', 'Tokopedia', 'Lazada', 'Steam', 'Spotify', 'Vidio', 'Twitch'],
  neutral: ['WhatsApp', 'Gmail', 'Outlook', 'File Explorer', 'Google Search', 'Telegram'],
  funLimitMin: 30,
  maskPrivate: true,
  privateKeywords: ['bank', 'BCA', 'KlikBCA', 'myBCA', 'Livin', 'BRImo', 'Mandiri', 'BRI', 'BNI', 'BPJS', 'klinik', 'rumah sakit', 'dokter'],
};

const BROWSER_RE = /chrome|edge|firefox|opera|brave|safari|browser|vivaldi|arc$/i;
const BROWSER_SUFFIX_RE = /^(google chrome|microsoft edge|mozilla firefox|firefox|opera|brave|safari|vivaldi|arc|chromium)$/i;
const PROFILE_RE = /^(personal|pribadi|work|kerja|profile \d+|profil \d+|inprivate|incognito|penyamaran)$/i;
const MAX_LIST = 200;

const cleanList = (v) => [...new Set((Array.isArray(v) ? v : [])
  .map((x) => String(x || '').replace(/\s+/g, ' ').trim().slice(0, 60))
  .filter(Boolean))].slice(0, MAX_LIST);

/** Gabungkan nilai tersimpan dengan bawaan + bersihkan input */
function normalizeActivitySettings(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const d = DEFAULT_ACTIVITY_SETTINGS;
  const lim = Number(r.funLimitMin);
  return {
    work: r.work ? cleanList(r.work) : d.work,
    fun: r.fun ? cleanList(r.fun) : d.fun,
    neutral: r.neutral ? cleanList(r.neutral) : d.neutral,
    funLimitMin: Number.isFinite(lim) && lim >= 0 && lim <= 600 ? Math.round(lim) : d.funLimitMin,
    maskPrivate: r.maskPrivate === undefined ? d.maskPrivate : !!r.maskPrivate,
    privateKeywords: r.privateKeywords ? cleanList(r.privateKeywords) : d.privateKeywords,
  };
}

function matchKeyword(text, list) {
  if (!text) return null;
  const t = text.toLowerCase();
  for (const kw of list) {
    const k = kw.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Harus di awal kata ("Word" cocok "Microsoft Word", bukan "Password");
    // kata kunci pendek (BCA, BRI) harus kata utuh.
    const re = new RegExp(`(^|[^a-z0-9])${k}${kw.length <= 3 ? '([^a-z0-9]|$)' : ''}`, 'i');
    if (re.test(t)) return kw;
  }
  return null;
}

const isBrowser = (app) => BROWSER_RE.test(String(app || ''));

/** "Video - YouTube - Google Chrome" → { site: 'YouTube', page: 'Video' } */
function splitBrowserTitle(title) {
  const parts = String(title || '').replace(/​/g, '').split(/\s+[-—–|]\s+/).map((x) => x.trim()).filter(Boolean);
  while (parts.length && (BROWSER_SUFFIX_RE.test(parts[parts.length - 1]) || PROFILE_RE.test(parts[parts.length - 1]))) parts.pop();
  if (parts.length === 0) return { site: '', page: '' };
  if (parts.length === 1) return { site: parts[0], page: parts[0] };
  return { site: parts[parts.length - 1], page: parts.slice(0, -1).join(' - ') };
}

function isPrivateTitle(title, settings) {
  const s = settings || DEFAULT_ACTIVITY_SETTINGS;
  return !!(s.maskPrivate && matchKeyword(title, s.privateKeywords));
}

/**
 * @returns {{category: 'work'|'fun'|'neutral', label: string, page: string, browser: boolean}}
 */
function categorize(app, title, settings) {
  const s = settings || DEFAULT_ACTIVITY_SETTINGS;
  const appName = String(app || '').trim() || 'Tidak diketahui';
  const browser = isBrowser(appName);
  if (isPrivateTitle(title, s)) return { category: 'neutral', label: 'Situs/aplikasi pribadi', page: '(pribadi)', browser };

  const order = [['fun', s.fun], ['work', s.work], ['neutral', s.neutral]];
  const probe = (text) => {
    for (const [cat, list] of order) {
      const kw = matchKeyword(text, list);
      if (kw) return { category: cat, kw };
    }
    return null;
  };

  if (browser) {
    const { site, page } = splitBrowserTitle(title);
    // Nama situs dulu (supaya "Tutorial Coretax - YouTube" tetap YouTube), lalu judul lengkap
    const hit = probe(site) || probe(title);
    if (hit) return { category: hit.category, label: hit.kw, page: page || site, browser };
    return { category: 'neutral', label: (site || appName).slice(0, 60), page, browser };
  }
  const hit = probe(appName) || probe(title);
  if (hit) return { category: hit.category, label: hit.kw, page: String(title || ''), browser };
  return { category: 'neutral', label: appName.slice(0, 60), page: String(title || ''), browser };
}

module.exports = {
  DEFAULT_ACTIVITY_SETTINGS,
  normalizeActivitySettings,
  categorize,
  isPrivateTitle,
  isBrowser,
  splitBrowserTitle,
};
