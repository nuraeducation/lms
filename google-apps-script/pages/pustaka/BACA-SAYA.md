# Pustaka pihak ketiga untuk tampilan LMS

Folder ini disalin apa adanya ke situs GitHub Pages (`pustaka/`) oleh `tools/build-pages.mjs` dan baru diunduh
peramban ketika dibutuhkan (membaca soal PDF, menampilkan rumus). Halaman yang disajikan Apps Script mengambilnya
dari situs yang sama.

| Folder   | Pustaka                                                    | Versi    | Lisensi    | Dipakai untuk |
| -------- | ---------------------------------------------------------- | -------- | ---------- | ------------- |
| `pdfjs/` | [pdf.js](https://github.com/mozilla/pdf.js) (`pdfjs-dist`) | 6.5.438  | Apache-2.0 | membaca soal dari PDF di peramban (`src/BacaPdf.html`) |
| `katex/` | [KaTeX](https://github.com/KaTeX/KaTeX) (`katex`)          | 0.19.1   | MIT        | menampilkan rumus `$…$` pada soal (`src/TeksKaya.html`) |

Isi berasal dari paket npm resmi: `pdfjs-dist/legacy/build/{pdf,pdf.worker}.min.mjs` (diganti nama menjadi `.js` agar
selalu dikirim sebagai JavaScript), `pdfjs-dist/wasm/*.wasm`, dua font simbol dari `pdfjs-dist/standard_fonts`, serta
`katex/dist/katex.min.{js,css}` beserta font `woff2`-nya (rujukan `woff`/`ttf` pada CSS dibuang). Lisensi disertakan di
setiap folder.

Dua file di `pdfjs/` dibuat sendiri untuk LMS, bukan bagian pdf.js:

- `tambalan.js`: fungsi pengganti untuk peramban yang belum memilikinya (Chrome 94–118, Safari 16.4–17.3), mis. `Promise.withResolvers`.
- `pekerja.js`: pekerja (worker) yang memuat `tambalan.js` lebih dulu, lalu `pdf.worker.min.js`.

Saat memperbarui pdf.js, jalankan `node --test tests/e2e-cbt-otomatis.test.mjs`: bagian "browser lama" menghapus fungsi-fungsi
tersebut, sehingga kebutuhan baru pustaka akan ketahuan.
