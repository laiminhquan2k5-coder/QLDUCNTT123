// node run_api.mjs <appDir> <out.json> [id ...]
// Runs every API test case of the spec against its own temporary server and database.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const [appDir, outPath, ...only] = process.argv.slice(2).map((v, i) => i < 2 ? resolve(v) : v);
// test-server.mjs starts server.mjs from the working folder.
process.chdir(appDir);
const load = file => import(pathToFileURL(join(appDir, file)).href);
const { start } = await load('test-server.mjs');
const { sampleForm, samplePng } = await load('seed.mjs');

const PASSWORD = 'HousingDemo!2026';
const T = 'HOUSE_CERTIFICATE', D = 'HOUSE_DEVELOPER';
const passedAreas = () => Object.fromEntries(['COMPLETENESS', 'CUSTOMER_LEGAL', 'PROPERTY_LEGAL', 'PROPERTY_VALUE', 'FINANCIAL'].map(k => [k, { status: 'PASSED', note: 'Đạt' }]));
const vietnamDay = days => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date(Date.now() + days * 864e5));

function rejects(r, status, message) {
  assert.equal(r.status, status, JSON.stringify(r.data));
  assert.equal(r.data.error, message);
}
const ok = r => { assert.ok(r.status === 200 || r.status === 201, `${r.status} ${JSON.stringify(r.data)}`); return r.data; };

function upload(customer, a, code, bytes = samplePng, type = 'image/png', name = 'giay-to.png') {
  const body = new FormData();
  body.set('code', code);
  body.set('file', new Blob([bytes], { type }), name);
  return customer(`${a}/documents`, 'POST', body);
}
async function draft(customer, kind = T, form = sampleForm(kind)) {
  const created = ok(await customer('/api/applications', 'POST', { type: kind })).application;
  const a = `/api/applications/${created.id}`;
  const app = ok(await customer(a, 'PATCH', { version: created.version, ...form })).application;
  return { a, app };
}
async function ready(customer, kind = T, form) {
  const { a, app } = await draft(customer, kind, form);
  for (const item of app.checklist.filter(c => c.required)) ok(await upload(customer, a, item.code));
  return { a, app: ok(await customer(a)).application };
}
async function submitted(customer, kind = T, form) {
  const { a } = await ready(customer, kind, form);
  return { a, app: ok(await customer(`${a}/submit`, 'POST', {})).application };
}
async function claimed(customer, appraiser, kind = T) {
  const { a, app } = await submitted(customer, kind);
  assert.equal(app.status, 'PRECHECK_PASSED');
  ok(await customer(`${a}/continue`, 'POST', {}));
  ok(await appraiser(`${a}/claim`, 'POST', {}));
  const checks = Object.fromEntries(app.checklist.filter(c => c.required).map(c => [c.code, 'PASSED']));
  return { a, checks };
}
const review = (appraiser, a, checks, extra = {}) => appraiser(`${a}/review`, 'POST', { checks, areas: passedAreas(), outcome: 'ELIGIBLE', note: 'Hồ sơ đạt yêu cầu.', ...extra });
async function finalized(customer, appraiser) {
  const { a, checks } = await claimed(customer, appraiser);
  ok(await review(appraiser, a, checks));
  ok(await appraiser(`${a}/finalize`, 'POST', {}));
  return { a };
}
async function published(customer, appraiser) {
  const { a } = await finalized(customer, appraiser);
  return { a, app: ok(await appraiser(`${a}/publish`, 'POST', {})).application };
}
const userId = async (session) => ok(await session('/api/me')).user.id;
const notes = async session => ok(await session('/api/notifications')).notifications;
const ticket = (customer, extra = {}) => customer('/api/support', 'POST', { subject: 'Hỏi về giấy tờ', category: 'DOCUMENT', body: 'Sao kê lương cần mấy tháng?', requestId: randomUUID(), ...extra });
async function forwarded(env) {
  const c = await env.login('customer01'), q = await env.login('appraisal01'), admin = await env.login('admin01');
  const t = ok(await ticket(c, { category: 'TECHNICAL', subject: 'Lỗi lưu hồ sơ' })).ticket;
  const p = `/api/support/${t.id}`;
  ok(await q(`${p}/claim`, 'POST', {}));
  const adminId = await userId(admin);
  const sent = await q(`${p}/forward`, 'POST', { receiverId: adminId, category: 'TECHNICAL', reason: 'Lỗi lưu hồ sơ', body: 'Khách hàng không lưu được bước 2.', requestId: randomUUID() });
  return { c, q, admin, p, adminId, sent };
}
async function changePermissions(admin, change) {
  const { grants } = ok(await admin('/api/admin'));
  const byCode = {};
  for (const g of grants) (byCode[g.permission] ??= []).push(g.role);
  change(byCode);
  return admin('/api/admin/permissions', 'POST', { grants: byCode });
}

