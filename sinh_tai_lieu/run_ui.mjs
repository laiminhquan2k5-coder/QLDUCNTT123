// node run_ui.mjs <appDir> <targets.json> <out.json>
// Opens each screen of the spec's UI test cases on a seeded server and checks what the case expects to see.
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appDir, targetsPath, outPath] = process.argv.slice(2);
const targets = Object.fromEntries(JSON.parse(await readFile(targetsPath, 'utf8')).map(t => [t.name, t]));
const { chromium } = await import(pathToFileURL(join(appDir, 'node_modules/playwright/index.mjs')).href);

const codes = ['APPLICATION_SUBMIT', 'APPLICATION_VIEW', 'DOCUMENT_DOWNLOAD', 'APPLICATION_REVIEW', 'REPORT_PUBLISH', 'REPORT_DOWNLOAD', 'SUPPORT_REQUEST', 'SUPPORT_HANDLE', 'SUPPORT_FORWARDED', 'USER_MANAGE', 'CONFIG_MANAGE', 'AUDIT_VIEW', 'PERMISSION_MANAGE'];
const fieldsIn = '#loan-fields :is(input,select,textarea)';
// Texts must be visible, counts are [selector, expected number], values are [selector, expected value].
const expected = {
  login: { texts: ['Tên đăng nhập', 'Mật khẩu', 'Đăng nhập'] },
  profile: { texts: ['Thông tin tài khoản', 'Hồ sơ tài khoản', 'Đổi mật khẩu'] },
  notifications: { texts: ['Đã có kết quả sơ bộ'] },
  c_new: { texts: ['Nhà có giấy chứng nhận', 'Nhà theo hợp đồng chủ đầu tư', 'Tạo bản nháp'] },
  c_personal: { texts: ['Lưu thay đổi', 'Lưu và tiếp tục'], counts: [[fieldsIn, 13]] },
  c_loan: { counts: [[fieldsIn, 6]], values: [['[name=method]', 'EMI']] },
  c_finance: { counts: [[fieldsIn, 9]] },
  c_property: { texts: ['Loại tài sản', 'Địa chỉ tài sản', 'Diện tích (m²)', 'Giá trị ước tính (₫)'] },
  c_documents: { texts: ['Danh mục giấy tờ', 'Bắt buộc', 'Tùy chọn', 'Tải lên'] },
  c_overview: { texts: ['Tóm tắt hồ sơ', 'Kiểm tra hồ sơ', 'Nộp hồ sơ'] },
  c_failed: { texts: ['Gợi ý điều chỉnh phương án vay', 'Tiêu chí', 'Ngưỡng'] },
  c_supplement: { texts: ['Nội dung cần bổ sung', 'Bổ sung', 'Nộp bổ sung'] },
  c_list: { texts: ['Tìm kiếm', 'Trạng thái', 'Loại nhà', 'Cập nhật từ ngày', 'Sắp xếp', 'Chi tiết'] },
  c_report: { texts: ['Mã báo cáo', 'Tải báo cáo PDF', 'Hướng dẫn bước tiếp theo'] },
  c_support_new: { texts: ['Chủ đề', 'Nhóm câu hỏi', 'Hồ sơ liên quan (không bắt buộc)', 'Nội dung', 'Gửi yêu cầu'] },
  n_queue: { texts: ['Chờ tiếp nhận', 'Tiếp nhận'] },
  n_review_docs: { texts: ['Kiểm tra giấy tờ', 'Xem tệp', 'Đạt', 'Không đạt', 'Không áp dụng'] },
  n_review_areas: { texts: ['Giá trị theo thẩm định viên (₫)'], counts: [['fieldset.area', 5], ['fieldset.area input[type=radio]', 25], ['fieldset.area textarea', 5]] },
  n_precheck: { texts: ['Đánh giá tài chính sơ bộ', 'Tiêu chí', 'Ngưỡng'], counts: [['main :is(input,select,textarea)', 0]] },
  n_review_outcome: { texts: ['Kết luận tiền thẩm định', 'Căn cứ nếu kết luận khác kết quả hệ thống', 'Nhận xét chung', 'Kết luận tương ứng'] },
  n_supplement: { texts: ['Mục cần bổ sung', 'Lý do', 'Hướng dẫn chung', 'Hạn bổ sung (không bắt buộc)', 'Thêm mục', 'Gửi yêu cầu bổ sung'] },
  n_publish: { texts: ['Tóm tắt hồ sơ', 'Phát hành báo cáo'] },
  n_support_detail: { texts: ['Thông tin yêu cầu', 'Trao đổi', 'Chuyển lỗi kỹ thuật cho quản trị viên', 'Đánh dấu đã giải quyết', 'Lịch sử xử lý'] },
  n_forward: { texts: ['Người nhận', 'Lý do chuyển', 'Nội dung tối thiểu được chia sẻ', 'Chuyển tiếp'] },
  a_user_create: { texts: ['Họ và tên', 'Tên đăng nhập', 'Vai trò', 'Mật khẩu ban đầu'] },
  a_users: { texts: ['Tìm kiếm', 'Vai trò', 'Trạng thái', 'Tạo tài khoản'] },
  a_permissions: { texts: [...codes, 'Lưu phân quyền'] },
  a_audit: { texts: ['Hành động', 'Tác nhân', 'Đối tượng', 'Thời điểm'] },
  a_loantypes: { texts: ['Nhà có giấy chứng nhận', 'Nhà theo hợp đồng chủ đầu tư', 'Sửa'] },
  a_checklist: { texts: ['Thêm giấy tờ', 'CCCD mặt trước', 'Tìm kiếm'] },
  a_criteria: { texts: ['Lưu bộ tiêu chí'], values: [['[name=annualRate]', '8'], ['[name=dti]', '50'], ['[name=ltv]', '80'], ['[name=equity]', '20'], ['[name=term]', '360'], ['[name=cashflow]', '0'], ['[name=ageMax]', '70']] },
  a_apps: { texts: ['Tìm kiếm', 'Trạng thái', 'Chi tiết'] },
  a_home: { texts: ['Tổng tài khoản', 'Đang hoạt động', 'Đã khóa', 'Tổng hồ sơ', 'Hồ sơ theo trạng thái'] },
  a_forwarded: { texts: ['Phản hồi cho nhân viên thẩm định', 'Gửi phản hồi nội bộ'] },
};

