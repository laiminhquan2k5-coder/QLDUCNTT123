import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { assess, schedule } from './finance.mjs';
import { sampleForm, samplePng } from './seed.mjs';
import { start } from './test-server.mjs';

const type='HOUSE_CERTIFICATE';
const rules={version:1,annualRate:8,dti:50,ltv:80,equity:20,term:360,cashflow:0,dsrEnabled:true};
const passedAreas=Object.fromEntries(['COMPLETENESS','CUSTOMER_LEGAL','PROPERTY_LEGAL','PROPERTY_VALUE','FINANCIAL'].map(k=>[k,{status:'PASSED',note:''}]));

test('EMI, DTI, LTV and DSR match independently checked sample values',()=>{
  const result=assess(sampleForm(type),rules);
  assert.equal(result.outcome,'PASSED');
  assert.equal(result.metrics.emi,15055921.24);
  assert.equal(result.metrics.dti,40.1243);
  assert.equal(result.metrics.ltv,60);
  assert.equal(result.metrics.dsr,54.7149);
});

test('zero rate, missing input and zero income remain distinct',()=>{
  const form=sampleForm(type);
  assert.equal(assess(form,{...rules,annualRate:0}).metrics.emi,7500000);
  assert.equal(assess(sampleForm(type,true),rules).outcome,'FAILED');
  form.finance.otherIncome=null;
  assert.equal(assess(form,rules).outcome,'INCOMPLETE');
  const zero=assess(sampleForm(type,false,true),rules);
  assert.equal(zero.metrics.dti,null); assert.equal(zero.outcome,'INCOMPLETE');
});

test('loan flow: validation, ownership, concurrent claim, supplement, review, private report',async t=>{
  const {call,login}=await start(t);
  assert.equal((await call('/api/me')).status,401);
  const customer=await login('customer01'), outsider=await login('customer02');
  const review=await login('appraisal01'), rival=await login('appraisal02');
  const created=await customer('/api/applications','POST',{type});
  assert.equal(created.status,201);
  const a=`/api/applications/${created.data.application.id}`;
  assert.equal((await outsider(a)).status,404);
  const invalid=await customer(`${a}/submit`,'POST',{});
  assert.equal(invalid.data.application.status,'VALIDATION_REQUIRED');
  assert.equal(invalid.data.isValid,false);
  assert.equal((await customer(a,'PATCH',{version:1,...sampleForm(type)})).status,409);
  const patched=await customer(a,'PATCH',{version:invalid.data.application.version,...sampleForm(type)});
  assert.equal(patched.status,200,JSON.stringify(patched.data));
  let docId;
  for(const item of patched.data.application.checklist.filter(c=>c.required)){
    const body=new FormData();body.set('code',item.code);body.set('file',new Blob([samplePng],{type:'image/png'}),'chung-tu.png');
    const result=await customer(`${a}/documents`,'POST',body);
    assert.equal(result.status,201,JSON.stringify(result.data));docId=result.data.document.id;
  }
  assert.equal((await outsider(`${a}/documents/${docId}`)).status,404);
  assert.equal((await review(`${a}/documents/${docId}`)).status,404);
  const submitted=await customer(`${a}/submit`,'POST',{});
  assert.equal(submitted.data.application.status,'PRECHECK_PASSED');
  assert.equal((await customer(`${a}/continue`,'POST',{})).data.application.status,'PENDING_REVIEW');
  const claimed=await Promise.all([review(`${a}/claim`,'POST',{}),rival(`${a}/claim`,'POST',{})]);
  assert.deepEqual(claimed.map(r=>r.status).sort(),[200,409]);
  const assignee=claimed[0].status===200?review:rival;
  const request=await assignee(`${a}/supplement`,'POST',{items:[{key:'finance.income',reason:'Đối chiếu mới'}],note:'Cập nhật thu nhập'});
  assert.equal(request.data.application.status,'SUPPLEMENT_REQUIRED');
  assert.equal((await customer(a,'PATCH',{version:request.data.application.version,loan:{amount:12345}})).status,403);
  assert.equal((await customer(a,'PATCH',{version:request.data.application.version,finance:{income:49000000}})).status,200);
  assert.equal((await customer(`${a}/resubmit`,'POST',{})).data.application.status,'RESUBMITTED');
  assert.equal((await assignee(`${a}/finalize`,'POST',{})).status,409);
  const checks=Object.fromEntries(patched.data.application.checklist.filter(c=>c.required).map(c=>[c.code,'PASSED']));
  assert.equal((await assignee(`${a}/review`,'POST',{checks,outcome:'ELIGIBLE',note:'Thiếu phiếu chuyên môn.'})).status,400);
  const reviewed=await assignee(`${a}/review`,'POST',{checks,areas:passedAreas,appraisedValue:2800000000,outcome:'ELIGIBLE',note:'Đã xác minh dữ liệu giả lập.'});
  assert.equal(reviewed.data.application.review.appraisedLtv,64.2857);
  assert.equal(reviewed.data.application.precheck.metrics.income,49000000);
  assert.equal((await assignee(`${a}/finalize`,'POST',{})).data.application.status,'PENDING_REPORT');
  assert.equal((await customer(`${a}/report`)).status,404);
  assert.equal((await assignee(`${a}/publish`,'POST',{})).data.application.status,'COMPLETED');
  assert.equal((await assignee(`${a}/publish`,'POST',{})).status,200);
  assert.equal((await customer(`${a}/report`)).data.subarray(0,5).toString(),'%PDF-');
  assert.match((await customer(a)).data.application.report.nextStep,/bản gốc giấy tờ/);
  assert.equal((await outsider(`${a}/report`)).status,404);
});

