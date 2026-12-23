/**
 * Server pengembangan: menyajikan Index.html seperti HtmlService dan meneruskan
 * google.script.run.api(...) ke kode server Apps Script yang berjalan di atas Google tiruan.
 *   node tests/dev-server.mjs [port]
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createGas } from "./harness.mjs";
import { seedDemo } from "./demo-data.mjs";

/** Pustaka pihak ketiga (pdf.js, KaTeX) yang di situs LMS berada di folder pustaka/. */
const PUSTAKA = path.join(path.dirname(fileURLToPath(import.meta.url)), "../pages/pustaka");
const JENIS = { ".js": "text/javascript", ".css": "text/css", ".wasm": "application/wasm", ".woff2": "font/woff2" };

const SHIM = `<script>
window.NURA_PUSTAKA = '/pustaka/';
(function () {
  function runner(ok, fail) {
    return new Proxy({}, {
      get: function (_, name) {
        if (name === 'withSuccessHandler') return function (f) { return runner(f, fail); };
        if (name === 'withFailureHandler') return function (f) { return runner(ok, f); };
        return function () {
          var args = Array.prototype.slice.call(arguments);
          fetch('/rpc', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ fn: name, args: args }) })
            .then(function (r) { return r.json(); })
            .then(function (r) { if (r.error) { if (fail) fail(new Error(r.error)); } else if (ok) ok(r.result); })
            .catch(function (e) { if (fail) fail(e); });
        };
      },
    });
  }
  var handler = null;
  window.google = { script: {
    run: runner(null, null),
    history: {
      push: function (state, query, hash) { history.pushState(state, '', '#' + (hash || '')); },
      replace: function (state, query, hash) { history.replaceState(state, '', '#' + (hash || '')); },
      setChangeHandler: function (f) { handler = f; },
    },
    url: { getLocation: function (cb) { cb({ hash: location.hash.replace(/^#/, ''), parameter: {}, parameters: {} }); } },
  } };
  window.addEventListener('popstate', function () { if (handler) handler({ state: history.state, location: { hash: location.hash.replace(/^#/, '') } }); });
})();
</script>`;

export function startDevServer({ port = 0, seed = true } = {}) {
  const g = createGas({ echoErrors: true });
  const demo = seed ? seedDemo(g) : null;
  const server = http.createServer((req, res) => {
    if (req.method === "POST" && req.url === "/rpc") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        try {
          const { fn, args } = JSON.parse(body);
          // Seperti google.script.run: hanya fungsi publik (tanpa akhiran _) yang dapat dipanggil.
          if (typeof g.ctx[fn] !== "function" || fn.endsWith("_")) throw new Error("Script function not found: " + fn);
          // Pengunjung web app "Execute as me" tidak membawa identitas Google.
          g.users.active = "";
          let result;
          try {
            result = fn === "api" ? g.call(args[0].action, args[0].token, args[0].payload) : g.ctx[fn](...args);
          } finally {
            g.users.active = "pemilik@contoh.id";
          }
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ result: result === undefined ? null : result }));
        } catch (e) {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: String(e && e.message ? e.message : e) }));
        }
      });
      return;
    }
    if (req.method === "GET" && (req.url === "/" || req.url.startsWith("/?") || req.url.startsWith("/#"))) {
      const out = g.ctx.doGet();
      const html = out.getContent().replace("<head>", "<head>" + SHIM).replace("<title>", "<title>").replace("</head>", "<title>" + out.title + "</title></head>");
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(html);
      return;
    }
    const pustaka = req.method === "GET" && /^\/pustaka\/([A-Za-z0-9_./-]+)$/.exec(req.url);
    const berkas = pustaka && !pustaka[1].includes("..") ? path.join(PUSTAKA, pustaka[1]) : "";
    if (berkas && fs.existsSync(berkas) && fs.statSync(berkas).isFile()) {
      // Seperti GitHub Pages: boleh dipakai dari situs lain (halaman Apps Script mengambil pustakanya dari sana).
      res.writeHead(200, { "Content-Type": JENIS[path.extname(berkas)] || "application/octet-stream", "Access-Control-Allow-Origin": "*" });
      res.end(fs.readFileSync(berkas));
      return;
    }
    res.writeHead(404);
    res.end("Not found");
  });
  return new Promise((resolve) => server.listen(port, () => resolve({ server, g, demo, url: "http://localhost:" + server.address().port })));
}

if (import.meta.url === "file://" + process.argv[1]) {
  const port = Number(process.argv[2] || 8080);
  startDevServer({ port }).then(({ url, demo }) => {
    console.log("Nura LMS (Apps Script tiruan) berjalan di " + url);
    console.log("Akun: admin/admin123 · trainer rina/trainer123 · siswa ahmad/siswa123");
    void demo;
  });
}
