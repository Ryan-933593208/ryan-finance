const STORAGE_KEY = "ryan_finance_transaksi";
const PROFIL_KEY = "ryan_finance_profil";
const CATATAN_KEY = "ryan_finance_catatan";
const CALC_RIWAYAT_KEY = "ryan_finance_calc_riwayat";
const SALDO_TERSEMBUNYI_KEY = "ryan_finance_saldo_tersembunyi";
const PENGATURAN_KEY = "ryan_finance_pengaturan";

const KATEGORI_MASUK = [
  "Gaji & Tunjangan",
  "Usaha & Freelance",
  "Bonus & Hadiah",
  "Pengembalian Dana",
  "Lainnya"
];

const KATEGORI_KELUAR = [
  "Makanan & Minuman",
  "Transportasi",
  "Tempat Tinggal & Tagihan",
  "Belanja & Kebutuhan",
  "Hiburan & Gaya Hidup",
  "Kesehatan & Pendidikan",
  "Tabungan & Investasi",
  "Lainnya"
];

const SEMUA_KATEGORI = Array.from(new Set([...KATEGORI_MASUK, ...KATEGORI_KELUAR]));

let daftarTransaksi = muatTransaksi();
let profilPengguna = muatProfil();
let daftarCatatan = muatCatatan();
let riwayatKalkulator = muatRiwayatKalkulator();

let saldoTersembunyi = localStorage.getItem(SALDO_TERSEMBUNYI_KEY) === "1";
let filterAktif = "semua";
let modePeriode = "semua";
let idSedangDiedit = null;
let idCatatanDiedit = null;
let halamanAktif = "beranda";

let calcEkspresi = "";
let calcNilaiLayar = "0";
let modeKalkulatorTab = "keypad";

function muatPengaturan() {
  try {
    const mentah = localStorage.getItem(PENGATURAN_KEY);
    if (!mentah) return { autoSembunyi: false, pin: "" };
    const parsed = JSON.parse(mentah);
    return {
      autoSembunyi: Boolean(parsed.autoSembunyi),
      pin: String(parsed.pin || "")
    };
  } catch {
    return { autoSembunyi: false, pin: "" };
  }
}

let pengaturanAplikasi = muatPengaturan();
if (pengaturanAplikasi.autoSembunyi) {
  saldoTersembunyi = true;
  localStorage.setItem(SALDO_TERSEMBUNYI_KEY, "1");
}

function simpanPengaturanKeStorage() {
  localStorage.setItem(PENGATURAN_KEY, JSON.stringify(pengaturanAplikasi));
}

function muatTransaksi() {
  try {
    const mentah = localStorage.getItem(STORAGE_KEY);
    if (!mentah) return [];
    const parsed = JSON.parse(mentah);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item === "object")
      .map((item, idx) => {
        const kategoriMentah = String(item.kategori || "").trim();
        const kategoriValid = SEMUA_KATEGORI.includes(kategoriMentah)
          ? kategoriMentah
          : "Lainnya";
        return {
          id: Number(item.id) || Date.now() + idx,
          keterangan: String(item.keterangan || "").trim(),
          kategori: kategoriValid,
          nominal: Math.abs(Number(item.nominal) || 0),
          jenis: item.jenis === "keluar" ? "keluar" : "masuk",
          tanggalIso: item.tanggalIso || new Date().toISOString()
        };
      })
      .filter((item) => item.keterangan.length > 0 && item.nominal > 0);
  } catch {
    return [];
  }
}

function muatProfil() {
  try {
    const mentah = localStorage.getItem(PROFIL_KEY);
    if (!mentah) return { nama: "Ryan", catatan: "" };
    const parsed = JSON.parse(mentah);
    return {
      nama: String(parsed.nama || "Ryan"),
      catatan: String(parsed.catatan || "")
    };
  } catch {
    return { nama: "Ryan", catatan: "" };
  }
}

function muatCatatan() {
  try {
    const mentah = localStorage.getItem(CATATAN_KEY);
    if (!mentah) return [];
    const parsed = JSON.parse(mentah);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item === "object")
      .map((item, idx) => ({
        id: Number(item.id) || Date.now() + idx,
        judul: String(item.judul || "").trim(),
        isi: String(item.isi || "").trim(),
        tanggalIso: item.tanggalIso || new Date().toISOString()
      }))
      .filter((item) => item.judul.length > 0 || item.isi.length > 0);
  } catch {
    return [];
  }
}

function muatRiwayatKalkulator() {
  try {
    const mentah = localStorage.getItem(CALC_RIWAYAT_KEY);
    if (!mentah) return [];
    const parsed = JSON.parse(mentah);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item) => item && typeof item === "object")
      .map((item, idx) => ({
        id: Number(item.id) || Date.now() + idx,
        ekspresi: String(item.ekspresi || ""),
        hasil: Number(item.hasil) || 0,
        tanggalIso: item.tanggalIso || new Date().toISOString()
      }))
      .filter((item) => Number.isFinite(item.hasil));
  } catch {
    return [];
  }
}

function formatRupiah(angka) {
  return "Rp" + Number(angka || 0).toLocaleString("id-ID");
}

function bersihkanAngkaNominal(nilaiInput) {
  const digitOnly = String(nilaiInput || "").replace(/\D/g, "");
  return digitOnly ? Number(digitOnly) : 0;
}

function formatRibuanInput(angka) {
  if (!angka || angka <= 0) return "";
  return Number(angka).toLocaleString("id-ID");
}

function terapkanFormatRibuanKeInput(inputEl) {
  const angka = bersihkanAngkaNominal(inputEl.value);
  inputEl.value = formatRibuanInput(angka);
}

