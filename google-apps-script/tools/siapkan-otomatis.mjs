/**
 * Pengaturan awal pembaruan otomatis (sekali saja), dirancang agar bisa dikerjakan dari HP lewat Google Cloud Shell:
 *   1. izin Google lewat alat resmi Google (clasp), hanya untuk proyek Apps Script;
 *   2. memilih proyek Apps Script LMS;
 *   3. server langsung diperbarui;
 *   4. izinnya disimpan sebagai secret GitHub, supaya pembaruan berikutnya otomatis.
 * Setiap langkah tampil di halaman web pribadi (pratinjau web Cloud Shell) dan juga di terminal; jawaban boleh dari
 * mana saja. Kata sandi tidak pernah diminta. Izin hanya disimpan di folder sementara yang dihapus saat selesai,
 * dan isinya tidak pernah ditampilkan.
 * Jalankan: bash pasang.sh
 */
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";
import { NAMA_SECRET, URL_SETELAN_API, ambilToken, bacaAlamat, bacaBerkas, klienProyek, perbaruiServer, periksaProyek } from "./pasang-server.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VERSI_CLASP = "3.4.1";
const REPO = "nuraeducation/lms";
const LINGKUP_WAJIB = ["script.projects", "script.deployments"].map((s) => "https://www.googleapis.com/auth/" + s);
const LINGKUP = [...LINGKUP_WAJIB, "https://www.googleapis.com/auth/script.webapp.deploy", "https://www.googleapis.com/auth/userinfo.email"];
const JUDUL = ["Izin Google", "Pilih proyek LMS", "Perbarui server", "Sambungkan GitHub"];

/** ID proyek dari tautan editor Apps Script (atau ID langsung). Hasil: { id } atau { galat }. */
export function bacaTautanProyek(teks) {
  const s = String(teks || "").trim();
  if (/docs\.google\.com|drive\.google\.com/.test(s)) return { galat: "Itu tautan Spreadsheet/Drive. Yang dibutuhkan tautan proyek dari script.google.com." };
  if (/AKfyc/.test(s)) return { galat: "Itu alamat server LMS (…/exec). Yang dibutuhkan tautan editor proyeknya, yang berisi /projects/…/edit." };
  const m = /\/projects\/([A-Za-z0-9_-]{25,})/.exec(s) || /\/d\/([A-Za-z0-9_-]{25,})/.exec(s) || /^([A-Za-z0-9_-]{40,})$/.exec(s);
  return m ? { id: m[1] } : { galat: "Tautan proyek belum terbaca. Buka proyeknya sampai kodenya terlihat, lalu salin alamat dari browser." };
}

/** Isi permintaan izin clasp yang tetap; pages/izin.html memakai isi yang sama (dijaga tes). */
const IZIN_TETAP = {
  redirect_uri: "http://localhost:8888",
  access_type: "offline",
  scope: LINGKUP.join(" "),
  code_challenge_method: "S256",
  response_type: "code",
  client_id: "1072944905499-vm2v2i5dvn0a0d2o4ca36i1vge8cvbn0.apps.googleusercontent.com",
};
const HALAMAN_IZIN = "https://nuraeducation.github.io/lms/izin.html";

/**
 * Tautan izin Google yang tahan diubah di perjalanan. Google menolak permintaan ("Permintaan aplikasi ini tidak valid")
 * bila redirect_uri bukan localhost, dan alamat localhost di dalam tautan dapat diganti menjadi alamat pratinjau
 * (…cloudshell.dev) sebelum sampai di browser.
 *   halaman : tautan Google langsung, alamat localhost-nya ditulis sebagai kode persen (Google membacanya sama);
 *   terminal: tautan pendek ke izin.html yang tidak memuat alamat localhost sama sekali. Bila clasp meminta hal yang
 *             berbeda dari IZIN_TETAP, terminal memakai tautan yang sama dengan halaman.
 */