const data = await mkdtemp(join(tmpdir(), 'hlc-ui-'));
const server = spawn(process.execPath, ['server.mjs'], { cwd: appDir, env: { ...process.env, PORT: '0', HLC_DATA_DIR: data, HLC_SEED_SAMPLES: '1' }, stdio: ['ignore', 'pipe', 'inherit'] });
const origin = await new Promise(resolve => { let out = ''; server.stdout.on('data', b => { out += b; const m = /http:\/\/127\.0\.0\.1:\d+/.exec(out); if (m) resolve(m[0]); }); });
const browser = await chromium.launch({ channel: 'msedge', args: ['--lang=vi'] });

async function signIn(account) {
  const page = await browser.newPage({ viewport: { width: 1366, height: 860 }, locale: 'vi-VN' });
  page.setDefaultTimeout(8000);
  page.on('dialog', d => d.accept());
  await page.goto(origin);
  if (account === 'login') return page;
  await page.locator('input[name=username]').fill(account);
  await page.locator('input[type=password]').first().fill('HousingDemo!2026');
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
  await page.locator('.page-heading').first().waitFor();
  return page;
}
async function openTarget(t) {
  for (const account of t.accounts ?? [t.account]) {
    const page = await signIn(account);
    let hash = t.route ?? '';
    if (t.statuses) {
      const list = await page.evaluate(async () => (await (await fetch('/api/applications')).json()).applications);
      const found = list.find(a => t.statuses.includes(a.status));
      if (!found) { await page.close(); continue; }
      hash = hash.replace('APP', `applications/${found.id}`);
    }
    if (hash) { await page.goto(`${origin}/#/${hash}`); await page.locator('.page-heading').first().waitFor(); }
    for (const [selector, text] of t.fill ?? []) await page.locator(selector).first().fill(text);
    for (const selector of t.click ?? []) { await page.locator(selector).first().click(); await page.waitForTimeout(400); }
    await page.waitForTimeout(400);
    return page;
  }
  throw new Error(`no account has ${t.statuses}`);
}
async function checkScreen(name) {
  const t = targets[name], want = expected[name];
  if (!want) throw new Error('no expectation');
  const page = await openTarget(t);
  try {
    const scope = page.locator('body');
    const missing = [];
    for (const text of want.texts ?? []) if (!(await scope.getByText(text, { exact: false }).filter({ visible: true }).count()) && !(await scope.getByLabel(text, { exact: false }).filter({ visible: true }).count())) missing.push(text);
    for (const [selector, n] of want.counts ?? []) { const got = await page.locator(selector).count(); if (got !== n) missing.push(`${selector}=${got}, cần ${n}`); }
    for (const [selector, v] of want.values ?? []) { const got = await page.locator(selector).first().inputValue(); if (got !== v) missing.push(`${selector}=${got}, cần ${v}`); }
    if (missing.length) throw new Error(`thiếu: ${missing.join('; ')}`);
  } finally { await page.close(); }
}
// Client-side checks stop the request before it is sent, so each also asserts that no matching request left the page.
async function blocked(page, urlPart, act) {
  const sent = [];
  page.on('request', r => { if (r.method() === 'POST' && r.url().includes(urlPart)) sent.push(r.url()); });
  await act();
  await page.waitForTimeout(500);
  if (sent.length) throw new Error(`đã gửi ${sent.length} yêu cầu`);
}
const clientChecks = {
  async passwordMismatch() {
    const page = await signIn('customer01');
    await page.goto(`${origin}/#/profile`);
    const form = page.locator('#password-form');
    await form.locator('[name=current]').fill('HousingDemo!2026');
    await form.locator('[name=next]').fill('MatKhauMoi!2026');
    await form.locator('[name=confirm]').fill('MatKhauKhac!2026');
    await blocked(page, '/api/me/password', () => form.locator('button[type=submit]').click());
    const message = await form.locator('[name=confirm]').evaluate(el => el.validationMessage);
    await page.close();
    if (message !== 'Mật khẩu nhập lại không khớp.') throw new Error(`thông báo: ${message}`);
  },
  async docClientType() {
    const page = await openTarget(targets.c_documents);
    const form = page.locator('form[data-upload]').first();
    await form.locator('input[type=file]').setInputFiles({ name: 'giay-to.docx', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', buffer: Buffer.from('docx') });
    await blocked(page, '/documents', () => form.locator('button[type=submit]').click());
    const shown = await page.getByText('Chọn tệp PDF, JPG hoặc PNG từ 1 byte đến 10 MB.').first().isVisible();
    await page.close();
    if (!shown) throw new Error('không thấy thông báo');
  },
  async supplementDuplicate() {
    const page = await openTarget({ ...targets.n_supplement, shot: undefined });
    const form = page.locator('#supplement-form');
    await form.locator('#add-item').click();
    const rows = form.locator('.supp-row');
    for (let i = 0; i < 2; i++) {
      await rows.nth(i).locator('select').selectOption({ value: 'personal.phone' });
      await rows.nth(i).locator('input').fill('Số điện thoại không liên lạc được');
    }
    await blocked(page, '/supplement', () => form.getByRole('button', { name: 'Gửi yêu cầu bổ sung' }).click());
    const shown = await page.getByText('Mỗi mục phải khác nhau và có lý do bổ sung.').first().isVisible();
    await page.close();
    if (!shown) throw new Error('không thấy thông báo');
  },
};

const jobs = [...Object.keys(expected).map(name => ['ui', name, () => checkScreen(name)]), ...Object.entries(clientChecks).map(([id, run]) => ['uiCheck', id, run])];
const results = [];
try {
  for (const [kind, id, run] of jobs) {
    const began = performance.now();
    try { await run(); results.push({ kind, id, pass: true, ms: Math.round(performance.now() - began) }); }
    catch (e) { results.push({ kind, id, pass: false, ms: Math.round(performance.now() - began), error: e.message.split('\n')[0] }); }
  }
} finally {
  await browser.close();
  server.kill();
}
await writeFile(outPath, JSON.stringify(results, null, 1));
const failed = results.filter(r => !r.pass);
console.log(`${results.length - failed.length}/${results.length} passed`);
for (const f of failed) console.log(`FAIL ${f.kind} ${f.id}: ${f.error}`);
