/* =========================================================
   RYAN FINANCE - Core Application Logic (PWA + Firebase Sync)
   ========================================================= */

import {
  watchAuth,
  loginWithGoogle,
  logoutGoogle,
  saveFinanceSnapshot,
  subscribeFinanceSnapshot
} from "./firebase-sync.js";

const STORAGE_KEYS = {
  TRANSAKSI: "ryan_finance_v2_transaksi",
  CATATAN: "ryan_finance_v2_catatan",
  HUTANG_PIUTANG: "ryan_finance_v2_hutang_piutang",
  RIWAYAT_KALK: "ryan_finance_v2_riwayat_kalk",
  KATEGORI_CUSTOM: "ryan_finance_v2_kategori_custom",
  BUDGET_BULANAN: "ryan_finance_v2_budget_bulanan",
  PROFIL: "ryan_finance_v2_profil",
  PENGATURAN: "ryan_finance_v2_pengaturan",
  PIN_HASH: "ryan_finance_v2_pin_hash",
  TERAKHIR_EKSPOR: "ryan_finance_v2_terakhir_ekspor",
  DUKUNGAN_LOG: "ryan_finance_v2_dukungan_log"
};

const KATEGORI_DEFAULT = {
  pengeluaran: [
    "Makanan & Minuman",
    "Transportasi",
    "Belanja Bulanan",
    "Tagihan & Utilitas",
    "Kesehatan",
    "Hiburan & Gaya Hidup",
    "Pendidikan",
    "Lainnya"
  ],
  pemasukan: [
    "Gaji Utama",
    "Bonus & THR",
    "Usaha / Freelance",
    "Hadiah / Pemberian",
    "Investasi",
    "Lainnya"
  ]
};

const state = {
  halamanAktif: "page-beranda",
  transaksi: [],
  catatan: [],
  hutangPiutang: [],
  riwayatKalkulator: [],
  kategoriCustom: { pengeluaran: [], pemasukan: [] },
  budgetBulanan: 0,
  profil: { nama: "", tujuan: "" },
  pengaturan: {
    sembunyiSaldoDefault: true,
    saldoTersembunyiSaatIni: true,
    temaTerang: false,
    fontBesar: false,
    reducedMotion: false,
    hapticAktif: true,
    autolockMenit: 0
  },
  pinHash: "",
  terkunci: false,
  lastActivityTs: Date.now(),
  terakhirEkspor: "",
  dukunganLog: [],

  // Cloud Sync (Firebase)
  currentUser: null,
  unsubscribeCloud: null,
  isApplyingCloudSnapshot: false,
  cloudSyncTimer: null,
  cloudStatus: "Offline",

  // Filter & UI sementara
  periodeAktif: "semua",
  jenisFilterAktif: "semua",
  kategoriFilterAktif: "",
  sortTransaksiAktif: "terbaru",
  nominalMinFilter: null,
  nominalMaxFilter: null,
  kataKunciTransaksi: "",
  kataKunciCatatan: "",
  kataKunciHutang: "",
  filterHpAktif: "semua",
  diagramJenisAktif: "keluar",
  editTransaksiId: null,
  panelCatatanTerbuka: null,
  konversiTerbuka: false,
  pengaturanTerbuka: false,

  // Kalkulator
  kalkExpr: "",
  kalkDisplay: "0",
  kalkJustEvaluated: false,

  // Voice
  recognition: null,
  isListening: false,
  voiceDraft: {
    nominal: 0,
    jenis: "pengeluaran",
    kategori: "Makanan & Minuman",
    keterangan: ""
  },

  // Service Worker update
  waitingWorker: null
};

let confirmResolver = null;
let lastScrollY = window.scrollY;

/* =========================================================
   UTILITAS UMUM, FORMAT & KEAMANAN
   ========================================================= */
function formatRupiah(angka) {
  const n = Number(angka);
  if (!Number.isFinite(n)) return "Rp0";
  const sign = n < 0 ? "-" : "";
  const absFormatted = Math.round(Math.abs(n)).toLocaleString("id-ID");
  return `${sign}Rp${absFormatted}`;
}

function escapeHtml(teks) {
  return String(teks ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function highlightText(teks, query) {
  const cleanText = escapeHtml(teks);
  const q = String(query || "").trim();
  if (!q) return cleanText;
  const escapedQuery = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const regex = new RegExp(`(${escapedQuery})`, "gi");
  return cleanText.replace(regex, '<mark class="highlight-cari">$1</mark>');
}

function formatTanggalSingkat(ts) {
  const d = new Date(Number(ts) || Date.now());
  return d.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

function formatHariTanggalGrup(ts) {
  const d = new Date(Number(ts) || Date.now());
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  if (sameDay(d, today)) return `Hari Ini • ${formatTanggalSingkat(ts)}`;
  if (sameDay(d, yesterday)) return `Kemarin • ${formatTanggalSingkat(ts)}`;
  return d.toLocaleDateString("id-ID", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric"
  });
}

function isSameDay(tsA, tsB) {
  const a = new Date(Number(tsA));
  const b = new Date(Number(tsB));
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function triggerHaptic(pattern = 18) {
  if (!state.pengaturan.hapticAktif) return;
  if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
    try {
      navigator.vibrate(pattern);
    } catch (_) {}
  }
}

function showToast(pesan, tipe = "info") {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const el = document.createElement("div");
  el.className = `toast ${tipe === "sukses" ? "toast-sukses" : tipe === "error" ? "toast-error" : ""}`;
  el.textContent = pesan;
  container.appendChild(el);

  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transform = "translateY(-8px)";
    el.style.transition = "opacity 0.2s ease, transform 0.2s ease";
    setTimeout(() => el.remove(), 220);
  }, 2600);
}

function bukaKonfirmasi(judul, pesan, labelLanjut = "Ya, Lanjutkan") {
  return new Promise((resolve) => {
    confirmResolver = resolve;
    const modal = document.getElementById("confirm-modal");
    document.getElementById("confirm-modal-title").textContent = judul;
    document.getElementById("confirm-modal-message").textContent = pesan;
    document.getElementById("btn-confirm-lanjut").textContent = labelLanjut;
    modal.classList.remove("tersembunyi");
    triggerHaptic([15, 25]);
  });
}

function tutupKonfirmasi(hasil) {
  const modal = document.getElementById("confirm-modal");
  modal.classList.add("tersembunyi");
  if (typeof confirmResolver === "function") {
    const fn = confirmResolver;
    confirmResolver = null;
    fn(Boolean(hasil));
  }
}

/* =========================================================
   STORAGE, QUOTA GUARD & CLOUD SYNC
   ========================================================= */
function bacaStorage(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null || raw === undefined) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch (_) {
    return fallback;
  }
}

function simpanKeStorage(key, value, skipCloud = false) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    perbaruiInfoPenyimpanan();
    if (!skipCloud && !state.isApplyingCloudSnapshot) {
      jadwalkanSinkronCloud();
    }
    return true;
  } catch (err) {
    if (err && (err.name === "QuotaExceededError" || err.code === 22)) {
      showToast("Penyimpanan penuh! Ekspor cadangan JSON dan hapus data lama.", "error");
      perbaruiInfoPenyimpanan(true);
    } else {
      showToast("Gagal menyimpan data ke penyimpanan lokal.", "error");
    }
    return false;
  }
}

function perbaruiBadgeCloud(statusText, tipe = "netral") {
  state.cloudStatus = statusText;
  const headerBadge = document.getElementById("cloud-sync-status");
  const authBadge = document.getElementById("firebase-auth-badge");
  const infoEl = document.getElementById("firebase-user-info");
  const btnLogin = document.getElementById("btn-firebase-login");
  const btnLogout = document.getElementById("btn-firebase-logout");

  if (headerBadge) {
    headerBadge.textContent = statusText;
    headerBadge.className = tipe === "aksen" ? "badge-aksen" : "badge-netral";
  }

  if (state.currentUser) {
    if (authBadge) {
      authBadge.textContent = "Cloud Aktif";
      authBadge.className = "badge-aksen";
    }
    if (infoEl) {
      infoEl.textContent = `Masuk sebagai ${state.currentUser.email || state.currentUser.displayName || "Akun Google"}`;
    }
    if (btnLogin) btnLogin.classList.add("tersembunyi");
    if (btnLogout) btnLogout.classList.remove("tersembunyi");
  } else {
    if (authBadge) {
      authBadge.textContent = "Lokal";
      authBadge.className = "badge-netral";
    }
    if (infoEl) {
      infoEl.textContent = "Belum login — data tersimpan lokal (offline-first).";
    }
    if (btnLogin) btnLogin.classList.remove("tersembunyi");
    if (btnLogout) btnLogout.classList.add("tersembunyi");
  }
}

function buildCloudPayload() {
  return {
    transaksi: state.transaksi,
    catatan: state.catatan,
    hutangPiutang: state.hutangPiutang,
    riwayatKalkulator: state.riwayatKalkulator,
    kategoriCustom: state.kategoriCustom,
    budgetBulanan: state.budgetBulanan,
    profil: state.profil,
    clientUpdatedAt: Date.now()
  };
}

function jadwalkanSinkronCloud() {
  if (!state.currentUser) return;
  if (state.cloudSyncTimer) clearTimeout(state.cloudSyncTimer);
  perbaruiBadgeCloud("Syncing...", "netral");

  state.cloudSyncTimer = setTimeout(async () => {
    try {
      await saveFinanceSnapshot(state.currentUser.uid, buildCloudPayload());
      perbaruiBadgeCloud("Cloud OK", "aksen");
    } catch (_) {
      perbaruiBadgeCloud("Pending", "netral");
    }
  }, 550);
}

function terapkanSnapshotCloud(cloudData) {
  if (!cloudData || typeof cloudData !== "object") return;
  state.isApplyingCloudSnapshot = true;

  try {
    if (Array.isArray(cloudData.transaksi)) {
      state.transaksi = cloudData.transaksi;
      simpanKeStorage(STORAGE_KEYS.TRANSAKSI, state.transaksi, true);
    }
    if (Array.isArray(cloudData.catatan)) {
      state.catatan = cloudData.catatan;
      simpanKeStorage(STORAGE_KEYS.CATATAN, state.catatan, true);
    }
    if (Array.isArray(cloudData.hutangPiutang)) {
      state.hutangPiutang = cloudData.hutangPiutang;
      simpanKeStorage(STORAGE_KEYS.HUTANG_PIUTANG, state.hutangPiutang, true);
    }
    if (Array.isArray(cloudData.riwayatKalkulator)) {
      state.riwayatKalkulator = cloudData.riwayatKalkulator;
      simpanKeStorage(STORAGE_KEYS.RIWAYAT_KALK, state.riwayatKalkulator, true);
    }
    if (cloudData.kategoriCustom && typeof cloudData.kategoriCustom === "object") {
      state.kategoriCustom = {
        pengeluaran: Array.isArray(cloudData.kategoriCustom.pengeluaran) ? cloudData.kategoriCustom.pengeluaran : [],
        pemasukan: Array.isArray(cloudData.kategoriCustom.pemasukan) ? cloudData.kategoriCustom.pemasukan : []
      };
      simpanKeStorage(STORAGE_KEYS.KATEGORI_CUSTOM, state.kategoriCustom, true);
    }
    if (typeof cloudData.budgetBulanan === "number") {
      state.budgetBulanan = Number(cloudData.budgetBulanan) || 0;
      simpanKeStorage(STORAGE_KEYS.BUDGET_BULANAN, state.budgetBulanan, true);
    }
    if (cloudData.profil && typeof cloudData.profil === "object") {
      state.profil = {
        nama: String(cloudData.profil.nama || ""),
        tujuan: String(cloudData.profil.tujuan || "")
      };
      simpanKeStorage(STORAGE_KEYS.PROFIL, state.profil, true);
    }

    renderSemua();
  } finally {
    state.isApplyingCloudSnapshot = false;
  }
}

function inisialisasiFirebaseSync() {
  perbaruiBadgeCloud(navigator.onLine ? "Lokal" : "Offline", "netral");

  watchAuth((user) => {
    state.currentUser = user || null;

    if (state.unsubscribeCloud) {
      state.unsubscribeCloud();
      state.unsubscribeCloud = null;
    }

    if (!user) {
      perbaruiBadgeCloud(navigator.onLine ? "Lokal" : "Offline", "netral");
      return;
    }

    perbaruiBadgeCloud("Syncing...", "netral");

    state.unsubscribeCloud = subscribeFinanceSnapshot(
      user.uid,
      (cloudData) => {
        if (cloudData) {
          terapkanSnapshotCloud(cloudData);
          perbaruiBadgeCloud("Cloud OK", "aksen");
        } else if (state.transaksi.length || state.catatan.length || state.hutangPiutang.length) {
          saveFinanceSnapshot(user.uid, buildCloudPayload())
            .then(() => perbaruiBadgeCloud("Cloud OK", "aksen"))
            .catch(() => perbaruiBadgeCloud("Pending", "netral"));
        } else {
          perbaruiBadgeCloud("Cloud OK", "aksen");
        }
      },
      () => {
        perbaruiBadgeCloud("Offline", "netral");
      }
    );
  });
}

