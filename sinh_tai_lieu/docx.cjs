// Builds a document on the PTTKHT template: keeps its two cover pages, front matter layout, styles and numbering,
// and replaces the body. Paragraph, table and caption markup copies what PTTKHT itself uses.
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const { splitBody, text } = require('./body.cjs');

const TEMPLATE = path.join(__dirname, '..', 'Tài liệu nộp bài cuối kỳ', 'PTTKHT.docx');
const TEXT_WIDTH = 9061;
const MAX_IMAGE_W_EMU = TEXT_WIDTH * 635;
const MAX_IMAGE_H_EMU = 7560000;
const EMU_PER_PX = 9525;

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const lowerFirst = s => (/^.[a-zà-ỹđ]/.test(s) ? s[0].toLowerCase() + s.slice(1) : s);

function run(t, { b, i, size } = {}) {
  const rPr = (b ? '<w:b/><w:bCs/>' : '') + (i ? '<w:i/><w:iCs/>' : '') + (size ? `<w:sz w:val="${size}"/><w:szCs w:val="${size}"/>` : '');
  return `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ''}<w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
}

function para(runs, { style, jc, firstLine, keepNext, numId, spacing } = {}) {
  const pPr = (style ? `<w:pStyle w:val="${style}"/>` : '') + (keepNext ? '<w:keepNext/>' : '') +
    (numId ? `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${numId}"/></w:numPr>` : '') + (spacing || '') +
    (firstLine ? '<w:ind w:firstLine="720"/>' : '') + (jc ? `<w:jc w:val="${jc}"/>` : '');
  return `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ''}${runs}</w:p>`;
}

const bodyText = t => para(run(t), { firstLine: true, jc: 'both' });
const bullet = t => para(run(t), { style: 'ListParagraph', numId: 21, jc: 'both' });
const label = t => para(run(t, { b: true }), { keepNext: true });

function heading(level, t) {
  if (level === 1) return `<w:p><w:pPr><w:pStyle w:val="Heading1"/><w:numPr><w:ilvl w:val="0"/><w:numId w:val="3"/></w:numPr><w:jc w:val="center"/></w:pPr>${run(t.toUpperCase())}</w:p>`;
  return para(run(t), { style: `Heading${level}` });
}

function caption(kind, t) {
  return `<w:p><w:pPr><w:pStyle w:val="Caption"/><w:jc w:val="center"/><w:rPr><w:b/><w:bCs/><w:color w:val="000000"/><w:sz w:val="26"/><w:szCs w:val="26"/></w:rPr></w:pPr>` +
    `<w:r><w:t xml:space="preserve">${kind} </w:t></w:r><w:fldSimple w:instr=" SEQ ${kind} \\* ARABIC "><w:r><w:rPr><w:noProof/></w:rPr><w:t>1</w:t></w:r></w:fldSimple>` +
    `<w:r><w:t xml:space="preserve">: ${esc(t)}</w:t></w:r></w:p>`;
}

// A cell is a string, or {text, b, jc, span, merge: 'restart' | 'continue'}. Newlines start new paragraphs.
function table(widths, rows, { headerRows = 1, size = 24 } = {}) {
  const spacing = '<w:spacing w:before="40" w:after="40" w:line="264" w:lineRule="auto"/>';
  const grid = widths.map(w => `<w:gridCol w:w="${w}"/>`).join('');
  const xmlRows = rows.map((cells, r) => {
    const isHeader = r < headerRows;
    const keepNext = isHeader || r === rows.length - 1;
    let col = 0;
    const tcs = cells.map(cell => {
      const c = typeof cell === 'string' ? { text: cell } : cell;
      const span = c.span || 1;
      const width = widths.slice(col, col + span).reduce((a, b) => a + b, 0);
      col += span;
      const tcPr = `<w:tcW w:w="${width}" w:type="dxa"/>` + (span > 1 ? `<w:gridSpan w:val="${span}"/>` : '') +
        (c.merge === 'restart' ? '<w:vMerge w:val="restart"/>' : c.merge === 'continue' ? '<w:vMerge/>' : '');
      const lines = c.merge === 'continue' ? [''] : String(c.text ?? '').split('\n');
      const bold = c.b ?? isHeader;
      const jc = c.jc ?? (isHeader ? 'center' : 'left');
      const ps = lines.map(line => para(line ? run(line, { b: bold, size }) : '', { keepNext, jc, spacing })).join('');
      return `<w:tc><w:tcPr>${tcPr}</w:tcPr>${ps}</w:tc>`;
    }).join('');
    const trPr = '<w:cantSplit/>' + (isHeader ? '<w:tblHeader/>' : '');
    return `<w:tr><w:trPr>${trPr}</w:trPr>${tcs}</w:tr>`;
  }).join('');
  return `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/><w:tblW w:w="5000" w:type="pct"/><w:tblLayout w:type="fixed"/>` +
    `<w:tblLook w:val="04A0" w:firstRow="1" w:lastRow="0" w:firstColumn="1" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/></w:tblPr>` +
    `<w:tblGrid>${grid}</w:tblGrid>${xmlRows}</w:tbl>`;
}