function escapeHTML(teks) {
  return String(teks)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function keInputDatetimeLocal(tanggal) {
  const offsetMs = tanggal.getTimezoneOffset() * 60000;
  return new Date(tanggal.getTime() - offsetMs).toISOString().slice(0, 16);
}

function keKeyTanggalLokal(tanggal) {
  const offsetMs = tanggal.getTimezoneOffset() * 60000;
  return new Date(tanggal.getTime() - offsetMs).toISOString().slice(0, 10);
}

function formatTanggal(isoString) {
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return isoString;
  return d.toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

function isiTanggalHariIni() {
  const sekarang = new Date();
  const inputTanggal = document.getElementById("tanggal");
  if (inputTanggal instanceof HTMLInputElement) {
    inputTanggal.value = keInputDatetimeLocal(sekarang);
  }

  const filterTanggal = document.getElementById("filter-tanggal");
  if (filterTanggal instanceof HTMLInputElement && !filterTanggal.value) {
    filterTanggal.value = keKeyTanggalLokal(sekarang);
  }

  const filterBulan = document.getElementById("filter-bulan");
  if (filterBulan instanceof HTMLInputElement && !filterBulan.value) {
    filterBulan.value = keKeyTanggalLokal(sekarang).slice(0, 7);
  }

  isiPilihanTahun(sekarang.getFullYear());
}

function isiPilihanTahun(tahunSekarang) {
  const selectTahun = document.getElementById("filter-tahun");
  if (!(selectTahun instanceof HTMLSelectElement)) return;

  const nilaiLama = selectTahun.value;
  const setTahun = new Set([tahunSekarang]);
  daftarTransaksi.forEach((item) => {
    const d = new Date(item.tanggalIso);
    if (!Number.isNaN(d.getTime())) {
      setTahun.add(d.getFullYear());
    }
  });

  const daftarTahun = Array.from(setTahun).sort((a, b) => b - a);
  selectTahun.innerHTML = daftarTahun
    .map((th) => `<option value="${th}">${th}</option>`)
    .join("");

  if (nilaiLama && daftarTahun.includes(Number(nilaiLama))) {
    selectTahun.value = nilaiLama;
  } else {
    selectTahun.value = String(tahunSekarang);
  }
}

function perbaruiOpsiKategori(jenis, kategoriTerpilih) {
  const selectKategori = document.getElementById("kategori");
  if (!(selectKategori instanceof HTMLSelectElement)) return;

  const daftarOpsi = jenis === "keluar" ? KATEGORI_KELUAR : KATEGORI_MASUK;
  const opsiFinal =
    kategoriTerpilih && !daftarOpsi.includes(kategoriTerpilih)
      ? [kategoriTerpilih, ...daftarOpsi]
      : daftarOpsi;

  selectKategori.innerHTML = opsiFinal
    .map((kat) => `<option value="${escapeHTML(kat)}">${escapeHTML(kat)}</option>`)
    .join("");

  if (kategoriTerpilih && opsiFinal.includes(kategoriTerpilih)) {
    selectKategori.value = kategoriTerpilih;
  } else {
    selectKategori.value = opsiFinal[0];
  }
}

function simpanKeStorage() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(daftarTransaksi));
}

function simpanCatatanKeStorage() {
  localStorage.setItem(CATATAN_KEY, JSON.stringify(daftarCatatan));
}

function simpanRiwayatKalkulator() {
  localStorage.setItem(CALC_RIWAYAT_KEY, JSON.stringify(riwayatKalkulator));
}

function hitungRingkasan() {
  let totalMasuk = 0;
  let totalKeluar = 0;
  daftarTransaksi.forEach((item) => {
    const nilai = Number(item.nominal) || 0;
    if (item.jenis === "masuk") {
      totalMasuk += nilai;
    } else if (item.jenis === "keluar") {
      totalKeluar += nilai;
    }
  });
  return {
    totalMasuk,
    totalKeluar,
    saldo: totalMasuk - totalKeluar
  };
}

function pindahHalaman(namaHalaman) {
  halamanAktif = namaHalaman;

  document.querySelectorAll(".page").forEach((sec) => {
    if (sec.id === `page-${namaHalaman}`) {
      sec.classList.add("aktif");
    } else {
      sec.classList.remove("aktif");
    }
  });

  document.querySelectorAll(".nav-item").forEach((btn) => {
    if (btn.getAttribute("data-page") === namaHalaman) {
      btn.classList.add("aktif");
    } else {
      btn.classList.remove("aktif");
    }
  });

  if (namaHalaman === "catatan") {
    renderCatatan();
  } else if (namaHalaman === "aktivitas") {
    isiPilihanTahun(new Date().getFullYear());
    renderAktivitas();
  } else if (namaHalaman === "kalkulator") {
    renderKalkulator();
  } else if (namaHalaman === "beranda") {
    renderBeranda();
  }
}

function toggleSembunyikanSaldo() {
  saldoTersembunyi = !saldoTersembunyi;
  localStorage.setItem(SALDO_TERSEMBUNYI_KEY, saldoTersembunyi ? "1" : "0");
  renderBeranda();
}

function tanganiSubmitForm() {
  const inputKeterangan = document.getElementById("keterangan");
  const selectKategori = document.getElementById("kategori");
  const inputNominal = document.getElementById("nominal");
  const inputTanggal = document.getElementById("tanggal");
  const selectJenis = document.getElementById("jenis");

  if (
    !(inputKeterangan instanceof HTMLInputElement) ||
    !(selectKategori instanceof HTMLSelectElement) ||
    !(inputNominal instanceof HTMLInputElement) ||
    !(selectJenis instanceof HTMLSelectElement)
  ) {
    alert("Form input tidak ditemukan.");
    return;
  }

  const keterangan = inputKeterangan.value.trim();
  const jenis = selectJenis.value === "keluar" ? "keluar" : "masuk";
  const daftarKategoriAktif = jenis === "keluar" ? KATEGORI_KELUAR : KATEGORI_MASUK;
  const kategori =
    daftarKategoriAktif.includes(selectKategori.value) ||
    SEMUA_KATEGORI.includes(selectKategori.value)
      ? selectKategori.value
      : daftarKategoriAktif[0];
  const nominal = bersihkanAngkaNominal(inputNominal.value);

  let tanggalIso = new Date().toISOString();
  if (inputTanggal instanceof HTMLInputElement && inputTanggal.value) {
    const parsedDate = new Date(inputTanggal.value);
    if (!Number.isNaN(parsedDate.getTime())) {
      tanggalIso = parsedDate.toISOString();
    }
  }

  if (!keterangan) {
    alert("Silakan isi keterangan transaksi terlebih dahulu.");
    inputKeterangan.focus();
    return;
  }

  if (!Number.isFinite(nominal) || nominal <= 0) {
    alert("Nominal harus lebih dari 0.");
    inputNominal.focus();
    return;
  }

  const sedangUpdate = idSedangDiedit !== null;

  if (sedangUpdate) {
    daftarTransaksi = daftarTransaksi.map((item) =>
      item.id === idSedangDiedit
        ? { ...item, keterangan, kategori, nominal, jenis, tanggalIso }
        : item
    );
    batalEdit();
  } else {
    daftarTransaksi.unshift({
      id: Date.now(),
      keterangan,
      kategori,
      nominal,
      jenis,
      tanggalIso
    });
    inputKeterangan.value = "";
    inputNominal.value = "";
    selectJenis.value = "masuk";
    perbaruiOpsiKategori("masuk");
    isiTanggalHariIni();
    inputKeterangan.focus();
  }

  simpanKeStorage();
  renderSemua();

  if (sedangUpdate) {
    pindahHalaman("aktivitas");
  }
}

