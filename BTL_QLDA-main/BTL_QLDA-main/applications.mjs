import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import PDFDocument from 'pdfkit';
import { assess, percent } from './finance.mjs';

const require = createRequire(import.meta.url);
const font = require.resolve('dejavu-fonts-ttf/ttf/DejaVuSans.ttf');
export const now = () => new Date().toISOString();
export const sha = b => createHash('sha256').update(b).digest('hex');
export const defaultCriteria = { annualRate: 8, dti: 50, ltv: 80, equity: 20, term: 360, cashflow: 0, dsrEnabled: true, dsr: null, ageMax: 70 };
export const areas = { COMPLETENESS:'Tính đầy đủ hồ sơ', CUSTOMER_LEGAL:'Pháp lý khách hàng', PROPERTY_LEGAL:'Pháp lý tài sản bảo đảm', PROPERTY_VALUE:'Giá trị tài sản bảo đảm', FINANCIAL:'Năng lực tài chính' };
const areaStates = ['NOT_CHECKED','PASSED','FAILED','NEED_MORE','NOT_APPLICABLE'];
const sources = ['SALARY','BUSINESS_OWNER','HOUSEHOLD_BUSINESS','RENTAL','MIXED','OTHER'];
export const checklistConditions = {
  ALWAYS: () => true, MARRIED: f => f.personal.marital === 'MARRIED', SINGLE: f => f.personal.marital === 'SINGLE',
  SALARY: f => f.finance.source === 'SALARY', BUSINESS: f => ['BUSINESS_OWNER','HOUSEHOLD_BUSINESS'].includes(f.finance.source),
  BUSINESS_OWNER: f => f.finance.source === 'BUSINESS_OWNER', OTHER_SOURCE: f => ['RENTAL','MIXED','OTHER'].includes(f.finance.source),
};
const draft = ['DRAFT','VALIDATION_REQUIRED'];
const types = ['HOUSE_CERTIFICATE','HOUSE_DEVELOPER'];
const personal = ['name','dob','cccd','issued','expires','issuer','phone','email','address','currentAddress','marital','job','employer'];
const loan = ['amount','price','equity','months','purpose','method'];
const finance = ['source','income','otherIncome','expenses','balance','debt','obligations','tenure','equitySource'];
const generalProperty = ['kind','name','address','area','value','ownership','legal'];
const certified = ['certificate','parcel','transferContract'];
const developer = ['project','developer','unit','saleContract','contractValue','paid','paymentProgress'];
const fields = { personal,loan,finance,property:[...generalProperty,...certified,...developer] };
const numeric = new Set(['amount','price','equity','months','income','otherIncome','expenses','balance','debt','obligations','tenure','area','value','contractValue','paid']);
const positive = new Set(['amount','price','months','area','value','contractValue']);
const scopes = a => ({personal:JSON.parse(a.personal),loan:JSON.parse(a.loan),finance:JSON.parse(a.finance),property:JSON.parse(a.property)});
const json = JSON.stringify;
const typedProperty = (type, key) => generalProperty.includes(key) || (type === types[0] ? certified : developer).includes(key);
const vietnamDay = (offsetDays = 0) => new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(Date.now()+offsetDays*864e5));
const realDate = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(Date.parse(d)) && new Date(d).toISOString().slice(0,10) === d;
const mask = v => v == null ? v : String(v).replace(/.(?=.{3})/gu, '•');
const nextSteps = {ELIGIBLE:'Liên hệ chi nhánh ngân hàng để chuẩn bị bản gốc giấy tờ và nộp hồ sơ vay chính thức.',
  NOT_ELIGIBLE:'Xem lại phương án vay (số tiền vay, thời hạn, vốn tự có) hoặc liên hệ nhân viên tư vấn để được hỗ trợ.',
  NEED_MORE_INFORMATION:'Chuẩn bị thêm thông tin theo nhận xét của thẩm định viên và liên hệ ngân hàng để được hướng dẫn.'};

function sanitize(field, value, fail) {
  if (value === null || value === '') return null;
  if (numeric.has(field)) {
    if (!['number','string'].includes(typeof value) || !/^\d{1,13}(\.\d{1,2})?$/.test(String(value)) || (positive.has(field) && +value <= 0) ||
        (['months','tenure'].includes(field) && (!Number.isInteger(+value) || +value > 1200))) fail(400, `Giá trị không hợp lệ: ${field}.`);
    return String(value);
  }
  if (typeof value !== 'string' || value.trim().length > 500) fail(400, `Nội dung không hợp lệ: ${field}.`);
  const v = value.trim();
  if (!v) return null;
  const choices = {marital:['SINGLE','MARRIED'],source:sources,method:['EMI']};
  if (choices[field] && !choices[field].includes(v)) fail(400, `Lựa chọn không hợp lệ: ${field}.`);
  return v;
}