export function tautanIzin(url) {
  const u = new URL(url);
  u.searchParams.set("prompt", "select_account consent");
  const q = u.searchParams;
  const samar = [...Buffer.from(q.get("redirect_uri") || "")].map((b) => "%" + b.toString(16).padStart(2, "0")).join("");
  const halaman = u.href.replace(/([?&]redirect_uri=)[^&]*/, "$1" + samar);
  const bagian = [q.get("state") || "", q.get("code_challenge") || ""];
  const baku = Object.entries(IZIN_TETAP).every(([k, v]) => q.get(k) === v) && bagian.every((b) => /^[\w-]{20,}$/.test(b));
  return { halaman, terminal: baku ? HALAMAN_IZIN + "#" + bagian.join(".") : halaman, state: q.get("state") };
}

/** Memeriksa alamat http://localhost… hasil izin Google sebelum diteruskan ke clasp. */
export function bacaAlamatIzin(teks, state) {
  const s = String(teks || "").trim();
  let q;
  try {
    q = new URL(s).searchParams;
  } catch {
    return { galat: "Itu bukan alamat lengkap. Salin seluruh isi kotak alamat browser, yang diawali http://localhost" };
  }
  if (q.get("authError")) return { batal: true, galat: "Google menolak tautan izinnya. Ketuk tombol izin yang baru di bawah ini." };
  if (q.get("error")) return { batal: true, galat: "Izin belum diberikan. Coba lagi, lalu ketuk Izinkan / Lanjutkan." };
  if (!q.get("code")) return { galat: "Alamat itu belum memuat izinnya. Salin alamat halaman yang gagal dibuka setelah Anda mengetuk Lanjutkan (diawali http://localhost)." };
  if (state && q.get("state") !== state) return { batal: true, galat: "Alamat itu dari percobaan sebelumnya. Ketuk tombol izin yang baru, lalu salin alamat yang baru." };
  return { alamat: s };
}