function mulaiEdit(id) {
  const target = daftarTransaksi.find((item) => item.id === id);
  if (!target) return;

  const inputKeterangan = document.getElementById("keterangan");
  const inputNominal = document.getElementById("nominal");
  const inputTanggal = document.getElementById("tanggal");
  const selectJenis = document.getElementById("jenis");
  const formJudul = document.getElementById("form-judul");
  const btnSimpan = document.getElementById("btn-simpan");
  const btnBatal = document.getElementById("btn-batal-edit");

  if (
    !(inputKeterangan instanceof HTMLInputElement) ||
    !(inputNominal instanceof HTMLInputElement) ||
    !(selectJenis instanceof HTMLSelectElement)
  ) {
    return;
  }

  idSedangDiedit = id;
  inputKeterangan.value = target.keterangan;
  selectJenis.value = target.jenis;
  perbaruiOpsiKategori(target.jenis, target.kategori);
  inputNominal.value = formatRibuanInput(target.nominal);

  if (inputTanggal instanceof HTMLInputElement) {
    inputTanggal.value = keInputDatetimeLocal(new Date(target.tanggalIso));
  }

  if (formJudul) formJudul.textContent = "Edit Transaksi";
  if (btnSimpan) btnSimpan.textContent = "UPDATE TRANSAKSI";
  if (btnBatal) btnBatal.classList.remove("tersembunyi");

  pindahHalaman("beranda");
  inputKeterangan.focus();
}

function batalEdit() {
  idSedangDiedit = null;

  const inputKeterangan = document.getElementById("keterangan");
  const inputNominal = document.getElementById("nominal");
  const selectJenis = document.getElementById("jenis");
  const formJudul = document.getElementById("form-judul");
  const btnSimpan = document.getElementById("btn-simpan");
  const btnBatal = document.getElementById("btn-batal-edit");

  if (inputKeterangan instanceof HTMLInputElement) inputKeterangan.value = "";
  if (inputNominal instanceof HTMLInputElement) inputNominal.value = "";
  if (selectJenis instanceof HTMLSelectElement) selectJenis.value = "masuk";
  perbaruiOpsiKategori("masuk");
  isiTanggalHariIni();

  if (formJudul) formJudul.textContent = "Tambah Transaksi";
  if (btnSimpan) btnSimpan.textContent = "SIMPAN TRANSAKSI";
  if (btnBatal) btnBatal.classList.add("tersembunyi");
}

function hapusTransaksi(id) {
  const yakin = confirm("Hapus transaksi ini dari aktivitas?");
  if (!yakin) return;

  daftarTransaksi = daftarTransaksi.filter((item) => item.id !== id);
  if (idSedangDiedit === id) {
    batalEdit();
  }

  simpanKeStorage();
  renderSemua();
}

function ubahModePeriode(periodeBaru) {
  modePeriode = periodeBaru;

  document.querySelectorAll(".btn-periode").forEach((btn) => {
    if (btn.getAttribute("data-periode") === periodeBaru) {
      btn.classList.add("aktif");
    } else {
      btn.classList.remove("aktif");
    }
  });

  const wadahTanggal = document.getElementById("wadah-input-tanggal");
  const wadahBulan = document.getElementById("wadah-input-bulan");
  const wadahTahun = document.getElementById("wadah-input-tahun");

  if (wadahTanggal) wadahTanggal.classList.toggle("tersembunyi", periodeBaru !== "tanggal");
  if (wadahBulan) wadahBulan.classList.toggle("tersembunyi", periodeBaru !== "bulan");
  if (wadahTahun) wadahTahun.classList.toggle("tersembunyi", periodeBaru !== "tahun");

  renderAktivitas();
}

function cocokPeriode(item) {
  if (modePeriode === "semua") return true;

  const d = new Date(item.tanggalIso);
  if (Number.isNaN(d.getTime())) return false;

  if (modePeriode === "tanggal") {
    const inputTgl = document.getElementById("filter-tanggal");
    const targetTgl = inputTgl instanceof HTMLInputElement ? inputTgl.value : "";
    if (!targetTgl) return true;
    return keKeyTanggalLokal(d) === targetTgl;
  }

  if (modePeriode === "bulan") {
    const inputBln = document.getElementById("filter-bulan");
    const targetBln = inputBln instanceof HTMLInputElement ? inputBln.value : "";
    if (!targetBln) return true;
    return keKeyTanggalLokal(d).slice(0, 7) === targetBln;
  }

  if (modePeriode === "tahun") {
    const selectThn = document.getElementById("filter-tahun");
    const targetThn = selectThn instanceof HTMLSelectElement ? selectThn.value : "";
    if (!targetThn) return true;
    return String(d.getFullYear()) === targetThn;
  }

  return true;
}