test('support flow: customer isolation, forwarding privacy and session invalidation',async t=>{
  const {login}=await start(t);
  const c=await login('customer01'), other=await login('customer02'), q=await login('appraisal01'), admin=await login('admin01');
  const adminId=(await admin('/api/me')).data.user.id;
  const qId=(await q('/api/me')).data.user.id;
  const payload={subject:'Lỗi tải tài liệu mẫu',category:'TECHNICAL',body:'Tôi cần hướng dẫn thao tác.',requestId:randomUUID()};
  const created=await c('/api/support','POST',payload);
  assert.ok([200,201].includes(created.status),JSON.stringify(created.data));
  const ticket=created.data.ticket;
  const p=`/api/support/${ticket.id}`;
  assert.ok([403,404].includes((await other(p)).status));
  assert.equal((await q(`${p}/claim`,'POST',{version:ticket.version,expectedVersion:ticket.version})).status,200);
  const message={body:'Ghi chú riêng 01',visibility:'INTERNAL',clientMessageId:randomUUID()};
  assert.ok([200,201].includes((await q(`${p}/messages`,'POST',message)).status));
  assert.ok([200,201].includes((await q(`${p}/messages`,'POST',message)).status));
  const detail=await c(p);
  assert.ok(!JSON.stringify(detail.data).includes(message.body));
  const forward=await q(`${p}/forward`,'POST',{receiverId:adminId,category:'TECHNICAL',reason:'Cần hướng dẫn',body:'Kiểm tra chức năng tệp.',requestId:randomUUID()});
  assert.ok([200,201].includes(forward.status),JSON.stringify(forward.data));
  const inbox=await admin('/api/support');
  assert.equal(inbox.data.forwarded.length,1);
  assert.ok([403,404].includes((await admin(p)).status));
  const ref=inbox.data.forwarded[0].id;
  assert.equal((await admin(`/api/support/forwarded/${ref}/respond`,'POST',{body:'Phản hồi chuyên môn riêng.'})).status,200);
  assert.ok(!JSON.stringify((await c(p)).data).includes('Phản hồi chuyên môn riêng.'));
  assert.equal((await admin(`/api/admin/users/${qId}/status`,'POST',{active:false})).status,200);
  assert.equal((await q('/api/me')).status,401);
  assert.equal((await c(p)).data.ticket.status,'NEW');
});

test('seed creates runnable sample applications and UI shell',async t=>{
  const {call,login}=await start(t,'1');
  const page=await call('/');assert.equal(page.status,200);assert.match(page.data.toString(),/HousingLoanChecker/i);
  const admin=await login('admin01');
  const stats=(await admin('/api/admin')).data.counts;
  assert.equal(stats.reduce((n,r)=>n+r.count,0),30);
  assert.equal(stats.find(r=>r.status==='COMPLETED').count,3);
  assert.equal(stats.find(r=>r.status==='RESUBMITTED').count,1);
  assert.equal(stats.length,11);
});