function checklist(a, form, docs, items) {
  return items.filter(i => i.active && ['ALL',a.type].includes(i.applies_to) && checklistConditions[i.condition](form))
    .map(i => ({ code:i.code,label:i.label,required:!!i.required,documentId:docs.find(d=>d.code===i.code)?.id ?? null }));
}

function validate(a, form, docs, items) {
  const needed = { personal:['name','dob','cccd','issued','expires','phone','address','marital'], loan, finance:['source','income','otherIncome','expenses','balance','debt','obligations'],
    property:['kind','address','area','value',...(a.type===types[0] ? ['certificate','parcel','transferContract'] : ['project','developer','unit','saleContract','contractValue','paid'])] };
  const missingFields = Object.entries(needed).flatMap(([scope, keys]) => keys.filter(k => form[scope][k] == null).map(k => `${scope}.${k}`));
  const missingDocuments = checklist(a,form,docs,items).filter(d=>d.required&&!d.documentId).map(d=>d.code);
  const errors = [];
  const p = form.personal;
  const day = vietnamDay();
  if (p.cccd && !/^\d{12}$/.test(p.cccd)) errors.push('CCCD phải có 12 chữ số.');
  if ([p.dob,p.issued,p.expires].some(d=>d&&!realDate(d)) || (p.dob && p.dob>=day) || (p.issued && (p.issued>day || p.issued<=p.dob)) ||
      (p.expires && (p.expires<=day || p.expires<=p.issued))) errors.push('Kiểm tra ngày sinh, ngày cấp và ngày hết hạn CCCD.');
  if (p.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(p.email)) errors.push('Email không hợp lệ.');
  if (p.phone && !/^\+?[0-9 ()-]{8,20}$/.test(p.phone)) errors.push('Số điện thoại không hợp lệ.');
  if (form.loan.price != null && (+form.loan.amount > +form.loan.price || +form.loan.equity > +form.loan.price)) errors.push('Khoản vay và vốn tự có không được vượt giá nhà.');
  if (form.property.paid != null && form.property.contractValue != null && +form.property.paid > +form.property.contractValue) errors.push('Số tiền đã trả vượt giá trị hợp đồng.');
  return {isValid:!missingFields.length&&!missingDocuments.length&&!errors.length,missingFields,missingDocuments,errors};
}