function renderRincianKategori(dataPeriode, jenisTarget) {
  const wadahId =
    jenisTarget === "masuk" ? "rincian-kategori-masuk" : "rincian-kategori-keluar";
  const wadah = document.getElementById(wadahId);
  if (!wadah) return;

  const petaKategori = new Map();
  let totalJenis = 0;

  dataPeriode
    .filter((item) => item.jenis === jenisTarget)
    .forEach((item) => {
      const kat = item.kategori || "Lainnya";
      const nilai = Number(item.nominal) || 0;
      totalJenis += nilai;
      petaKategori.set(kat, (petaKategori.get(kat) || 0) + nilai);
    });

  const entri = Array.from(petaKategori.entries()).sort((a, b) => b[1] - a[1]);

  if (entri.length === 0) {
    wadah.innerHTML = `<div class="kategori-item"><span>Belum ada data</span><strong>Rp0</strong></div>`;
    return;
  }

  wadah.innerHTML = entri
    .map(([kat, jumlah]) => {
      const persen = totalJenis > 0 ? Math.round((jumlah / totalJenis) * 100) : 0;
      return `
        <div class="kategori-item">
          <span>${escapeHTML(kat)} (${persen}%)</span>
          <strong class="${jenisTarget}">${formatRupiah(jumlah)}</strong>
        </div>
      `;
    })
    .join("");
}

function ubahFilter(jenisFilter) {
  filterAktif = jenisFilter;

  document.querySelectorAll(".btn-filter").forEach((btn) => {
    if (btn.getAttribute("data-filter") === jenisFilter) {
      btn.classList.add("aktif");
    } else {
      btn.classList.remove("aktif");
    }
  });

  renderAktivitas();
}

function tanganiSubmitCatatan() {
  const inputJudul = document.getElementById("judul-catatan");
  const inputIsi = document.getElementById("isi-catatan");

  if (
    !(inputJudul instanceof HTMLInputElement) ||
    !(inputIsi instanceof HTMLTextAreaElement)
  ) {
    return;
  }

  const judul = inputJudul.value.trim();
  const isi = inputIsi.value.trim();

  if (!judul && !isi) {
    alert("Isi judul atau isi catatan terlebih dahulu.");
    inputJudul.focus();
    return;
  }

  if (idCatatanDiedit !== null) {
    daftarCatatan = daftarCatatan.map((item) =>
      item.id === idCatatanDiedit
        ? {
            ...item,
            judul: judul || "Catatan Tanpa Judul",
            isi,
            tanggalIso: new Date().toISOString()
          }
        : item
    );
    batalEditCatatan();
  } else {
    daftarCatatan.unshift({
      id: Date.now(),
      judul: judul || "Catatan Tanpa Judul",
      isi,
      tanggalIso: new Date().toISOString()
    });
    inputJudul.value = "";
    inputIsi.value = "";
  }

  simpanCatatanKeStorage();
  renderCatatan();
}

function mulaiEditCatatan(id) {
  const target = daftarCatatan.find((item) => item.id === id);
  if (!target) return;

  const inputJudul = document.getElementById("judul-catatan");
  const inputIsi = document.getElementById("isi-catatan");
  const judulForm = document.getElementById("form-catatan-judul");
  const btnSimpan = document.getElementById("btn-simpan-catatan");
  const btnBatal = document.getElementById("btn-batal-edit-catatan");

  if (
    !(inputJudul instanceof HTMLInputElement) ||
    !(inputIsi instanceof HTMLTextAreaElement)
  ) {
    return;
  }

  idCatatanDiedit = id;
  inputJudul.value = target.judul;
  inputIsi.value = target.isi;

  if (judulForm) judulForm.textContent = "Edit Catatan";
  if (btnSimpan) btnSimpan.textContent = "UPDATE CATATAN";
  if (btnBatal) btnBatal.classList.remove("tersembunyi");

  inputJudul.focus();
}

function batalEditCatatan() {
  idCatatanDiedit = null;

  const inputJudul = document.getElementById("judul-catatan");
  const inputIsi = document.getElementById("isi-catatan");
  const judulForm = document.getElementById("form-catatan-judul");
  const btnSimpan = document.getElementById("btn-simpan-catatan");
  const btnBatal = document.getElementById("btn-batal-edit-catatan");

  if (inputJudul instanceof HTMLInputElement) inputJudul.value = "";
  if (inputIsi instanceof HTMLTextAreaElement) inputIsi.value = "";
  if (judulForm) judulForm.textContent = "Catatan Keuangan & Memo";
  if (btnSimpan) btnSimpan.textContent = "SIMPAN CATATAN";
  if (btnBatal) btnBatal.classList.add("tersembunyi");
}

function hapusCatatan(id) {
  const yakin = confirm("Hapus catatan ini?");
  if (!yakin) return;

  daftarCatatan = daftarCatatan.filter((item) => item.id !== id);
  if (idCatatanDiedit === id) {
    batalEditCatatan();
  }
  simpanCatatanKeStorage();
  renderCatatan();
}

function renderCatatan() {
  const wadah = document.getElementById("daftar-catatan");
  if (!wadah) return;

  if (daftarCatatan.length === 0) {
    wadah.innerHTML = `<div class="insight-item"><p>Belum ada catatan tersimpan.</p></div>`;
    return;
  }

  wadah.innerHTML = "";
  daftarCatatan.forEach((item) => {
    const div = document.createElement("div");
    div.className = "insight-item catatan-card-item";
    div.innerHTML = `
      <div class="catatan-header">
        <div>
          <b>${escapeHTML(item.judul)}</b>
          <small class="catatan-tgl">${escapeHTML(formatTanggal(item.tanggalIso))}</small>
        </div>
        <div class="transaksi-aksi">
          <button type="button" class="btn-aksi-item btn-edit-item" data-edit-catatan="${item.id}">
            Edit
          </button>
          <button type="button" class="btn-aksi-item btn-hapus-item" data-hapus-catatan="${item.id}">
            Hapus
          </button>
        </div>
      </div>
      <p>${escapeHTML(item.isi)}</p>
    `;

    const btnEdit = div.querySelector("[data-edit-catatan]");
    const btnHapus = div.querySelector("[data-hapus-catatan]");
    if (btnEdit) btnEdit.addEventListener("click", () => mulaiEditCatatan(item.id));
    if (btnHapus) btnHapus.addEventListener("click", () => hapusCatatan(item.id));

    wadah.appendChild(div);
  });
}