const HALAMAN = `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><title>Pembaruan otomatis Nura LMS</title><style>
*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,sans-serif;background:#f3f6fb;color:#16243a}
main{max-width:560px;margin:0 auto;padding:20px 16px 60px}h1{font-size:21px;margin:0 0 14px}h2{font-size:18px;margin:0 0 8px}
ol.langkah{list-style:none;margin:0 0 16px;padding:0;display:grid;gap:6px}ol.langkah li{color:#5a6b84}ol.langkah .kini{color:#16243a;font-weight:700}ol.langkah .beres{color:#1b7a43}
.kartu{background:#fff;border:1px solid #d9e2ef;border-radius:14px;padding:16px;margin-bottom:14px}.kartu ol{padding-left:22px;margin:0 0 14px}.kartu li{margin-bottom:6px}
a.tombol,button{display:block;width:100%;min-height:48px;padding:12px;border:0;border-radius:10px;background:#1457c4;color:#fff;font:inherit;font-weight:700;text-align:center;text-decoration:none;margin-bottom:12px}
button.kedua{background:#e6eefb;color:#1457c4}button:disabled{opacity:.6}label{display:block;font-weight:600;margin-bottom:6px}
input{width:100%;min-height:48px;padding:10px 12px;border:1px solid #9fb1ca;border-radius:10px;font:inherit;margin-bottom:12px}
.kode{font:700 30px/1.3 ui-monospace,monospace;letter-spacing:2px;text-align:center;margin:0 0 12px}.galat{background:#fdeceb;color:#9b1c13;border-radius:10px;padding:10px 12px;margin-bottom:12px}
.beres-kotak{background:#e8f6ee;color:#14593a}ul.catatan{margin:0;padding-left:20px;color:#41526b;font-size:14px;overflow-wrap:anywhere}
</style></head><body><main><h1>Pembaruan otomatis Nura LMS</h1><ol class="langkah" id="langkah"></ol><div id="isi"></div>
<div class="kartu" id="kotak-catatan"><h2>Catatan</h2><ul class="catatan" id="catatan"></ul></div></main><script>
var dasar=location.pathname.replace(/\\/$/,''),terakhir='',putus=0,berhenti=false;
function el(t,k,s){var e=document.createElement(t);if(k)e.className=k;if(s!=null)e.textContent=s;return e}
function kirim(nomor,nilai){return fetch(dasar+'/jawab',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({nomor:nomor,nilai:nilai})}).then(muat)}
function salin(b,teks){navigator.clipboard.writeText(teks).then(function(){b.textContent='Tersalin ✓'},function(){b.textContent='Gagal menyalin, coba lagi'})}
function gambar(d){
 var l=document.getElementById('langkah');l.textContent='';
 d.judul.forEach(function(j,i){var s=(d.selesai&&!d.selesai.gagal)||i<d.langkah?'beres':i===d.langkah?'kini':'';l.appendChild(el('li',s,(s==='beres'?'✓ ':(i+1)+'. ')+j))});
 var c=document.getElementById('catatan');c.textContent='';document.getElementById('kotak-catatan').hidden=!d.catatan.length;d.catatan.forEach(function(t){c.appendChild(el('li','',t))});
 var w=document.getElementById('isi'),t=d.tugas;w.textContent='';
 if(d.selesai){var b=el('div','kartu '+(d.selesai.gagal?'galat':'beres-kotak'));b.appendChild(el('h2','',d.selesai.judul));b.appendChild(el('div','',d.selesai.isi));w.appendChild(b);return}
 var k=el('div','kartu');w.appendChild(k);
 if(!t){k.appendChild(el('h2','','Sebentar, sedang diproses…'));return}
 k.appendChild(el('h2','',t.judul));if(t.galat)k.appendChild(el('div','galat',t.galat));
 if(t.petunjuk.length){var o=el('ol');t.petunjuk.forEach(function(p){o.appendChild(el('li','',p))});k.appendChild(o)}
 if(t.kode)k.appendChild(el('div','kode',t.kode));
 (t.salin||[]).forEach(function(s){var b=el('button','kedua',s.label);b.type='button';b.onclick=function(){salin(b,s.nilai)};k.appendChild(b)});
 if(t.tautan){var a=el('a','tombol',t.tautan.teks);a.href=t.tautan.url;a.target='_blank';a.rel='noopener noreferrer';k.appendChild(a)}
 if(t.isian){var f=el('form'),lb=el('label','',t.isian),i=el('input');i.id='isian';lb.htmlFor='isian';i.autocomplete='off';i.autocapitalize='off';i.spellcheck=false;
  var g=el('button','',t.tombol||'Lanjut');f.appendChild(lb);f.appendChild(i);f.appendChild(g);f.onsubmit=function(e){e.preventDefault();if(!i.value.trim())return;g.disabled=true;kirim(t.nomor,i.value)};k.appendChild(f)}
 else if(t.tombol){var h=el('button',t.tautan?'kedua':'',t.tombol);h.type='button';h.onclick=function(){h.disabled=true;kirim(t.nomor,'ya')};k.appendChild(h)}
}
function muat(){return fetch(dasar+'/keadaan',{cache:'no-store'}).then(function(r){return r.json()}).then(function(d){putus=0;var s=JSON.stringify(d);if(s!==terakhir){terakhir=s;gambar(d)}if(d.selesai)berhenti=true})
 .catch(function(){if(++putus===4&&!berhenti){terakhir='';var w=document.getElementById('isi');w.textContent='';w.appendChild(el('div','galat','Sambungan ke Cloud Shell terputus. Buka lagi tab Cloud Shell, lalu jalankan ulang perintahnya bila sudah berhenti.'))}})}
(function ulang(){muat().then(function(){if(!berhenti)setTimeout(ulang,1500)})})();
</script></body></html>`;

