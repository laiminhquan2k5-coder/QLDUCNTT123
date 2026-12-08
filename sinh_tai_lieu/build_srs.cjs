// Builds the SRS docx from spec/*.cjs on the PTTKHT template. Usage: node build_srs.cjs <out.docx>
const os = require('os');
const path = require('path');
const D = require('./docx.cjs');

const meta = require('./spec/meta.cjs');
const groups = ['common', 'customer', 'appraiser', 'admin'].map(k => require(`./spec/${k}.cjs`));
const SHOTS = path.join(__dirname, 'shots');
const DIAGRAMS = path.join(__dirname, 'so_do');
const outFile = process.argv[2];

// How the app shows each message: confirm() dialogs, the toast, the login form, field validity, or page text.
const LOGIN_FORM = new Set(['Tên đăng nhập hoặc mật khẩu không đúng.', 'Thử đăng nhập quá nhiều. Hãy thử lại sau một phút.', 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.']);
const FIELD_VALIDITY = new Set(['Mật khẩu nhập lại không khớp.']);
function displayKind(msg, isFailure) {
  if (msg.endsWith('?')) return 'Hộp thoại xác nhận';
  if (LOGIN_FORM.has(msg)) return 'Dòng báo lỗi trên form đăng nhập';
  if (FIELD_VALIDITY.has(msg)) return 'Cảnh báo tại ô nhập';
  if (!/[.!]$/.test(msg)) return 'Nội dung hiển thị trên trang';
  return isFailure ? 'Toast lỗi' : 'Toast thành công';
}

const messages = new Map();
function messageCode(msg, func, when, isFailure) {
  if (!messages.has(msg)) messages.set(msg, { code: `TB${String(messages.size + 1).padStart(2, '0')}`, kind: displayKind(msg, isFailure), uses: [] });
  const m = messages.get(msg);
  const use = `${func.title}: ${when}`;
  if (!m.uses.includes(use)) m.uses.push(use);
  return m.code;
}
const quotedMessages = s => [...s.matchAll(/"([^"]+[.?!])"/g)].map(m => m[1]);

const out = [];
const doc = D.createDocument();
const figure = (file, title) => out.push(doc.image(file), D.caption('Hình', title));
const captionedTable = (title, xml) => out.push(xml, D.caption('Bảng', title));
const captions = new Set();
const uniqueCaption = t => { if (captions.has(t)) throw new Error('duplicate caption: ' + t); captions.add(t); return t; };

out.push(D.heading(1, 'Giới thiệu tài liệu'));
for (const section of meta.srs.intro) {
  out.push(D.heading(2, section.title), ...section.paras.map(D.bodyText));
  if (section.table) {
    const t = section.table;
    captionedTable(uniqueCaption(t.caption), D.table([1900, 2900, 4261], [t.head, ...t.rows]));
  }
}

const SPEC_WIDTHS = [1900, 760, 2200, 4201];
function flowRows(title, head, rows) {
  if (!rows.length) return [[{ text: title, b: true }, { text: 'Không có', span: 3 }]];
  return [
    [{ text: title, b: true, merge: 'restart' }, ...head.map(h => ({ text: h, b: true, jc: 'center' }))],
    ...rows.map(cells => [{ merge: 'continue' }, { text: cells[0], jc: 'center' }, cells[1], cells[2]]),
  ];
}

function useCaseTable(f) {
  const info = [['Tên ca sử dụng', f.title], ['Mã yêu cầu', f.req], ['Tác nhân', f.actor], ['Mô tả', f.desc],
    ['Sự kiện kích hoạt', f.trigger], ['Điều kiện tiên quyết', f.pre], ['Hậu điều kiện', f.post]];
  for (const [, text] of [...f.main, ...f.alt.map(a => [a[1], a[2]])]) {
    for (const msg of quotedMessages(text)) messageCode(msg, f, msg.endsWith('?') ? 'hỏi xác nhận trước khi thực hiện' : 'thao tác thành công', false);
  }
  const failRows = f.fail.map(([step, when, msg]) => [step, when, `${messageCode(msg, f, D.lowerFirst(when), true)} "${msg}"`]);
  const rows = [
    ...info.map(([k, v]) => [{ text: k, b: true }, { text: v, span: 3 }]),
    ...flowRows('Luồng sự kiện chính', ['STT', 'Thực hiện bởi', 'Hành động'], f.main.map(([actor, action], i) => [String(i + 1), actor, action])),
    ...flowRows('Luồng sự kiện thay thế', ['STT', 'Thực hiện bởi', 'Hành động'], f.alt),
    ...flowRows('Luồng sự kiện thất bại', ['STT', 'Điều kiện', 'Thông báo'], failRows),
  ];
  return D.table(SPEC_WIDTHS, rows, { headerRows: 0 });
}

const FIELD_WIDTHS = [1500, 850, 1150, 950, 1200, 1000, 2411];
const fieldTable = f => D.table(FIELD_WIDTHS, [
  ['Tên trường', 'Bắt buộc', 'Kiểu hiển thị', 'Kiểu thao tác', 'Hiển thị mặc định', 'Max length', 'Mô tả'],
  ...f.fields.map(x => [x.name, { text: x.req, jc: 'center' }, x.kind, x.act, x.def, { text: x.max, jc: 'center' }, x.desc]),
], { size: 22 });

out.push(D.heading(1, 'Yêu cầu chức năng'));
for (const g of groups) {
  out.push(D.heading(2, g.title), D.heading(3, 'Tổng quan nhóm chức năng'), D.bodyText(g.overview));
  figure(path.join(DIAGRAMS, `${g.diagram.file}.png`), uniqueCaption(`Biểu đồ ca sử dụng ${D.lowerFirst(g.diagram.title)}`));
  for (const f of g.funcs) {
    const name = D.lowerFirst(f.title);
    out.push(D.heading(3, `Chức năng ${name}`));
    out.push(D.heading(4, 'Quy tắc nghiệp vụ'), ...f.rules.map(D.bullet));
    out.push(D.heading(4, 'Đặc tả ca sử dụng'));
    captionedTable(uniqueCaption(`Đặc tả ca sử dụng ${name}`), useCaseTable(f));
    out.push(D.heading(4, 'Màn hình minh họa'));
    for (const [shot, title] of f.shots) figure(path.join(SHOTS, `${shot}.png`), uniqueCaption(title));
    out.push(D.heading(4, 'Mô tả màn hình'));
    captionedTable(uniqueCaption(`Mô tả màn hình ${name}`), fieldTable(f));
  }
}

out.push(D.heading(2, meta.srs.messagesTitle));
out.push(D.bodyText('Bảng dưới đây tổng hợp mọi thông báo mà hệ thống hiển thị cho người dùng, gồm thông báo thành công, thông báo lỗi, hộp thoại xác nhận và nội dung hiển thị khi không có dữ liệu. Mỗi thông báo có một mã duy nhất được dùng trong các bảng đặc tả ca sử dụng ở trên. Phần trong ngoặc nhọn được thay bằng giá trị cụ thể khi hiển thị.'));
captionedTable(uniqueCaption('Danh sách thông báo hệ thống'), D.table([1000, 1700, 3300, 3061], [
  ['Mã thông báo', 'Kiểu hiển thị', 'Nội dung', 'Mô tả'],
  ...[...messages].map(([msg, m]) => [{ text: m.code, jc: 'center' }, m.kind, msg, m.uses.join('\n')]),
], { size: 22 }));

out.push(D.heading(1, meta.srs.nfrTitle));
for (const [title, items] of meta.srs.nfr) out.push(D.heading(2, title), ...items.map(D.bullet));

D.writeDocx({
  workDir: path.join(os.tmpdir(), 'qldacntt_srs'), outFile, coverTitle: meta.srs.coverTitle, date: meta.date,
  lists: ['figures', 'tables'], content: out, images: doc.images, tocLevels: 3,
});
console.log('functions', groups.reduce((a, g) => a + g.funcs.length, 0), 'images', doc.images.length, 'captions', captions.size, 'messages', messages.size);