function renderPdf(data) {
  return new Promise((resolve,reject) => {
    const doc = new PDFDocument({size:'A4',margins:{top:40,bottom:36,left:48,right:48},info:{Title:`Báo cáo tiền thẩm định ${data.reportCode}`}});
    const chunks = [];
    doc.on('data', chunk=>chunks.push(chunk)); doc.on('error', reject); doc.on('end',()=>resolve(Buffer.concat(chunks)));
    const fmt = new Intl.NumberFormat('vi-VN',{maximumFractionDigits:2});
    const vnd = v => v == null || Number.isNaN(v) ? 'Chưa tính' : `${fmt.format(v)} VND`;
    const pct = v => v == null ? 'Chưa tính' : `${fmt.format(v)} %`;
    const result = {ELIGIBLE:'Đủ điều kiện tiền thẩm định',NOT_ELIGIBLE:'Chưa đủ điều kiện tiền thẩm định',NEED_MORE_INFORMATION:'Cần thêm thông tin'};
    const status = {PASSED:'Đạt',FAILED:'Không đạt',NOT_APPLICABLE:'Không áp dụng',INCOMPLETE:'Thiếu dữ liệu',NEED_MORE:'Cần bổ sung',NOT_CHECKED:'Chưa kiểm tra'};
    const criteria = {DTI_MAX:['DTI tối đa',pct],LTV_MAX:['LTV tối đa',pct],EQUITY_MIN:['Vốn tự có tối thiểu',pct],TERM_MAX:['Thời hạn tối đa',v=>`${v} tháng`],
      CASHFLOW_MIN:['Dòng tiền còn lại tối thiểu',vnd],DSR_MAX:['DSR tối đa',pct],AGE_MAX:['Tuổi khi hết hạn vay tối đa',v=>`${fmt.format(v)} tuổi`]};
    const ops = {LTE:'≤',GTE:'≥',GT:'>'};
    const section = title => doc.moveDown(.6).fontSize(12).fillColor('#0b2545').text(title).moveDown(.25).fontSize(10).fillColor('#11243b');
    const lines = pairs => pairs.forEach(([k,v])=>doc.text(`${k}: ${v}`));
    const day = v => new Intl.DateTimeFormat('vi-VN',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(v));
    const m = data.metrics, review = data.review;
    doc.font(font).fillColor('#0b2545').fontSize(20).text('Báo cáo tiền thẩm định');
    doc.fontSize(10).fillColor('#526680').text(`${data.reportCode} | Hồ sơ ${data.code} | Ngày lập ${day(data.at)}`).moveDown(.6);
    doc.fontSize(14).fillColor(review.outcome==='ELIGIBLE'?'#12634b':'#804810').text(`Kết luận: ${result[review.outcome]}`);
    doc.fillColor('#526680').fontSize(9).text('Bản mô phỏng. Kết quả tiền thẩm định không phải quyết định cấp tín dụng hoặc cam kết giải ngân.');
    section('1. Thông tin chung');
    lines([['Khách hàng',data.name],['Loại hồ sơ',data.type],['Tài sản',data.property],['Nhân viên thẩm định',data.appraiser]]);
    section('2. Phương án vay');
    lines([['Số tiền đề nghị vay',vnd(data.amount)],['Giá mua nhà',vnd(data.price)],['Vốn tự có',vnd(data.equity)],['Thời hạn',`${data.months} tháng`],['Lãi suất giả định',`${fmt.format(data.annualRate)} %/năm`]]);
    section('3. Chỉ số tài chính và đối chiếu tiêu chí');
    lines([['Tổng thu nhập mỗi tháng',vnd(m.income)],['Trả góp dự kiến (EMI)',vnd(m.emi)],['Dòng tiền còn lại mỗi tháng',vnd(m.cashflow)],['DSR',pct(m.dsr)]]);
    doc.moveDown(.3);
    for (const c of data.criteria) { const [name,unit]=criteria[c.code]??[c.code,String]; doc.text(`${name}: ${c.value==null?'Chưa tính':unit(c.value)} (ngưỡng ${ops[c.operator]??c.operator} ${unit(c.threshold)}) | ${status[c.outcome]??c.outcome}`); }
    section('4. Đánh giá chuyên môn của thẩm định viên');
    for (const [key,title] of Object.entries(areas)) { const item=review.areas?.[key]; doc.text(`${title}: ${status[item?.status]??'Chưa kiểm tra'}${item?.note?` | ${item.note}`:''}`); }
    if (review.appraisedValue) doc.moveDown(.3).text(`Giá trị tài sản theo thẩm định viên: ${vnd(+review.appraisedValue)} | LTV theo giá trị thẩm định: ${pct(review.appraisedLtv)}`);
    section('5. Kiểm tra giấy tờ');
    for (const item of data.checklist) doc.text(`${item.label}: ${status[review.checks?.[item.code]] ?? 'Chưa kiểm tra'}`);
    if (data.schedule.length) {
      section('6. Lịch trả nợ dự kiến theo năm');
      const shown = data.schedule.length > 6 ? [...data.schedule.slice(0,3),...data.schedule.slice(-2)] : data.schedule;
      for (const y of shown) {
        doc.text(`Năm ${y.year}: trả gốc ${vnd(y.principal)}, trả lãi ${vnd(y.interest)}, dư nợ cuối năm ${vnd(y.balance)}`);
        if (y.year===3 && shown.length<data.schedule.length) doc.fillColor('#526680').text(`Năm 4 đến ${data.schedule.length-2}: lược bớt, xem đầy đủ trên hệ thống.`).fillColor('#11243b');
      }
      doc.text(`Tổng tiền lãi dự kiến: ${vnd(data.schedule.reduce((s,y)=>s+y.interest,0))}`);
    }
    section('7. Nhận xét và bước tiếp theo');
    doc.text(`Nhận xét: ${review.note || 'Không có'}`);
    if (review.overrideReason) doc.text(`Căn cứ khác biệt so với kết quả hệ thống: ${review.overrideReason}`);
    doc.text(`Bước tiếp theo: ${nextSteps[review.outcome]}`);
    doc.end();
  });
}

