/**
 * Bagian akhir worker simulasi: dijalankan setelah gas-fakes.js, Kode.gs (server asli), dan seed-nura.js.
 * Menyiapkan data Nura Education lalu melayani pesan seperti google.script.run.
 */
var G = {
  ctx: self,
  logs: SIM.logs,
  today: SIM.today,
  call: function (action, token, payload, lalu) {
    return JSON.parse(JSON.stringify(api({ action: action, token: token, payload: payload, lalu: lalu })));
  },
};

/** Pemicu waktu tiruan: jalankan otomasi WhatsApp setiap menit bila pemicunya terpasang. */
function pemicuWhatsAppSimulasi() {
  var ada = ScriptApp.getProjectTriggers().some(function (t) { return t.getHandlerFunction() === 'otomasiWhatsApp'; });
  if (ada) { try { otomasiWhatsApp(); } catch (e) { /* abaikan, dicoba lagi menit berikutnya */ } }
}

/** Kotak keluar WhatsApp tiruan, terbaru di atas, lengkap dengan nama grup/kelas. */
function kotakKeluarWa() {
  var grup = {};
  SIM.grupWa.forEach(function (g) { grup[g.id] = g.name; });
  return SIM.waKeluar.slice().reverse().map(function (m) { return { waktu: m.waktu, target: m.target, nama: grup[m.target] || '', pesan: m.message }; });
}

var SIAP = null;
try {
  seedNura(G);
  dbReset_();
  pemicuWhatsAppSimulasi();
  dbReset_();
  setInterval(function () { pemicuWhatsAppSimulasi(); dbReset_(); }, 60000);
  SIAP = { ok: true };
} catch (e) {
  SIAP = { ok: false, error: String(e && e.stack ? e.stack : e) };
}

/** Isi spreadsheet (database atau hasil ekspor) untuk ditampilkan di simulasi. */
function lihatSpreadsheet(id) {
  var ss = SIM.spreadsheets[id || PropertiesService.getScriptProperties().getProperty('DB_ID')];
  if (!ss) return null;
  return {
    nama: ss.name,
    tab: ss.sheets.map(function (sh) { return { nama: sh.name, baris: sh.tabel() }; }),
  };
}

self.onmessage = function (e) {
  var m = e.data || {};
  var balas = function (isi) { self.postMessage(Object.assign({ id: m.id }, isi)); };
  try {
    if (m.fn === '__siap') return balas({ result: SIAP });
    if (m.fn === '__sheet') return balas({ result: lihatSpreadsheet(m.args[0]) });
    if (m.fn === '__wa') return balas({ result: kotakKeluarWa() });
    if (m.fn === '__file') {
      var f = SIM.files[m.args[0]];
      return balas({ result: f ? { nama: f.name, ukuran: f.size, dibuang: f.trashed } : null });
    }
    if (m.fn === '__isi') {
      var x = SIM.files[m.args[0]];
      return balas({ result: x && x.bytes.length ? { mime: x.mime, bytes: new Uint8Array(x.bytes) } : null });
    }
    if (m.fn !== 'api') throw new Error('Script function not found: ' + m.fn);
    balas({ result: G.call(m.args[0].action, m.args[0].token, m.args[0].payload, m.args[0].lalu) });
  } catch (err) {
    balas({ error: String(err && err.message ? err.message : err) });
  }
};