test('loan suggestion, repayment schedule, age and optional DSR criteria',()=>{
  const strict={...rules,dsr:70,ageMax:70};
  const failing=sampleForm(type,true);
  const result=assess(failing,strict);
  assert.equal(result.criteria.find(c=>c.code==='DSR_MAX').outcome,'FAILED');
  const {maxLoan}=result.suggestion;
  assert.ok(maxLoan>0&&maxLoan<failing.loan.amount&&maxLoan%1e6===0,JSON.stringify(result.suggestion));
  const adjusted=assess({...failing,loan:{...failing.loan,amount:maxLoan}},strict);
  for(const code of ['DTI_MAX','LTV_MAX','CASHFLOW_MIN','DSR_MAX'])assert.equal(adjusted.criteria.find(c=>c.code===code).outcome,'PASSED',code);
  const years=schedule(1800000000,240,8);
  assert.equal(years.length,20);assert.equal(years.at(-1).balance,0);
  assert.ok(Math.abs(years.reduce((s,y)=>s+y.principal,0)-1800000000)<=years.length);
  const older=sampleForm(type);older.personal.dob='1960-01-01';
  const aged=assess(older,strict,'2026-12-06T00:00:00Z');
  assert.equal(aged.metrics.ageAtEnd,86.9);assert.equal(aged.criteria.find(c=>c.code==='AGE_MAX').outcome,'FAILED');
  const stretched=sampleForm(type);stretched.finance.expenses=60000000;
  const negative=assess(stretched,strict);
  assert.equal(negative.criteria.find(c=>c.code==='DSR_MAX').outcome,'FAILED');assert.equal(negative.warnings.length,1);
  assert.equal(assess(sampleForm(type),rules).criteria.some(c=>['DSR_MAX','AGE_MAX'].includes(c.code)),false);
});

async function readyForReview(customer,appraiser,kind=type){
  const created=(await customer('/api/applications','POST',{type:kind})).data.application;
  const a=`/api/applications/${created.id}`;
  const draft=(await customer(a,'PATCH',{version:created.version,...sampleForm(kind)})).data.application;
  for(const item of draft.checklist.filter(c=>c.required)){
    const body=new FormData();body.set('code',item.code);body.set('file',new Blob([samplePng],{type:'image/png'}),'chung-tu.png');
    assert.equal((await customer(`${a}/documents`,'POST',body)).status,201);
  }
  assert.equal((await customer(`${a}/submit`,'POST',{})).data.application.status,'PRECHECK_PASSED');
  await customer(`${a}/continue`,'POST',{});
  assert.equal((await appraiser(`${a}/claim`,'POST',{})).status,200);
  return {a,checks:Object.fromEntries(draft.checklist.filter(c=>c.required).map(c=>[c.code,'PASSED']))};
}

test('appraiser area scoring, supplement deadline and admin read-only access',async t=>{
  const {login}=await start(t);
  const customer=await login('customer01'), appraiser=await login('appraisal01'), admin=await login('admin01');
  const {a,checks}=await readyForReview(customer,appraiser);
  const failedArea={...passedAreas,PROPERTY_LEGAL:{status:'FAILED',note:''}};
  assert.equal((await appraiser(`${a}/review`,'POST',{checks,areas:failedArea,outcome:'NOT_ELIGIBLE',overrideReason:'Pháp lý chưa rõ'})).status,400);
  failedArea.PROPERTY_LEGAL.note='Giấy chứng nhận chưa khớp.';
  assert.equal((await appraiser(`${a}/review`,'POST',{checks,areas:failedArea,outcome:'ELIGIBLE'})).status,400);
  const partial={...passedAreas,FINANCIAL:{status:'NOT_CHECKED',note:''}};
  assert.equal((await appraiser(`${a}/review`,'POST',{checks,areas:partial,outcome:'ELIGIBLE'})).status,200);
  assert.equal((await appraiser(`${a}/finalize`,'POST',{})).status,409);
  assert.equal((await appraiser(`${a}/supplement`,'POST',{items:[{key:'finance.income',reason:'Đối chiếu'}],dueDate:'2020-01-01'})).status,400);
  const due=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Ho_Chi_Minh'}).format(new Date(Date.now()+7*864e5));
  const asked=await appraiser(`${a}/supplement`,'POST',{items:[{key:'finance.income',reason:'Đối chiếu'}],dueDate:due});
  assert.equal(asked.data.application.supplement.due,due);
  const list=await admin('/api/applications');
  assert.equal(list.status,200);assert.equal(list.data.applications.length,1);
  const seen=(await admin(a)).data.application;
  assert.equal(seen.personal.cccd,'•••••••••001');assert.equal(seen.review.areas.FINANCIAL.status,'NOT_CHECKED');
  assert.equal((await admin(`${a}/documents`)).status,403);
  assert.equal((await admin(`${a}/claim`,'POST',{})).status,403);
});