export async function applicationRoute(ctx) {
  const {db,user,path,method,body,json:send,fail,tx,notify,audit,binary,multipart,reconcile,can} = ctx;
  const need = code => { if (!can(code)) fail(403,'Vai trò của bạn chưa được cấp quyền cho chức năng này.'); };
  const m = /^\/api\/applications(?:\/(\d+)(?:\/([a-z-]+)(?:\/(\d+))?)?)?$/.exec(path);
  if (!m) return false;
  const [,rawId,action,docId] = m, id = +rawId;
  const actor = user.id, customer = user.role==='CUSTOMER', appraiser = user.role==='APPRAISER', admin = user.role==='ADMIN';
  if (!customer&&!appraiser&&!admin) fail(403,'Bạn không có quyền truy cập hồ sơ vay.');
  need('APPLICATION_VIEW');
  if (admin && method!=='GET') fail(403,'Quản trị viên chỉ được xem hồ sơ.');
  const items = () => db.prepare('SELECT * FROM checklist_items ORDER BY sort, code').all();
  const get = () => db.prepare('SELECT * FROM applications WHERE id=?').get(id);
  const docs = () => db.prepare('SELECT id,code,name,status,mime,sha256,at FROM documents WHERE application_id=? AND current=1 ORDER BY id').all(id);
  const latest = () => db.prepare('SELECT * FROM snapshots WHERE application_id=? ORDER BY number DESC LIMIT 1').get(id);
  const precheck = snap => snap && db.prepare('SELECT payload FROM prechecks WHERE snapshot_id=?').get(snap.id);
  const supp = () => db.prepare('SELECT * FROM supplements WHERE application_id=? ORDER BY id DESC LIMIT 1').get(id);
  const review = () => db.prepare('SELECT * FROM reviews WHERE application_id=?').get(id);
  const activeCriteria = () => db.prepare('SELECT * FROM criteria_sets WHERE active=1').get();
  const history = () => db.prepare('SELECT status,at FROM application_history WHERE application_id=? ORDER BY id').all(id);
  const owned = a => customer && a?.customer_id===actor;
  const assigned = a => appraiser && a?.assigned_to===actor;
  const authorize = a => { if (!owned(a)&&!assigned(a)&&!(admin&&a)) fail(404,'Không tìm thấy hồ sơ.'); };
  const summary = a => ({id:a.id,code:a.code,type:a.type,status:a.status,loanAmount:a.loanAmount,months:a.months,createdAt:a.created_at,updatedAt:a.updated_at,customerName:a.customerName});
  const change = (a, next, who=actor) => {
    if (a.status===next) return;
    const at=now();
    db.prepare('UPDATE applications SET status=?, version=version+1, updated_at=? WHERE id=?').run(next,at,a.id);
    db.prepare('INSERT INTO application_history(application_id,status,actor,at) VALUES(?,?,?,?)').run(a.id,next,who,at);
    audit(who, next, a.code);
    a.status=next;
  };
  const detail = a => {
    const form=scopes(a), files=docs(), p=precheck(latest()), s=supp(), r=review(), issued=db.prepare('SELECT code,at FROM reports WHERE application_id=?').get(id);
    if (admin) for (const key of ['cccd','phone','email','address','currentAddress']) form.personal[key]=mask(form.personal[key]);
    return {...summary(a),version:a.version,...form,documents:files,checklist:checklist(a,form,files,items()),precheck:p?JSON.parse(p.payload):null,history:history(),
      supplement:s?{items:JSON.parse(s.items),note:s.note,status:s.status,due:s.due}:null,
      review:r&&(appraiser||admin||a.status==='COMPLETED')?{...JSON.parse(r.payload),confirmed:!!r.confirmed}:null,
      report:issued?{...issued,nextStep:nextSteps[JSON.parse(r.payload).outcome]}:null,assignedTo:a.assigned_to};
  };
  const snapshot = (a,form,files,criteria=activeCriteria()) => {
    if (!criteria) fail(503,'Chưa có bộ tiêu chí hoạt động.');
    const payload=json({...form,documents:files,checklist:checklist(a,form,files,items())});
    const n=(latest()?.number??0)+1;
    const snapId=db.prepare('INSERT INTO snapshots(application_id,number,criteria_version,payload,hash,at) VALUES(?,?,?,?,?,?)').run(id,n,criteria.version,payload,sha(payload),now()).lastInsertRowid;
    const result=assess(form,{...JSON.parse(criteria.payload),version:criteria.version});
    db.prepare('INSERT INTO prechecks(snapshot_id,payload,at) VALUES(?,?,?)').run(snapId,json(result),now());
    return {snapId,result};
  };
  if (!rawId && method==='GET') {
    const where=customer?'a.customer_id=?':admin?'a.customer_id<>?':'(a.assigned_to=? OR (a.status=\'PENDING_REVIEW\' AND a.assigned_to IS NULL))';
    const rows=db.prepare(`SELECT a.id,a.code,a.type,a.status,a.created_at,a.updated_at,json_extract(a.loan,'$.amount') AS loanAmount,json_extract(a.loan,'$.months') AS months,u.name AS customerName FROM applications a JOIN users u ON u.id=a.customer_id WHERE ${where} ORDER BY a.updated_at DESC`).all(actor);
    return send({applications:rows.map(summary)});
  }
  if (!rawId && method==='POST') {
    if (!customer) fail(403,'Chỉ khách hàng được tạo hồ sơ.');
    need('APPLICATION_SUBMIT');
    const {type}=await body();
    if (!types.includes(type) || !db.prepare('SELECT 1 FROM loan_types WHERE code=? AND active=1').get(type)) fail(400,'Loại hồ sơ không hợp lệ hoặc đã ngừng nhận hồ sơ mới.');
    const created=tx(()=>{
      const at=now();
      const newId=db.prepare('INSERT INTO applications(code,customer_id,type,created_at,updated_at,personal) VALUES(?,?,?,?,?,?)').run(`draft-${actor}`,actor,type,at,at,json({name:user.name})).lastInsertRowid;
      const code=`HLC-${at.slice(0,7).replace('-','')}-${String(newId).padStart(6,'0')}`;
      db.prepare('UPDATE applications SET code=? WHERE id=?').run(code,newId);
      db.prepare('INSERT INTO application_history(application_id,status,actor,at) VALUES(?,?,?,?)').run(newId,'DRAFT',actor,at);
      audit(actor,'CREATE_APPLICATION',code);
      return {id:newId,code,type,status:'DRAFT',version:1};
    });
    return send({application:created},201);
  }
  if (!id) return false;
  if (method==='GET') {
    const a=get(); authorize(a);
    if (!action) return send({application:detail(a)});
    if (action==='history') return send({history:history()});
    if (action==='documents') need('DOCUMENT_DOWNLOAD');
    if (action==='documents' && !docId) return send({documents:docs()});
    if (action==='documents' && docId) {
      const d=db.prepare('SELECT name,mime,data FROM documents WHERE application_id=? AND id=?').get(id,+docId);
      if (!d) fail(404,'Không tìm thấy tài liệu.');
      return binary(d.data,d.mime,d.name);
    }
    if (action==='report') {
      need('REPORT_DOWNLOAD');
      const r=db.prepare('SELECT code,pdf FROM reports WHERE application_id=?').get(id);
      if (!r) fail(404,'Báo cáo chưa phát hành.');
      return binary(r.pdf,'application/pdf',`${r.code}.pdf`);
    }
    return false;
  }
  const want = (condition,msg='Không thể thực hiện ở trạng thái hiện tại.')=>{if(!condition)fail(409,msg);};
  const tell = (a,title,content,to=a.customer_id)=>notify(to,title,content,`/applications/${id}`);
  if (method==='POST'&&action==='documents'&&!docId) {
    authorize(get());
    if (!customer) fail(403,'Chỉ khách hàng được tải giấy tờ.');
    need('APPLICATION_SUBMIT');
    const form=await multipart(), code=form.get('code'), file=form.get('file');
    if (!items().some(i=>i.code===String(code)) || !(file instanceof File) || !file.size || file.size>10*1024*1024) fail(400,'Tệp hoặc loại tài liệu không hợp lệ (tối đa 10 MB).');
    const bytes=Buffer.from(await file.arrayBuffer());
    const mime=bytes.subarray(0,5).toString()==='%PDF-'&&bytes.subarray(-1024).includes(Buffer.from('%%EOF'))?'application/pdf':
      bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a'&&bytes.subarray(-8,-4).toString()==='IEND'?'image/png':
      bytes.subarray(0,3).toString('hex')==='ffd8ff'&&bytes.subarray(-2).toString('hex')==='ffd9'?'image/jpeg':null;
    if (!mime || mime!==file.type) fail(400,'Nội dung tệp không đúng định dạng PDF, PNG hoặc JPEG.');
    return send(tx(()=>{
      const a=get();authorize(a);
      const allowed=draft.includes(a.status)?checklist(a,scopes(a),docs(),items()).some(d=>d.code===code):
        a.status==='SUPPLEMENT_REQUIRED'&&JSON.parse(supp()?.items??'[]').some(i=>i.key===`document.${code}`);
      if (!allowed) fail(403,'Không được tải loại tài liệu này ở bước hiện tại.');
      const previous=db.prepare('SELECT id FROM documents WHERE application_id=? AND code=? AND current=1').get(id,code);
      if (previous) db.prepare("UPDATE documents SET current=0,status='SUPERSEDED' WHERE id=?").run(previous.id);
      const name=file.name.replace(/[\u0000-\u001f\u007f/\\]/g,'_').slice(0,200)||'tai-lieu';
      const result=db.prepare('INSERT INTO documents(application_id,code,name,mime,sha256,data,at,previous_id) VALUES(?,?,?,?,?,?,?,?)').run(id,code,name,mime,sha(bytes),bytes,now(),previous?.id??null);
      db.prepare('UPDATE applications SET version=version+1,updated_at=? WHERE id=?').run(now(),id);
      audit(actor,'UPLOAD_DOCUMENT',a.code);
      return {document:{id:result.lastInsertRowid,code,name,status:'PENDING_VERIFICATION'},application:detail(get())};
    }),201);
  }
  if (method==='POST'&&action==='publish'&&!docId) {
    const a=get();authorize(a);
    if (!assigned(a)) fail(403,'Chỉ nhân viên phụ trách được phát hành.');
    need('REPORT_PUBLISH');
    if (a.status==='COMPLETED') return send({application:detail(a)});
    const r=review(); want(a.status==='PENDING_REPORT'&&r?.confirmed);
    const snap=latest(), form=JSON.parse(snap.payload), result=JSON.parse(precheck(snap).payload), at=now();
    const reportCode=`HLC-RPT-${at.slice(0,7).replace('-','')}-${String(id).padStart(6,'0')}`;
    const data={reportCode,code:a.code,type:db.prepare('SELECT name FROM loan_types WHERE code=?').get(a.type)?.name??a.type,at,name:form.personal.name,appraiser:user.name,
      property:form.property.name||form.property.address,amount:+form.loan.amount,price:+form.loan.price,equity:+form.loan.equity,months:form.loan.months,
      annualRate:result.annualRate,metrics:result.metrics,criteria:result.criteria,schedule:result.schedule??[],checklist:form.checklist,review:JSON.parse(r.payload)};
    const pdf=await renderPdf(data);
    return send(tx(()=>{
      const fresh=get();authorize(fresh);
      if (!db.prepare('SELECT active FROM users WHERE id=?').get(actor)?.active) fail(403,'Tài khoản đã bị khóa.');
      if(fresh.status==='COMPLETED')return {application:detail(fresh)};
      want(fresh.status==='PENDING_REPORT'&&review()?.confirmed);
      db.prepare('INSERT INTO reports(application_id,code,payload,pdf,hash,at) VALUES(?,?,?,?,?,?)').run(id,reportCode,json(data),pdf,sha(pdf),at);
      change(fresh,'COMPLETED',null);
      tell(fresh,'Đã phát hành báo cáo',`Kết quả tiền thẩm định ${fresh.code} đã sẵn sàng.`);
      return {application:detail(get())};
    }));
  }
  if (docId || (method!=='POST' && !(method==='PATCH'&&!action))) return false;
  const input=await body();
  return send(tx(()=>{
    const a=get();
    if(action==='claim') {
      if(!appraiser)fail(403,'Chỉ nhân viên thẩm định được tiếp nhận.');
      need('APPLICATION_REVIEW');
      if(!a)fail(404,'Không tìm thấy hồ sơ.');
      want(a.status==='PENDING_REVIEW'&&!a.assigned_to,'Hồ sơ không còn trong hàng đợi.');
      db.prepare('UPDATE applications SET assigned_to=? WHERE id=?').run(actor,id);
      change(a,'UNDER_REVIEW');reconcile?.(db,id);tell(a,'Đã tiếp nhận hồ sơ',a.code);
      return {application:detail(get())};
    }
    authorize(a);
    const form=scopes(a);
    if (method==='PATCH') {
      if (!owned(a)) fail(403,'Không được sửa dữ liệu khách hàng.');
      need('APPLICATION_SUBMIT');
      want(draft.includes(a.status)||a.status==='SUPPLEMENT_REQUIRED');
      want(input.version===a.version,'Hồ sơ đã thay đổi. Hãy tải lại trước khi lưu.');
      const requested=a.status==='SUPPLEMENT_REQUIRED'?new Set(JSON.parse(supp()?.items??'[]').map(i=>i.key)):null;
      for (const [scope, keys] of Object.entries(fields)) {
        if (input[scope]===undefined) continue;
        if (!input[scope]||typeof input[scope]!=='object'||Array.isArray(input[scope])) fail(400,'Dữ liệu bước không hợp lệ.');
        for (const [key,value] of Object.entries(input[scope])) {
          if (!keys.includes(key)||(scope==='property'&&!typedProperty(a.type,key))||(requested&&!requested.has(`${scope}.${key}`))) fail(403,'Trường này không được phép thay đổi.');
          form[scope][key]=sanitize(key,value,fail);
        }
      }
      db.prepare('UPDATE applications SET personal=?,loan=?,finance=?,property=?,version=version+1,updated_at=? WHERE id=?').run(...Object.keys(fields).map(k=>json(form[k])),now(),id);
      audit(actor,'UPDATE_APPLICATION',a.code);
    } else if (['validate','submit','continue','revise','resubmit'].includes(action)) {
      if(!owned(a)) fail(403,'Thao tác chỉ dành cho chủ hồ sơ.');
      need('APPLICATION_SUBMIT');
      if (action==='continue') {
        want(a.status==='PRECHECK_PASSED');change(a,'PENDING_REVIEW');
      } else if (action==='revise') {
        want(['PRECHECK_FAILED','PRECHECK_INCOMPLETE'].includes(a.status));change(a,'DRAFT');
      } else if (action==='resubmit') {
        if (a.status==='RESUBMITTED') return {application:detail(a)};
        const s=supp();want(a.status==='SUPPLEMENT_REQUIRED'&&s?.status==='OPEN');
        const validation=validate(a,form,docs(),items());
        const prior=JSON.parse(db.prepare('SELECT payload FROM snapshots WHERE id=?').get(s.base_snapshot).payload);
        for(const item of JSON.parse(s.items)){
          const [scope,key]=item.key.split('.');
          if(scope==='document') {
            const old=prior.documents.find(d=>d.code===key),current=docs().find(d=>d.code===key);
            if(!current||current.id===old?.id)validation.errors.push(`Chưa bổ sung ${items().find(i=>i.code===key)?.label??key}.`);
          }else if(form[scope][key]==null||form[scope][key]===prior[scope][key])validation.errors.push(`Chưa sửa ${item.key}.`);
        }
        if (!validation.isValid||validation.errors.length) return {...validation,isValid:false,application:detail(a)};
        const {snapId}=snapshot(a,form,docs());
        db.prepare("UPDATE supplements SET status='SUBMITTED',submitted_snapshot=? WHERE id=?").run(snapId,s.id);
        change(a,'RESUBMITTED');tell(a,'Khách hàng đã nộp bổ sung',a.code,a.assigned_to);
      } else {
        if (action==='submit'&&['PRECHECK_PASSED','PRECHECK_FAILED','PRECHECK_INCOMPLETE'].includes(a.status)) return {application:detail(a),isValid:true};
        want(draft.includes(a.status));
        if(input.version!==undefined)want(input.version===a.version,'Hồ sơ đã thay đổi. Hãy tải lại trước khi nộp.');
        const files=docs(), validation=validate(a,form,files,items());
        if(!validation.isValid){change(a,'VALIDATION_REQUIRED',null);return {...validation,application:detail(get())};}
        if(action==='validate')return {...validation,application:detail(get())};
        change(a,'PENDING_ASSESSMENT');change(a,'ASSESSING',null);
        const {result}=snapshot(a,form,files);
        change(a,`PRECHECK_${result.outcome}`,null);tell(a,'Đã có kết quả sơ bộ',a.code);
        return {...validation,application:detail(get())};
      }
    } else if (['supplement','review','finalize'].includes(action)) {
      if(!assigned(a))fail(403,'Thao tác chỉ dành cho nhân viên phụ trách.');
      need('APPLICATION_REVIEW');
      const s=supp(), snap=latest(), r=review();
      if(action==='supplement'){
        want(['UNDER_REVIEW','RESUBMITTED'].includes(a.status));
        if(!Array.isArray(input.items)||!input.items.length||input.items.length>20)fail(400,'Cần ít nhất một mục bổ sung.');
        const allowed=new Set([...Object.entries(fields).flatMap(([scope,keys])=>keys.filter(k=>scope!=='property'||typedProperty(a.type,k)).map(k=>`${scope}.${k}`)),...checklist(a,form,docs(),items()).map(d=>`document.${d.code}`)]);
        const seen=new Set();
        const requested=input.items.map(i=>{
          if(!i||!allowed.has(i.key)||seen.has(i.key)||typeof i.reason!=='string'||!i.reason.trim()||i.reason.length>500)fail(400,'Mục bổ sung hoặc lý do không hợp lệ.');
          seen.add(i.key); return {key:i.key,reason:i.reason.trim()};
        });
        const due=input.dueDate||null;
        if(due!==null&&(!realDate(due)||due<vietnamDay()||due>vietnamDay(90)))fail(400,'Hạn bổ sung phải là ngày hợp lệ trong vòng 90 ngày tới.');
        if(a.status==='RESUBMITTED'&&s?.status==='SUBMITTED')db.prepare("UPDATE supplements SET status='REJECTED' WHERE id=?").run(s.id);
        db.prepare("INSERT INTO supplements(application_id,base_snapshot,status,items,note,at,due) VALUES(?,?,'OPEN',?,?,?,?)").run(id,snap.id,json(requested),String(input.note??'').slice(0,1000),now(),due);
        if(a.status==='RESUBMITTED')change(a,'UNDER_REVIEW');
        change(a,'SUPPLEMENT_REQUIRED');tell(a,'Hồ sơ cần bổ sung',a.code);
      }else if(action==='review'){
        want(['UNDER_REVIEW','RESUBMITTED'].includes(a.status));
        const applicable=JSON.parse(snap.payload).checklist;
        const checks=input.checks;
        if(!checks||typeof checks!=='object'||Array.isArray(checks)||Object.keys(checks).some(k=>!applicable.some(c=>c.code===k)||!['PASSED','FAILED','NOT_APPLICABLE'].includes(checks[k]))) fail(400,'Checklist thẩm định không hợp lệ.');
        if(applicable.some(c=>c.required&&!['PASSED','FAILED'].includes(checks[c.code])))fail(400,'Cần kiểm tra tất cả tài liệu bắt buộc.');
        if(!['ELIGIBLE','NOT_ELIGIBLE','NEED_MORE_INFORMATION'].includes(input.outcome))fail(400,'Kết quả thẩm định không hợp lệ.');
        const p=JSON.parse(precheck(snap).payload), expected={PASSED:'ELIGIBLE',FAILED:'NOT_ELIGIBLE',INCOMPLETE:'NEED_MORE_INFORMATION'}[p.outcome];
        if(input.outcome!==expected && (typeof input.overrideReason!=='string'||!input.overrideReason.trim()))fail(400,'Cần căn cứ nếu khác kết quả hệ thống.');
        if(input.outcome==='ELIGIBLE'&&applicable.some(c=>c.required&&checks[c.code]==='FAILED'))fail(400,'Không thể kết luận đạt khi giấy tờ bắt buộc không đạt.');
        const given=input.areas;
        if(!given||typeof given!=='object'||Array.isArray(given)||Object.keys(given).some(k=>!Object.hasOwn(areas,k)))fail(400,'Phiếu đánh giá chuyên môn không hợp lệ.');
        const before=r?JSON.parse(r.payload).areas??{}:{};
        const scored=Object.fromEntries(Object.entries(areas).map(([key,title])=>{
          const status=given[key]?.status??'NOT_CHECKED', note=String(given[key]?.note??'').trim().slice(0,1000);
          if(!areaStates.includes(status))fail(400,`Trạng thái không hợp lệ ở mục ${title}.`);
          if(['FAILED','NEED_MORE'].includes(status)&&!note)fail(400,`Cần ghi nhận xét cho mục ${title}.`);
          const old=before[key];
          return [key,old&&old.status===status&&old.note===note?old:{status,note,by:user.name,at:now()}];
        }));
        if(input.outcome==='ELIGIBLE'&&Object.values(scored).some(x=>['FAILED','NEED_MORE'].includes(x.status)))fail(400,'Không thể kết luận đạt khi còn mục đánh giá không đạt hoặc cần bổ sung.');
        const appraised=input.appraisedValue==null||input.appraisedValue===''?null:String(input.appraisedValue);
        if(appraised!==null&&(!/^\d{1,13}(\.\d{1,2})?$/.test(appraised)||!(+appraised>0)))fail(400,'Giá trị tài sản thẩm định không hợp lệ.');
        const payload=json({checks,areas:scored,appraisedValue:appraised,appraisedLtv:appraised&&percent(JSON.parse(snap.payload).loan.amount,appraised),
          outcome:input.outcome,note:String(input.note??'').slice(0,1500),overrideReason:String(input.overrideReason??'').slice(0,1500)});
        db.prepare('INSERT INTO reviews(application_id,snapshot_id,appraiser_id,payload,at) VALUES(?,?,?,?,?) ON CONFLICT(application_id) DO UPDATE SET snapshot_id=excluded.snapshot_id,appraiser_id=excluded.appraiser_id,payload=excluded.payload,at=excluded.at').run(id,snap.id,actor,payload,now());
        for(const [key,value] of Object.entries(checks)) if(value!=='NOT_APPLICABLE') db.prepare('UPDATE documents SET status=? WHERE application_id=? AND code=? AND current=1').run(value==='PASSED'?'VALID':'INVALID',id,key);
        if(a.status==='RESUBMITTED'){
          want(!JSON.parse(s.items).some(i=>i.key.startsWith('document.')&&checks[i.key.split('.')[1]]!=='PASSED'),'Giấy tờ bổ sung chưa đạt; hãy gửi yêu cầu bổ sung mới.');
          db.prepare("UPDATE supplements SET status='ACCEPTED' WHERE id=?").run(s.id);change(a,'UNDER_REVIEW');
        }
        audit(actor,'SAVE_REVIEW',a.code);
      }else{
        if (a.status==='PENDING_REPORT'&&r?.confirmed) return {application:detail(a)};
        want(a.status==='UNDER_REVIEW'&&r&&r.snapshot_id===snap?.id&&!['OPEN','SUBMITTED'].includes(s?.status),'Cần hoàn tất checklist và xử lý mọi yêu cầu bổ sung.');
        const scored=JSON.parse(r.payload).areas??{};
        want(Object.keys(areas).every(k=>scored[k]&&scored[k].status!=='NOT_CHECKED'),'Cần đánh giá đủ 5 mục chuyên môn trước khi xác nhận kết quả.');
        db.prepare('UPDATE reviews SET confirmed=1 WHERE application_id=?').run(id);change(a,'PENDING_REPORT');
      }
    } else fail(404,'Không tìm thấy thao tác.');
    return {application:detail(get())};
  }));
}