/** Papan langkah: satu pertanyaan pada satu waktu, dijawab dari halaman web atau terminal. */
function buatPapan({ keluar, masuk, port, webHost, laporTautan }) {
  const kunci = randomBytes(9).toString("hex");
  const s = { judul: JUDUL, langkah: 0, tugas: null, catatan: [], selesai: null };
  let nomor = 0;
  let jawab = null;
  let dibuka = false;
  let sudahLihat = () => {};
  const dilihat = new Promise((r) => (sudahLihat = r));
  const terima = (n, nilai) => {
    if (!jawab || (n !== null && n !== nomor)) return;
    if (!s.tugas?.isian && !s.tugas?.tombol) return; // langkah yang lanjut sendiri
    if (s.tugas.isian && !String(nilai).trim()) return;
    const f = jawab;
    jawab = null;
    s.tugas = null;
    f(String(nilai).trim());
  };
  const server = http.createServer((req, res) => {
    const kepala = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "X-Frame-Options": "DENY" };
    const kirim = (status, jenis, isi) => res.writeHead(status, { ...kepala, "Content-Type": jenis + "; charset=utf-8" }).end(isi);
    const jalur = new URL(req.url, "http://x").pathname.replace(/\/$/, "");
    if (req.method === "GET" && jalur === "/" + kunci) {
      dibuka = true;
      return kirim(200, "text/html", HALAMAN);
    }
    if (req.method === "GET" && jalur === `/${kunci}/keadaan`) {
      const akhir = !!s.selesai;
      res.on("finish", () => akhir && setTimeout(sudahLihat, 500));
      return kirim(200, "application/json", JSON.stringify(s));
    }
    if (req.method === "POST" && jalur === `/${kunci}/jawab`) {
      let teks = "";
      req.on("data", (d) => (teks += d).length > 20000 && req.destroy());
      req.on("end", () => {
        try {
          const j = JSON.parse(teks);
          terima(j.nomor, j.nilai);
          kirim(200, "application/json", "{}");
        } catch {
          kirim(400, "text/plain", "tidak terbaca");
        }
      });
      return;
    }
    return kirim(404, "text/plain", "Buka tautan lengkap yang tertulis di terminal.");
  });
  const rl = masuk ? readline.createInterface({ input: masuk }) : null;
  rl?.on("line", (b) => terima(null, b));
  const tulis = (t = "") => keluar.write(t + "\n");
  return {
    s,
    tulis,
    async mulai() {
      for (let p = port; p < port + 10; p++) {
        const ok = await new Promise((r) => {
          server.once("error", () => r(false));
          server.listen(p, () => r(true));
        });
        if (ok) {
          const u = webHost ? `https://${p}-${webHost}/${kunci}` : `http://localhost:${p}/${kunci}`;
          laporTautan?.(u);
          return u;
        }
        server.removeAllListeners("error");
      }
      return "";
    },
    langkah(i) {
      s.langkah = i;
      tulis(`\n── Langkah ${i + 1} dari ${JUDUL.length}: ${JUDUL[i]} ──`);
    },
    catat(t) {
      s.catatan.push(t);
      tulis("• " + t);
    },
    tanya(tugas) {
      s.tugas = { petunjuk: [], ...tugas, nomor: ++nomor };
      tulis("\n" + tugas.judul);
      if (tugas.galat) tulis("⚠ " + tugas.galat);
      (tugas.petunjuk || []).forEach((p, i) => tulis(`  ${i + 1}. ${p}`));
      if (tugas.kode) tulis("  Kode: " + tugas.kode);
      if (tugas.tautan) tulis(`  ${tugas.tautan.teks}: ${tugas.tautan.terminal || tugas.tautan.url}`);
      if (tugas.salin) tulis("  Tombol salinnya ada di halaman web (tautan di atas).");
      if (tugas.isian) tulis(`${tugas.isian}, lalu tekan Enter:`);
      else if (tugas.tombol) tulis(`Tekan Enter bila sudah (${tugas.tombol}).`);
      return new Promise((r) => (jawab = r));
    },
    batalTanya() {
      jawab = null;
      s.tugas = null;
    },
    async tutup(selesai, tungguMs) {
      if (selesai) {
        s.tugas = null;
        s.selesai = selesai;
        tulis(`\n${selesai.judul}\n${selesai.isi}`);
        // Halaman web diberi waktu menampilkan hasil akhir sebelum servernya ditutup.
        if (dibuka) {
          let jam;
          await Promise.race([dilihat, new Promise((r) => (jam = setTimeout(r, tungguMs)))]);
          clearTimeout(jam);
        }
      }
      rl?.close();
      server.close();
      server.closeAllConnections?.();
    },
  };
}

