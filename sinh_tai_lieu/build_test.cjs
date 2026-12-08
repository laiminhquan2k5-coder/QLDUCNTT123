// Builds the test workbook from the tests in spec/*.cjs and the measured results of run_api.mjs and run_ui.mjs.
// Usage: node build_test.cjs <out.xlsx>
const path = require('path');
const ExcelJS = require('exceljs');
const meta = require('./spec/meta.cjs');

const groups = ['common', 'customer', 'appraiser', 'admin'].map(k => require(`./spec/${k}.cjs`));
const GROUP_TITLE = { common: 'Chức năng dùng chung', customer: 'Chức năng Khách hàng', appraiser: 'Chức năng Nhân viên thẩm định', admin: 'Chức năng Quản trị viên' };
const LOGO = path.join(__dirname, 'logo.jpeg');
// Same values as the cover of the PTTKHT template.
const COVER = {
  topic: 'PHÂN TÍCH THIẾT KẾ VÀ XÂY DỰNG HỆ THỐNG HOUSINGLOANCHECKER',
  lines: ['Giảng viên hướng dẫn: TS. Đinh Trọng Hiếu', 'Lớp học phần: 261IS60A02', 'Nhóm sinh viên thực hiện: Nhóm 15'],
};

const results = new Map([
  ...require('./api_results.json').map(r => [`api:${r.id}`, r.pass]),
  ...require('./ui_results.json').map(r => [`${r.kind}:${r.id}`, r.pass]),
]);
function statusOf(test) {
  const key = test.api ? `api:${test.api}` : test.ui ? `ui:${test.ui}` : `uiCheck:${test.uiCheck}`;
  if (!results.has(key)) throw new Error('no result for ' + key);
  return results.get(key) ? 'PASS' : 'FAIL';
}

function dataText(func, data) {
  if (!data) return '';
  return data.split('\n').map(line => {
    const [name, value] = line.split(' = ');
    const field = value !== undefined && func.fields.find(x => x.name === name);
    return field ? `- ${field.kind} "${name}" = ${value}` : `- ${line}`;
  }).join('\n');
}
const bulletLines = text => text.split('\n').map(l => `- ${l}`).join('\n');

const FONT = 'Times New Roman';
const BLUE = 'FF0B5394', LIGHT = 'FFCFE2F3';
const thin = { style: 'thin' };
const box = { top: thin, left: thin, bottom: thin, right: thin };
const font = (extra = {}) => ({ name: FONT, size: 13, ...extra });

function styleRow(row, count, { bold = false, fill, header = false } = {}) {
  for (let c = 1; c <= count; c++) {
    const cell = row.getCell(c);
    cell.font = header ? font({ bold: true, color: { argb: 'FFFFFFFF' } }) : font({ bold });
    cell.alignment = { vertical: 'middle', wrapText: true, horizontal: header ? 'center' : undefined };
    cell.border = box;
    if (fill) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: fill } };
  }
}

function styleStatus(cell) {
  cell.font = font({ bold: true, size: 11, color: { argb: cell.value === 'PASS' ? 'FF38761D' : 'FFCC0000' } });
  cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
}

// Excel does not grow rows for wrapped text written by exceljs, so estimate the height from the text.
function fitHeight(row, widths) {
  let lines = 1;
  row.eachCell((cell, c) => {
    const perLine = Math.max(4, Math.floor(widths[c - 1] * 0.85));
    const n = String(cell.value ?? '').split('\n').reduce((a, l) => a + Math.max(1, Math.ceil(l.length / perLine)), 0);
    lines = Math.max(lines, n);
  });
  row.height = Math.max(20, lines * 17 + 6);
}

function addCover(wb) {
  const ws = wb.addWorksheet('Tài liệu kiểm thử', { views: [{ showGridLines: false }], pageSetup: { ...PRINT, orientation: 'portrait', fitToHeight: 1 } });
  ws.columns = [16, 16, 16, 16, 16, 16, 42].map(width => ({ width }));
  const text = {
    1: ['HỌC VIỆN NGÂN HÀNG', { bold: true }], 2: ['KHOA CÔNG NGHỆ THÔNG TIN & KINH TẾ SỐ', { bold: true }],
    7: ['BÁO CÁO BÀI TẬP LỚN', { bold: true, size: 18 }], 8: ['HỌC PHẦN: QUẢN LÝ DỰ ÁN CÔNG NGHỆ THÔNG TIN', { bold: true, size: 15 }],
    9: [meta.test.coverTitle, { bold: true, size: 15 }], 10: [meta.test.version, { italic: true }],
    12: ['ĐỀ TÀI:', { bold: true }], 13: [COVER.topic, { bold: true, size: 15 }],
    15: [COVER.lines[0], { bold: true }], 16: [COVER.lines[1], { bold: true }], 17: [COVER.lines[2], { bold: true }],
    19: [meta.date, { bold: true }],
  };
  for (let r = 1; r <= 19; r++) {
    ws.mergeCells(r, 1, r, 7);
    const cell = ws.getCell(r, 1);
    const [value, f] = text[r] || ['', {}];
    cell.value = value;
    cell.font = font(f);
    cell.alignment = { horizontal: 'center', vertical: 'middle' };
    ws.getRow(r).height = r >= 3 && r <= 6 ? 43.5 : 22;
    // exceljs keeps one style for a merged range, so the frame is set once on the merged cell.
    const medium = { style: 'medium' };
    cell.border = { left: medium, right: medium, top: r === 1 ? medium : undefined, bottom: r === 19 ? medium : undefined };
  }
  const logo = wb.addImage({ filename: LOGO, extension: 'jpeg' });
  // exceljs turns a fractional column into an offset with a default column width, so the offset is given in EMU instead.
  // Excel measures columns A to F at 86.4 pt and G at 226.8 pt, so the 120 pt logo is centred when it starts 53.4 pt into column D.
  const EMU_PER_PT = 12700;
  ws.addImage(logo, { tl: { nativeCol: 3, nativeColOff: 53.4 * EMU_PER_PT, nativeRow: 2, nativeRowOff: 5 * EMU_PER_PT }, ext: { width: 160, height: 160 } });
}