test('admin manages loan types, checklist, staff roles and criteria; users change passwords',async t=>{
  const {login,call}=await start(t);
  const admin=await login('admin01'), customer=await login('customer01'), appraiser=await login('appraisal01');
  const overview=(await admin('/api/admin')).data;
  const users=Object.fromEntries(overview.users.map(u=>[u.username,u]));
  assert.equal(overview.loanTypes.length,2);assert.equal(overview.checklist.length,17);
  const developer={name:'Nhà dự án',description:'Tạm ngừng',active:false};
  assert.equal((await admin('/api/admin/loan-types/HOUSE_DEVELOPER','POST',developer)).status,200);
  assert.equal((await admin('/api/admin/loan-types/HOUSE_CERTIFICATE','POST',{...developer,name:'Nhà có sổ'})).status,409);
  assert.deepEqual((await customer('/api/loan-types')).data.loanTypes.map(t=>t.code),['HOUSE_CERTIFICATE']);
  assert.equal((await customer('/api/applications','POST',{type:'HOUSE_DEVELOPER'})).status,400);
  const extra={code:'residence_proof',label:'Xác nhận cư trú',appliesTo:'ALL',condition:'ALWAYS',required:true,active:true};
  assert.equal((await admin('/api/admin/checklist','POST',extra)).status,201);
  assert.equal((await admin('/api/admin/checklist','POST',extra)).status,409);
  assert.equal((await admin('/api/admin/checklist/EQUITY_PROOF','POST',{...extra,label:'Chứng từ vốn tự có',required:true})).status,200);
  assert.equal((await admin('/api/admin/checklist/CCCD_BACK','POST',{...extra,condition:'NEVER'})).status,400);
  const created=(await customer('/api/applications','POST',{type})).data.application;
  const draft=(await customer(`/api/applications/${created.id}`,'PATCH',{version:created.version,...sampleForm(type)})).data.application;
  const required=draft.checklist.filter(c=>c.required).map(c=>c.code);
  assert.ok(required.includes('RESIDENCE_PROOF')&&required.includes('EQUITY_PROOF'),required.join());
  assert.equal((await admin(`/api/admin/users/${users.admin01.id}`,'POST',{name:'Quản trị',role:'APPRAISER'})).status,409);
  assert.equal((await admin(`/api/admin/users/${users.customer02.id}`,'POST',{name:'Khách',role:'APPRAISER'})).status,409);
  assert.equal((await admin(`/api/admin/users/${users.appraisal03.id}`,'POST',{name:'Lê Kim Ngân',role:'RELATIONSHIP_OFFICER'})).status,400);
  const changed=await admin(`/api/admin/users/${users.appraisal03.id}`,'POST',{name:'Lê Kim Ngân',role:'ADMIN'});
  assert.equal(changed.data.user.role,'ADMIN');
  await readyForReview(customer,appraiser);
  assert.equal((await admin(`/api/admin/users/${users.appraisal01.id}`,'POST',{name:'Nguyễn Minh Anh',role:'ADMIN'})).status,409);
  const base={annualRate:8,dti:50,ltv:80,equity:20,term:360,cashflow:0};
  assert.equal((await admin('/api/admin/criteria','POST',{...base,dsr:70})).status,400);
  assert.equal((await admin('/api/admin/criteria','POST',{...base,ageMax:'abc'})).status,400);
  const saved=await admin('/api/admin/criteria','POST',{...base,dsrEnabled:true,dsr:70,ageMax:70});
  assert.equal(saved.data.criteria.dsr,70);assert.equal(saved.data.criteria.version,3);
  assert.equal((await customer('/api/me/password','POST',{current:'sai-mat-khau-01',next:'MatKhauMoi!2026'})).status,400);
  assert.equal((await customer('/api/me/password','POST',{current:'HousingDemo!2026',next:'MatKhauMoi!2026'})).status,200);
  assert.equal((await call('/api/login',{method:'POST',input:{username:'customer01',password:'HousingDemo!2026'}})).status,401);
  assert.equal((await call('/api/login',{method:'POST',input:{username:'customer01',password:'MatKhauMoi!2026'}})).status,200);
});