function ubahModeKalkulator(modeBaru) {
  modeKalkulatorTab = modeBaru;

  const btnKeypad = document.getElementById("btn-mode-keypad");
  const btnRiwayat = document.getElementById("btn-mode-riwayat");
  const panelKeypad = document.getElementById("calc-panel-keypad");
  const panelRiwayat = document.getElementById("calc-panel-riwayat");

  if (btnKeypad) btnKeypad.classList.toggle("aktif", modeBaru === "keypad");
  if (btnRiwayat) btnRiwayat.classList.toggle("aktif", modeBaru === "riwayat");
  if (panelKeypad) panelKeypad.classList.toggle("tersembunyi", modeBaru !== "keypad");
  if (panelRiwayat) panelRiwayat.classList.toggle("tersembunyi", modeBaru !== "riwayat");

  if (modeBaru === "riwayat") {
    renderRiwayatKalkulator();
  }
}

function evaluasiEkspresiKalkulator(expr) {
  const bersih = expr.replace(/[^0-9+\-*/.]/g, "");
  if (!bersih) return 0;
  try {
    const hasil = Function(`"use strict"; return (${bersih});`)();
    if (typeof hasil !== "number" || !Number.isFinite(hasil)) return 0;
    return Math.round(hasil * 100) / 100;
  } catch {
    return 0;
  }
}

function catatRiwayatKalkulator(ekspresiStr, hasilAngka) {
  riwayatKalkulator.unshift({
    id: Date.now(),
    ekspresi: ekspresiStr || String(hasilAngka),
    hasil: hasilAngka,
    tanggalIso: new Date().toISOString()
  });
  if (riwayatKalkulator.length > 30) {
    riwayatKalkulator = riwayatKalkulator.slice(0, 30);
  }
  simpanRiwayatKalkulator();
}

function hapusRiwayatKalkulator() {
  if (riwayatKalkulator.length === 0) return;
  riwayatKalkulator = [];
  simpanRiwayatKalkulator();
  renderRiwayatKalkulator();
}

function renderRiwayatKalkulator() {
  const wadah = document.getElementById("daftar-riwayat-calc");
  if (!wadah) return;

  if (riwayatKalkulator.length === 0) {
    wadah.innerHTML = `<div class="calc-riwayat-item"><small>Belum ada riwayat perhitungan.</small></div>`;
    return;
  }

  wadah.innerHTML = "";
  riwayatKalkulator.forEach((item) => {
    const div = document.createElement("div");
    div.className = "calc-riwayat-item";
    div.innerHTML = `
      <div>
        <small>${escapeHTML(item.ekspresi)} • ${escapeHTML(formatTanggal(item.tanggalIso))}</small>
        <strong>${Number(item.hasil).toLocaleString("id-ID")}</strong>
      </div>
      <button type="button" class="btn-aksi-item btn-edit-item" data-pakai-riwayat="${item.hasil}">
        Pakai
      </button>
    `;

    const btnPakai = div.querySelector("[data-pakai-riwayat]");
    if (btnPakai) {
      btnPakai.addEventListener("click", () => {
        calcEkspresi = String(Math.abs(item.hasil));
        calcNilaiLayar = String(Math.abs(item.hasil));
        ubahModeKalkulator("keypad");
        renderKalkulator();
      });
    }

    wadah.appendChild(div);
  });
}

function tekanKalkulator(tombol) {
  const operatorSet = ["+", "-", "*", "/"];

  if (tombol === "C") {
    calcEkspresi = "";
    calcNilaiLayar = "0";
    renderKalkulator();
    return;
  }

  if (tombol === "⌫") {
    if (calcEkspresi.length > 0) {
      calcEkspresi = calcEkspresi.slice(0, -1);
      calcNilaiLayar = calcEkspresi || "0";
    } else {
      calcNilaiLayar = "0";
    }
    renderKalkulator();
    return;
  }

  if (tombol === "=") {
    const ekspresiAsli = calcEkspresi || calcNilaiLayar;
    const hasil = evaluasiEkspresiKalkulator(ekspresiAsli);
    catatRiwayatKalkulator(ekspresiAsli, hasil);
    calcNilaiLayar = String(hasil);
    calcEkspresi = String(hasil);
    renderKalkulator();
    return;
  }

  if (operatorSet.includes(tombol)) {
    if (!calcEkspresi && calcNilaiLayar !== "0") {
      calcEkspresi = calcNilaiLayar;
    }
    if (!calcEkspresi) return;
    const karakterTerakhir = calcEkspresi.slice(-1);
    if (operatorSet.includes(karakterTerakhir)) {
      calcEkspresi = calcEkspresi.slice(0, -1) + tombol;
    } else {
      calcEkspresi += tombol;
    }
    calcNilaiLayar = calcEkspresi;
    renderKalkulator();
    return;
  }

  calcEkspresi += tombol;
  calcNilaiLayar = calcEkspresi;
  renderKalkulator();
}

function renderKalkulator() {
  const layarEl = document.getElementById("calc-layar");
  const exprEl = document.getElementById("calc-ekspresi");
  const sisaEl = document.getElementById("calc-sisa-saldo");

  const angkaAktif = evaluasiEkspresiKalkulator(calcEkspresi || calcNilaiLayar);
  const { saldo } = hitungRingkasan();

  if (exprEl) exprEl.textContent = calcEkspresi || "0";
  if (layarEl) {
    layarEl.textContent =
      calcEkspresi && /[+\-*/]/.test(calcEkspresi)
        ? calcEkspresi
        : Number(calcNilaiLayar).toLocaleString("id-ID");
  }
  if (sisaEl) {
    sisaEl.textContent = formatRupiah(saldo - Math.abs(angkaAktif));
  }
}

function kirimHasilKalkulatorKeForm() {
  const hasil = Math.round(Math.abs(evaluasiEkspresiKalkulator(calcEkspresi || calcNilaiLayar)));
  if (!hasil || hasil <= 0) {
    alert("Masukkan angka lebih dari 0 di kalkulator terlebih dahulu.");
    return;
  }

  const inputNominal = document.getElementById("nominal");
  if (inputNominal instanceof HTMLInputElement) {
    inputNominal.value = formatRibuanInput(hasil);
  }

  pindahHalaman("beranda");
  if (inputNominal instanceof HTMLInputElement) {
    inputNominal.focus();
  }
}

function muatFormProfil() {
  const inputNama = document.getElementById("profil-nama");
  const inputCatatan = document.getElementById("profil-catatan");
  if (inputNama instanceof HTMLInputElement) inputNama.value = profilPengguna.nama;
  if (inputCatatan instanceof HTMLInputElement) inputCatatan.value = profilPengguna.catatan;
}