const PRINT = { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };
const LIST_WIDTHS = [16, 50, 46, 24, 14];
const SHEET_WIDTHS = [13, 20, 28, 24, 36, 43, 45, 12, 19];
const SHEET_HEAD = ['Mã testcase', 'Tính năng', 'Kịch bản kiểm thử', 'Điều kiện tiên quyết', 'Các bước thực hiện', 'Dữ liệu kiểm thử', 'Kết quả mong muốn', 'Trạng thái', 'Ghi chú'];

function addFunctionSheet(wb, code, func) {
  const ws = wb.addWorksheet(code, { views: [{ state: 'frozen', ySplit: 2 }], pageSetup: PRINT });
  ws.columns = SHEET_WIDTHS.map(width => ({ width }));
  styleRow(ws.addRow(SHEET_HEAD), 9, { header: true, fill: BLUE });
  ws.getRow(1).height = 36;
  const title = ws.addRow([`${code} - ${func.title} (${func.req})`]);
  ws.mergeCells(2, 1, 2, 9);
  styleRow(title, 9, { bold: true, fill: LIGHT });

  const listed = [];
  const addCase = (values, { bold = false, test } = {}) => {
    const row = ws.addRow(values);
    styleRow(row, 9, { bold: false });
    row.getCell(1).font = font({ bold });
    row.getCell(2).font = font({ bold });
    if (test) styleStatus(row.getCell(8));
    fitHeight(row, SHEET_WIDTHS);
    return row;
  };

  let level = 0;
  const uiTest = func.tests.find(t => t.ui);
  if (uiTest) {
    level++;
    const status = statusOf(uiTest);
    addCase([`${code}.${level}`, uiTest.name, '', func.pre, uiTest.steps, '', bulletLines(uiTest.expect), status, ''], { bold: true, test: uiTest });
    listed.push([`${code}.${level}`, uiTest.name, status]);
  }
  level++;
  const group = `${code}.${level}`;
  addCase([group, func.title, '', func.pre, '', '', '', '', ''], { bold: true });
  const cases = func.tests.filter(t => !t.ui);
  cases.forEach((t, i) => {
    addCase([`${group}.${i + 1}`, '', t.name, '', t.steps, dataText(func, t.data), t.expect, statusOf(t), ''], { test: t });
  });
  listed.push([group, func.title, cases.every(t => statusOf(t) === 'PASS') ? 'PASS' : 'FAIL']);
  return { listed, count: cases.length + (uiTest ? 1 : 0) };
}

(async () => {
  const wb = new ExcelJS.Workbook();
  addCover(wb);
  const list = wb.addWorksheet('Danh sách Testcase', { views: [{ state: 'frozen', ySplit: 1 }], pageSetup: { ...PRINT, orientation: 'portrait' } });
  list.columns = LIST_WIDTHS.map(width => ({ width }));
  styleRow(list.addRow(['Mã Testcase', 'Chức năng test', 'Nội dung test', 'Tester', 'Trạng thái']), 5, { header: true, fill: BLUE });

  let n = 0, total = 0, passed = 0;
  for (const g of groups) {
    const row = list.addRow([GROUP_TITLE[g.key]]);
    list.mergeCells(row.number, 1, row.number, 5);
    styleRow(row, 5, { bold: true, fill: LIGHT });
    row.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
    for (const f of g.funcs) {
      const code = `TC${String(++n).padStart(2, '0')}`;
      styleRow(list.addRow([code, `${f.title} (${f.req})`, '', '', '']), 5, { bold: true });
      const { listed, count } = addFunctionSheet(wb, code, f);
      for (const [id, content, status] of listed) {
        const r = list.addRow([id, '', content, meta.test.tester, status]);
        styleRow(r, 5);
        styleStatus(r.getCell(5));
      }
      total += count;
      passed += f.tests.filter(t => statusOf(t) === 'PASS').length;
    }
  }
  await wb.xlsx.writeFile(process.argv[2]);
  console.log('sheets', n, 'test cases', total, 'passed', passed);
})();