function jalankanProses(perintah, argumen, { env, cwd, masukan } = {}) {
  return new Promise((r) => {
    const p = spawn(perintah, argumen, { cwd, env, stdio: ["pipe", "pipe", "pipe"] });
    let teks = "";
    p.stdout.on("data", (d) => (teks += d));
    p.stderr.on("data", (d) => (teks += d));
    p.on("error", (e) => r({ kode: -1, teks: String(e.message) }));
    p.on("close", (kode) => r({ kode, teks }));
    p.stdin.on("error", () => {});
    p.stdin.end(masukan || "");
  });
}

/** Menunggu teks yang cocok dari proses yang masih berjalan. null bila proses berakhir / waktunya habis. */
function tungguTeks(p, pola, ms) {
  return new Promise((r) => {
    let teks = "";
    const beres = (v) => {
      clearTimeout(jam);
      r(v);
    };
    const jam = setTimeout(() => beres(null), ms);
    const baca = (d) => {
      teks += d;
      const m = pola.exec(teks);
      if (m) beres(m[0]);
    };
    p.stdout.on("data", baca);
    p.stderr.on("data", baca);
    p.on("error", () => beres(null));
    p.on("close", () => beres(null));
  });
}
const berakhir = (p) => new Promise((r) => (p.exitCode !== null || p.signalCode ? r(p.exitCode) : (p.on("close", r), p.on("error", () => r(-1)))));

/** Langkah 1: izin Google lewat clasp. Hasil: { izin (tanpa scriptId), token }. */
async function izinGoogle({ papan, tmp, clasp, ambil }) {
  const rumah = path.join(tmp, "rumah");
  const proyek = path.join(tmp, "proyek");
  fs.mkdirSync(rumah, { recursive: true });
  fs.mkdirSync(proyek, { recursive: true });
  // clasp membaca daftar izin yang diminta dari manifes proyek; scriptId di sini hanya pengisi.
  fs.writeFileSync(path.join(proyek, ".clasp.json"), JSON.stringify({ scriptId: "belum-dipilih", rootDir: "." }));
  fs.writeFileSync(path.join(proyek, "appsscript.json"), JSON.stringify({ timeZone: "Asia/Jakarta", oauthScopes: LINGKUP }));
  let galat = "";
  for (;;) {
    fs.rmSync(path.join(rumah, ".clasprc.json"), { force: true });
    const p = spawn(clasp[0], [...clasp.slice(1), "login", "--no-localhost", "--use-project-scopes"], { cwd: proyek, env: { ...process.env, HOME: rumah }, stdio: ["pipe", "pipe", "pipe"] });
    p.stdin.on("error", () => {});
    const url = await tungguTeks(p, /https:\/\/accounts\.google\.com\/\S+(?=\s)/, 60000);
    if (!url) {
      p.kill();
      throw new Error("Alat izin Google (clasp) tidak dapat dijalankan. Jalankan ulang perintahnya.");
    }
    const tautan = tautanIzin(url);
    let alamat = "";
    for (;;) {
      const j = await papan.tanya({
        judul: "Beri izin ke proyek Apps Script LMS",
        galat,
        petunjuk: [
          "Ketuk tombol biru, lalu pilih akun Google yang dipakai memasang LMS.",
          "Centang semua kotak izin, lalu ketuk Lanjutkan.",
          "Browser akan menampilkan halaman yang gagal dibuka (localhost). Itu memang seharusnya.",
          "Ketuk kotak alamat browser di halaman itu, salin seluruh alamatnya (diawali http://localhost), lalu tempel di bawah ini.",
        ],
        tautan: { teks: "Buka izin Google", url: tautan.halaman, terminal: tautan.terminal },
        isian: "Tempel alamat http://localhost… di sini",
      });
      const h = bacaAlamatIzin(j, tautan.state);
      galat = h.galat || "";
      if (h.batal) break;
      if (h.alamat) {
        alamat = h.alamat;
        break;
      }
    }
    if (!alamat) {
      p.kill();
      continue;
    }
    p.stdin.write(alamat + "\n");
    const kode = await Promise.race([berakhir(p), new Promise((r) => setTimeout(r, 60000, "lama").unref())]);
    p.kill();
    const berkas = path.join(rumah, ".clasprc.json");
    const c = kode === 0 && fs.existsSync(berkas) ? JSON.parse(fs.readFileSync(berkas, "utf8")).tokens?.default : null;
    if (!c?.refresh_token) {
      galat = "Google menolak alamat itu (biasanya karena sudah lebih dari beberapa menit atau pernah dipakai). Ulangi dengan tombol izin yang baru.";
      continue;
    }
    const izin = { clientId: c.client_id, clientSecret: c.client_secret, refreshToken: c.refresh_token };
    const { token, lingkup } = await ambilToken(izin, ambil);
    if (LINGKUP_WAJIB.some((l) => !lingkup.includes(l))) {
      galat = "Ada kotak izin yang belum dicentang. Ulangi, lalu centang semua kotaknya sebelum mengetuk Lanjutkan.";
      continue;
    }
    papan.catat("Izin Google diterima.");
    return { izin, token };
  }
}