function pngSize(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32BE(12) !== 0x49484452) throw new Error(`not a PNG: ${file}`);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
}

function createDocument() {
  const images = [];
  function image(file) {
    const { w, h } = pngSize(file);
    const scale = Math.min(1, MAX_IMAGE_W_EMU / (w * EMU_PER_PX), MAX_IMAGE_H_EMU / (h * EMU_PER_PX));
    const cx = Math.round(w * EMU_PER_PX * scale), cy = Math.round(h * EMU_PER_PX * scale);
    const n = images.length + 1;
    const rId = `rIdGen${n}`, id = 7000 + n;
    images.push({ rId, file, media: `gen_${n}.png` });
    return `<w:p><w:pPr><w:pStyle w:val="NormalWeb"/><w:keepNext/><w:spacing w:before="120" w:beforeAutospacing="0" w:after="0" w:afterAutospacing="0"/><w:jc w:val="center"/></w:pPr>` +
      `<w:r><w:rPr><w:noProof/></w:rPr><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/>` +
      `<wp:docPr id="${id}" name="Picture ${id}"/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>` +
      `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">` +
      `<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${path.basename(file)}"/><pic:cNvPicPr/></pic:nvPicPr>` +
      `<pic:blipFill><a:blip r:embed="${rId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
      `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>` +
      `</a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
  }
  return { image, images };
}

function setParagraphText(p, t) {
  if (/<w:bookmark/.test(p)) throw new Error('cover paragraph holds a bookmark: ' + text(p));
  const pPr = (p.match(/<w:pPr>[\s\S]*?<\/w:pPr>/) || [''])[0];
  const rPr = (p.match(/<w:r\b[^>]*>(<w:rPr>[\s\S]*?<\/w:rPr>)/) || ['', ''])[1];
  return p.replace(/^(<w:p\b[^>]*>)[\s\S]*$/, `$1${pPr}<w:r>${rPr}<w:t xml:space="preserve">${esc(t)}</w:t></w:r></w:p>`);
}

function fieldParagraph(style, instr) {
  return `<w:p><w:pPr><w:pStyle w:val="${style}"/><w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${TEXT_WIDTH}"/></w:tabs></w:pPr>` +
    `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${instr} </w:instrText></w:r>` +
    `<w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>Cập nhật danh mục</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p>`;
}

function listFiles(dir, prefix = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? listFiles(path.join(dir, e.name), prefix + e.name + '/') : [prefix + e.name]);
}

function zipDirectory(dir, outFile) {
  const names = listFiles(dir).sort((a, b) => (a === '[Content_Types].xml' ? -1 : b === '[Content_Types].xml' ? 1 : a.localeCompare(b)));
  const locals = [], centrals = [];
  let offset = 0;
  for (const name of names) {
    const data = fs.readFileSync(path.join(dir, name));
    const packed = zlib.deflateRawSync(data);
    const nameBytes = Buffer.from(name, 'utf8');
    const crc = zlib.crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(0, 10); local.writeUInt16LE(0x21, 12); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBytes.length, 26); local.writeUInt16LE(0, 28);
    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x0800, 8);
    central.writeUInt16LE(8, 10); central.writeUInt16LE(0, 12); central.writeUInt16LE(0x21, 14); central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(packed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(nameBytes.length, 28);
    central.writeUInt32LE(offset, 42);
    locals.push(local, nameBytes, packed);
    centrals.push(central, nameBytes);
    offset += 30 + nameBytes.length + packed.length;
  }
  const centralSize = centrals.reduce((a, b) => a + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(names.length, 8); end.writeUInt16LE(names.length, 10);
  end.writeUInt32LE(centralSize, 12); end.writeUInt32LE(offset, 16);
  fs.writeFileSync(outFile, Buffer.concat([...locals, ...centrals, end]));
}