const checks = {
  // Xác thực và dùng chung
  async loginOk({ call }) {
    const r = await call('/api/login', { method: 'POST', input: { username: 'customer01', password: PASSWORD } });
    assert.equal(ok(r).user.role, 'CUSTOMER');
  },
  async loginWrongPassword({ call }) {
    rejects(await call('/api/login', { method: 'POST', input: { username: 'customer01', password: 'SaiMatKhau!2026' } }), 401, 'Tên đăng nhập hoặc mật khẩu không đúng.');
  },
  async loginUnknown({ call }) {
    rejects(await call('/api/login', { method: 'POST', input: { username: 'khongtontai', password: PASSWORD } }), 401, 'Tên đăng nhập hoặc mật khẩu không đúng.');
  },
  async loginLocked({ call, login }) {
    const admin = await login('admin01'), q = await login('appraisal03');
    ok(await admin(`/api/admin/users/${await userId(q)}/status`, 'POST', { active: false }));
    const r = await call('/api/login', { method: 'POST', input: { username: 'appraisal03', password: PASSWORD } });
    rejects(r, 401, 'Tên đăng nhập hoặc mật khẩu không đúng.');
    assert.equal(r.cookie, undefined);
  },
  async loginRateLimit({ call }) {
    for (let i = 0; i < 20; i++) assert.equal((await call('/api/login', { method: 'POST', input: { username: 'customer01', password: 'SaiMatKhau!2026' } })).status, 401);
    rejects(await call('/api/login', { method: 'POST', input: { username: 'customer01', password: PASSWORD } }), 429, 'Thử đăng nhập quá nhiều. Hãy thử lại sau một phút.');
  },
  async logout({ login }) {
    const c = await login('customer01');
    ok(await c('/api/logout', 'POST', {}));
    assert.equal((await c('/api/me')).status, 401);
  },
  async passwordOk({ call, login }) {
    const c = await login('customer01');
    ok(await c('/api/me/password', 'POST', { current: PASSWORD, next: 'MatKhauMoi!2026' }));
    ok(await call('/api/login', { method: 'POST', input: { username: 'customer01', password: 'MatKhauMoi!2026' } }));
  },
  async passwordShort({ login }) {
    rejects(await (await login('customer01'))('/api/me/password', 'POST', { current: PASSWORD, next: 'Ngan2026' }), 400, 'Mật khẩu mới cần từ 12 đến 128 ký tự.');
  },
  async passwordSame({ login }) {
    rejects(await (await login('customer01'))('/api/me/password', 'POST', { current: PASSWORD, next: PASSWORD }), 400, 'Mật khẩu mới phải khác mật khẩu hiện tại.');
  },
  async passwordWrong({ login }) {
    rejects(await (await login('customer01'))('/api/me/password', 'POST', { current: 'SaiMatKhau!2026', next: 'MatKhauMoi!2026' }), 400, 'Mật khẩu hiện tại không đúng.');
  },
  async notifyPrecheck({ login }) {
    const c = await login('customer01');
    const { app } = await submitted(c);
    assert.ok((await notes(c)).some(n => n.title === 'Đã có kết quả sơ bộ' && n.body === app.code));
  },
  async notifyRead({ login }) {
    const c = await login('customer01');
    await submitted(c);
    const [first] = await notes(c);
    ok(await c(`/api/notifications/${first.id}/read`, 'POST', {}));
    assert.equal((await notes(c)).find(n => n.id === first.id).read, 1);
  },

  // Khách hàng
  async createOk({ login }) {
    const app = ok(await (await login('customer01'))('/api/applications', 'POST', { type: T })).application;
    assert.equal(app.status, 'DRAFT');
    assert.match(app.code, /^HLC-\d{6}-\d{6}$/);
  },
  async createInactive({ login }) {
    const admin = await login('admin01'), c = await login('customer01');
    ok(await admin(`/api/admin/loan-types/${D}`, 'POST', { name: 'Nhà theo hợp đồng chủ đầu tư', description: '', active: false }));
    rejects(await c('/api/applications', 'POST', { type: D }), 400, 'Loại hồ sơ không hợp lệ hoặc đã ngừng nhận hồ sơ mới.');
  },
  async personalOk({ login }) {
    const c = await login('customer01');
    const created = ok(await c('/api/applications', 'POST', { type: T })).application;
    const saved = ok(await c(`/api/applications/${created.id}`, 'PATCH', { version: created.version, personal: { name: 'Hà Minh Châu', dob: '1992-03-15', cccd: '000000000001', marital: 'SINGLE' } })).application;
    assert.equal(saved.version, created.version + 1);
  },
  async personalCccd({ login }) {
    const c = await login('customer01'), form = sampleForm(T);
    form.personal.cccd = '123456789';
    const { a } = await draft(c, T, form);
    assert.ok(ok(await c(`${a}/validate`, 'POST', {})).errors.includes('CCCD phải có 12 chữ số.'));
  },
  async personalDates({ login }) {
    const c = await login('customer01'), form = sampleForm(T);
    form.personal.expires = '2020-01-01';
    const { a } = await draft(c, T, form);
    assert.ok(ok(await c(`${a}/validate`, 'POST', {})).errors.includes('Kiểm tra ngày sinh, ngày cấp và ngày hết hạn CCCD.'));
  },
  async personalEmail({ login }) {
    const c = await login('customer01'), form = sampleForm(T);
    form.personal.email = 'chau@';
    const { a } = await draft(c, T, form);
    assert.ok(ok(await c(`${a}/validate`, 'POST', {})).errors.includes('Email không hợp lệ.'));
  },
  async personalVersion({ login }) {
    const c = await login('customer01');
    const created = ok(await c('/api/applications', 'POST', { type: T })).application;
    const a = `/api/applications/${created.id}`;
    ok(await c(a, 'PATCH', { version: created.version, personal: { phone: '0900000001' } }));
    rejects(await c(a, 'PATCH', { version: created.version, personal: { phone: '0900000002' } }), 409, 'Hồ sơ đã thay đổi. Hãy tải lại trước khi lưu.');
  },
  async loanOk({ login }) {
    const c = await login('customer01');
    const created = ok(await c('/api/applications', 'POST', { type: T })).application;
    ok(await c(`/api/applications/${created.id}`, 'PATCH', { version: created.version, loan: { amount: 1800000000, price: 3000000000, equity: 1200000000, months: 240 } }));
  },
  async loanZero({ login }) {
    const c = await login('customer01');
    const created = ok(await c('/api/applications', 'POST', { type: T })).application;
    rejects(await c(`/api/applications/${created.id}`, 'PATCH', { version: created.version, loan: { amount: 0 } }), 400, 'Giá trị không hợp lệ: amount.');
  },
  async loanMonths({ login }) {
    const c = await login('customer01');
    const created = ok(await c('/api/applications', 'POST', { type: T })).application;
    rejects(await c(`/api/applications/${created.id}`, 'PATCH', { version: created.version, loan: { months: 12.5 } }), 400, 'Giá trị không hợp lệ: months.');
  },
  async loanOverPrice({ login }) {
    const c = await login('customer01'), form = sampleForm(T);
    form.loan.amount = 3500000000;
    const { a } = await draft(c, T, form);
    assert.ok(ok(await c(`${a}/validate`, 'POST', {})).errors.includes('Khoản vay và vốn tự có không được vượt giá nhà.'));
  },
  async financeOk({ login }) {
    const c = await login('customer01');
    const created = ok(await c('/api/applications', 'POST', { type: T })).application;
    ok(await c(`/api/applications/${created.id}`, 'PATCH', { version: created.version, finance: { source: 'SALARY', income: 45000000, expenses: 12000000 } }));
  },
  async financeNegative({ login }) {
    const c = await login('customer01');
    const created = ok(await c('/api/applications', 'POST', { type: T })).application;
    rejects(await c(`/api/applications/${created.id}`, 'PATCH', { version: created.version, finance: { income: -1000000 } }), 400, 'Giá trị không hợp lệ: income.');
  },
  async financeChecklist({ login }) {
    const { app } = await draft(await login('customer01'));
    const codes = app.checklist.map(c => c.code);
    assert.ok(codes.includes('EMPLOYMENT_CONTRACT') && codes.includes('SALARY_STATEMENT'), codes.join());
  },
  async propertyOk({ login }) {
    const c = await login('customer01');
    const created = ok(await c('/api/applications', 'POST', { type: T })).application;
    ok(await c(`/api/applications/${created.id}`, 'PATCH', { version: created.version, property: { kind: 'APARTMENT', area: 82, value: 3000000000 } }));
  },
  async propertyArea({ login }) {
    const c = await login('customer01');
    const created = ok(await c('/api/applications', 'POST', { type: T })).application;
    rejects(await c(`/api/applications/${created.id}`, 'PATCH', { version: created.version, property: { area: 0 } }), 400, 'Giá trị không hợp lệ: area.');
  },
  async propertyWrongType({ login }) {
    const c = await login('customer01');
    const created = ok(await c('/api/applications', 'POST', { type: T })).application;
    rejects(await c(`/api/applications/${created.id}`, 'PATCH', { version: created.version, property: { project: 'Dự án A' } }), 403, 'Trường này không được phép thay đổi.');
  },
  async propertyPaid({ login }) {
    const c = await login('customer01'), form = sampleForm(D);
    Object.assign(form.property, { contractValue: 2000000000, paid: 2500000000 });
    const { a } = await draft(c, D, form);
    assert.ok(ok(await c(`${a}/validate`, 'POST', {})).errors.includes('Số tiền đã trả vượt giá trị hợp đồng.'));
  },
  async docOk({ login }) {
    const c = await login('customer01');
    const { a } = await draft(c);
    assert.equal(ok(await upload(c, a, 'CCCD_FRONT', samplePng, 'image/png', 'cccd-truoc.png')).document.status, 'PENDING_VERIFICATION');
  },
  async docReplace({ login }) {
    const c = await login('customer01');
    const { a } = await draft(c);
    const first = ok(await upload(c, a, 'CCCD_FRONT')).document;
    const second = ok(await upload(c, a, 'CCCD_FRONT', samplePng, 'image/png', 'cccd-truoc-moi.png')).document;
    const current = ok(await c(`${a}/documents`)).documents.filter(d => d.code === 'CCCD_FRONT');
    assert.deepEqual(current.map(d => d.id), [second.id]);
    assert.equal(second.status, 'PENDING_VERIFICATION');
    assert.equal((await c(`${a}/documents/${first.id}`)).status, 200);
  },
  async docFake({ login }) {
    const c = await login('customer01');
    const { a } = await draft(c);
    rejects(await upload(c, a, 'CCCD_FRONT', Buffer.from('day la van ban'), 'image/png', 'gia-mao.png'), 400, 'Nội dung tệp không đúng định dạng PDF, PNG hoặc JPEG.');
  },
  async docLarge({ login }) {
    const c = await login('customer01');
    const { a } = await draft(c);
    rejects(await upload(c, a, 'CCCD_FRONT', Buffer.alloc(11 * 1024 * 1024), 'application/pdf', 'lon.pdf'), 413, 'Dữ liệu gửi lên quá lớn.');
  },
  async docNotInList({ login }) {
    const c = await login('customer01');
    const { a } = await draft(c);
    rejects(await upload(c, a, 'MARRIAGE_CERTIFICATE'), 403, 'Không được tải loại tài liệu này ở bước hiện tại.');
  },
  async submitMissing({ login }) {
    const c = await login('customer01');
    const { a } = await draft(c);
    const r = ok(await c(`${a}/submit`, 'POST', {}));
    assert.equal(r.isValid, false);
    assert.ok(r.missingDocuments.length > 0);
    assert.equal(r.application.status, 'VALIDATION_REQUIRED');
  },
  async submitPassed({ login }) {
    assert.equal((await submitted(await login('customer01'))).app.status, 'PRECHECK_PASSED');
  },
  async submitFailed({ login }) {
    const { app } = await submitted(await login('customer01'), T, sampleForm(T, true));
    assert.equal(app.status, 'PRECHECK_FAILED');
    assert.equal(app.precheck.metrics.ltv, 88);
    assert.equal(app.precheck.criteria.find(c => c.code === 'LTV_MAX').outcome, 'FAILED');
  },
  async submitIncomplete({ login }) {
    const { app } = await submitted(await login('customer01'), T, sampleForm(T, false, true));
    assert.equal(app.status, 'PRECHECK_INCOMPLETE');
    assert.equal(app.precheck.metrics.dti, null);
  },
  async precheckMath({ login }) {
    const m = (await submitted(await login('customer01'))).app.precheck.metrics;
    assert.equal(Math.round(m.emi), 15055921);
    assert.equal(m.dti, 40.1243);
    assert.equal(m.ltv, 60);
    assert.equal(m.equity, 40);
  },
  async precheckContinue({ login }) {
    const c = await login('customer01');
    const { a } = await submitted(c);
    assert.equal(ok(await c(`${a}/continue`, 'POST', {})).application.status, 'PENDING_REVIEW');
  },
  async precheckRevise({ login }) {
    const c = await login('customer01');
    const { a } = await submitted(c, T, sampleForm(T, true));
    assert.equal(ok(await c(`${a}/revise`, 'POST', {})).application.status, 'DRAFT');
  },
  async precheckContinueFailed({ login }) {
    const c = await login('customer01');
    const { a } = await submitted(c, T, sampleForm(T, true));
    rejects(await c(`${a}/continue`, 'POST', {}), 409, 'Không thể thực hiện ở trạng thái hiện tại.');
  },
  async resubmitOk({ login }) {
    const c = await login('customer01'), q = await login('appraisal01');
    const { a } = await claimed(c, q);
    const asked = ok(await q(`${a}/supplement`, 'POST', { items: [{ key: 'personal.phone', reason: 'Số điện thoại không liên lạc được' }] })).application;
    ok(await c(a, 'PATCH', { version: asked.version, personal: { phone: '0911111111' } }));
    assert.equal(ok(await c(`${a}/resubmit`, 'POST', {})).application.status, 'RESUBMITTED');
  },
  async resubmitUnchanged({ login }) {
    const c = await login('customer01'), q = await login('appraisal01');
    const { a } = await claimed(c, q);
    ok(await q(`${a}/supplement`, 'POST', { items: [{ key: 'personal.phone', reason: 'Số điện thoại không liên lạc được' }] }));
    const r = ok(await c(`${a}/resubmit`, 'POST', {}));
    assert.equal(r.isValid, false);
    assert.ok(r.errors.includes('Chưa sửa personal.phone.'), JSON.stringify(r.errors));
  },
  async resubmitOther({ login }) {
    const c = await login('customer01'), q = await login('appraisal01');
    const { a } = await claimed(c, q);
    const asked = ok(await q(`${a}/supplement`, 'POST', { items: [{ key: 'personal.phone', reason: 'Số điện thoại không liên lạc được' }] })).application;
    rejects(await c(a, 'PATCH', { version: asked.version, personal: { email: 'moi@example.test' } }), 403, 'Trường này không được phép thay đổi.');
  },
  async trackOwn({ login }) {
    const c1 = await login('customer01'), c2 = await login('customer02');
    await draft(c1); await draft(c1); await draft(c2);
    const name = ok(await c1('/api/me')).user.name;
    const list = ok(await c1('/api/applications')).applications;
    assert.equal(list.length, 2);
    assert.ok(list.every(x => x.customerName === name));
  },
  async trackOther({ login }) {
    const { a } = await draft(await login('customer01'));
    rejects(await (await login('customer02'))(a), 404, 'Không tìm thấy hồ sơ.');
  },
  async trackHistory({ login }) {
    const c = await login('customer01');
    const { a } = await submitted(c);
    assert.deepEqual(ok(await c(`${a}/history`)).history.map(h => h.status), ['DRAFT', 'PENDING_ASSESSMENT', 'ASSESSING', 'PRECHECK_PASSED']);
  },
  async reportPdf({ login }) {
    const c = await login('customer01');
    const { a } = await published(c, await login('appraisal01'));
    assert.equal((await c(`${a}/report`)).data.subarray(0, 5).toString(), '%PDF-');
  },
  async reportMissing({ login }) {
    const c = await login('customer01');
    const { a } = await claimed(c, await login('appraisal01'));
    rejects(await c(`${a}/report`), 404, 'Báo cáo chưa phát hành.');
  },
  async supportOk({ login }) {
    assert.equal(ok(await ticket(await login('customer01'))).ticket.status, 'NEW');
  },
  async supportRouted({ login }) {
    const c = await login('customer01'), q = await login('appraisal01');
    const { a } = await claimed(c, q);
    const t = ok(await ticket(c, { applicationId: Number(a.split('/').pop()) })).ticket;
    assert.equal(t.status, 'IN_PROGRESS');
    assert.ok(ok(await q('/api/support')).tickets.some(x => x.id === t.id));
    assert.equal(ok(await q(`/api/support/${t.id}`)).ticket.status, 'IN_PROGRESS');
  },
  async supportEmpty({ login }) {
    rejects(await ticket(await login('customer01'), { body: '' }), 400, 'Nội dung không hợp lệ (tối đa 5000 ký tự).');
  },
  async supportOtherApp({ login }) {
    const { a } = await draft(await login('customer01'));
    rejects(await ticket(await login('customer02'), { applicationId: Number(a.split('/').pop()) }), 404, 'Không tìm thấy hồ sơ của bạn.');
  },

  // Nhân viên thẩm định
  async claimOk({ login }) {
    const c = await login('customer01'), q = await login('appraisal01');
    const { a } = await claimed(c, q);
    assert.equal(ok(await q(a)).application.status, 'UNDER_REVIEW');
    assert.ok((await notes(c)).some(n => n.title === 'Đã tiếp nhận hồ sơ'));
  },
  async claimTaken({ login }) {
    const c = await login('customer01'), q1 = await login('appraisal01'), q2 = await login('appraisal02');
    const { a } = await claimed(c, q1);
    rejects(await q2(`${a}/claim`, 'POST', {}), 409, 'Hồ sơ không còn trong hàng đợi.');
  },
  async claimOtherDetail({ login }) {
    const { a } = await claimed(await login('customer01'), await login('appraisal01'));
    rejects(await (await login('appraisal02'))(a), 404, 'Không tìm thấy hồ sơ.');
  },
  async reviewDocsOk({ login }) {
    const c = await login('customer01'), q = await login('appraisal01');
    const { a, checks } = await claimed(c, q);
    const app = ok(await review(q, a, checks)).application;
    assert.ok(app.documents.filter(d => checks[d.code]).every(d => d.status === 'VALID'));
  },
  async reviewDocsMissing({ login }) {
    const q = await login('appraisal01');
    const { a, checks } = await claimed(await login('customer01'), q);
    delete checks.CCCD_FRONT;
    rejects(await review(q, a, checks), 400, 'Cần kiểm tra tất cả tài liệu bắt buộc.');
  },
  async reviewDocsFailedEligible({ login }) {
    const q = await login('appraisal01');
    const { a, checks } = await claimed(await login('customer01'), q);
    rejects(await review(q, a, { ...checks, CCCD_FRONT: 'FAILED' }), 400, 'Không thể kết luận đạt khi giấy tờ bắt buộc không đạt.');
  },
  async areaNoteMissing({ login }) {
    const q = await login('appraisal01');
    const { a, checks } = await claimed(await login('customer01'), q);
    const areas = { ...passedAreas(), PROPERTY_LEGAL: { status: 'FAILED', note: '' } };
    rejects(await review(q, a, checks, { areas, outcome: 'NOT_ELIGIBLE', overrideReason: 'Pháp lý chưa rõ' }), 400, 'Cần ghi nhận xét cho mục Pháp lý tài sản bảo đảm.');
  },
  async appraisedLtv({ login }) {
    const q = await login('appraisal01');
    const { a, checks } = await claimed(await login('customer01'), q);
    assert.equal(ok(await review(q, a, checks, { appraisedValue: 2400000000 })).application.review.appraisedLtv, 75);
  },
  async appraisedZero({ login }) {
    const q = await login('appraisal01');
    const { a, checks } = await claimed(await login('customer01'), q);
    rejects(await review(q, a, checks, { appraisedValue: 0 }), 400, 'Giá trị tài sản thẩm định không hợp lệ.');
  },
  async financeAreaOk({ login }) {
    const q = await login('appraisal01');
    const { a, checks } = await claimed(await login('customer01'), q);
    const areas = { ...passedAreas(), FINANCIAL: { status: 'PASSED', note: 'DTI 40%, dòng tiền dương' } };
    const saved = ok(await review(q, a, checks, { areas })).application.review.areas.FINANCIAL;
    assert.equal(saved.by, ok(await q('/api/me')).user.name);
  },
  async staffEditDenied({ login }) {
    const q = await login('appraisal01');
    const { a } = await claimed(await login('customer01'), q);
    const { version } = ok(await q(a)).application;
    rejects(await q(a, 'PATCH', { version, finance: { income: 90000000 } }), 403, 'Không được sửa dữ liệu khách hàng.');
  },
  async outcomeNoReason({ login }) {
    const q = await login('appraisal01');
    const { a, checks } = await claimed(await login('customer01'), q);
    rejects(await review(q, a, checks, { outcome: 'NOT_ELIGIBLE' }), 400, 'Cần căn cứ nếu khác kết quả hệ thống.');
  },
  async finalizeIncomplete({ login }) {
    const q = await login('appraisal01');
    const { a, checks } = await claimed(await login('customer01'), q);
    ok(await review(q, a, checks, { areas: { ...passedAreas(), FINANCIAL: { status: 'NOT_CHECKED', note: '' } } }));
    rejects(await q(`${a}/finalize`, 'POST', {}), 409, 'Cần đánh giá đủ 5 mục chuyên môn trước khi xác nhận kết quả.');
  },
  async finalizeOk({ login }) {
    const q = await login('appraisal01');
    const { a } = await finalized(await login('customer01'), q);
    assert.equal(ok(await q(a)).application.status, 'PENDING_REPORT');
  },
  async finalizeOpenSupplement({ login }) {
    const q = await login('appraisal01');
    const { a, checks } = await claimed(await login('customer01'), q);
    ok(await review(q, a, checks));
    ok(await q(`${a}/supplement`, 'POST', { items: [{ key: 'personal.phone', reason: 'Cần số khác' }] }));
    rejects(await q(`${a}/finalize`, 'POST', {}), 409, 'Cần hoàn tất checklist và xử lý mọi yêu cầu bổ sung.');
  },
  async supplementOk({ login }) {
    const q = await login('appraisal01');
    const { a } = await claimed(await login('customer01'), q);
    assert.equal(ok(await q(`${a}/supplement`, 'POST', { items: [{ key: 'personal.phone', reason: 'Số điện thoại không liên lạc được' }] })).application.status, 'SUPPLEMENT_REQUIRED');
  },
  async supplementEmpty({ login }) {
    const q = await login('appraisal01');
    const { a } = await claimed(await login('customer01'), q);
    rejects(await q(`${a}/supplement`, 'POST', { items: [] }), 400, 'Cần ít nhất một mục bổ sung.');
  },
  async supplementDue({ login }) {
    const q = await login('appraisal01');
    const { a } = await claimed(await login('customer01'), q);
    rejects(await q(`${a}/supplement`, 'POST', { items: [{ key: 'personal.phone', reason: 'Cần số khác' }], dueDate: vietnamDay(120) }), 400, 'Hạn bổ sung phải là ngày hợp lệ trong vòng 90 ngày tới.');
  },
  async supplementAccept({ login }) {
    const c = await login('customer01'), q = await login('appraisal01');
    const { a, checks } = await claimed(c, q);
    const asked = ok(await q(`${a}/supplement`, 'POST', { items: [{ key: 'personal.phone', reason: 'Cần số khác' }] })).application;
    ok(await c(a, 'PATCH', { version: asked.version, personal: { phone: '0911111111' } }));
    ok(await c(`${a}/resubmit`, 'POST', {}));
    assert.equal(ok(await review(q, a, checks)).application.status, 'UNDER_REVIEW');
  },
  async publishOk({ login }) {
    const c = await login('customer01');
    const { a, app } = await published(c, await login('appraisal01'));
    assert.equal(app.status, 'COMPLETED');
    assert.match(app.report.code, /^HLC-RPT-\d{6}-\d{6}$/);
    assert.equal((await c(`${a}/report`)).data.subarray(0, 5).toString(), '%PDF-');
  },
  async publishTwice({ login }) {
    const q = await login('appraisal01');
    const { a, app } = await published(await login('customer01'), q);
    const again = ok(await q(`${a}/publish`, 'POST', {})).application;
    assert.equal(again.report.code, app.report.code);
    assert.equal(again.report.at, app.report.at);
  },
  async publishNotConfirmed({ login }) {
    const q = await login('appraisal01');
    const { a } = await claimed(await login('customer01'), q);
    rejects(await q(`${a}/publish`, 'POST', {}), 409, 'Không thể thực hiện ở trạng thái hiện tại.');
  },
  async publishOther({ login }) {
    const { a } = await finalized(await login('customer01'), await login('appraisal01'));
    rejects(await (await login('appraisal02'))(`${a}/publish`, 'POST', {}), 404, 'Không tìm thấy hồ sơ.');
  },
  async ticketClaim({ login }) {
    const c = await login('customer01'), q = await login('appraisal01');
    const t = ok(await ticket(c)).ticket;
    assert.equal(ok(await q(`/api/support/${t.id}/claim`, 'POST', {})).ticket.status, 'IN_PROGRESS');
    assert.ok((await notes(c)).some(n => n.title === 'Yêu cầu đã được tiếp nhận'));
  },
  async ticketInternal({ login }) {
    const c = await login('customer01'), q = await login('appraisal01');
    const t = ok(await ticket(c)).ticket, p = `/api/support/${t.id}`;
    ok(await q(`${p}/claim`, 'POST', {}));
    ok(await q(`${p}/messages`, 'POST', { body: 'Ghi chú nội bộ 01', visibility: 'INTERNAL', clientMessageId: randomUUID() }));
    assert.ok(!JSON.stringify(ok(await c(p))).includes('Ghi chú nội bộ 01'));
    assert.ok(JSON.stringify(ok(await q(p))).includes('Ghi chú nội bộ 01'));
  },
  async ticketWaitEarly({ login }) {
    const c = await login('customer01'), q = await login('appraisal01');
    const t = ok(await ticket(c)).ticket, p = `/api/support/${t.id}`;
    ok(await q(`${p}/claim`, 'POST', {}));
    rejects(await q(`${p}/wait`, 'POST', {}), 409, 'Hãy gửi câu hỏi công khai trước khi chờ khách hàng.');
  },
  async ticketResolve({ login }) {
    const c = await login('customer01'), q = await login('appraisal01');
    const t = ok(await ticket(c)).ticket, p = `/api/support/${t.id}`;
    ok(await q(`${p}/claim`, 'POST', {}));
    ok(await q(`${p}/messages`, 'POST', { body: 'Cần 6 tháng sao kê.', visibility: 'PUBLIC', clientMessageId: randomUUID() }));
    assert.equal(ok(await q(`${p}/resolve`, 'POST', { reason: 'Đã hướng dẫn khách hàng' })).ticket.status, 'RESOLVED');
    assert.ok((await notes(c)).some(n => n.title === 'Yêu cầu đã được giải quyết'));
  },
  async ticketReopen({ login }) {
    const c = await login('customer01'), q = await login('appraisal01');
    const t = ok(await ticket(c)).ticket, p = `/api/support/${t.id}`;
    ok(await q(`${p}/claim`, 'POST', {}));
    ok(await q(`${p}/messages`, 'POST', { body: 'Cần 6 tháng sao kê.', visibility: 'PUBLIC', clientMessageId: randomUUID() }));
    ok(await q(`${p}/resolve`, 'POST', { reason: 'Đã hướng dẫn khách hàng' }));
    assert.equal(ok(await c(`${p}/reopen`, 'POST', { reason: 'Vẫn chưa lưu được' })).ticket.status, 'IN_PROGRESS');
    assert.ok((await notes(q)).some(n => n.title === 'Yêu cầu đã được mở lại'));
  },
  async forwardOk(env) {
    const { c, q, admin, p, sent } = await forwarded(env);
    assert.equal(ok(sent).ticket.status, 'FORWARDED');
    assert.equal(ok(await c(p)).ticket.status, 'IN_PROGRESS');
    assert.ok((await notes(admin)).some(n => n.title === 'Yêu cầu chuyển tiếp mới'));
    assert.equal(ok(await q(p)).ticket.status, 'FORWARDED');
  },
  async forwardBusiness({ login }) {
    const c = await login('customer01'), q = await login('appraisal01'), admin = await login('admin01');
    const t = ok(await ticket(c)).ticket, p = `/api/support/${t.id}`;
    ok(await q(`${p}/claim`, 'POST', {}));
    rejects(await q(`${p}/forward`, 'POST', { receiverId: await userId(admin), category: 'DOCUMENT', reason: 'Hỏi giấy tờ', body: 'Nội dung', requestId: randomUUID() }), 400, 'Chỉ chuyển câu hỏi kỹ thuật cho quản trị viên. Câu hỏi nghiệp vụ do nhân viên thẩm định tự trả lời.');
  },
  async forwardTwice(env) {
    const { q, p, adminId, sent } = await forwarded(env);
    ok(sent);
    rejects(await q(`${p}/forward`, 'POST', { receiverId: adminId, category: 'TECHNICAL', reason: 'Nhắc lại', body: 'Nội dung', requestId: randomUUID() }), 409, 'Trạng thái yêu cầu không cho phép thao tác này.');
  },

  // Quản trị
  async userCreateOk({ login, call }) {
    const admin = await login('admin01');
    ok(await admin('/api/admin/users', 'POST', { name: 'Phạm Thu Hà', username: 'appraisal09', role: 'APPRAISER', password: 'MatKhauMoi!2026' }));
    assert.equal(ok(await call('/api/login', { method: 'POST', input: { username: 'appraisal09', password: 'MatKhauMoi!2026' } })).user.role, 'APPRAISER');
  },
  async userCreateDup({ login }) {
    rejects(await (await login('admin01'))('/api/admin/users', 'POST', { name: 'Trùng', username: 'appraisal01', role: 'APPRAISER', password: 'MatKhauMoi!2026' }), 409, 'Tên đăng nhập đã được sử dụng.');
  },
  async userCreateShort({ login }) {
    rejects(await (await login('admin01'))('/api/admin/users', 'POST', { name: 'Phạm Thu Hà', username: 'appraisal09', role: 'APPRAISER', password: 'Ngan2026' }), 400, 'Kiểm tra tên đăng nhập, tên nhân viên, vai trò và mật khẩu từ 12 đến 128 ký tự.');
  },
  async userSelfRole({ login }) {
    const admin = await login('admin01');
    rejects(await admin(`/api/admin/users/${await userId(admin)}`, 'POST', { name: 'Quản trị hệ thống', role: 'APPRAISER' }), 409, 'Không thể tự thay đổi vai trò của chính mình.');
  },
  async userBusyRole({ login }) {
    const admin = await login('admin01'), q = await login('appraisal01');
    await claimed(await login('customer01'), q);
    rejects(await admin(`/api/admin/users/${await userId(q)}`, 'POST', { name: 'Nguyễn Minh Anh', role: 'ADMIN' }), 409, 'Thẩm định viên còn hồ sơ đang phụ trách. Hãy hoàn tất trước khi đổi vai trò.');
  },
  async userLock({ login, call }) {
    const admin = await login('admin01'), q = await login('appraisal03');
    ok(await admin(`/api/admin/users/${await userId(q)}/status`, 'POST', { active: false }));
    assert.equal((await q('/api/me')).status, 401);
    rejects(await call('/api/login', { method: 'POST', input: { username: 'appraisal03', password: PASSWORD } }), 401, 'Tên đăng nhập hoặc mật khẩu không đúng.');
  },
  async userLockSelf({ login }) {
    const admin = await login('admin01');
    rejects(await admin(`/api/admin/users/${await userId(admin)}/status`, 'POST', { active: false }), 409, 'Không thể tự khóa hoặc khóa quản trị viên cuối cùng.');
  },
  async permRoleRevoke({ login }) {
    const admin = await login('admin01'), c = await login('customer01');
    const { a } = await published(c, await login('appraisal01'));
    ok(await changePermissions(admin, g => { g.REPORT_DOWNLOAD = g.REPORT_DOWNLOAD.filter(r => r !== 'CUSTOMER'); }));
    rejects(await c(`${a}/report`), 403, 'Vai trò của bạn chưa được cấp quyền cho chức năng này.');
  },
  async permAccountRevoke({ login }) {
    const admin = await login('admin01'), c = await login('customer01'), q1 = await login('appraisal01'), q2 = await login('appraisal02');
    const { permissions } = ok(await q2('/api/me')).user;
    ok(await admin(`/api/admin/users/${await userId(q2)}/permissions`, 'POST', { permissions: permissions.filter(p => p !== 'REPORT_PUBLISH') }));
    const mine = await finalized(c, q2);
    rejects(await q2(`${mine.a}/publish`, 'POST', {}), 403, 'Vai trò của bạn chưa được cấp quyền cho chức năng này.');
    assert.equal((await published(c, q1)).app.status, 'COMPLETED');
  },
  async permAccountInvalid({ login }) {
    const admin = await login('admin01');
    rejects(await admin(`/api/admin/users/${await userId(admin)}/permissions`, 'POST', { permissions: ['REPORT_PUBLISH'] }), 400, 'Có quyền không áp dụng cho vai trò của tài khoản này.');
  },
  async auditCreateUser({ login }) {
    const admin = await login('admin01');
    ok(await admin('/api/admin/users', 'POST', { name: 'Phạm Thu Hà', username: 'appraisal09', role: 'APPRAISER', password: 'MatKhauMoi!2026' }));
    const name = ok(await admin('/api/me')).user.name;
    assert.ok(ok(await admin('/api/admin')).audit.some(r => r.action === 'CREATE_USER' && r.target === 'appraisal09' && r.actor === name));
  },
  async auditLoginFailed({ login, call }) {
    await call('/api/login', { method: 'POST', input: { username: 'customer01', password: 'SaiMatKhau!2026' } });
    assert.ok(ok(await (await login('admin01'))('/api/admin')).audit.some(r => r.action === 'LOGIN_FAILED' && r.actor === 'Hệ thống'));
  },
  async auditByAccount({ login }) {
    const admin = await login('admin01'), q = await login('appraisal01');
    await claimed(await login('customer01'), q);
    const { user } = ok(await q('/api/me'));
    const rows = ok(await admin(`/api/admin/audit/${user.id}`)).audit;
    assert.ok(rows.length > 0);
    assert.ok(rows.every(r => r.actor === user.name));
  },
  async loanTypeOff({ login }) {
    const admin = await login('admin01'), c = await login('customer01');
    ok(await admin(`/api/admin/loan-types/${D}`, 'POST', { name: 'Nhà theo hợp đồng chủ đầu tư', description: '', active: false }));
    assert.deepEqual(ok(await c('/api/loan-types')).loanTypes.map(t => t.code), [T]);
  },
  async loanTypeLast({ login }) {
    const admin = await login('admin01');
    ok(await admin(`/api/admin/loan-types/${D}`, 'POST', { name: 'Nhà theo hợp đồng chủ đầu tư', description: '', active: false }));
    rejects(await admin(`/api/admin/loan-types/${T}`, 'POST', { name: 'Nhà có giấy chứng nhận', description: '', active: false }), 409, 'Cần giữ ít nhất một loại hồ sơ đang nhận hồ sơ mới.');
  },
  async checklistAdd({ login }) {
    const admin = await login('admin01');
    ok(await admin('/api/admin/checklist', 'POST', { code: 'TAX_RECEIPT', label: 'Biên lai thuế', appliesTo: 'ALL', condition: 'ALWAYS', required: true, active: true }));
    const { app } = await draft(await login('customer01'));
    assert.ok(app.checklist.some(c => c.code === 'TAX_RECEIPT' && c.required));
  },
  async checklistBadCode({ login }) {
    rejects(await (await login('admin01'))('/api/admin/checklist', 'POST', { code: 'AB', label: 'Thử', appliesTo: 'ALL', condition: 'ALWAYS', required: false, active: true }), 400, 'Mã giấy tờ gồm 3 đến 40 ký tự in hoa, số hoặc gạch dưới.');
  },
  async checklistDup({ login }) {
    rejects(await (await login('admin01'))('/api/admin/checklist', 'POST', { code: 'CCCD_FRONT', label: 'Thử', appliesTo: 'ALL', condition: 'ALWAYS', required: false, active: true }), 409, 'Mã giấy tờ đã tồn tại.');
  },
  async criteriaSave({ login }) {
    const admin = await login('admin01');
    const before = ok(await admin('/api/admin')).criteria;
    const saved = ok(await admin('/api/admin/criteria', 'POST', { ...before, ltv: 70 })).criteria;
    assert.equal(saved.version, before.version + 1);
    const form = sampleForm(T);
    Object.assign(form.loan, { amount: 2160000000, equity: 840000000 });
    const { app } = await submitted(await login('customer01'), T, form);
    assert.equal(app.precheck.metrics.ltv, 72);
    assert.equal(app.precheck.criteria.find(c => c.code === 'LTV_MAX').outcome, 'FAILED');
  },
  async criteriaRange({ login }) {
    const admin = await login('admin01');
    const before = ok(await admin('/api/admin')).criteria;
    rejects(await admin('/api/admin/criteria', 'POST', { ...before, annualRate: 150 }), 400, 'Ngưỡng không hợp lệ: annualRate.');
  },
  async criteriaDsr({ login }) {
    const admin = await login('admin01');
    const before = ok(await admin('/api/admin')).criteria;
    rejects(await admin('/api/admin/criteria', 'POST', { ...before, dsrEnabled: false, dsr: 60 }), 400, 'Cần bật tính DSR trước khi đặt ngưỡng DSR.');
  },
  async adminMasked({ login }) {
    const { a } = await draft(await login('customer01'));
    const p = ok(await (await login('admin01'))(a)).application.personal;
    assert.equal(p.cccd, '•••••••••001');
    for (const key of ['phone', 'email', 'address', 'currentAddress']) assert.match(p[key], /^•+.{3}$/u, key);
  },
  async adminReadonly({ login }) {
    const { a, app } = await draft(await login('customer01'));
    rejects(await (await login('admin01'))(a, 'PATCH', { version: app.version, personal: { phone: '0900000000' } }), 403, 'Quản trị viên chỉ được xem hồ sơ.');
  },
  async adminNoDocument({ login }) {
    const c = await login('customer01');
    const { a } = await draft(c);
    const doc = ok(await upload(c, a, 'CCCD_FRONT')).document;
    rejects(await (await login('admin01'))(`${a}/documents/${doc.id}`), 403, 'Vai trò của bạn chưa được cấp quyền cho chức năng này.');
  },
  dashboardCounts: { samples: '1', async run({ login }) {
    const admin = await login('admin01');
    const total = ok(await admin('/api/admin')).counts.reduce((n, r) => n + r.count, 0);
    assert.equal(total, ok(await admin('/api/applications')).applications.length);
    assert.equal(total, 30);
  } },
  async dashboardDenied({ login }) {
    rejects(await (await login('appraisal01'))('/api/admin'), 403, 'Chỉ quản trị viên được truy cập.');
  },
  async forwardRespond(env) {
    const { q, admin, p, sent } = await forwarded(env);
    ok(sent);
    const ref = ok(await admin('/api/support')).forwarded[0].id;
    ok(await admin(`/api/support/forwarded/${ref}/respond`, 'POST', { body: 'Đã sửa lỗi lưu hồ sơ' }));
    assert.equal(ok(await q(p)).ticket.status, 'IN_PROGRESS');
    assert.ok((await notes(q)).some(n => n.title === 'Có phản hồi nội bộ'));
  },
  async forwardCancelled(env) {
    const { q, admin, sent } = await forwarded(env);
    ok(sent);
    const ref = ok(await admin('/api/support')).forwarded[0].id;
    ok(await q(`/api/support/forwarded/${ref}/cancel`, 'POST', { reason: 'Khách hàng đã tự xử lý' }));
    rejects(await admin(`/api/support/forwarded/${ref}/respond`, 'POST', { body: 'Đã sửa lỗi' }), 409, 'Trạng thái yêu cầu không cho phép thao tác này.');
  },
};

async function runOne(id) {
  const entry = checks[id];
  const run = entry.run ?? entry, samples = entry.samples ?? '0';
  const cleanups = [];
  const began = performance.now();
  try {
    const env = await start({ after: fn => cleanups.push(fn) }, samples);
    await run(env);
    return { id, pass: true, ms: Math.round(performance.now() - began) };
  } catch (error) {
    return { id, pass: false, ms: Math.round(performance.now() - began), error: error.message.split('\n').slice(0, 3).join(' ') };
  } finally {
    for (const fn of cleanups) await fn();
  }
}

const ids = only.length ? only : Object.keys(checks);
const results = [];
const queue = [...ids];
await Promise.all(Array.from({ length: 6 }, async () => { while (queue.length) results.push(await runOne(queue.shift())); }));
results.sort((x, y) => ids.indexOf(x.id) - ids.indexOf(y.id));
await writeFile(outPath, JSON.stringify(results, null, 1));
const failed = results.filter(r => !r.pass);
console.log(`${results.length - failed.length}/${results.length} passed`);
for (const f of failed) console.log(`FAIL ${f.id}: ${f.error}`);