/** Langkah 2: proyek yang benar-benar menjalankan LMS. */
async function pilihProyek({ papan, token, alamat, ambil }) {
  const saya = await ambil("https://www.googleapis.com/oauth2/v2/userinfo", { headers: { Authorization: "Bearer " + token } })
    .then((r) => r.json())
    .catch(() => ({}));
  // Bila beberapa akun Google masuk di browser yang sama, Apps Script sering membuka akun yang salah.
  const daftar = "https://script.google.com/home" + (saya.email ? "?authuser=" + encodeURIComponent(saya.email) : "");
  let galat = "";
  for (;;) {
    const j = await papan.tanya({
      judul: "Pilih proyek Apps Script LMS",
      galat,
      petunjuk: [
        "Ketuk tombol biru. Daftar proyek Apps Script Anda akan terbuka. Bila muncul \"Maaf, saat ini tidak dapat membuka file\", buka script.google.com/home di tab samaran dan masuk dengan akun LMS saja.",
        "Ketuk proyek LMS, sampai kodenya (Kode.gs) terlihat.",
        "Salin alamat halaman itu dari kotak alamat browser, lalu tempel di bawah ini.",
      ],
      tautan: { teks: "Buka daftar proyek", url: daftar },
      isian: "Tempel tautan proyek di sini",
    });
    if (/^ganti$/i.test(j)) return null;
    const h = bacaTautanProyek(j);
    galat = h.galat || "";
    if (!h.id) continue;
    const api = klienProyek({ token, scriptId: h.id, ambil });
    for (;;) {
      try {
        const { proyek } = await periksaProyek(api, alamat);
        const pembuat = proyek.creator?.email;
        // Aplikasi web berjalan atas nama akun yang memasangnya: akun lain bisa membuat LMS kehilangan akses ke datanya.
        if (pembuat && saya.email && pembuat.toLowerCase() !== saya.email.toLowerCase()) {
          const y = await papan.tanya({
            judul: "Akunnya berbeda dengan pembuat proyek",
            petunjuk: [
              `Proyek ini dibuat oleh ${pembuat}, sedangkan izin tadi dari ${saya.email}.`,
              "LMS berjalan atas nama akun yang memasangnya. Lanjutkan hanya bila akun tadi memang yang dulu dipakai menekan Terapkan.",
            ],
            isian: "Ketik LANJUT untuk meneruskan, atau GANTI untuk memilih akun lain",
          });
          if (!/^lanjut$/i.test(y)) return null;
        }
        papan.catat(`Proyek "${proyek.title || "LMS"}" cocok dengan server yang dipakai LMS.`);
        return { api, scriptId: h.id };
      } catch (e) {
        if (e.kode === "API_MATI") {
          await papan.tanya({
            judul: "Nyalakan Google Apps Script API",
            petunjuk: ["Ketuk tombol biru, lalu ketuk Google Apps Script API dan geser tombolnya ke aktif.", "Kembali ke sini, lalu ketuk Sudah dinyalakan. Bila pesan ini muncul lagi, tunggu 1 menit dan ketuk sekali lagi."],
            tautan: { teks: "Buka setelan Apps Script", url: URL_SETELAN_API },
            tombol: "Sudah dinyalakan",
          });
          continue;
        }
        if (!["AKSES", "PROYEK_SALAH"].includes(e.kode)) throw e;
        galat = e.message + (e.kode === "AKSES" ? " Untuk memilih akun Google lain, ketik GANTI di kotak ini." : "");
        break;
      }
    }
  }
}

