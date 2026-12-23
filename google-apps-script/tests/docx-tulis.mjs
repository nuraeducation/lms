/**
 * Pembuat file .docx / .xlsx sederhana untuk pengujian impor soal (tanpa pustaka luar).
 *   buatDocx([...paragraf], {numbering, gambar}) → Buffer
 *   paragraf: "teks" | {runs: [{t, b, hl, warna, u, sup, sub, math, xml}], gaya, num: [numId, ilvl], gambar: rId} | {tabel: [[sel, …], …]}
 *   sel: paragraf | [paragraf, …] | {isi, lebar: jumlah kolom yang digabung, tegak: "mulai" | "lanjut"}
 */
import zlib from "node:zlib";

export function zip(berkas) {
  const lokal = [];
  const pusat = [];
  let ofs = 0;
  for (const f of berkas) {
    const nama = Buffer.from(f.nama, "utf8");
    const data = Buffer.isBuffer(f.data) ? f.data : Buffer.from(String(f.data), "utf8");
    const kompres = zlib.deflateRawSync(data);
    const crc = zlib.crc32(data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4);
    h.writeUInt16LE(0x0800, 6);
    h.writeUInt16LE(8, 8);
    h.writeUInt16LE(0x5821, 12);
    h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(kompres.length, 18);
    h.writeUInt32LE(data.length, 22);
    h.writeUInt16LE(nama.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0);
    c.writeUInt16LE(20, 4);
    c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x0800, 8);
    c.writeUInt16LE(8, 10);
    c.writeUInt16LE(0x5821, 14);
    c.writeUInt32LE(crc, 16);
    c.writeUInt32LE(kompres.length, 20);
    c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(nama.length, 28);
    c.writeUInt32LE(ofs, 42);
    lokal.push(h, nama, kompres);
    pusat.push(c, nama);
    ofs += h.length + nama.length + kompres.length;
  }
  const ukPusat = pusat.reduce((n, b) => n + b.length, 0);
  const e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0);
  e.writeUInt16LE(berkas.length, 8);
  e.writeUInt16LE(berkas.length, 10);
  e.writeUInt32LE(ukPusat, 12);
  e.writeUInt32LE(ofs, 16);
  return Buffer.concat([...lokal, ...pusat, e]);
}

const x = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
  'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
  'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"';