function simpanProfil() {
  const inputNama = document.getElementById("profil-nama");
  const inputCatatan = document.getElementById("profil-catatan");

  profilPengguna = {
    nama: inputNama instanceof HTMLInputElement ? inputNama.value.trim() || "Ryan" : "Ryan",
    catatan: inputCatatan instanceof HTMLInputElement ? inputCatatan.value.trim() : ""
  };

  localStorage.setItem(PROFIL_KEY, JSON.stringify(profilPengguna));
  alert("Profil berhasil disimpan.");
}

function salinNomorRekeningBNI() {
  const noRek = "1903852908";
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard
      .writeText(noRek)
      .then(() => alert(`Nomor rekening BNI ${noRek} berhasil disalin.`))
      .catch(() => {
        alert(`Nomor rekening BNI: ${noRek}`);
      });
  } else {
    alert(`Nomor rekening BNI: ${noRek}`);
  }
}

function hapusSemuaDataAplikasi() {
  const konfirmasiPertama = confirm(
    "Hapus SEMUA data di aplikasi? Seluruh transaksi, catatan, riwayat kalkulator, dan profil akan dihapus permanen."
  );
  if (!konfirmasiPertama) return;

  const konfirmasiKedua = confirm(
    "Konfirmasi terakhir: tindakan ini tidak bisa dibatalkan. Lanjutkan hapus semua data?"
  );
  if (!konfirmasiKedua) return;

  daftarTransaksi = [];
  daftarCatatan = [];
  riwayatKalkulator = [];
  profilPengguna = { nama: "", catatan: "" };
  saldoTersembunyi = false;

  localStorage.removeItem(STORAGE_KEY);
  localStorage.removeItem(CATATAN_KEY);
  localStorage.removeItem(CALC_RIWAYAT_KEY);
  localStorage.removeItem(PROFIL_KEY);
  localStorage.removeItem(SALDO_TERSEMBUNYI_KEY);

  batalEdit();
  batalEditCatatan();
  calcEkspresi = "";
  calcNilaiLayar = "0";

  muatFormProfil();
  renderSemua();
  pindahHalaman("beranda");
  alert("Semua data aplikasi berhasil dihapus.");
}

function sinkronkanTampilanPengaturan() {
  const cbAuto = document.getElementById("pengaturan-auto-sembunyi");
  const infoPin = document.getElementById("status-pin-info");

  if (cbAuto instanceof HTMLInputElement) {
    cbAuto.checked = Boolean(pengaturanAplikasi.autoSembunyi);
  }

  if (infoPin) {
    infoPin.textContent = pengaturanAplikasi.pin
      ? `Status PIN: Aktif (${pengaturanAplikasi.pin.length} digit)`
      : "Status PIN: Nonaktif";
  }
}

function ubahAutoSembunyi() {
  const cbAuto = document.getElementById("pengaturan-auto-sembunyi");
  if (!(cbAuto instanceof HTMLInputElement)) return;

  pengaturanAplikasi.autoSembunyi = cbAuto.checked;
  simpanPengaturanKeStorage();

  if (cbAuto.checked) {
    saldoTersembunyi = true;
    localStorage.setItem(SALDO_TERSEMBUNYI_KEY, "1");
    renderBeranda();
  }
}

function simpanPINBaru() {
  const inputPin = document.getElementById("pengaturan-pin-input");
  if (!(inputPin instanceof HTMLInputElement)) return;

  const pinBersih = inputPin.value.replace(/\D/g, "").trim();
  if (pinBersih.length < 4 || pinBersih.length > 6) {
    alert("PIN harus terdiri dari 4 hingga 6 angka.");
    inputPin.focus();
    return;
  }

  pengaturanAplikasi.pin = pinBersih;
  simpanPengaturanKeStorage();
  inputPin.value = "";
  sinkronkanTampilanPengaturan();
  alert("Kunci PIN berhasil diaktifkan.");
}

function nonaktifkanPIN() {
  if (!pengaturanAplikasi.pin) {
    alert("Kunci PIN sedang tidak aktif.");
    return;
  }

  const yakin = confirm("Nonaktifkan kunci PIN aplikasi?");
  if (!yakin) return;

  pengaturanAplikasi.pin = "";
  simpanPengaturanKeStorage();
  const inputPin = document.getElementById("pengaturan-pin-input");
  if (inputPin instanceof HTMLInputElement) inputPin.value = "";
  sinkronkanTampilanPengaturan();
  alert("Kunci PIN dinonaktifkan.");
}

function cekKunciPINSaatBuka() {
  const layarPin = document.getElementById("pin-lock-screen");
  const inputMasuk = document.getElementById("pin-masuk-input");
  const errEl = document.getElementById("pin-masuk-error");

  if (!pengaturanAplikasi.pin) {
    if (layarPin) layarPin.classList.add("tersembunyi");
    return;
  }

  if (errEl) errEl.classList.add("tersembunyi");
  if (inputMasuk instanceof HTMLInputElement) inputMasuk.value = "";
  if (layarPin) layarPin.classList.remove("tersembunyi");
  if (inputMasuk instanceof HTMLInputElement) inputMasuk.focus();
}

function verifikasiPINMasuk() {
  const layarPin = document.getElementById("pin-lock-screen");
  const inputMasuk = document.getElementById("pin-masuk-input");
  const errEl = document.getElementById("pin-masuk-error");

  if (!(inputMasuk instanceof HTMLInputElement)) return;
  const tebakan = inputMasuk.value.replace(/\D/g, "").trim();

  if (tebakan === pengaturanAplikasi.pin) {
    if (errEl) errEl.classList.add("tersembunyi");
    if (layarPin) layarPin.classList.add("tersembunyi");
    inputMasuk.value = "";
  } else {
    if (errEl) errEl.classList.remove("tersembunyi");
    inputMasuk.select();
  }
}