/** Langkah 4: menyimpan izin sebagai secret GitHub. Hasil: true bila alur kerja langsung dijalankan. */
async function simpanKeGithub({ papan, tmp, gh, isi }) {
  const env = { ...process.env, GH_CONFIG_DIR: path.join(tmp, "gh"), GH_PROMPT_DISABLED: "1" };
  for (const k of ["GH_TOKEN", "GITHUB_TOKEN", "GH_HOST", "GH_REPO"]) delete env[k];
  const alatGh = (argumen, masukan) => jalankanProses(gh[0], [...gh.slice(1), ...argumen], { env, masukan });
  let galat = "";
  if ((await alatGh(["--version"])).kode === 0) {
    for (let ke = 0; ke < 3; ke++) {
      const p = spawn(gh[0], [...gh.slice(1), "auth", "login", "--hostname", "github.com", "--git-protocol", "https", "--web", "--skip-ssh-key"], { env, stdio: ["ignore", "pipe", "pipe"] });
      const kode = await tungguTeks(p, /\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/, 30000);
      if (!kode) {
        p.kill();
        break;
      }
      papan.tanya({
        judul: "Sambungkan ke GitHub",
        galat,
        petunjuk: ["Salin kode di bawah ini, lalu ketuk tombol biru.", "Masuk dengan akun GitHub pemilik LMS, tempel kodenya, lalu ketuk Continue dan Authorize.", "Kembali ke sini. Halaman ini lanjut sendiri."],
        kode,
        salin: [{ label: "Salin kode", nilai: kode }],
        tautan: { teks: "Buka GitHub", url: "https://github.com/login/device" },
      });
      const akhir = await Promise.race([berakhir(p), new Promise((r) => setTimeout(r, 15 * 60000, "lama").unref())]);
      p.kill();
      papan.batalTanya();
      if (akhir !== 0) {
        galat = "Kodenya kedaluwarsa atau ditolak. Ini kode yang baru.";
        continue;
      }
      if ((await alatGh(["secret", "set", NAMA_SECRET, "--repo", REPO], isi)).kode === 0) {
        papan.catat("Izin tersimpan di GitHub.");
        return (await alatGh(["workflow", "run", "server.yml", "--repo", REPO])).kode === 0;
      }
      galat = `Akun GitHub itu tidak boleh mengatur ${REPO}. Keluar dulu dari GitHub di browser, lalu masuk dengan akun pemilik LMS.`;
      await alatGh(["auth", "logout", "--hostname", "github.com"]);
    }
  }
  await papan.tanya({
    judul: "Simpan izin di GitHub",
    galat,
    petunjuk: [
      "Ketuk Salin nama, lalu Buka GitHub. Tempel di kotak Name.",
      "Kembali ke sini, ketuk Salin isi, lalu tempel di kotak Secret di GitHub. Jangan tempel di tempat lain, termasuk chat.",
      "Ketuk Add secret, lalu kembali ke sini.",
    ],
    salin: [
      { label: "Salin nama", nilai: NAMA_SECRET },
      { label: "Salin isi", nilai: isi },
    ],
    tautan: { teks: "Buka GitHub", url: `https://github.com/${REPO}/settings/secrets/actions/new` },
    tombol: "Sudah saya simpan",
  });
  return false;
}