// lists: which front-matter lists follow MỤC LỤC, among 'figures' and 'tables'.
function writeDocx({ workDir, outFile, coverTitle, date, lists, content, images, tocLevels }) {
  fs.rmSync(workDir, { recursive: true, force: true });
  fs.mkdirSync(workDir, { recursive: true });
  // Windows tar (bsdtar) unpacks zip files but cannot open a path with Vietnamese letters, so it gets a local copy by an ASCII name.
  const templateCopy = path.join(workDir, 'template.docx');
  fs.copyFileSync(TEMPLATE, templateCopy);
  execFileSync(path.join(process.env.SystemRoot, 'System32', 'tar.exe'), ['-xf', 'template.docx'], { cwd: workDir });
  fs.rmSync(templateCopy);
  const docPath = path.join(workDir, 'word', 'document.xml');
  const { head, blocks, tail } = splitBody(fs.readFileSync(docPath, 'utf8'));
  const indexOf = (re, from = 0) => {
    const i = blocks.findIndex((b, k) => k >= from && re.test(text(b.xml)));
    if (i < 0) throw new Error('template block not found: ' + re);
    return i;
  };
  const tocHeading = indexOf(/^MỤC LỤC$/);
  const figuresHeading = indexOf(/^DANH MỤC HÌNH ẢNH$/, tocHeading + 1);
  const tablesHeading = indexOf(/^DANH MỤC BẢNG BIỂU$/, figuresHeading + 1);
  const firstChapter = indexOf(/^TÌM HIỂU YÊU CẦU NGƯỜI DÙNG$/, tablesHeading + 1);

  const cover = blocks.slice(0, tocHeading).map(b => {
    const t = text(b.xml);
    if (t === 'TÀI LIỆU: PHÂN TÍCH THIẾT KẾ HỆ THỐNG') return setParagraphText(b.xml, coverTitle);
    if (/^Hà Nội, Tháng/.test(t)) return setParagraphText(b.xml, date);
    return b.xml;
  });
  const front = [blocks[tocHeading].xml, fieldParagraph('TOC1', `TOC \\o "1-${tocLevels}" \\h \\z \\u`)];
  if (lists.includes('figures')) front.push(blocks[figuresHeading - 1].xml, blocks[figuresHeading].xml, fieldParagraph('TableofFigures', 'TOC \\h \\z \\c "Hình"'));
  if (lists.includes('tables')) front.push(blocks[tablesHeading - 1].xml, blocks[tablesHeading].xml, fieldParagraph('TableofFigures', 'TOC \\h \\z \\c "Bảng"'));
  // The blocks before the first chapter close the front-matter section (page break, bookmark end, section break).
  const sectionClose = blocks.slice(firstChapter - 3, firstChapter).map(b => b.xml);
  const finalSection = blocks.filter(b => b.kind === 'sectPr').map(b => b.xml);
  if (finalSection.length !== 1) throw new Error('expected one body sectPr');

  const body = [...cover, ...front, ...sectionClose, ...content, ...finalSection].join('');
  const xml = head + body + tail;
  fs.writeFileSync(docPath, xml);

  const relsPath = path.join(workDir, 'word', '_rels', 'document.xml.rels');
  let rels = fs.readFileSync(relsPath, 'utf8');
  rels = rels.replace(/<Relationship [^>]*Type="[^"]*\/image"[^>]*\/>/g, r => (xml.includes(`"${r.match(/Id="([^"]+)"/)[1]}"`) ? r : ''));
  const mediaDir = path.join(workDir, 'word', 'media');
  for (const img of images) {
    fs.copyFileSync(img.file, path.join(mediaDir, img.media));
    rels = rels.replace('</Relationships>', `<Relationship Id="${img.rId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${img.media}"/></Relationships>`);
  }
  fs.writeFileSync(relsPath, rels);
  const allRels = listFiles(path.join(workDir, 'word', '_rels')).map(f => fs.readFileSync(path.join(workDir, 'word', '_rels', f), 'utf8')).join('');
  for (const f of fs.readdirSync(mediaDir)) if (!allRels.includes(`media/${f}"`)) fs.rmSync(path.join(mediaDir, f));
  zipDirectory(workDir, outFile);
}

module.exports = { esc, lowerFirst, run, para, bodyText, bullet, label, heading, caption, table, createDocument, writeDocx, TEXT_WIDTH };