function eksporDataJSON() {
  const payload = {
    aplikasi: "RYAN FINANCE",
    dieksporPada: new Date().toISOString(),
    profil: profilPengguna,
    catatan: daftarCatatan,
    riwayatKalkulator: riwayatKalkulator,
    transaksi: daftarTransaksi
  };

  const teksJson = JSON.stringify(payload, null, 2);
  const blob = new Blob([teksJson], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  const tgl = new Date().toISOString().slice(0, 10);

  link.href = url;
  link.download = `ryan-finance-backup-${tgl}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function imporDataJSON(fileInput) {
  if (!fileInput.files || fileInput.files.length === 0) return;
  const berkas = fileInput.files[0];
  const reader = new FileReader();

  reader.onload = () => {
    try {
      const hasil = JSON.parse(String(reader.result || "{}"));
      const dataTransaksiMasuk = Array.isArray(hasil) ? hasil : hasil.transaksi;

      if (!Array.isArray(dataTransaksiMasuk)) {
        alert("Format file JSON tidak valid.");
        return;
      }

      const transaksiValid = dataTransaksiMasuk
        .filter((item) => item && typeof item === "object")
        .map((item, idx) => {
          const katMentah = String(item.kategori || "").trim();
          const katValid = SEMUA_KATEGORI.includes(katMentah) ? katMentah : "Lainnya";
          return {
            id: Number(item.id) || Date.now() + idx,
            keterangan: String(item.keterangan || "").trim(),
            kategori: katValid,
            nominal: Math.abs(Number(item.nominal) || 0),
            jenis: item.jenis === "keluar" ? "keluar" : "masuk",
            tanggalIso: item.tanggalIso || new Date().toISOString()
          };
        })
        .filter((item) => item.keterangan.length > 0 && item.nominal > 0);

      daftarTransaksi = transaksiValid;
      simpanKeStorage();

      if (!Array.isArray(hasil)) {
        if (Array.isArray(hasil.catatan)) {
          daftarCatatan = hasil.catatan;
          simpanCatatanKeStorage();
        }
        if (Array.isArray(hasil.riwayatKalkulator)) {
          riwayatKalkulator = hasil.riwayatKalkulator;
          simpanRiwayatKalkulator();
        }
        if (hasil.profil && typeof hasil.profil === "object") {
          profilPengguna = {
            nama: String(hasil.profil.nama || "Ryan"),
            catatan: String(hasil.profil.catatan || "")
          };
          localStorage.setItem(PROFIL_KEY, JSON.stringify(profilPengguna));
          muatFormProfil();
        }
      }

      batalEdit();
      batalEditCatatan();
      renderSemua();
      alert(`Data berhasil dipulihkan (${transaksiValid.length} transaksi).`);
    } catch {
      alert("Gagal membaca file JSON.");
    } finally {
      fileInput.value = "";
    }
  };

  reader.readAsText(berkas);
}

function renderBeranda() {
  const saldoEl = document.getElementById("saldo");
  const masukEl = document.getElementById("masuk");
  const keluarEl = document.getElementById("keluar");
  const btnToggle = document.getElementById("btn-toggle-saldo");
  if (!saldoEl || !masukEl || !keluarEl) return;

  const { totalMasuk, totalKeluar, saldo } = hitungRingkasan();

  if (saldoTersembunyi) {
    saldoEl.textContent = "Rp •••••••";
    masukEl.textContent = "Rp •••••••";
    keluarEl.textContent = "Rp •••••••";
    if (btnToggle) btnToggle.textContent = "Tampilkan";
  } else {
    saldoEl.textContent = formatRupiah(saldo);
    masukEl.textContent = formatRupiah(totalMasuk);
    keluarEl.textContent = formatRupiah(totalKeluar);
    if (btnToggle) btnToggle.textContent = "Sembunyikan";
  }
}

function renderAktivitas() {
  const riwayatEl = document.getElementById("riwayat");
  const inputCari = document.getElementById("cari-transaksi");
  if (!riwayatEl) return;

  const dataPeriode = daftarTransaksi.filter(cocokPeriode);
  renderRincianKategori(dataPeriode, "masuk");
  renderRincianKategori(dataPeriode, "keluar");

  const kataKunci =
    inputCari instanceof HTMLInputElement ? inputCari.value.trim().toLowerCase() : "";

  const daftarTersaring = dataPeriode.filter((item) => {
    const cocokJenis = filterAktif === "semua" || item.jenis === filterAktif;
    const cocokKata =
      !kataKunci ||
      item.keterangan.toLowerCase().includes(kataKunci) ||
      (item.kategori || "").toLowerCase().includes(kataKunci);
    return cocokJenis && cocokKata;
  });

  riwayatEl.innerHTML = "";

  if (daftarTersaring.length === 0) {
    const pesanKosong =
      dataPeriode.length === 0
        ? "Belum ada transaksi pada periode ini."
        : "Tidak ada transaksi yang cocok dengan filter atau pencarian.";
    riwayatEl.innerHTML = `<div class="transaksi"><p>${escapeHTML(pesanKosong)}</p></div>`;
    return;
  }

  daftarTersaring.forEach((item) => {
    const div = document.createElement("div");
    div.className = "transaksi";

    const tanda = item.jenis === "masuk" ? "+" : "-";
    const labelJenis = item.jenis === "masuk" ? "Pemasukan" : "Pengeluaran";

    div.innerHTML = `
      <div class="transaksi-atas">
        <div>
          <b>${escapeHTML(item.keterangan)}</b>
          <p>${escapeHTML(item.kategori || "Lainnya")} • ${escapeHTML(formatTanggal(item.tanggalIso))} • ${labelJenis}</p>
        </div>
        <div class="transaksi-aksi">
          <button type="button" class="btn-aksi-item btn-edit-item" data-id="${item.id}">
            Edit
          </button>
          <button type="button" class="btn-aksi-item btn-hapus-item" data-id="${item.id}">
            Hapus
          </button>
        </div>
      </div>
      <strong class="${item.jenis}">${tanda}${formatRupiah(item.nominal)}</strong>
    `;

    const btnEdit = div.querySelector(".btn-edit-item");
    const btnHapus = div.querySelector(".btn-hapus-item");
    if (btnEdit) btnEdit.addEventListener("click", () => mulaiEdit(item.id));
    if (btnHapus) btnHapus.addEventListener("click", () => hapusTransaksi(item.id));

    riwayatEl.appendChild(div);
  });
}

function renderSemua() {
  renderBeranda();
  renderAktivitas();
  renderCatatan();
  renderKalkulator();
}

function inisialisasiAplikasi() {
  document.querySelectorAll(".nav-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.getAttribute("data-page");
      if (
        target === "catatan" ||
        target === "aktivitas" ||
        target === "beranda" ||
        target === "kalkulator" ||
        target === "saya"
      ) {
        pindahHalaman(target);
      }
    });
  });

  const btnToggleSaldo = document.getElementById("btn-toggle-saldo");
  if (btnToggleSaldo) btnToggleSaldo.addEventListener("click", toggleSembunyikanSaldo);

  const selectJenis = document.getElementById("jenis");
  if (selectJenis instanceof HTMLSelectElement) {
    perbaruiOpsiKategori(selectJenis.value === "keluar" ? "keluar" : "masuk");
    selectJenis.addEventListener("change", () => {
      perbaruiOpsiKategori(selectJenis.value === "keluar" ? "keluar" : "masuk");
    });
  } else {
    perbaruiOpsiKategori("masuk");
  }

  const inputNominal = document.getElementById("nominal");
  if (inputNominal instanceof HTMLInputElement) {
    inputNominal.addEventListener("input", () => terapkanFormatRibuanKeInput(inputNominal));
  }

  const btnSimpan = document.getElementById("btn-simpan");
  if (btnSimpan) btnSimpan.addEventListener("click", tanganiSubmitForm);

  const btnBatal = document.getElementById("btn-batal-edit");
  if (btnBatal) btnBatal.addEventListener("click", batalEdit);

  document.querySelectorAll(".btn-periode").forEach((btn) => {
    btn.addEventListener("click", () => {
      const p = btn.getAttribute("data-periode");
      if (p === "semua" || p === "tanggal" || p === "bulan" || p === "tahun") {
        ubahModePeriode(p);
      }
    });
  });

  const filterTanggal = document.getElementById("filter-tanggal");
  if (filterTanggal) filterTanggal.addEventListener("change", renderAktivitas);

  const filterBulan = document.getElementById("filter-bulan");
  if (filterBulan) filterBulan.addEventListener("change", renderAktivitas);

  const filterTahun = document.getElementById("filter-tahun");
  if (filterTahun) filterTahun.addEventListener("change", renderAktivitas);

  const inputCari = document.getElementById("cari-transaksi");
  if (inputCari) inputCari.addEventListener("input", renderAktivitas);

  document.querySelectorAll(".btn-filter").forEach((btn) => {
    btn.addEventListener("click", () => {
      const jenis = btn.getAttribute("data-filter");
      if (jenis === "masuk" || jenis === "keluar" || jenis === "semua") {
        ubahFilter(jenis);
      }
    });
  });

  const btnSimpanCatatan = document.getElementById("btn-simpan-catatan");
  if (btnSimpanCatatan) btnSimpanCatatan.addEventListener("click", tanganiSubmitCatatan);

  const btnBatalCatatan = document.getElementById("btn-batal-edit-catatan");
  if (btnBatalCatatan) btnBatalCatatan.addEventListener("click", batalEditCatatan);

  const btnModeKeypad = document.getElementById("btn-mode-keypad");
  if (btnModeKeypad) btnModeKeypad.addEventListener("click", () => ubahModeKalkulator("keypad"));

  const btnModeRiwayat = document.getElementById("btn-mode-riwayat");
  if (btnModeRiwayat) btnModeRiwayat.addEventListener("click", () => ubahModeKalkulator("riwayat"));

  const btnHapusRiwayatCalc = document.getElementById("btn-hapus-riwayat-calc");
  if (btnHapusRiwayatCalc) btnHapusRiwayatCalc.addEventListener("click", hapusRiwayatKalkulator);

  document.querySelectorAll(".calc-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const nilai = btn.getAttribute("data-calc");
      if (nilai) tekanKalkulator(nilai);
    });
  });

  const btnPakaiCalc = document.getElementById("btn-pakai-hasil-calc");
  if (btnPakaiCalc) btnPakaiCalc.addEventListener("click", kirimHasilKalkulatorKeForm);

  const btnSimpanProfil = document.getElementById("btn-simpan-profil");
  if (btnSimpanProfil) btnSimpanProfil.addEventListener("click", simpanProfil);

  const btnSalinRek = document.getElementById("btn-salin-rekening");
  if (btnSalinRek) btnSalinRek.addEventListener("click", salinNomorRekeningBNI);

  const btnHapusSemua = document.getElementById("btn-hapus-semua-data");
  if (btnHapusSemua) btnHapusSemua.addEventListener("click", hapusSemuaDataAplikasi);

  const cbAuto = document.getElementById("pengaturan-auto-sembunyi");
  if (cbAuto) cbAuto.addEventListener("change", ubahAutoSembunyi);

  const btnSimpanPin = document.getElementById("btn-simpan-pin");
  if (btnSimpanPin) btnSimpanPin.addEventListener("click", simpanPINBaru);

  const btnHapusPin = document.getElementById("btn-hapus-pin");
  if (btnHapusPin) btnHapusPin.addEventListener("click", nonaktifkanPIN);

  const btnBukaPin = document.getElementById("btn-buka-pin");
  if (btnBukaPin) btnBukaPin.addEventListener("click", verifikasiPINMasuk);

  const inputPinMasuk = document.getElementById("pin-masuk-input");
  if (inputPinMasuk instanceof HTMLInputElement) {
    inputPinMasuk.addEventListener("keydown", (e) => {
      if (e.key === "Enter") verifikasiPINMasuk();
    });
  }

  const btnEksporJson = document.getElementById("btn-ekspor-json");
  if (btnEksporJson) btnEksporJson.addEventListener("click", eksporDataJSON);

  const inputImporJson = document.getElementById("input-impor-json");
  if (inputImporJson instanceof HTMLInputElement) {
    inputImporJson.addEventListener("change", () => imporDataJSON(inputImporJson));
  }

  muatFormProfil();
  isiTanggalHariIni();
  sinkronkanTampilanPengaturan();
  renderSemua();
  pindahHalaman("beranda");
  cekKunciPINSaatBuka();
}

inisialisasiAplikasi();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(() => {});
  });
}