test('permission matrix changes what each role may do, within its data scope',async t=>{
  const {login}=await start(t);
  const admin=await login('admin01'), customer=await login('customer01'), appraiser=await login('appraisal01'), delegate=await login('appraisal02');
  const overview=(await admin('/api/admin')).data;
  const grants=Object.fromEntries(overview.permissions.map(p=>[p.code,overview.grants.filter(g=>g.permission===p.code).map(g=>g.role)]));
  const save=changes=>admin('/api/admin/permissions','POST',{grants:{...grants,...changes}});
  assert.equal((await save({APPLICATION_SUBMIT:['APPRAISER']})).status,400);
  assert.equal((await save({UNKNOWN:['ADMIN']})).status,400);
  const {a}=await readyForReview(customer,appraiser);
  assert.equal((await appraiser(`${a}/documents`)).status,200);
  assert.equal((await admin(`${a}/documents`)).status,403);
  const saved=await save({DOCUMENT_DOWNLOAD:['CUSTOMER','ADMIN'],USER_MANAGE:['ADMIN','APPRAISER'],SUPPORT_REQUEST:[],PERMISSION_MANAGE:[]});
  assert.equal(saved.status,200);
  assert.ok(saved.data.grants.some(g=>g.role==='ADMIN'&&g.permission==='PERMISSION_MANAGE'));
  assert.equal((await appraiser(`${a}/documents`)).status,403);
  assert.equal((await admin(`${a}/documents`)).status,200);
  assert.equal((await customer('/api/support')).status,403);
  assert.ok((await delegate('/api/me')).data.user.permissions.includes('USER_MANAGE'));
  const delegated=(await delegate('/api/admin')).data;
  assert.ok(delegated.users.length&&!delegated.permissions&&!delegated.audit);
  assert.equal((await delegate('/api/admin/permissions','POST',{grants})).status,403);
  assert.equal((await delegate('/api/admin/criteria','POST',{})).status,403);
  const staff={username:'appraisal09',name:'Nhân viên mới',password:'MatKhauNhanVien!1'};
  assert.equal((await delegate('/api/admin/users','POST',{...staff,role:'ADMIN'})).status,403);
  assert.equal((await delegate('/api/admin/users','POST',{...staff,role:'APPRAISER'})).status,201);
  assert.ok((await admin('/api/admin')).data.audit.some(x=>x.action==='UPDATE_PERMISSIONS'));
});

test('appraisers answer support for their own applications and forward only technical questions',async t=>{
  const {login}=await start(t);
  const customer=await login('customer01'), appraiser=await login('appraisal01'), other=await login('appraisal02'), admin=await login('admin01');
  const appraiserId=(await appraiser('/api/me')).data.user.id, adminId=(await admin('/api/me')).data.user.id;
  const ask=applicationId=>customer('/api/support','POST',{subject:'Hỏi về hồ sơ',category:'STATUS',body:'Hồ sơ đang ở bước nào?',applicationId,requestId:randomUUID()});
  let early;
  const askThenClaim=async(path,...rest)=>{early=(await ask(Number(path.split('/')[3]))).data.ticket;return appraiser(path,...rest);};
  const {a}=await readyForReview(customer,askThenClaim);
  assert.equal(early.status,'NEW');
  assert.equal((await appraiser(`/api/support/${early.id}`)).data.ticket.assigneeId,appraiserId);
  const direct=(await ask(Number(a.split('/').pop()))).data.ticket;
  assert.equal(direct.status,'IN_PROGRESS');
  const p=`/api/support/${direct.id}`;
  assert.equal((await other(p)).status,404);
  assert.ok(!(await other('/api/support')).data.tickets.some(t=>t.id===direct.id));
  const detail=(await appraiser(p)).data;
  assert.ok(detail.receivers.length&&detail.receivers.every(r=>r.category==='TECHNICAL'));
  const forward=input=>appraiser(`${p}/forward`,'POST',{reason:'Cần kiểm tra',body:'Nội dung tối thiểu.',requestId:randomUUID(),...input});
  assert.equal((await forward({receiverId:appraiserId,category:'APPRAISAL'})).status,400);
  assert.equal((await forward({receiverId:adminId,category:'TECHNICAL'})).status,200);
  const ref=(await admin('/api/support')).data.forwarded.find(f=>f.ticketId===direct.id).id;
  assert.equal((await appraiser(`/api/support/forwarded/${ref}/respond`,'POST',{body:'Tự trả lời.'})).status,403);
  assert.equal((await admin('/api/admin/users','POST',{username:'qhkh09',name:'Nhân viên cũ',password:'MatKhauNhanVien!1',role:'RELATIONSHIP_OFFICER'})).status,400);
});