/** Menjalankan semua langkah. Pilihan di argumen dipakai oleh tes (clasp, gh & Google tiruan). */
export async function siapkan({
  keluar = process.stdout,
  masuk = process.stdin,
  port = 8080,
  webHost = process.env.WEB_HOST || "",
  clasp = null,
  gh = ["gh"],
  ambil = fetch,
  alamat = bacaAlamat(),
  berkas = bacaBerkas(),
  jeda = 8000,
  tungguAkhir = 120000,
  laporTautan = null,
} = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "nura-"));
  const bersih = () => fs.rmSync(tmp, { recursive: true, force: true });
  process.on("exit", bersih);
  const papan = buatPapan({ keluar, masuk, port, webHost, laporTautan });
  try {
    papan.tulis("Pembaruan otomatis Nura LMS. Kata sandi tidak pernah diminta di sini.");
    if (!clasp) {
      papan.tulis("Menyiapkan alat resmi Google (clasp), ±½ menit…");
      const h = await jalankanProses("npm", ["install", "--prefix", tmp, "--ignore-scripts", "--no-audit", "--no-fund", "--loglevel=error", "@google/clasp@" + VERSI_CLASP], { env: process.env });
      if (h.kode !== 0) throw new Error("Alat Google (clasp) gagal diunduh. Periksa internet, lalu jalankan ulang perintahnya.\n" + h.teks.slice(-400));
      clasp = [process.execPath, path.join(tmp, "node_modules/@google/clasp/build/src/index.js")];
    }
    const url = await papan.mulai();
    if (url) papan.tulis(`\n👉 Ketuk tautan ini untuk membuka halaman langkahnya:\n\n${url}\n\n(Bila halamannya tidak terbuka, ikuti langkah yang sama di terminal ini.)`);

    let google;
    let proyek = null;
    while (!proyek) {
      papan.langkah(0);
      google = await izinGoogle({ papan, tmp, clasp, ambil });
      papan.langkah(1);
      proyek = await pilihProyek({ papan, token: google.token, alamat, ambil });
    }
    papan.langkah(2);
    const h = await perbaruiServer({ api: proyek.api, alamat, berkas, ambil, jeda, catat: (t) => papan.catat(t) });
    if (h.status === "menunggu") papan.catat(`Versi ${berkas.versi} sudah dipasang; server biasanya menjawab dengan versi itu dalam beberapa menit.`);

    papan.langkah(3);
    const jalan = await simpanKeGithub({ papan, tmp, gh, isi: JSON.stringify({ scriptId: proyek.scriptId, ...google.izin }) });
    await papan.tutup(
      {
        judul: "Selesai. LMS akan diperbarui otomatis.",
        isi: `Server LMS: versi ${h.versi}. ` + (jalan ? "GitHub sedang mencoba izinnya sekarang. " : "") + "Halaman ini dan Cloud Shell boleh ditutup.",
      },
      tungguAkhir,
    );
    return h;
  } catch (e) {
    await papan.tutup({ gagal: true, judul: "Belum selesai", isi: e?.message || String(e) }, tungguAkhir);
    throw e;
  } finally {
    bersih();
    process.off("exit", bersih);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => process.exit(1));
  siapkan().then(
    () => process.exit(0),
    () => process.exit(1),
  );
}