function run(r) {
  if (typeof r === "string") r = { t: r };
  if (r.math || r.xml) return r.math || r.xml;
  if (r.gambar) {
    return (
      `<w:r><w:drawing><wp:inline><wp:extent cx="${r.cx || 1905000}" cy="${r.cy || 1270000}"/><wp:docPr id="1" name="Gambar"/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
      `<pic:pic><pic:blipFill><a:blip r:embed="${r.gambar}"/></pic:blipFill></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
    );
  }
  const pr =
    (r.b ? "<w:b/>" : "") +
    (r.u ? '<w:u w:val="single"/>' : "") +
    (r.warna ? `<w:color w:val="${r.warna}"/>` : "") +
    (r.hl ? `<w:highlight w:val="${r.hl}"/>` : "") +
    (r.sup ? '<w:vertAlign w:val="superscript"/>' : r.sub ? '<w:vertAlign w:val="subscript"/>' : "");
  const bagian = String(r.t).split("\n").map((t) => `<w:t xml:space="preserve">${x(t)}</w:t>`);
  return `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ""}${bagian.join("<w:br/>")}</w:r>`;
}
function paragraf(p) {
  if (typeof p === "string") p = { runs: [p] };
  if (p.tabel) {
    const garis = ["top", "left", "bottom", "right", "insideH", "insideV"].map((g) => `<w:${g} w:val="single" w:sz="4" w:space="0" w:color="000000"/>`).join("");
    const kolom = Math.max(...p.tabel.map((b) => b.reduce((n, s) => n + ((s && s.lebar) || 1), 0)));
    const isiSel = (s) => {
      const g = s && (s.lebar || s.tegak) ? s : { isi: s };
      const pr = (g.lebar ? `<w:gridSpan w:val="${g.lebar}"/>` : "") + (g.tegak ? (g.tegak === "mulai" ? '<w:vMerge w:val="restart"/>' : "<w:vMerge/>") : "");
      const isi = g.isi === undefined ? "" : g.isi;
      return `<w:tc>${pr ? `<w:tcPr>${pr}</w:tcPr>` : ""}${(Array.isArray(isi) ? isi : [isi]).map(paragraf).join("")}</w:tc>`;
    };
    return (
      `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/><w:tblBorders>${garis}</w:tblBorders></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${Math.round(9000 / kolom)}"/>`.repeat(kolom)}</w:tblGrid>` +
      p.tabel.map((baris) => "<w:tr>" + baris.map(isiSel).join("") + "</w:tr>").join("") +
      "</w:tbl>"
    );
  }
  const pPr = (p.gaya ? `<w:pStyle w:val="${p.gaya}"/>` : "") + (p.num ? `<w:numPr><w:ilvl w:val="${p.num[1]}"/><w:numId w:val="${p.num[0]}"/></w:numPr>` : "");
  return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ""}${(p.runs || []).map(run).join("")}</w:p>`;
}

/** Penomoran: [{abs, levels: [{fmt, teks, mulai, font}]}] dan num: [{id, abs, mulaiUlang: {ilvl: n}}] */
function numberingXml(numbering) {
  if (!numbering) return null;
  const abs = numbering.abstrak
    .map(
      (a) =>
        `<w:abstractNum w:abstractNumId="${a.id}">` +
        a.levels.map((l, i) => `<w:lvl w:ilvl="${i}"><w:start w:val="${l.mulai || 1}"/><w:numFmt w:val="${l.fmt}"/><w:lvlText w:val="${x(l.teks)}"/>${l.font ? `<w:rPr><w:rFonts w:ascii="${l.font}" w:hAnsi="${l.font}" w:hint="default"/></w:rPr>` : ""}</w:lvl>`).join("") +
        "</w:abstractNum>",
    )
    .join("");
  const num = numbering.num
    .map(
      (n) =>
        `<w:num w:numId="${n.id}"><w:abstractNumId w:val="${n.abs}"/>` +
        Object.entries(n.mulaiUlang || {}).map(([lv, v]) => `<w:lvlOverride w:ilvl="${lv}"><w:startOverride w:val="${v}"/></w:lvlOverride>`).join("") +
        "</w:num>",
    )
    .join("");
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ${NS}>${abs}${num}</w:numbering>`;
}

export function buatDocx(isi, opsi = {}) {
  const gambar = opsi.gambar || [];
  const num = numberingXml(opsi.numbering);
  const rels = [
    '<Relationship Id="rIdGaya" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
    num ? '<Relationship Id="rIdNum" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>' : "",
    ...gambar.map((g) => `<Relationship Id="${g.id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${g.nama}"/>`),
  ].join("");
  const gaya =
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${NS}>` +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/></w:style>' +
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:outlineLvl w:val="0"/></w:pPr></w:style>' +
    '<w:style w:type="character" w:styleId="Strong"><w:name w:val="Strong"/><w:rPr><w:b/></w:rPr></w:style>' +
    "</w:styles>";
  const berkas = [
    {
      nama: "[Content_Types].xml",
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Default Extension="png" ContentType="image/png"/><Default Extension="wmf" ContentType="image/x-wmf"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    },
    {
      nama: "_rels/.rels",
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    },
    { nama: "word/_rels/document.xml.rels", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${rels}</Relationships>` },
    { nama: "word/styles.xml", data: gaya },
    { nama: "word/document.xml", data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${isi.map(paragraf).join("")}<w:sectPr/></w:body></w:document>` },
  ];
  if (num) berkas.push({ nama: "word/numbering.xml", data: num });
  for (const g of gambar) berkas.push({ nama: "word/media/" + g.nama, data: g.data });
  return zip(berkas);
}

/** .docx dari teks biasa (satu paragraf per baris) — dipakai tiruan konversi Google Drive. */
export function docxDariTeks(teks) {
  return buatDocx(String(teks).replace(/\r/g, "").split("\n").map((t) => ({ runs: [t] })));
}

/** .xlsx sederhana: lembar = [{nama, baris: [[sel, …], …]}] (semua sel teks/angka). */
export function buatXlsx(lembar) {
  const kol = (i) => {
    let s = "";
    i++;
    while (i > 0) {
      const m = (i - 1) % 26;
      s = String.fromCharCode(65 + m) + s;
      i = Math.floor((i - 1) / 26);
    }
    return s;
  };
  const sheet = (baris) =>
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
    baris
      .map(
        (r, i) =>
          `<row r="${i + 1}">` +
          r
            .map((v, j) =>
              v === "" || v === null || v === undefined
                ? ""
                : typeof v === "number"
                  ? `<c r="${kol(j)}${i + 1}"><v>${v}</v></c>`
                  : `<c r="${kol(j)}${i + 1}" t="inlineStr"><is><t xml:space="preserve">${x(v)}</t></is></c>`,
            )
            .join("") +
          "</row>",
      )
      .join("") +
    "</sheetData></worksheet>";
  return zip([
    {
      nama: "[Content_Types].xml",
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/></Types>',
    },
    {
      nama: "_rels/.rels",
      data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    },
    {
      nama: "xl/workbook.xml",
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' +
        lembar.map((l, i) => `<sheet name="${x(l.nama)}" sheetId="${i + 1}" r:id="rS${i + 1}"/>`).join("") +
        "</sheets></workbook>",
    },
    {
      nama: "xl/_rels/workbook.xml.rels",
      data:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        lembar.map((l, i) => `<Relationship Id="rS${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("") +
        "</Relationships>",
    },
    ...lembar.map((l, i) => ({ nama: `xl/worksheets/sheet${i + 1}.xml`, data: sheet(l.baris) })),
  ]);
}

/** PNG 2×2 piksel yang valid. */
export const PNG_KECIL = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFklEQVR4nGNgYGD4z8DAwMDAwMDAAAANBAEAXQ3BXwAAAABJRU5ErkJggg==",
  "base64",
);