test('per-account permissions override the role, and staff activity can be looked up by account',async t=>{
  const {login}=await start(t);
  const admin=await login('admin01'), first=await login('appraisal01'), second=await login('appraisal02'), customer=await login('customer01');
  const users=Object.fromEntries((await admin('/api/admin')).data.users.map(u=>[u.username,u]));
  const access=(username,permissions)=>admin(`/api/admin/users/${users[username].id}/permissions`,'POST',{permissions});
  const ticket=(await customer('/api/support','POST',{subject:'Cần hướng dẫn',category:'PROCESS',body:'Tôi cần hướng dẫn.',requestId:randomUUID()})).data.ticket;
  assert.equal((await first(`/api/support/${ticket.id}/claim`,'POST',{})).status,200);
  const own=(await first('/api/me')).data.user.permissions;
  assert.equal((await access('appraisal01',[...own.filter(p=>p!=='SUPPORT_HANDLE'),'AUDIT_VIEW'])).status,200);
  const now=(await first('/api/me')).data.user.permissions;
  assert.ok(now.includes('AUDIT_VIEW')&&!now.includes('SUPPORT_HANDLE'));
  assert.ok(!(await second('/api/me')).data.user.permissions.includes('AUDIT_VIEW'));
  const view=(await first('/api/admin')).data;
  assert.ok(view.audit.length&&!view.users);
  assert.equal((await second('/api/admin')).status,403);
  assert.equal((await first('/api/support')).status,403);
  assert.equal((await customer(`/api/support/${ticket.id}`)).data.ticket.status,'NEW');
  assert.equal((await admin('/api/admin')).data.overrides.filter(o=>o.userId===users.appraisal01.id).length,2);
  assert.equal((await access('customer01',[])).status,409);
  assert.equal((await access('appraisal02',['APPLICATION_SUBMIT'])).status,400);
  assert.equal((await access('admin01',['PERMISSION_MANAGE'])).status,400);
  const lookup=(await admin(`/api/admin/audit/${users.admin01.id}`)).data;
  assert.equal(lookup.account.username,'admin01');
  assert.ok(lookup.audit.length&&lookup.audit.every(x=>x.actor===users.admin01.name));
  assert.ok(lookup.audit.some(x=>x.action==='UPDATE_USER_PERMISSIONS'));
  assert.ok(lookup.actors.some(a=>a.username==='admin01')&&!lookup.actors.some(a=>a.username.startsWith('customer')));
  assert.equal((await admin('/api/admin/audit/999999')).status,404);
  assert.equal((await admin(`/api/admin/users/${users.appraisal01.id}`,'POST',{name:users.appraisal01.name,role:'ADMIN'})).status,200);
  assert.ok(!(await admin('/api/admin')).data.overrides.some(o=>o.userId===users.appraisal01.id));
});

test('async password hashing keeps the login limit under a concurrent burst',async t=>{
  const {call}=await start(t);
  const attempt=password=>call('/api/login',{method:'POST',input:{username:'customer01',password}});
  const statuses=await Promise.all(Array.from({length:30},()=>attempt('sai-mat-khau-01')));
  assert.equal(statuses.filter(r=>r.status===401).length,20);
  assert.equal(statuses.filter(r=>r.status===429).length,10);
  assert.equal((await attempt('HousingDemo!2026')).status,429);
});