function hitungUkuranStorageBytes() {
  let totalChars = 0;
  try {
    Object.values(STORAGE_KEYS).forEach((k) => {
      const val = localStorage.getItem(k);
      if (val) totalChars += k.length + val.length;
    });
  } catch (_) {}
  return totalChars * 2;
}

function perbaruiInfoPenyimpanan(forceWarning = false) {
  const bytes = hitungUkuranStorageBytes();
  const kb = (bytes / 1024).toFixed(1);
  const el = document.getElementById("info-penggunaan-storage");
  if (el) el.textContent = `Penyimpanan lokal terpakai: ${kb} KB`;

  const banner = document.getElementById("storage-warning-banner");
  const textEl = document.getElementById("storage-warning-text");
  const limitBytes = 4.5 * 1024 * 1024;
  if (banner && textEl) {
    if (forceWarning || bytes >= limitBytes) {
      textEl.textContent = `Penyimpanan lokal sudah ${kb} KB (hampir penuh). Segera ekspor cadangan.`;
      banner.classList.remove("tersembunyi");
    } else {
      banner.classList.add("tersembunyi");
    }
  }
}

function muatDataAwal() {
  state.transaksi = bacaStorage(STORAGE_KEYS.TRANSAKSI, []);
  state.catatan = bacaStorage(STORAGE_KEYS.CATATAN, []);
  state.hutangPiutang = bacaStorage(STORAGE_KEYS.HUTANG_PIUTANG, []);
  state.riwayatKalkulator = bacaStorage(STORAGE_KEYS.RIWAYAT_KALK, []);
  state.kategoriCustom = bacaStorage(STORAGE_KEYS.KATEGORI_CUSTOM, { pengeluaran: [], pemasukan: [] });
  state.budgetBulanan = Number(bacaStorage(STORAGE_KEYS.BUDGET_BULANAN, 0)) || 0;
  state.profil = bacaStorage(STORAGE_KEYS.PROFIL, { nama: "", tujuan: "" });
  state.pinHash = String(bacaStorage(STORAGE_KEYS.PIN_HASH, "") || "");
  state.terakhirEkspor = String(bacaStorage(STORAGE_KEYS.TERAKHIR_EKSPOR, "") || "");
  state.dukunganLog = bacaStorage(STORAGE_KEYS.DUKUNGAN_LOG, []);

  const savedPengaturan = bacaStorage(STORAGE_KEYS.PENGATURAN, {});
  state.pengaturan = {
    ...state.pengaturan,
    ...savedPengaturan
  };
  state.pengaturan.saldoTersembunyiSaatIni = Boolean(state.pengaturan.sembunyiSaldoDefault);

  if (state.pinHash) {
    state.terkunci = true;
  }
}

function seedDataDemo() {
  const now = Date.now();
  const day = 86400000;
  state.transaksi = [
    {
      id: "trx-demo-1",
      jenis: "pemasukan",
      nominal: 4500000,
      kategori: "Gaji Utama",
      keterangan: "Gaji bulanan",
      memo: "Transfer bank",
      tanggal: now - day * 2
    },
    {
      id: "trx-demo-2",
      jenis: "pengeluaran",
      nominal: 35000,
      kategori: "Makanan & Minuman",
      keterangan: "Makan siang & kopi",
      memo: "Warung dekat kantor",
      tanggal: now - day * 1
    },
    {
      id: "trx-demo-3",
      jenis: "pengeluaran",
      nominal: 22000,
      kategori: "Transportasi",
      keterangan: "Bensin / ojek",
      memo: "",
      tanggal: now
    }
  ];

  state.catatan = [
    {
      id: "cat-demo-1",
      judul: "Target Dana Darurat",
      isi: "Sisihkan minimal 15% setiap pemasukan masuk ke tabungan terpisah.",
      pinned: true,
      tanggal: now - day
    }
  ];

  state.hutangPiutang = [
    {
      id: "hp-demo-1",
      jenis: "piutang",
      nama: "Rina",
      nominalAwal: 150000,
      sisaNominal: 150000,
      jatuhTempo: new Date(now + day * 5).toISOString().slice(0, 10),
      keterangan: "Patungan tiket acara",
      status: "aktif",
      tanggal: now - day
    }
  ];

  simpanKeStorage(STORAGE_KEYS.TRANSAKSI, state.transaksi, true);
  simpanKeStorage(STORAGE_KEYS.CATATAN, state.catatan, true);
  simpanKeStorage(STORAGE_KEYS.HUTANG_PIUTANG, state.hutangPiutang);
}

/* =========================================================
   KEAMANAN PIN (SHA-256) & AUTO-LOCK
   ========================================================= */
async function hashPin(pin) {
  const clean = String(pin || "").trim();
  if (typeof crypto !== "undefined" && crypto.subtle && typeof TextEncoder !== "undefined") {
    const data = new TextEncoder().encode(`ryan_finance_salt::${clean}`);
    const digest = await crypto.subtle.digest("SHA-256", data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  }
  let h = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv1a_${(h >>> 0).toString(16)}`;
}

function perbaruiTampilanKunciPin() {
  const lockScreen = document.getElementById("pin-lock-screen");
  const statusEl = document.getElementById("status-pin-teks");
  const btnNonaktif = document.getElementById("btn-nonaktifkan-pin");

  if (state.pinHash && state.terkunci) {
    lockScreen.classList.remove("tersembunyi");
    document.getElementById("pin-masuk-input").value = "";
    document.getElementById("pin-masuk-error").classList.add("tersembunyi");
  } else {
    lockScreen.classList.add("tersembunyi");
  }

  if (statusEl) {
    statusEl.textContent = state.pinHash
      ? "Status PIN: Aktif (Aplikasi terlindungi PIN)"
      : "Status PIN: Nonaktif";
  }
  if (btnNonaktif) {
    btnNonaktif.disabled = !state.pinHash;
  }
}

async function simpanPinBaru() {
  const input = document.getElementById("pin-atur-input");
  const pin = (input.value || "").trim();
  if (!/^\d{4,6}$/.test(pin)) {
    showToast("PIN harus berupa 4 sampai 6 digit angka.", "error");
    return;
  }
  state.pinHash = await hashPin(pin);
  state.terkunci = false;
  simpanKeStorage(STORAGE_KEYS.PIN_HASH, state.pinHash, true);
  input.value = "";
  perbaruiTampilanKunciPin();
  showToast("PIN keamanan berhasil diaktifkan.", "sukses");
}

function nonaktifkanPin() {
  if (!state.pinHash) return;
  state.pinHash = "";
  state.terkunci = false;
  simpanKeStorage(STORAGE_KEYS.PIN_HASH, "", true);
  perbaruiTampilanKunciPin();
  showToast("PIN keamanan dinonaktifkan.", "sukses");
}

async function bukaKunciPin() {
  const input = document.getElementById("pin-masuk-input");
  const errEl = document.getElementById("pin-masuk-error");
  const pin = (input.value || "").trim();
  if (!pin) {
    errEl.textContent = "Silakan masukkan PIN terlebih dahulu.";
    errEl.classList.remove("tersembunyi");
    return;
  }
  const candidateHash = await hashPin(pin);
  if (candidateHash === state.pinHash) {
    state.terkunci = false;
    state.lastActivityTs = Date.now();
    errEl.classList.add("tersembunyi");
    perbaruiTampilanKunciPin();
    showToast("Selamat datang kembali di RYAN FINANCE.", "sukses");
  } else {
    errEl.textContent = "PIN salah. Silakan coba lagi.";
    errEl.classList.remove("tersembunyi");
    triggerHaptic([35, 35, 35]);
  }
}

function cekAutoLock() {
  const menit = Number(state.pengaturan.autolockMenit) || 0;
  if (!state.pinHash || menit <= 0 || state.terkunci) return;
  const elapsedMs = Date.now() - state.lastActivityTs;
  if (elapsedMs >= menit * 60 * 1000) {
    state.terkunci = true;
    perbaruiTampilanKunciPin();
  }
}

/* =========================================================
   TEMA, AKSESIBILITAS, HEADER GEAR & NAVIGASI 5 TAB
   ========================================================= */
function terapkanPengaturanVisual() {
  const root = document.documentElement;
  root.setAttribute("data-theme", state.pengaturan.temaTerang ? "light" : "dark");
  root.setAttribute("data-font-scale", state.pengaturan.fontBesar ? "large" : "normal");
  root.setAttribute("data-motion", state.pengaturan.reducedMotion ? "reduced" : "normal");

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    metaTheme.setAttribute("content", state.pengaturan.temaTerang ? "#f1f5f9" : "#090d16");
  }

  document.getElementById("toggle-sembunyi-saldo").checked = Boolean(state.pengaturan.sembunyiSaldoDefault);
  document.getElementById("toggle-tema-terang").checked = Boolean(state.pengaturan.temaTerang);
  document.getElementById("toggle-font-besar").checked = Boolean(state.pengaturan.fontBesar);
  document.getElementById("toggle-reduced-motion").checked = Boolean(state.pengaturan.reducedMotion);
  document.getElementById("toggle-haptic-feedback").checked = Boolean(state.pengaturan.hapticAktif);
  document.getElementById("select-autolock-menit").value = String(state.pengaturan.autolockMenit || 0);

  perbaruiIkonMataSaldo();
}

function perbaruiIkonMataSaldo() {
  const mataBuka = document.getElementById("ikon-mata-buka");
  const mataTutup = document.getElementById("ikon-mata-tutup");
  if (!mataBuka || !mataTutup) return;
  if (state.pengaturan.saldoTersembunyiSaatIni) {
    mataBuka.classList.add("tersembunyi");
    mataTutup.classList.remove("tersembunyi");
  } else {
    mataBuka.classList.remove("tersembunyi");
    mataTutup.classList.add("tersembunyi");
  }
}

function perbaruiAksiBerandaKhusus() {
  const isBeranda = state.halamanAktif === "page-beranda";
  const floatingBar = document.getElementById("beranda-floating-actions");
  const headerGear = document.getElementById("btn-header-gear");

  if (floatingBar) {
    floatingBar.classList.toggle("tersembunyi", !isBeranda);
  }
  if (headerGear) {
    headerGear.classList.toggle("tersembunyi", !isBeranda);
  }
}

function pindahHalaman(targetPageId) {
  const validPages = [
    "page-beranda",
    "page-catatan",
    "page-aktivitas",
    "page-kalkulator",
    "page-saya"
  ];
  if (!validPages.includes(targetPageId)) return;

  state.halamanAktif = targetPageId;

  document.querySelectorAll(".page").forEach((sec) => {
    sec.classList.toggle("halaman-aktif", sec.id === targetPageId);
    sec.classList.toggle("tersembunyi", sec.id !== targetPageId);
  });

  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.classList.toggle("aktif", btn.dataset.targetPage === targetPageId);
  });

  if (targetPageId !== "page-beranda" && state.isListening) {
    hentikanVoiceRecognition();
  }

  perbaruiAksiBerandaKhusus();
  window.scrollTo({ top: 0, behavior: state.pengaturan.reducedMotion ? "auto" : "smooth" });
  triggerHaptic(12);
}

function bukaPengaturanDariHeader() {
  state.pengaturanTerbuka = true;
  perbaruiDrawerPengaturan();
  pindahHalaman("page-saya");

  setTimeout(() => {
    const drawer = document.getElementById("panel-pengaturan-lengkap");
    if (drawer) {
      drawer.scrollIntoView({
        behavior: state.pengaturan.reducedMotion ? "auto" : "smooth",
        block: "start"
      });
    }
  }, 120);
}

/* =========================================================
   KATEGORI, PRATINJAU NOMINAL & FORM TRANSAKSI
   ========================================================= */
function getDaftarKategori(jenis) {
  const base = KATEGORI_DEFAULT[jenis] || KATEGORI_DEFAULT.pengeluaran;
  const custom = Array.isArray(state.kategoriCustom[jenis]) ? state.kategoriCustom[jenis] : [];
  return [...new Set([...base, ...custom])];
}

function renderDropdownKategori() {
  const jenisEl = document.getElementById("input-jenis");
  const katSelect = document.getElementById("input-kategori");
  if (!jenisEl || !katSelect) return;

  const jenis = jenisEl.value === "pemasukan" ? "pemasukan" : "pengeluaran";
  const daftar = getDaftarKategori(jenis);
  const prevVal = katSelect.value;

  katSelect.innerHTML = daftar
    .map((kat) => `<option value="${escapeHtml(kat)}">${escapeHtml(kat)}</option>`)
    .join("");

  if (daftar.includes(prevVal)) {
    katSelect.value = prevVal;
  }
}

function perbaruiPreviewNominalInput() {
  const inp = document.getElementById("input-nominal");
  const prev = document.getElementById("preview-nominal-titik");
  if (!inp || !prev) return;
  const angka = Math.round(Number(inp.value) || 0);
  prev.textContent = angka > 0 ? `Pratinjau: ${formatRupiah(angka)}` : "Pratinjau: Rp0";
}

function resetFormTransaksi() {
  state.editTransaksiId = null;
  document.getElementById("judul-form-transaksi").textContent = "Catat Transaksi";
  document.getElementById("btn-simpan-transaksi-floating").textContent = "Simpan Transaksi";
  document.getElementById("btn-batal-edit-transaksi").classList.add("tersembunyi");
  document.getElementById("input-nominal").value = "";
  document.getElementById("input-keterangan").value = "";
  document.getElementById("input-memo-transaksi").value = "";
  document.getElementById("error-nominal-transaksi").classList.add("tersembunyi");
  perbaruiPreviewNominalInput();
}

function mulaiEditTransaksi(id) {
  const item = state.transaksi.find((t) => t.id === id);
  if (!item) return;

  state.editTransaksiId = item.id;
  pindahHalaman("page-beranda");

  document.getElementById("judul-form-transaksi").textContent = "Edit Transaksi";
  document.getElementById("btn-simpan-transaksi-floating").textContent = "Update Transaksi";
  document.getElementById("btn-batal-edit-transaksi").classList.remove("tersembunyi");

  const jenisEl = document.getElementById("input-jenis");
  jenisEl.value = item.jenis;
  renderDropdownKategori();

  document.getElementById("input-nominal").value = String(item.nominal);
  document.getElementById("input-kategori").value = item.kategori;
  document.getElementById("input-keterangan").value = item.keterangan || "";
  document.getElementById("input-memo-transaksi").value = item.memo || "";
  document.getElementById("error-nominal-transaksi").classList.add("tersembunyi");
  perbaruiPreviewNominalInput();

  document.getElementById("form-transaksi-card").scrollIntoView({ behavior: "smooth" });
}

function simpanTransaksi(event) {
  event.preventDefault();

  const jenis = document.getElementById("input-jenis").value;
  const nominalRaw = Number(document.getElementById("input-nominal").value);
  const kategori = document.getElementById("input-kategori").value || "Lainnya";
  const keterangan = (document.getElementById("input-keterangan").value || "").trim();
  const memo = (document.getElementById("input-memo-transaksi").value || "").trim();
  const errEl = document.getElementById("error-nominal-transaksi");

  if (!Number.isFinite(nominalRaw) || nominalRaw <= 0) {
    errEl.textContent = "Masukkan nominal lebih dari 0.";
    errEl.classList.remove("tersembunyi");
    triggerHaptic([20, 30, 20]);
    return;
  }
  errEl.classList.add("tersembunyi");

  const nominal = Math.round(nominalRaw);
  const sekarang = Date.now();

  if (state.editTransaksiId) {
    const idx = state.transaksi.findIndex((t) => t.id === state.editTransaksiId);
    if (idx !== -1) {
      state.transaksi[idx] = {
        ...state.transaksi[idx],
        jenis,
        nominal,
        kategori,
        keterangan: keterangan || kategori,
        memo
      };
      showToast("Transaksi berhasil diperbarui.", "sukses");
    }
    resetFormTransaksi();
  } else {
    state.transaksi.unshift({
      id: `trx_${sekarang}_${Math.random().toString(36).slice(2, 7)}`,
      jenis,
      nominal,
      kategori,
      keterangan: keterangan || kategori,
      memo,
      tanggal: sekarang
    });
    showToast(`${jenis === "pemasukan" ? "Pemasukan" : "Pengeluaran"} ${formatRupiah(nominal)} tersimpan.`, "sukses");
    resetFormTransaksi();
  }

  simpanKeStorage(STORAGE_KEYS.TRANSAKSI, state.transaksi);
  triggerHaptic(20);
  renderSemua();
}

async function hapusTransaksi(id) {
  const ok = await bukaKonfirmasi(
    "Hapus Transaksi",
    "Apakah Anda yakin ingin menghapus catatan transaksi ini?"
  );
  if (!ok) return;

  state.transaksi = state.transaksi.filter((t) => t.id !== id);
  if (state.editTransaksiId === id) {
    resetFormTransaksi();
  }
  simpanKeStorage(STORAGE_KEYS.TRANSAKSI, state.transaksi);
  showToast("Transaksi dihapus.", "sukses");
  renderSemua();
}

/* =========================================================
   PERHITUNGAN SALDO, RINGKASAN, ANGGARAN & ANALISIS
   ========================================================= */
function hitungRingkasanGlobal() {
  let totalMasuk = 0;
  let totalKeluar = 0;
  let hariIniMasuk = 0;
  let hariIniKeluar = 0;
  let mingguIniMasuk = 0;
  let mingguIniKeluar = 0;

  const now = Date.now();
  const tujuhHariLalu = now - 7 * 86400000;

  state.transaksi.forEach((t) => {
    const nom = Number(t.nominal) || 0;
    const tgl = Number(t.tanggal) || now;
    if (t.jenis === "pemasukan") {
      totalMasuk += nom;
      if (isSameDay(tgl, now)) hariIniMasuk += nom;
      if (tgl >= tujuhHariLalu) mingguIniMasuk += nom;
    } else {
      totalKeluar += nom;
      if (isSameDay(tgl, now)) hariIniKeluar += nom;
      if (tgl >= tujuhHariLalu) mingguIniKeluar += nom;
    }
  });

  return {
    saldo: totalMasuk - totalKeluar,
    totalMasuk,
    totalKeluar,
    hariIniMasuk,
    hariIniKeluar,
    mingguIniMasuk,
    mingguIniKeluar
  };
}

function getTransaksiTersaring() {
  const now = Date.now();
  const dNow = new Date(now);
  const startOfDay = new Date(dNow.getFullYear(), dNow.getMonth(), dNow.getDate()).getTime();
  const startOfMonth = new Date(dNow.getFullYear(), dNow.getMonth(), 1).getTime();
  const startOfYear = new Date(dNow.getFullYear(), 0, 1).getTime();

  const list = state.transaksi.filter((t) => {
    const tgl = Number(t.tanggal) || 0;
    const nom = Number(t.nominal) || 0;

    if (state.periodeAktif === "harian" && tgl < startOfDay) return false;
    if (state.periodeAktif === "bulanan" && tgl < startOfMonth) return false;
    if (state.periodeAktif === "tahunan" && tgl < startOfYear) return false;

    if (state.jenisFilterAktif !== "semua" && t.jenis !== state.jenisFilterAktif) return false;
    if (state.kategoriFilterAktif && t.kategori !== state.kategoriFilterAktif) return false;

    if (state.nominalMinFilter !== null && nom < state.nominalMinFilter) return false;
    if (state.nominalMaxFilter !== null && nom > state.nominalMaxFilter) return false;

    if (state.kataKunciTransaksi) {
      const q = state.kataKunciTransaksi.toLowerCase();
      const hay = `${t.keterangan || ""} ${t.kategori || ""} ${t.memo || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  list.sort((a, b) => {
    if (state.sortTransaksiAktif === "terlama") return (a.tanggal || 0) - (b.tanggal || 0);
    if (state.sortTransaksiAktif === "nominal-besar") return (b.nominal || 0) - (a.nominal || 0);
    if (state.sortTransaksiAktif === "nominal-kecil") return (a.nominal || 0) - (b.nominal || 0);
    return (b.tanggal || 0) - (a.tanggal || 0);
  });

  return list;
}

function renderBerandaDanAnalisis() {
  const ringkas = hitungRingkasanGlobal();
  const tersembunyi = state.pengaturan.saldoTersembunyiSaatIni;
  const mask = (val) => (tersembunyi ? "Rp ••••••" : formatRupiah(val));

  document.getElementById("saldo").textContent = mask(ringkas.saldo);
  document.getElementById("total-pemasukan").textContent = mask(ringkas.totalMasuk);
  document.getElementById("total-pengeluaran").textContent = mask(ringkas.totalKeluar);

  const selisih = ringkas.totalMasuk - ringkas.totalKeluar;
  const selisihEl = document.getElementById("beranda-selisih-kas");
  selisihEl.textContent = mask(selisih);
  selisihEl.className = selisih >= 0 ? "nilai-masuk" : "nilai-keluar";

  document.getElementById("label-tanggal-hari-ini").textContent = formatTanggalSingkat(Date.now());
  document.getElementById("hari-ini-masuk").textContent = mask(ringkas.hariIniMasuk);
  document.getElementById("hari-ini-keluar").textContent = mask(ringkas.hariIniKeluar);
  document.getElementById("minggu-ini-masuk").textContent = mask(ringkas.mingguIniMasuk);
  document.getElementById("minggu-ini-keluar").textContent = mask(ringkas.mingguIniKeluar);

  const dNow = new Date();
  const awalBulanIni = new Date(dNow.getFullYear(), dNow.getMonth(), 1).getTime();
  let keluarBulanIni = 0;
  let keluarBulanLalu = 0;
  const awalBulanLalu = new Date(dNow.getFullYear(), dNow.getMonth() - 1, 1).getTime();

  state.transaksi.forEach((t) => {
    if (t.jenis !== "pengeluaran") return;
    const tgl = Number(t.tanggal) || 0;
    const nom = Number(t.nominal) || 0;
    if (tgl >= awalBulanIni) keluarBulanIni += nom;
    else if (tgl >= awalBulanLalu && tgl < awalBulanIni) keluarBulanLalu += nom;
  });

  const batas = Number(state.budgetBulanan) || 0;
  const persen = batas > 0 ? Math.min(999, Math.round((keluarBulanIni / batas) * 100)) : 0;
  const barWidth = batas > 0 ? Math.min(100, (keluarBulanIni / batas) * 100) : 0;

  const progressBar = document.getElementById("budget-progress-bar");
  const persenBadge = document.getElementById("budget-persen-badge");
  const statusTeks = document.getElementById("budget-status-teks");

  document.getElementById("budget-terpakai").textContent = mask(keluarBulanIni);
  document.getElementById("budget-batas").textContent = batas > 0 ? formatRupiah(batas) : "Rp0";
  document.getElementById("input-budget-bulanan").value = batas > 0 ? String(batas) : "";

  progressBar.style.width = `${barWidth}%`;
  progressBar.classList.remove("status-waspada", "status-lewat");
  if (batas <= 0) {
    persenBadge.textContent = "0%";
    statusTeks.textContent = "Belum ada batas anggaran bulanan diatur.";
  } else if (persen >= 100) {
    progressBar.classList.add("status-lewat");
    persenBadge.textContent = `${persen}%`;
    statusTeks.textContent = "Anggaran bulanan sudah terlampaui!";
  } else if (persen >= 80) {
    progressBar.classList.add("status-waspada");
    persenBadge.textContent = `${persen}%`;
    statusTeks.textContent = "Waspada: pengeluaran bulan ini sudah di atas 80%.";
  } else {
    persenBadge.textContent = `${persen}%`;
    statusTeks.textContent = "Pengeluaran bulan ini masih dalam batas aman.";
  }

  const filtered = getTransaksiTersaring();
  let fMasuk = 0;
  let fKeluar = 0;
  filtered.forEach((t) => {
    if (t.jenis === "pemasukan") fMasuk += Number(t.nominal) || 0;
    else fKeluar += Number(t.nominal) || 0;
  });

  document.getElementById("stat-total-masuk").textContent = mask(fMasuk);
  document.getElementById("stat-total-keluar").textContent = mask(fKeluar);
  const fSelisih = fMasuk - fKeluar;
  const fSelisihEl = document.getElementById("aktivitas-selisih-nilai");
  fSelisihEl.textContent = mask(fSelisih);
  fSelisihEl.className = `stat-tile-angka ${fSelisih >= 0 ? "nilai-masuk" : "nilai-keluar"}`;

  const rasio = fMasuk > 0 ? Math.round((fKeluar / fMasuk) * 100) : 0;
  document.getElementById("stat-rasio-keluar").textContent = `${rasio}%`;

  const cmpEl = document.getElementById("perbandingan-bulan-keluar");
  const cmpDetail = document.getElementById("perbandingan-bulan-detail");
  if (keluarBulanLalu > 0) {
    const diffPct = Math.round(((keluarBulanIni - keluarBulanLalu) / keluarBulanLalu) * 100);
    cmpEl.textContent = `${diffPct >= 0 ? "+" : ""}${diffPct}%`;
    cmpEl.className = diffPct > 0 ? "nilai-keluar" : "nilai-masuk";
    cmpDetail.textContent = `Bulan ini ${mask(keluarBulanIni)} vs bulan lalu ${mask(keluarBulanLalu)}.`;
  } else {
    cmpEl.textContent = keluarBulanIni > 0 ? "Baru tercatat" : "0%";
    cmpEl.className = "";
    cmpDetail.textContent = "Belum ada data pengeluaran bulan lalu sebagai pembanding.";
  }

  const hariBerjalan = Math.max(1, dNow.getDate());
  document.getElementById("rata-rata-pengeluaran-harian").textContent = mask(Math.round(keluarBulanIni / hariBerjalan));
  document.getElementById("rata-rata-harian-detail").textContent = `Dibagi ${hariBerjalan} hari berjalan bulan ini.`;

  const topList = document.getElementById("top-3-pengeluaran-list");
  const top3 = state.transaksi
    .filter((t) => t.jenis === "pengeluaran")
    .slice()
    .sort((a, b) => (b.nominal || 0) - (a.nominal || 0))
    .slice(0, 3);

  if (!top3.length) {
    topList.innerHTML = `<li class="teks-bantu">Belum ada data pengeluaran.</li>`;
  } else {
    topList.innerHTML = top3
      .map(
        (t, i) =>
          `<li><strong>#${i + 1} ${escapeHtml(t.keterangan || t.kategori)}</strong> (${escapeHtml(t.kategori)}) — <span class="nilai-keluar">${mask(t.nominal)}</span></li>`
      )
      .join("");
  }

  const chartEl = document.getElementById("grafik-tren-harian");
  const cols = [];
  let maxHari = 1;
  for (let i = 6; i >= 0; i--) {
    const tsHari = Date.now() - i * 86400000;
    let sumHari = 0;
    state.transaksi.forEach((t) => {
      if (t.jenis === "pengeluaran" && isSameDay(t.tanggal, tsHari)) {
        sumHari += Number(t.nominal) || 0;
      }
    });
    if (sumHari > maxHari) maxHari = sumHari;
    const labelHari = new Date(tsHari).toLocaleDateString("id-ID", { weekday: "narrow" });
    cols.push({ sumHari, labelHari });
  }

  chartEl.innerHTML = cols
    .map((c) => {
      const hPct = Math.max(6, Math.round((c.sumHari / maxHari) * 100));
      return `
        <div class="tren-bar-col" title="${formatRupiah(c.sumHari)}">
          <div class="tren-bar" style="height: ${hPct}%;"></div>
          <span class="tren-bar-label">${escapeHtml(c.labelHari)}</span>
        </div>
      `;
    })
    .join("");

  renderDiagramDanRincianKategori(filtered);
  perbaruiEstimasiKalkulator();
}

function renderDiagramDanRincianKategori(filteredTransaksi) {
  const diagramList = document.getElementById("diagram-kategori-list");
  const masukBox = document.getElementById("rincian-kategori-masuk");
  const keluarBox = document.getElementById("rincian-kategori-keluar");

  const mapMasuk = new Map();
  const mapKeluar = new Map();

  filteredTransaksi.forEach((t) => {
    const kat = t.kategori || "Lainnya";
    const nom = Number(t.nominal) || 0;
    if (t.jenis === "pemasukan") {
      mapMasuk.set(kat, (mapMasuk.get(kat) || 0) + nom);
    } else {
      mapKeluar.set(kat, (mapKeluar.get(kat) || 0) + nom);
    }
  });

  const renderKolomRincian = (mapObj, targetEl, kelasNilai, kosongText) => {
    const entries = Array.from(mapObj.entries()).sort((a, b) => b[1] - a[1]);
    if (!entries.length) {
      targetEl.innerHTML = `<p class="teks-bantu">${kosongText}</p>`;
      return;
    }
    targetEl.innerHTML = entries
      .map(
        ([kat, total]) => `
        <div class="rincian-row">
          <span>${escapeHtml(kat)}</span>
          <strong class="${kelasNilai}">${state.pengaturan.saldoTersembunyiSaatIni ? "Rp ••••••" : formatRupiah(total)}</strong>
        </div>
      `
      )
      .join("");
  };

  renderKolomRincian(mapMasuk, masukBox, "nilai-masuk", "Belum ada pemasukan.");
  renderKolomRincian(mapKeluar, keluarBox, "nilai-keluar", "Belum ada pengeluaran.");

  const targetMap = state.diagramJenisAktif === "masuk" ? mapMasuk : mapKeluar;
  const entries = Array.from(targetMap.entries()).sort((a, b) => b[1] - a[1]);
  const grandTotal = entries.reduce((acc, [, v]) => acc + v, 0);

  if (!entries.length || grandTotal <= 0) {
    diagramList.innerHTML = `<p class="teks-bantu">Belum ada data untuk ditampilkan pada diagram.</p>`;
    return;
  }

  diagramList.innerHTML = entries
    .map(([kat, total]) => {
      const pct = Math.round((total / grandTotal) * 100);
      return `
        <div>
          <div class="diagram-row-head">
            <span>${escapeHtml(kat)} (${pct}%)</span>
            <strong>${state.pengaturan.saldoTersembunyiSaatIni ? "Rp ••••••" : formatRupiah(total)}</strong>
          </div>
          <div class="progress-track">
            <div class="progress-fill ${state.diagramJenisAktif === "keluar" ? "status-lewat" : ""}" style="width: ${pct}%;"></div>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderFilterKategoriSelect() {
  const sel = document.getElementById("filter-kategori-select");
  if (!sel) return;
  const semua = [...new Set([...getDaftarKategori("pengeluaran"), ...getDaftarKategori("pemasukan")])];
  sel.innerHTML =
    `<option value="">Semua Kategori</option>` +
    semua.map((k) => `<option value="${escapeHtml(k)}">${escapeHtml(k)}</option>`).join("");
  sel.value = state.kategoriFilterAktif;
}

function renderAktivitas() {
  renderFilterKategoriSelect();
  const list = getTransaksiTersaring();
  const grupEl = document.getElementById("daftar-transaksi-terkelompok");
  const emptyEl = document.getElementById("empty-state-transaksi");

  if (!list.length) {
    grupEl.innerHTML = "";
    emptyEl.classList.remove("tersembunyi");
    return;
  }
  emptyEl.classList.add("tersembunyi");

  const groups = new Map();
  list.forEach((t) => {
    const key = formatHariTanggalGrup(t.tanggal);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(t);
  });

  let html = "";
  groups.forEach((items, tanggalLabel) => {
    html += `<div class="grup-tanggal-label">${escapeHtml(tanggalLabel)}</div>`;
    items.forEach((t) => {
      const isMasuk = t.jenis === "pemasukan";
      const nominalTampil = state.pengaturan.saldoTersembunyiSaatIni
        ? "Rp ••••••"
        : `${isMasuk ? "+" : "-"}${formatRupiah(t.nominal)}`;

      html += `
        <div class="item-kartu">
          <div class="item-kartu-head">
            <div>
              <div class="item-judul">${highlightText(t.keterangan || t.kategori, state.kataKunciTransaksi)}</div>
              <div class="item-meta">${highlightText(t.kategori, state.kataKunciTransaksi)}${t.memo ? ` • ${highlightText(t.memo, state.kataKunciTransaksi)}` : ""}</div>
            </div>
            <strong class="${isMasuk ? "nilai-masuk" : "nilai-keluar"}">${nominalTampil}</strong>
          </div>
          <div class="item-aksi-row">
            <button type="button" class="btn-kecil" data-trx-edit="${escapeHtml(t.id)}">Edit</button>
            <button type="button" class="btn-kecil" data-trx-hapus="${escapeHtml(t.id)}">Hapus</button>
          </div>
        </div>
      `;
    });
  });

  grupEl.innerHTML = html;
}

/* =========================================================
   CATATAN, HUTANG PIUTANG, JATUH TEMPO & REKAP
   ========================================================= */
function bukaPanelCatatan(panelId) {
  const panels = [
    "panel-memo-keuangan",
    "panel-buku-hp",
    "panel-jatuh-tempo",
    "panel-rekap-catatan"
  ];
  state.panelCatatanTerbuka = state.panelCatatanTerbuka === panelId ? null : panelId;

  panels.forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle("tersembunyi", state.panelCatatanTerbuka !== id);
  });

  document.querySelectorAll(".emblem-card-btn").forEach((btn) => {
    btn.classList.toggle("aktif", btn.dataset.bukaPanel === state.panelCatatanTerbuka);
  });

  renderCatatan();
  renderHutangPiutang();
  renderJatuhTempo();
  renderRekapCatatan();
}

function simpanCatatan(event) {
  event.preventDefault();
  const judul = (document.getElementById("input-judul-catatan").value || "").trim();
  const isi = (document.getElementById("input-isi-catatan").value || "").trim();
  const pinned = Boolean(document.getElementById("toggle-pin-catatan").checked);

  if (!judul && !isi) {
    showToast("Isi judul atau catatan terlebih dahulu.", "error");
    return;
  }

  state.catatan.unshift({
    id: `cat_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    judul: judul || "Catatan Tanpa Judul",
    isi,
    pinned,
    tanggal: Date.now()
  });

  simpanKeStorage(STORAGE_KEYS.CATATAN, state.catatan);
  document.getElementById("input-judul-catatan").value = "";
  document.getElementById("input-isi-catatan").value = "";
  document.getElementById("toggle-pin-catatan").checked = false;
  showToast("Catatan disimpan.", "sukses");
  renderCatatan();
  renderRekapCatatan();
}

function togglePinCatatan(id) {
  const item = state.catatan.find((c) => c.id === id);
  if (!item) return;
  item.pinned = !item.pinned;
  simpanKeStorage(STORAGE_KEYS.CATATAN, state.catatan);
  renderCatatan();
  renderRekapCatatan();
}

async function hapusCatatan(id) {
  const ok = await bukaKonfirmasi("Hapus Catatan", "Hapus catatan ini secara permanen?");
  if (!ok) return;
  state.catatan = state.catatan.filter((c) => c.id !== id);
  simpanKeStorage(STORAGE_KEYS.CATATAN, state.catatan);
  showToast("Catatan dihapus.", "sukses");
  renderCatatan();
  renderRekapCatatan();
}

function renderCatatan() {
  const listEl = document.getElementById("daftar-catatan");
  const emptyEl = document.getElementById("empty-state-catatan");
  if (!listEl || !emptyEl) return;

  const q = (state.kataKunciCatatan || "").toLowerCase();
  const items = state.catatan
    .filter((c) => !q || `${c.judul} ${c.isi}`.toLowerCase().includes(q))
    .slice()
    .sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || (b.tanggal || 0) - (a.tanggal || 0));

  if (!items.length) {
    listEl.innerHTML = "";
    emptyEl.classList.remove("tersembunyi");
    return;
  }
  emptyEl.classList.add("tersembunyi");

  listEl.innerHTML = items
    .map(
      (c) => `
      <div class="item-kartu">
        <div class="item-kartu-head">
          <div class="item-judul">${c.pinned ? "📌 " : ""}${highlightText(c.judul, state.kataKunciCatatan)}</div>
          <span class="item-meta">${formatTanggalSingkat(c.tanggal)}</span>
        </div>
        <p class="teks-bantu">${highlightText(c.isi, state.kataKunciCatatan)}</p>
        <div class="item-aksi-row">
          <button type="button" class="btn-kecil" data-cat-pin="${escapeHtml(c.id)}">${c.pinned ? "Lepas Pin" : "Sematkan"}</button>
          <button type="button" class="btn-kecil" data-cat-hapus="${escapeHtml(c.id)}">Hapus</button>
        </div>
      </div>
    `
    )
    .join("");
}

function simpanHutangPiutang(event) {
  event.preventDefault();
  const jenis = document.getElementById("input-hp-jenis").value;
  const nama = (document.getElementById("input-hp-nama").value || "").trim();
  const nominalRaw = Number(document.getElementById("input-hp-nominal").value);
  const jatuhTempo = document.getElementById("input-hp-jatuh-tempo").value || "";
  const keterangan = (document.getElementById("input-hp-keterangan").value || "").trim();
  const errEl = document.getElementById("error-nominal-hp");

  if (!nama) {
    showToast("Masukkan nama pihak terkait.", "error");
    return;
  }
  if (!Number.isFinite(nominalRaw) || nominalRaw <= 0) {
    errEl.textContent = "Nominal harus lebih dari 0.";
    errEl.classList.remove("tersembunyi");
    return;
  }
  errEl.classList.add("tersembunyi");

  const nom = Math.round(nominalRaw);
  state.hutangPiutang.unshift({
    id: `hp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    jenis,
    nama,
    nominalAwal: nom,
    sisaNominal: nom,
    jatuhTempo,
    keterangan,
    status: "aktif",
    tanggal: Date.now()
  });

  simpanKeStorage(STORAGE_KEYS.HUTANG_PIUTANG, state.hutangPiutang);
  document.getElementById("input-hp-nama").value = "";
  document.getElementById("input-hp-nominal").value = "";
  document.getElementById("input-hp-jatuh-tempo").value = "";
  document.getElementById("input-hp-keterangan").value = "";
  showToast("Catatan hutang/piutang tersimpan.", "sukses");
  renderHutangPiutang();
  renderJatuhTempo();
  renderRekapCatatan();
}

function cicilHutangPiutang(id) {
  const item = state.hutangPiutang.find((h) => h.id === id);
  if (!item || item.status === "lunas") return;

  const raw = prompt(`Sisa saat ini ${formatRupiah(item.sisaNominal)}. Masukkan nominal cicilan:`, String(item.sisaNominal));
  if (raw === null) return;
  const cicilan = Math.round(Number(raw));
  if (!Number.isFinite(cicilan) || cicilan <= 0) {
    showToast("Nominal cicilan tidak valid.", "error");
    return;
  }

  item.sisaNominal = Math.max(0, item.sisaNominal - cicilan);
  if (item.sisaNominal === 0) {
    item.status = "lunas";
  }

  simpanKeStorage(STORAGE_KEYS.HUTANG_PIUTANG, state.hutangPiutang);
  showToast(item.status === "lunas" ? "Status telah lunas!" : "Cicilan berhasil dicatat.", "sukses");
  renderHutangPiutang();
  renderJatuhTempo();
  renderRekapCatatan();
}

function tandaiLunasHp(id) {
  const item = state.hutangPiutang.find((h) => h.id === id);
  if (!item) return;
  item.sisaNominal = 0;
  item.status = "lunas";
  simpanKeStorage(STORAGE_KEYS.HUTANG_PIUTANG, state.hutangPiutang);
  showToast("Ditandai lunas.", "sukses");
  renderHutangPiutang();
  renderJatuhTempo();
  renderRekapCatatan();
}

async function hapusHp(id) {
  const ok = await bukaKonfirmasi("Hapus Data", "Hapus entri hutang/piutang ini?");
  if (!ok) return;
  state.hutangPiutang = state.hutangPiutang.filter((h) => h.id !== id);
  simpanKeStorage(STORAGE_KEYS.HUTANG_PIUTANG, state.hutangPiutang);
  showToast("Data dihapus.", "sukses");
  renderHutangPiutang();
  renderJatuhTempo();
  renderRekapCatatan();
}

function renderHutangPiutang() {
  let totalHutang = 0;
  let totalPiutang = 0;
  const perOrang = new Map();

  state.hutangPiutang.forEach((h) => {
    const sisa = h.status === "lunas" ? 0 : Number(h.sisaNominal) || 0;
    if (h.status !== "lunas") {
      if (h.jenis === "hutang") totalHutang += sisa;
      else totalPiutang += sisa;
    }
    const key = h.nama || "Tanpa Nama";
    const cur = perOrang.get(key) || { hutang: 0, piutang: 0 };
    if (h.status !== "lunas") {
      if (h.jenis === "hutang") cur.hutang += sisa;
      else cur.piutang += sisa;
    }
    perOrang.set(key, cur);
  });

  document.getElementById("total-hutang-aktif").textContent = formatRupiah(totalHutang);
  document.getElementById("total-piutang-aktif").textContent = formatRupiah(totalPiutang);

  const ringkasOrangEl = document.getElementById("ringkasan-hp-per-orang");
  const aktifOrang = Array.from(perOrang.entries()).filter(([, v]) => v.hutang > 0 || v.piutang > 0);
  if (!aktifOrang.length) {
    ringkasOrangEl.innerHTML = `<p class="teks-bantu">Tidak ada saldo aktif per pihak.</p>`;
  } else {
    ringkasOrangEl.innerHTML = aktifOrang
      .map(
        ([nama, v]) => `
        <div class="item-kartu">
          <strong>${escapeHtml(nama)}</strong>
          <span class="item-meta">
            ${v.hutang > 0 ? `Hutang: <span class="nilai-keluar">${formatRupiah(v.hutang)}</span> ` : ""}
            ${v.piutang > 0 ? `Piutang: <span class="nilai-masuk">${formatRupiah(v.piutang)}</span>` : ""}
          </span>
        </div>
      `
      )
      .join("");
  }

  const q = (state.kataKunciHutang || "").toLowerCase();
  const filtered = state.hutangPiutang.filter((h) => {
    if (state.filterHpAktif === "hutang" && (h.jenis !== "hutang" || h.status === "lunas")) return false;
    if (state.filterHpAktif === "piutang" && (h.jenis !== "piutang" || h.status === "lunas")) return false;
    if (state.filterHpAktif === "lunas" && h.status !== "lunas") return false;
    if (q && !`${h.nama} ${h.keterangan || ""}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const listEl = document.getElementById("daftar-hutang-piutang");
  const emptyEl = document.getElementById("empty-state-hp");

  if (!filtered.length) {
    listEl.innerHTML = "";
    emptyEl.classList.remove("tersembunyi");
    return;
  }
  emptyEl.classList.add("tersembunyi");

  listEl.innerHTML = filtered
    .map((h) => {
      const isHutang = h.jenis === "hutang";
      const isLunas = h.status === "lunas";
      return `
        <div class="item-kartu">
          <div class="item-kartu-head">
            <div>
              <div class="item-judul">${highlightText(h.nama, state.kataKunciHutang)} <span class="badge-netral">${isHutang ? "Hutang" : "Piutang"}</span></div>
              <div class="item-meta">
                ${h.keterangan ? `${highlightText(h.keterangan, state.kataKunciHutang)} • ` : ""}
                ${h.jatuhTempo ? `Tempo: ${escapeHtml(h.jatuhTempo)}` : "Tanpa tenggat"}
              </div>
            </div>
            <strong class="${isLunas ? "nilai-masuk" : isHutang ? "nilai-keluar" : "nilai-masuk"}">
              ${isLunas ? "LUNAS" : formatRupiah(h.sisaNominal)}
            </strong>
          </div>
          <div class="item-aksi-row">
            ${!isLunas ? `<button type="button" class="btn-kecil" data-hp-cicil="${escapeHtml(h.id)}">Catat Cicilan</button>` : ""}
            ${!isLunas ? `<button type="button" class="btn-kecil" data-hp-lunas="${escapeHtml(h.id)}">Tandai Lunas</button>` : ""}
            <button type="button" class="btn-kecil" data-hp-hapus="${escapeHtml(h.id)}">Hapus</button>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderJatuhTempo() {
  const el = document.getElementById("daftar-jatuh-tempo");
  if (!el) return;

  const aktifTempo = state.hutangPiutang
    .filter((h) => h.status !== "lunas" && h.jatuhTempo)
    .slice()
    .sort((a, b) => String(a.jatuhTempo).localeCompare(String(b.jatuhTempo)));

  if (!aktifTempo.length) {
    el.innerHTML = `<p class="teks-bantu">Belum ada catatan aktif dengan tanggal jatuh tempo.</p>`;
    return;
  }

  el.innerHTML = aktifTempo
    .map(
      (h) => `
      <div class="item-kartu">
        <div class="item-kartu-head">
          <div>
            <div class="item-judul">${escapeHtml(h.nama)} (${h.jenis === "hutang" ? "Hutang" : "Piutang"})</div>
            <div class="item-meta">Jatuh tempo: <strong>${escapeHtml(h.jatuhTempo)}</strong>${h.keterangan ? ` • ${escapeHtml(h.keterangan)}` : ""}</div>
          </div>
          <strong>${formatRupiah(h.sisaNominal)}</strong>
        </div>
      </div>
    `
    )
    .join("");
}

function renderRekapCatatan() {
  const el = document.getElementById("isi-rekap-catatan");
  if (!el) return;

  const pinnedCount = state.catatan.filter((c) => c.pinned).length;
  const aktifHpCount = state.hutangPiutang.filter((h) => h.status !== "lunas").length;

  el.innerHTML = `
    <p class="teks-bantu">Total catatan tersimpan: <strong>${state.catatan.length}</strong> (${pinnedCount} disematkan).</p>
    <p class="teks-bantu">Total hutang/piutang aktif: <strong>${aktifHpCount}</strong> item.</p>
  `;
}

/* =========================================================
   KALKULATOR (KEYPAD + RIWAYAT + KONVERSI SATUAN)
   ========================================================= */
function perbaruiEstimasiKalkulator() {
  const el = document.getElementById("kalkulator-estimasi-saldo");
  if (!el) return;
  const ringkas = hitungRingkasanGlobal();
  const rawVal = Number(document.getElementById("kalk-hasil")?.dataset.raw || 0);
  const estimasi = ringkas.saldo - (Number.isFinite(rawVal) ? rawVal : 0);
  el.textContent = `Perkiraan sisa saldo setelah dikurangi hasil (${formatRupiah(rawVal)}): ${formatRupiah(estimasi)}`;
}

function evaluasiEkspresiAman(exprStr) {
  let clean = String(exprStr || "").trim();
  if (!clean) return 0;
  clean = clean.replace(/(\d+(?:\.\d+)?)%/g, "($1/100)");
  if (!/^[0-9+\-*/().\s]+$/.test(clean)) {
    throw new Error("Ekspresi tidak valid");
  }
  const fn = new Function(`"use strict"; return (${clean});`);
  const res = fn();
  if (typeof res !== "number" || !Number.isFinite(res)) {
    throw new Error("Hasil tidak terdefinisi");
  }
  return Math.round(res * 1000000) / 1000000;
}

function tanganiTombolKalkulator(aksi) {
  const exprEl = document.getElementById("kalk-ekspresi");
  const hasilEl = document.getElementById("kalk-hasil");

  if (aksi === "C") {
    state.kalkExpr = "";
    state.kalkDisplay = "0";
    state.kalkJustEvaluated = false;
  } else if (aksi === "BACKSPACE") {
    if (state.kalkJustEvaluated) {
      state.kalkExpr = "";
      state.kalkDisplay = "0";
      state.kalkJustEvaluated = false;
    } else if (state.kalkExpr.length > 0) {
      state.kalkExpr = state.kalkExpr.slice(0, -1);
      state.kalkDisplay = state.kalkExpr || "0";
    }
  } else if (aksi === "=") {
    if (!state.kalkExpr) return;
    try {
      const hasil = evaluasiEkspresiAman(state.kalkExpr);
      const ekspresiAsli = state.kalkExpr;
      state.kalkDisplay = String(hasil);
      state.kalkExpr = String(hasil);
      state.kalkJustEvaluated = true;

      state.riwayatKalkulator.unshift({
        id: `kalk_${Date.now()}`,
        ekspresi: ekspresiAsli,
        hasil,
        tanggal: Date.now()
      });
      state.riwayatKalkulator = state.riwayatKalkulator.slice(0, 20);
      simpanKeStorage(STORAGE_KEYS.RIWAYAT_KALK, state.riwayatKalkulator);
      renderRiwayatKalkulator();
    } catch (_) {
      state.kalkDisplay = "Error";
      state.kalkJustEvaluated = true;
    }
  } else if (aksi === "PAKAI") {
    const angka = Math.round(Math.abs(Number(hasilEl.dataset.raw || 0)));
    if (angka <= 0) {
      showToast("Hasil kalkulator masih 0.", "error");
      return;
    }
    pindahHalaman("page-beranda");
    document.getElementById("input-nominal").value = String(angka);
    perbaruiPreviewNominalInput();
    showToast(`Nominal ${formatRupiah(angka)} diisikan ke form transaksi.`, "sukses");
    return;
  } else {
    const isOperator = ["+", "-", "*", "/", "%"].includes(aksi);
    if (state.kalkJustEvaluated && !isOperator) {
      state.kalkExpr = aksi === "." ? "0." : aksi;
      state.kalkJustEvaluated = false;
    } else {
      if (state.kalkJustEvaluated && isOperator) {
        state.kalkJustEvaluated = false;
      }
      state.kalkExpr = `${state.kalkExpr}${aksi}`;
    }
    state.kalkDisplay = state.kalkExpr || "0";
  }

  exprEl.textContent = state.kalkExpr;
  hasilEl.textContent = state.kalkDisplay;
  const numericVal = Number(state.kalkDisplay);
  hasilEl.dataset.raw = Number.isFinite(numericVal) ? String(numericVal) : "0";
  perbaruiEstimasiKalkulator();
  triggerHaptic(10);
}

function renderRiwayatKalkulator() {
  const listEl = document.getElementById("daftar-riwayat-kalkulator");
  const emptyEl = document.getElementById("empty-state-kalkulator");
  if (!listEl || !emptyEl) return;

  if (!state.riwayatKalkulator.length) {
    listEl.innerHTML = "";
    emptyEl.classList.remove("tersembunyi");
    return;
  }
  emptyEl.classList.add("tersembunyi");

  listEl.innerHTML = state.riwayatKalkulator
    .map(
      (r) => `
      <div class="item-kartu">
        <div class="item-kartu-head">
          <div>
            <div class="item-judul">${escapeHtml(r.ekspresi)} = ${escapeHtml(String(r.hasil))}</div>
            <div class="item-meta">${formatTanggalSingkat(r.tanggal)}</div>
          </div>
          <button type="button" class="btn-kecil" data-kalk-pakai="${Number(r.hasil) || 0}">Pakai</button>
        </div>
      </div>
    `
    )
    .join("");
}

function pakaiHasilRiwayatKalk(val) {
  const clean = Math.round(Math.abs(Number(val) || 0));
  if (clean <= 0) return;
  pindahHalaman("page-beranda");
  document.getElementById("input-nominal").value = String(clean);
  perbaruiPreviewNominalInput();
  showToast(`Nominal ${formatRupiah(clean)} diisikan ke form transaksi.`, "sukses");
}

/* =========================================================
   KONVERSI SATUAN (DI BAWAH KALKULATOR, DI BALIK EMBLEM)
   ========================================================= */
const UNIT_MAP = {
  panjang: {
    km: { label: "Kilometer (km)", factor: 1000 },
    m: { label: "Meter (m)", factor: 1 },
    cm: { label: "Sentimeter (cm)", factor: 0.01 },
    mm: { label: "Milimeter (mm)", factor: 0.001 }
  },
  berat: {
    kg: { label: "Kilogram (kg)", factor: 1000 },
    g: { label: "Gram (g)", factor: 1 },
    mg: { label: "Miligram (mg)", factor: 0.001 },
    ons: { label: "Ons (100 g)", factor: 100 }
  },
  volume: {
    l: { label: "Liter (L)", factor: 1000 },
    ml: { label: "Mililiter (mL)", factor: 1 }
  },
  suhu: {
    c: { label: "Celsius (°C)" },
    f: { label: "Fahrenheit (°F)" },
    k: { label: "Kelvin (K)" }
  }
};

function perbaruiPilihanSatuan() {
  const kat = document.getElementById("konversi-kategori").value;
  const dariSel = document.getElementById("konversi-dari-satuan");
  const keSel = document.getElementById("konversi-ke-satuan");
  const units = UNIT_MAP[kat] || UNIT_MAP.panjang;
  const keys = Object.keys(units);

  const opts = keys.map((k) => `<option value="${k}">${units[k].label}</option>`).join("");
  dariSel.innerHTML = opts;
  keSel.innerHTML = opts;
  if (keys.length > 1) {
    keSel.selectedIndex = 1;
  }
  hitungKonversiSatuan();
}

function hitungKonversiSatuan() {
  const kat = document.getElementById("konversi-kategori").value;
  const dari = document.getElementById("konversi-dari-satuan").value;
  const ke = document.getElementById("konversi-ke-satuan").value;
  const val = Number(document.getElementById("konversi-nilai-input").value);
  const outEl = document.getElementById("konversi-hasil-teks");

  if (!Number.isFinite(val)) {
    outEl.textContent = "0";
    return;
  }

  if (kat === "suhu") {
    let celsius = val;
    if (dari === "f") celsius = ((val - 32) * 5) / 9;
    else if (dari === "k") celsius = val - 273.15;

    let hasil = celsius;
    if (ke === "f") hasil = (celsius * 9) / 5 + 32;
    else if (ke === "k") hasil = celsius + 273.15;

    const rounded = Math.round(hasil * 1000) / 1000;
    outEl.textContent = `${rounded} ${ke.toUpperCase()}`;
    return;
  }

  const units = UNIT_MAP[kat];
  const baseVal = val * (units[dari]?.factor || 1);
  const hasil = baseVal / (units[ke]?.factor || 1);
  const rounded = Math.round(hasil * 1000000) / 1000000;
  outEl.textContent = `${rounded} ${ke}`;
}

function toggleKonversiSatuan() {
  state.konversiTerbuka = !state.konversiTerbuka;
  const drawer = document.getElementById("panel-konversi-satuan");
  const btn = document.getElementById("btn-emblem-konversi");
  drawer.classList.toggle("tersembunyi", !state.konversiTerbuka);
  btn.classList.toggle("aktif", state.konversiTerbuka);
  btn.setAttribute("aria-expanded", String(state.konversiTerbuka));
  if (state.konversiTerbuka) {
    hitungKonversiSatuan();
  }
}

/* =========================================================
   HALAMAN SAYA: PROFIL, PENGATURAN, QR & CADANGAN DATA
   ========================================================= */
function perbaruiDrawerPengaturan() {
  const drawer = document.getElementById("panel-pengaturan-lengkap");
  const btn = document.getElementById("btn-toggle-pengaturan-gear");
  if (drawer) drawer.classList.toggle("tersembunyi", !state.pengaturanTerbuka);
  if (btn) {
    btn.classList.toggle("aktif", state.pengaturanTerbuka);
    btn.setAttribute("aria-expanded", String(state.pengaturanTerbuka));
  }
}

function renderProfilDanEkspor() {
  document.getElementById("input-profil-nama").value = state.profil.nama || "";
  document.getElementById("input-profil-tujuan").value = state.profil.tujuan || "";

  const eksporEl = document.getElementById("info-terakhir-ekspor");
  eksporEl.textContent = state.terakhirEkspor
    ? `Terakhir ekspor: ${state.terakhirEkspor}`
    : "Terakhir ekspor: Belum pernah";
  perbaruiInfoPenyimpanan();
}

function simpanProfil(event) {
  event.preventDefault();
  state.profil.nama = (document.getElementById("input-profil-nama").value || "").trim();
  state.profil.tujuan = (document.getElementById("input-profil-tujuan").value || "").trim();
  simpanKeStorage(STORAGE_KEYS.PROFIL, state.profil);
  showToast("Profil berhasil disimpan.", "sukses");
}

function simpanBudgetBulanan() {
  const val = Math.round(Number(document.getElementById("input-budget-bulanan").value) || 0);
  if (val < 0) return;
  state.budgetBulanan = val;
  simpanKeStorage(STORAGE_KEYS.BUDGET_BULANAN, state.budgetBulanan);
  renderBerandaDanAnalisis();
  showToast(val > 0 ? `Batas anggaran bulanan ${formatRupiah(val)} disimpan.` : "Batas anggaran dihapus.", "sukses");
}

function togglePanelQr(buka) {
  const panel = document.getElementById("panel-qr-saweria");
  const btnBuka = document.getElementById("btn-buka-qr-saweria");
  const btnTutup = document.getElementById("btn-tutup-qr-saweria");

  panel.classList.toggle("tersembunyi", !buka);
  btnBuka.classList.toggle("tersembunyi", buka);
  btnTutup.classList.toggle("tersembunyi", !buka);
}

function kirimApresiasiDukungan() {
  const input = document.getElementById("input-catatan-dukungan");
  const pesan = (input.value || "").trim();
  state.dukunganLog.unshift({
    id: `sup_${Date.now()}`,
    pesan,
    tanggal: Date.now()
  });
  simpanKeStorage(STORAGE_KEYS.DUKUNGAN_LOG, state.dukunganLog, true);
  input.value = "";
  document.getElementById("form-bukti-dukungan").classList.add("tersembunyi");
  document.getElementById("animasi-terima-kasih").classList.remove("tersembunyi");
  triggerHaptic([15, 20, 15]);
  showToast("Terima kasih atas dukungan & apresiasinya!", "sukses");
}

function unduhFile(konten, namaFile, mimeType) {
  const blob = new Blob([konten], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = namaFile;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function eksporJson() {
  const payload = {
    app: "RYAN FINANCE",
    exportedAt: new Date().toISOString(),
    transaksi: state.transaksi,
    catatan: state.catatan,
    hutangPiutang: state.hutangPiutang,
    riwayatKalkulator: state.riwayatKalkulator,
    kategoriCustom: state.kategoriCustom,
    budgetBulanan: state.budgetBulanan,
    profil: state.profil
  };
  const stamp = new Date().toISOString().slice(0, 10);
  unduhFile(JSON.stringify(payload, null, 2), `ryan-finance-backup-${stamp}.json`, "application/json");
  state.terakhirEkspor = new Date().toLocaleString("id-ID");
  simpanKeStorage(STORAGE_KEYS.TERAKHIR_EKSPOR, state.terakhirEkspor, true);
  renderProfilDanEkspor();
  showToast("Cadangan JSON berhasil diunduh.", "sukses");
}

function eksporCsv() {
  const header = ["Tanggal", "Jenis", "Kategori", "Nominal", "Keterangan", "Memo"];
  const rows = state.transaksi.map((t) => [
    new Date(Number(t.tanggal) || Date.now()).toISOString(),
    t.jenis,
    t.kategori,
    Number(t.nominal) || 0,
    t.keterangan || "",
    t.memo || ""
  ]);
  const csv = [header, ...rows]
    .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const stamp = new Date().toISOString().slice(0, 10);
  unduhFile(csv, `ryan-finance-transaksi-${stamp}.csv`, "text/csv;charset=utf-8;");
  state.terakhirEkspor = new Date().toLocaleString("id-ID");
  simpanKeStorage(STORAGE_KEYS.TERAKHIR_EKSPOR, state.terakhirEkspor, true);
  renderProfilDanEkspor();
  showToast("File CSV transaksi berhasil diunduh.", "sukses");
}

function imporJson(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const parsed = JSON.parse(String(reader.result || "{}"));
      if (!Array.isArray(parsed.transaksi)) {
        showToast("Format file JSON tidak sesuai.", "error");
        return;
      }
      const ok = await bukaKonfirmasi(
        "Impor Data JSON",
        "Data saat ini akan diganti dengan isi file cadangan JSON. Lanjutkan?"
      );
      if (!ok) return;

      state.transaksi = parsed.transaksi;
      state.catatan = Array.isArray(parsed.catatan) ? parsed.catatan : [];
      state.hutangPiutang = Array.isArray(parsed.hutangPiutang) ? parsed.hutangPiutang : [];
      state.riwayatKalkulator = Array.isArray(parsed.riwayatKalkulator) ? parsed.riwayatKalkulator : [];
      state.kategoriCustom = parsed.kategoriCustom || { pengeluaran: [], pemasukan: [] };
      state.budgetBulanan = Number(parsed.budgetBulanan) || 0;
      state.profil = parsed.profil || { nama: "", tujuan: "" };

      simpanKeStorage(STORAGE_KEYS.TRANSAKSI, state.transaksi, true);
      simpanKeStorage(STORAGE_KEYS.CATATAN, state.catatan, true);
      simpanKeStorage(STORAGE_KEYS.HUTANG_PIUTANG, state.hutangPiutang, true);
      simpanKeStorage(STORAGE_KEYS.RIWAYAT_KALK, state.riwayatKalkulator, true);
      simpanKeStorage(STORAGE_KEYS.KATEGORI_CUSTOM, state.kategoriCustom, true);
      simpanKeStorage(STORAGE_KEYS.BUDGET_BULANAN, state.budgetBulanan, true);
      simpanKeStorage(STORAGE_KEYS.PROFIL, state.profil);

      showToast("Data berhasil diimpor.", "sukses");
      renderSemua();
    } catch (_) {
      showToast("Gagal membaca file JSON.", "error");
    } finally {
      event.target.value = "";
    }
  };
  reader.readAsText(file);
}

async function resetDataDemo() {
  const ok = await bukaKonfirmasi(
    "Reset Data Uji",
    "Ganti data yang ada dengan contoh transaksi, catatan, dan piutang uji?"
  );
  if (!ok) return;
  seedDataDemo();
  showToast("Data uji berhasil dimuat.", "sukses");
  renderSemua();
}

async function hapusSemuaData() {
  const ok = await bukaKonfirmasi(
    "Hapus Semua Data",
    "Tindakan ini akan menghapus seluruh transaksi, catatan, hutang/piutang, dan profil. Yakin?"
  );
  if (!ok) return;

  state.transaksi = [];
  state.catatan = [];
  state.hutangPiutang = [];
  state.riwayatKalkulator = [];
  state.budgetBulanan = 0;

  simpanKeStorage(STORAGE_KEYS.TRANSAKSI, [], true);
  simpanKeStorage(STORAGE_KEYS.CATATAN, [], true);
  simpanKeStorage(STORAGE_KEYS.HUTANG_PIUTANG, [], true);
  simpanKeStorage(STORAGE_KEYS.RIWAYAT_KALK, [], true);
  simpanKeStorage(STORAGE_KEYS.BUDGET_BULANAN, 0);

  resetFormTransaksi();
  showToast("Semua data aplikasi telah dihapus.", "sukses");
  renderSemua();
}

/* =========================================================
   VOICE INPUT (WEB SPEECH API)
   ========================================================= */
function parseUcapanKeTransaksi(teks) {
  const raw = String(teks || "").toLowerCase().trim();
  let jenis = "pengeluaran";
  if (/\b(gaji|masuk|terima|bonus|thr|hadiah|laba|jual|cair)\b/.test(raw)) {
    jenis = "pemasukan";
  }

  let nominal = 0;
  const jutaMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*(jt|juta)/);
  const rbMatch = raw.match(/(\d+(?:[.,]\d+)?)\s*(rb|ribu|k)/);
  const angkaMatch = raw.match(/\d[\d.,]*/);

  if (jutaMatch) {
    nominal = Math.round(parseFloat(jutaMatch[1].replace(",", ".")) * 1000000);
  } else if (rbMatch) {
    nominal = Math.round(parseFloat(rbMatch[1].replace(",", ".")) * 1000);
  } else if (angkaMatch) {
    const cleaned = angkaMatch[0].replace(/\./g, "").replace(/,/g, ".");
    nominal = Math.round(parseFloat(cleaned) || 0);
  }

  let kategori = jenis === "pemasukan" ? "Gaji Utama" : "Makanan & Minuman";
  if (jenis === "pengeluaran") {
    if (/bensin|bbm|ojek|grab|gojek|kereta|bus|tol|parkir|transport/.test(raw)) {
      kategori = "Transportasi";
    } else if (/listrik|pln|air|pdam|wifi|internet|pulsa|tagihan/.test(raw)) {
      kategori = "Tagihan & Utilitas";
    } else if (/obat|dokter|klinik|apotek|rumah sakit|sehat/.test(raw)) {
      kategori = "Kesehatan";
    } else if (/nonton|bioskop|game|hiburan|jalan/.test(raw)) {
      kategori = "Hiburan & Gaya Hidup";
    } else if (/belanja|indomaret|alfamart|supermarket|beras|sembako/.test(raw)) {
      kategori = "Belanja Bulanan";
    }
  } else {
    if (/bonus|thr/.test(raw)) kategori = "Bonus & THR";
    else if (/freelance|proyek|usaha|jualan|order/.test(raw)) kategori = "Usaha / Freelance";
  }

  const keterangan = raw
    .replace(/(\d+(?:[.,]\d+)?)\s*(jt|juta|rb|ribu|k)?/g, " ")
    .replace(/\b(masuk|keluar|pengeluaran|pemasukan|rupiah|rp)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  return {
    nominal,
    jenis,
    kategori,
    keterangan: keterangan ? keterangan.charAt(0).toUpperCase() + keterangan.slice(1) : kategori
  };
}

function terapkanDraftVoiceKeForm() {
  const draft = state.voiceDraft;
  if (draft.nominal > 0) {
    document.getElementById("input-nominal").value = String(draft.nominal);
    perbaruiPreviewNominalInput();
  }
  document.getElementById("input-jenis").value = draft.jenis;
  renderDropdownKategori();
  const katSelect = document.getElementById("input-kategori");
  if ([...katSelect.options].some((o) => o.value === draft.kategori)) {
    katSelect.value = draft.kategori;
  }
  if (draft.keterangan) {
    document.getElementById("input-keterangan").value = draft.keterangan;
  }
}

function perbaruiPanelVoice(statusText, transkripText, feedbackText = "") {
  const panel = document.getElementById("voice-preview-panel");
  panel.classList.remove("tersembunyi");
  document.getElementById("voice-status-pesan").textContent = statusText;
  document.getElementById("voice-transkrip-teks").textContent = transkripText;

  const fbEl = document.getElementById("voice-feedback-pesan");
  if (feedbackText) {
    fbEl.textContent = feedbackText;
    fbEl.classList.remove("tersembunyi");
  } else {
    fbEl.classList.add("tersembunyi");
  }

  const saranRow = document.getElementById("voice-saran-row");
  const d = state.voiceDraft;
  saranRow.innerHTML = d.nominal > 0
    ? `<span class="badge-aksen">${d.jenis === "pemasukan" ? "Pemasukan" : "Pengeluaran"} • ${formatRupiah(d.nominal)} • ${escapeHtml(d.kategori)}</span>`
    : `<span class="badge-netral">Nominal belum terdeteksi</span>`;
}

function hentikanVoiceRecognition() {
  state.isListening = false;
  const btn = document.getElementById("btn-voice-floating");
  const label = document.getElementById("label-voice-floating");
  if (btn) {
    btn.classList.remove("merekam");
    btn.setAttribute("aria-pressed", "false");
  }
  if (label) label.textContent = "Voice";
  if (state.recognition) {
    try {
      state.recognition.stop();
    } catch (_) {}
  }
}

function mulaiVoiceRecognition() {
  const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRec) {
    perbaruiPanelVoice(
      "Voice tidak didukung di browser ini",
      "Gunakan form ketik atau tombol preset nominal di bawah.",
      "Browser tidak menyediakan Web Speech API."
    );
    return;
  }

  if (state.isListening) {
    hentikanVoiceRecognition();
    return;
  }

  const rec = new SpeechRec();
  rec.lang = "id-ID";
  rec.interimResults = true;
  rec.maxAlternatives = 1;
  state.recognition = rec;
  state.isListening = true;

  const btn = document.getElementById("btn-voice-floating");
  const label = document.getElementById("label-voice-floating");
  btn.classList.add("merekam");
  btn.setAttribute("aria-pressed", "true");
  label.textContent = "Stop";

  perbaruiPanelVoice("Mendengarkan suara...", "Silakan ucapkan transaksi Anda...");

  rec.onresult = (event) => {
    let transcript = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      transcript += event.results[i][0].transcript;
    }
    state.voiceDraft = parseUcapanKeTransaksi(transcript);
    terapkanDraftVoiceKeForm();
    perbaruiPanelVoice("Suara terdeteksi", `"${transcript}"`);
  };

  rec.onerror = (event) => {
    hentikanVoiceRecognition();
    perbaruiPanelVoice(
      "Gagal menangkap suara",
      "Pastikan izin mikrofon aktif atau coba ucapkan ulang.",
      `Error: ${event.error || "tidak diketahui"}`
    );
  };

  rec.onend = () => {
    hentikanVoiceRecognition();
  };

  try {
    rec.start();
  } catch (_) {
    hentikanVoiceRecognition();
  }
}

/* =========================================================
   SERVICE WORKER REGISTRATION
   ========================================================= */
function daftarkanServiceWorker() {
  if (!("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js")
      .then((reg) => {
        if (reg.waiting) {
          state.waitingWorker = reg.waiting;
          document.getElementById("sw-update-banner").classList.remove("tersembunyi");
        }
        reg.addEventListener("updatefound", () => {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener("statechange", () => {
            if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
              state.waitingWorker = newWorker;
              document.getElementById("sw-update-banner").classList.remove("tersembunyi");
            }
          });
        });
      })
      .catch(() => {});
  });
}

/* =========================================================
   RENDER SEMUA & EVENT LISTENERS
   ========================================================= */
function renderSemua() {
  renderDropdownKategori();
  perbaruiPreviewNominalInput();
  renderBerandaDanAnalisis();
  renderAktivitas();
  renderCatatan();
  renderHutangPiutang();
  renderJatuhTempo();
  renderRekapCatatan();
  renderRiwayatKalkulator();
  renderProfilDanEkspor();
}

function pasangEventListeners() {
  // Status online/offline
  window.addEventListener("online", () => {
    perbaruiBadgeCloud(state.currentUser ? "Syncing..." : "Lokal", state.currentUser ? "netral" : "netral");
    if (state.currentUser) jadwalkanSinkronCloud();
  });
  window.addEventListener("offline", () => {
    perbaruiBadgeCloud("Offline", "netral");
  });

  // Tombol login/logout Google (Firebase)
  document.getElementById("btn-firebase-login")?.addEventListener("click", async () => {
    try {
      perbaruiBadgeCloud("Syncing...", "netral");
      await loginWithGoogle();
      showToast("Login Google berhasil.", "sukses");
    } catch (err) {
      perbaruiBadgeCloud(navigator.onLine ? "Lokal" : "Offline", "netral");
      showToast(`Gagal login Google: ${err?.message || "coba lagi"}`, "error");
    }
  });

  document.getElementById("btn-firebase-logout")?.addEventListener("click", async () => {
    try {
      await logoutGoogle();
      showToast("Berhasil keluar dari akun Google.", "sukses");
    } catch (_) {
      showToast("Gagal keluar dari akun.", "error");
    }
  });

  // Event delegation untuk item dinamis (transaksi, catatan, hutang/piutang, kalkulator)
  document.addEventListener("click", (e) => {
    const target = e.target.closest("button");
    if (!target) return;

    if (target.dataset.trxEdit) {
      mulaiEditTransaksi(target.dataset.trxEdit);
    } else if (target.dataset.trxHapus) {
      hapusTransaksi(target.dataset.trxHapus);
    } else if (target.dataset.catPin) {
      togglePinCatatan(target.dataset.catPin);
    } else if (target.dataset.catHapus) {
      hapusCatatan(target.dataset.catHapus);
    } else if (target.dataset.hpCicil) {
      cicilHutangPiutang(target.dataset.hpCicil);
    } else if (target.dataset.hpLunas) {
      tandaiLunasHp(target.dataset.hpLunas);
    } else if (target.dataset.hpHapus) {
      hapusHp(target.dataset.hpHapus);
    } else if (target.dataset.kalkPakai !== undefined) {
      pakaiHasilRiwayatKalk(Number(target.dataset.kalkPakai));
    }
  });

  // Aktivitas pengguna untuk auto-lock
  ["pointerdown", "keydown", "touchstart"].forEach((ev) => {
    document.addEventListener(ev, () => {
      state.lastActivityTs = Date.now();
    }, { passive: true });
  });

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") {
      const menit = Number(state.pengaturan.autolockMenit) || 0;
      if (state.pinHash && menit > 0) {
        state.terkunci = true;
        perbaruiTampilanKunciPin();
      }
    } else {
      cekAutoLock();
    }
  });

  setInterval(cekAutoLock, 15000);

  // Header scroll hide/show & Gear Beranda -> Pengaturan
  window.addEventListener("scroll", () => {
    const currentY = window.scrollY;
    const header = document.getElementById("app-header");
    if (!header) return;
    if (currentY > lastScrollY && currentY > 80) {
      header.classList.add("header-sembunyi");
    } else if (currentY < lastScrollY) {
      header.classList.remove("header-sembunyi");
    }
    lastScrollY = currentY;
  }, { passive: true });

  document.getElementById("btn-header-gear").addEventListener("click", bukaPengaturanDariHeader);

  // Navigasi 5 Tab
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      pindahHalaman(btn.dataset.targetPage);
    });
  });

  // Toggle saldo mata
  document.getElementById("btn-toggle-saldo").addEventListener("click", () => {
    state.pengaturan.saldoTersembunyiSaatIni = !state.pengaturan.saldoTersembunyiSaatIni;
    perbaruiIkonMataSaldo();
    renderBerandaDanAnalisis();
    renderAktivitas();
    triggerHaptic(12);
  });

  // Form transaksi & nominal
  document.getElementById("input-jenis").addEventListener("change", renderDropdownKategori);
  document.getElementById("input-nominal").addEventListener("input", perbaruiPreviewNominalInput);
  document.getElementById("form-transaksi").addEventListener("submit", simpanTransaksi);
  document.getElementById("btn-batal-edit-transaksi").addEventListener("click", resetFormTransaksi);

  document.querySelectorAll("[data-tambah-nominal]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const addVal = Number(btn.dataset.tambahNominal) || 0;
      const inp = document.getElementById("input-nominal");
      const current = Number(inp.value) || 0;
      inp.value = String(Math.round(current + addVal));
      perbaruiPreviewNominalInput();
      triggerHaptic(12);
    });
  });

  // Voice floating & koreksi
  document.getElementById("btn-voice-floating").addEventListener("click", mulaiVoiceRecognition);
  document.getElementById("btn-tutup-voice-panel").addEventListener("click", () => {
    hentikanVoiceRecognition();
    document.getElementById("voice-preview-panel").classList.add("tersembunyi");
  });
  document.getElementById("btn-kali-seribu").addEventListener("click", () => {
    state.voiceDraft.nominal = Math.round((state.voiceDraft.nominal || 0) * 1000);
    terapkanDraftVoiceKeForm();
    perbaruiPanelVoice("Nominal dikali 1.000", `"${state.voiceDraft.keterangan || "Draft suara"}"`);
  });
  document.getElementById("btn-bagi-seribu").addEventListener("click", () => {
    state.voiceDraft.nominal = Math.round((state.voiceDraft.nominal || 0) / 1000);
    terapkanDraftVoiceKeForm();
    perbaruiPanelVoice("Nominal dibagi 1.000", `"${state.voiceDraft.keterangan || "Draft suara"}"`);
  });
  document.getElementById("btn-tukar-jenis").addEventListener("click", () => {
    state.voiceDraft.jenis = state.voiceDraft.jenis === "pemasukan" ? "pengeluaran" : "pemasukan";
    terapkanDraftVoiceKeForm();
    perbaruiPanelVoice("Jenis transaksi ditukar", `"${state.voiceDraft.keterangan || "Draft suara"}"`);
  });
  document.getElementById("btn-edit-angka-suara").addEventListener("click", () => {
    const raw = prompt("Masukkan nominal (angka):", String(state.voiceDraft.nominal || ""));
    if (raw === null) return;
    const n = Math.round(Number(raw));
    if (Number.isFinite(n) && n >= 0) {
      state.voiceDraft.nominal = n;
      terapkanDraftVoiceKeForm();
      perbaruiPanelVoice("Nominal diperbarui", `"${state.voiceDraft.keterangan || "Draft suara"}"`);
    }
  });
  document.getElementById("btn-fokus-nominal").addEventListener("click", () => {
    pindahHalaman("page-beranda");
    document.getElementById("input-nominal").focus();
  });

  // Catatan & Hutang Piutang
  document.querySelectorAll("[data-buka-panel]").forEach((btn) => {
    btn.addEventListener("click", () => bukaPanelCatatan(btn.dataset.bukaPanel));
  });
  document.querySelectorAll("[data-tutup-panel]").forEach((btn) => {
    btn.addEventListener("click", () => {
      if (state.panelCatatanTerbuka === btn.dataset.tutupPanel) {
        bukaPanelCatatan(btn.dataset.tutupPanel);
      }
    });
  });

  document.getElementById("form-catatan").addEventListener("submit", simpanCatatan);
  document.getElementById("cari-catatan-input").addEventListener("input", (e) => {
    state.kataKunciCatatan = e.target.value || "";
    renderCatatan();
  });

  document.getElementById("form-hutang-piutang").addEventListener("submit", simpanHutangPiutang);
  document.getElementById("cari-hutang-input").addEventListener("input", (e) => {
    state.kataKunciHutang = e.target.value || "";
    renderHutangPiutang();
  });
  document.querySelectorAll("[data-filter-hp]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.filterHpAktif = btn.dataset.filterHp;
      document.querySelectorAll("[data-filter-hp]").forEach((b) => b.classList.toggle("aktif", b === btn));
      renderHutangPiutang();
    });
  });

  // Aktivitas filter & diagram
  document.querySelectorAll("[data-periode]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.periodeAktif = btn.dataset.periode;
      document.querySelectorAll("[data-periode]").forEach((b) => b.classList.toggle("aktif", b === btn));
      renderBerandaDanAnalisis();
      renderAktivitas();
    });
  });
  document.querySelectorAll("[data-jenis-filter]").forEach((btn) => {
    btn.addEventListener("click", () => {
      state.jenisFilterAktif = btn.dataset.jenisFilter;
      document.querySelectorAll("[data-jenis-filter]").forEach((b) => b.classList.toggle("aktif", b === btn));
      renderBerandaDanAnalisis();
      renderAktivitas();
    });
  });
  document.getElementById("cari-transaksi-input").addEventListener("input", (e) => {
    state.kataKunciTransaksi = e.target.value || "";
    renderAktivitas();
  });
  document.getElementById("filter-kategori-select").addEventListener("change", (e) => {
    state.kategoriFilterAktif = e.target.value || "";
    renderBerandaDanAnalisis();
    renderAktivitas();
  });
  document.getElementById("sort-transaksi-select").addEventListener("change", (e) => {
    state.sortTransaksiAktif = e.target.value || "terbaru";
    renderAktivitas();
  });
  document.getElementById("filter-nominal-min").addEventListener("input", (e) => {
    const v = Number(e.target.value);
    state.nominalMinFilter = e.target.value !== "" && Number.isFinite(v) ? v : null;
    renderAktivitas();
  });
  document.getElementById("filter-nominal-max").addEventListener("input", (e) => {
    const v = Number(e.target.value);
    state.nominalMaxFilter = e.target.value !== "" && Number.isFinite(v) ? v : null;
    renderAktivitas();
  });

  document.getElementById("btn-diagram-keluar").addEventListener("click", () => {
    state.diagramJenisAktif = "keluar";
    document.getElementById("btn-diagram-keluar").classList.add("aktif");
    document.getElementById("btn-diagram-masuk").classList.remove("aktif");
    renderBerandaDanAnalisis();
  });
  document.getElementById("btn-diagram-masuk").addEventListener("click", () => {
    state.diagramJenisAktif = "masuk";
    document.getElementById("btn-diagram-masuk").classList.add("aktif");
    document.getElementById("btn-diagram-keluar").classList.remove("aktif");
    renderBerandaDanAnalisis();
  });

  document.getElementById("btn-hapus-hasil-filter").addEventListener("click", async () => {
    const list = getTransaksiTersaring();
    if (!list.length) {
      showToast("Tidak ada transaksi pada hasil filter saat ini.", "error");
      return;
    }
    const ok = await bukaKonfirmasi(
      "Hapus Hasil Filter",
      `Hapus ${list.length} transaksi yang sedang tampil pada hasil filter?`
    );
    if (!ok) return;
    const idsToDelete = new Set(list.map((t) => t.id));
    state.transaksi = state.transaksi.filter((t) => !idsToDelete.has(t.id));
    simpanKeStorage(STORAGE_KEYS.TRANSAKSI, state.transaksi);
    showToast(`${list.length} transaksi hasil filter dihapus.`, "sukses");
    renderSemua();
  });

  // Kalkulator & Konversi Satuan
  document.getElementById("btn-mode-keypad").addEventListener("click", () => {
    document.getElementById("kalkulator-keypad-view").classList.remove("tersembunyi");
    document.getElementById("kalkulator-riwayat-view").classList.add("tersembunyi");
    document.getElementById("btn-mode-keypad").classList.add("aktif");
    document.getElementById("btn-mode-riwayat-kalk").classList.remove("aktif");
  });
  document.getElementById("btn-mode-riwayat-kalk").addEventListener("click", () => {
    document.getElementById("kalkulator-keypad-view").classList.add("tersembunyi");
    document.getElementById("kalkulator-riwayat-view").classList.remove("tersembunyi");
    document.getElementById("btn-mode-riwayat-kalk").classList.add("aktif");
    document.getElementById("btn-mode-keypad").classList.remove("aktif");
  });

  document.querySelectorAll("[data-kalk]").forEach((btn) => {
    btn.addEventListener("click", () => tanganiTombolKalkulator(btn.dataset.kalk));
  });

  document.getElementById("btn-salin-hasil-kalk").addEventListener("click", async () => {
    const val = document.getElementById("kalk-hasil").textContent || "0";
    try {
      await navigator.clipboard.writeText(val);
      showToast(`Hasil ${val} disalin.`, "sukses");
    } catch (_) {
      showToast(`Hasil: ${val}`, "info");
    }
  });

  document.getElementById("btn-emblem-konversi").addEventListener("click", toggleKonversiSatuan);
  document.getElementById("konversi-kategori").addEventListener("change", perbaruiPilihanSatuan);
  document.getElementById("konversi-dari-satuan").addEventListener("change", hitungKonversiSatuan);
  document.getElementById("konversi-ke-satuan").addEventListener("change", hitungKonversiSatuan);
  document.getElementById("konversi-nilai-input").addEventListener("input", hitungKonversiSatuan);

  // Halaman Saya: QR, Pengaturan, Profil, Budget, PIN, Backup
  document.getElementById("btn-buka-qr-saweria").addEventListener("click", () => togglePanelQr(true));
  document.getElementById("btn-tutup-qr-saweria").addEventListener("click", () => togglePanelQr(false));
  document.getElementById("btn-toggle-bukti-dukungan").addEventListener("click", () => {
    document.getElementById("form-bukti-dukungan").classList.toggle("tersembunyi");
  });
  document.getElementById("btn-kirim-dukungan").addEventListener("click", kirimApresiasiDukungan);

  document.getElementById("btn-toggle-pengaturan-gear").addEventListener("click", () => {
    state.pengaturanTerbuka = !state.pengaturanTerbuka;
    perbaruiDrawerPengaturan();
  });

  document.getElementById("form-profil").addEventListener("submit", simpanProfil);
  document.getElementById("btn-simpan-budget").addEventListener("click", simpanBudgetBulanan);

  const simpanPengaturan = () => {
    simpanKeStorage(STORAGE_KEYS.PENGATURAN, state.pengaturan, true);
    terapkanPengaturanVisual();
    renderBerandaDanAnalisis();
    renderAktivitas();
  };

  document.getElementById("toggle-sembunyi-saldo").addEventListener("change", (e) => {
    state.pengaturan.sembunyiSaldoDefault = Boolean(e.target.checked);
    state.pengaturan.saldoTersembunyiSaatIni = Boolean(e.target.checked);
    simpanPengaturan();
  });
  document.getElementById("toggle-tema-terang").addEventListener("change", (e) => {
    state.pengaturan.temaTerang = Boolean(e.target.checked);
    simpanPengaturan();
  });
  document.getElementById("toggle-font-besar").addEventListener("change", (e) => {
    state.pengaturan.fontBesar = Boolean(e.target.checked);
    simpanPengaturan();
  });
  document.getElementById("toggle-reduced-motion").addEventListener("change", (e) => {
    state.pengaturan.reducedMotion = Boolean(e.target.checked);
    simpanPengaturan();
  });
  document.getElementById("toggle-haptic-feedback").addEventListener("change", (e) => {
    state.pengaturan.hapticAktif = Boolean(e.target.checked);
    simpanPengaturan();
  });
  document.getElementById("select-autolock-menit").addEventListener("change", (e) => {
    state.pengaturan.autolockMenit = Number(e.target.value) || 0;
    simpanPengaturan();
  });

  document.getElementById("btn-simpan-pin").addEventListener("click", simpanPinBaru);
  document.getElementById("btn-nonaktifkan-pin").addEventListener("click", nonaktifkanPin);
  document.getElementById("btn-buka-pin").addEventListener("click", bukaKunciPin);
  document.getElementById("pin-masuk-input").addEventListener("keydown", (e) => {
    if (e.key === "Enter") bukaKunciPin();
  });

  document.getElementById("btn-ekspor-json").addEventListener("click", eksporJson);
  document.getElementById("btn-ekspor-csv").addEventListener("click", eksporCsv);
  document.getElementById("input-impor-json").addEventListener("change", imporJson);
  document.getElementById("btn-reset-demo").addEventListener("click", resetDataDemo);
  document.getElementById("btn-hapus-semua-data").addEventListener("click", hapusSemuaData);
  document.getElementById("btn-storage-backup").addEventListener("click", eksporJson);

  // Modal Konfirmasi
  document.getElementById("btn-confirm-batal").addEventListener("click", () => tutupKonfirmasi(false));
  document.getElementById("btn-confirm-lanjut").addEventListener("click", () => tutupKonfirmasi(true));

  // Service Worker Update
  document.getElementById("btn-reload-sw").addEventListener("click", () => {
    if (state.waitingWorker) {
      state.waitingWorker.postMessage({ type: "SKIP_WAITING" });
    }
    window.location.reload();
  });
}

/* =========================================================
   INISIALISASI APLIKASI
   ========================================================= */
document.addEventListener("DOMContentLoaded", () => {
  muatDataAwal();
  terapkanPengaturanVisual();
  perbaruiTampilanKunciPin();
  perbaruiDrawerPengaturan();
  perbaruiAksiBerandaKhusus();
  perbaruiPilihanSatuan();
  pasangEventListeners();
  renderSemua();
  inisialisasiFirebaseSync();
  daftarkanServiceWorker();
});
