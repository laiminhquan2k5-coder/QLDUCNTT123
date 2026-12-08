import {esc,seg,types,states,outcomes,areaNames,areaStates,label,badge,icon,arr,same,date,number,money,link,button,heading,panel,empty,table,kpis,details,timeline,formValues,input,select,textarea,listControl,newest,matches} from './ui.js';

const drafts=['DRAFT','VALIDATION_REQUIRED'];
const groups={personal:'Thông tin cá nhân',loan:'Khoản vay',finance:'Tài chính',property:'Tài sản'};
const schemas={
  personal:[['name','Họ và tên'],['dob','Ngày sinh','date'],['cccd','Số CCCD','text','inputmode="numeric" maxlength="12"'],['issued','Ngày cấp CCCD','date'],['expires','Ngày hết hạn CCCD','date'],['issuer','Nơi cấp'],['phone','Số điện thoại','tel'],['email','Email','email'],['address','Địa chỉ thường trú'],['currentAddress','Địa chỉ hiện tại'],['marital','Tình trạng hôn nhân',{SINGLE:'Độc thân',MARRIED:'Đã kết hôn'}],['job','Nghề nghiệp'],['employer','Đơn vị công tác']],
  loan:[['amount','Số tiền đề nghị vay (₫)','money'],['price','Giá mua nhà (₫)','money'],['equity','Vốn tự có (₫)','money'],['months','Thời hạn vay (tháng)','integer','min="1"'],['purpose','Mục đích vay'],['method','Phương thức trả nợ',{EMI:'Trả góp đều (EMI)'}]],
  finance:[['source','Nguồn thu nhập',{SALARY:'Lương',BUSINESS_OWNER:'Chủ doanh nghiệp',HOUSEHOLD_BUSINESS:'Hộ kinh doanh',RENTAL:'Cho thuê',MIXED:'Hỗn hợp',OTHER:'Khác'}],['income','Thu nhập chính mỗi tháng (₫)','money'],['otherIncome','Thu nhập khác mỗi tháng (₫)','money'],['expenses','Chi phí sinh hoạt mỗi tháng (₫)','money'],['balance','Dư nợ còn lại (₫)','money'],['debt','Khoản trả nợ mỗi tháng (₫)','money'],['obligations','Nghĩa vụ khác mỗi tháng (₫)','money'],['tenure','Thời gian công tác (tháng)','integer'],['equitySource','Nguồn vốn tự có']],
  property:[['kind','Loại tài sản',{LAND_HOUSE:'Nhà đất',APARTMENT:'Căn hộ',TOWNHOUSE:'Nhà phố',VILLA:'Biệt thự',OTHER:'Khác'}],['name','Tên tài sản'],['address','Địa chỉ tài sản'],['area','Diện tích (m²)','decimal'],['value','Giá trị ước tính (₫)','money'],['ownership','Tình trạng sở hữu'],['legal','Tình trạng pháp lý']],
  HOUSE_CERTIFICATE:[['certificate','Số giấy chứng nhận'],['parcel','Thông tin thửa đất'],['transferContract','Số hợp đồng chuyển nhượng']],
  HOUSE_DEVELOPER:[['project','Tên dự án'],['developer','Chủ đầu tư'],['unit','Mã căn'],['saleContract','Số hợp đồng mua bán'],['contractValue','Giá trị hợp đồng (₫)','money'],['paid','Số tiền đã thanh toán (₫)','money'],['paymentProgress','Tiến độ thanh toán']]
};
const rowsFor=(group,type)=>[...schemas[group],...(group==='property'?schemas[type]||[]:[])];
const numeric=['money','decimal','integer'];
const endpoint=id=>`/applications/${seg(id)}`;
const path=id=>`applications/${seg(id)}`;
const claimable=(app,user)=>app.status==='PENDING_REVIEW' && (app.assignedTo==null || same(app.assignedTo?.id??app.assignedTo,user.id));
const inline='<p class="form-error" role="alert" hidden></p>';
const updater= (ctx,id,action,body) => ctx.api(`${endpoint(id)}/${action}`,'POST',body);
const stages=['Lập hồ sơ','Đánh giá sơ bộ','Thẩm định','Phát hành báo cáo','Hoàn tất'];
const stageOf={DRAFT:0,VALIDATION_REQUIRED:0,PENDING_ASSESSMENT:1,ASSESSING:1,PRECHECK_PASSED:1,PRECHECK_FAILED:1,PRECHECK_INCOMPLETE:1,PENDING_REVIEW:2,UNDER_REVIEW:2,SUPPLEMENT_REQUIRED:2,RESUBMITTED:2,PENDING_REPORT:3,COMPLETED:4};
const attention=['VALIDATION_REQUIRED','PRECHECK_FAILED','PRECHECK_INCOMPLETE','SUPPLEMENT_REQUIRED'];
const hints={
  CUSTOMER:{DRAFT:'Điền đủ 4 nhóm thông tin, tải giấy tờ bắt buộc rồi nộp hồ sơ.',VALIDATION_REQUIRED:'Hoàn thiện các mục còn thiếu ở thẻ Kiểm tra và nộp.',PRECHECK_PASSED:'Hồ sơ đạt sơ bộ. Xác nhận tiếp tục để chuyển cho thẩm định viên.',PRECHECK_FAILED:'Xem gợi ý phương án vay ở thẻ Kết quả sơ bộ, điều chỉnh rồi nộp lại.',PRECHECK_INCOMPLETE:'Bổ sung dữ liệu tài chính còn thiếu rồi nộp lại.',PENDING_REVIEW:'Hồ sơ đang chờ thẩm định viên tiếp nhận.',UNDER_REVIEW:'Thẩm định viên đang đối chiếu hồ sơ của bạn.',SUPPLEMENT_REQUIRED:'Bổ sung đúng các mục được yêu cầu rồi chọn Nộp bổ sung.',RESUBMITTED:'Thẩm định viên đang kiểm tra phần bổ sung.',PENDING_REPORT:'Kết quả đã được xác nhận và đang chờ phát hành báo cáo.',COMPLETED:'Báo cáo đã phát hành. Tải báo cáo và liên hệ ngân hàng cho bước tiếp theo.'},
  APPRAISER:{PENDING_REVIEW:'Tiếp nhận hồ sơ để bắt đầu thẩm định.',UNDER_REVIEW:'Kiểm tra giấy tờ, chấm 5 mục chuyên môn rồi xác nhận kết quả.',SUPPLEMENT_REQUIRED:'Đang chờ khách hàng bổ sung.',RESUBMITTED:'Khách hàng đã nộp bổ sung. Kiểm tra lại các mục được yêu cầu.',PENDING_REPORT:'Phát hành báo cáo để gửi kết quả cho khách hàng.',COMPLETED:'Hồ sơ đã hoàn tất.'},
};
const todoStates={CUSTOMER:['DRAFT','VALIDATION_REQUIRED','PRECHECK_PASSED','PRECHECK_FAILED','PRECHECK_INCOMPLETE','SUPPLEMENT_REQUIRED'],APPRAISER:['UNDER_REVIEW','RESUBMITTED','PENDING_REPORT']};
function tracker(a,role) {
  const at=stageOf[a.status]??0, done=i=>i<at||a.status==='COMPLETED', hint=hints[role]?.[a.status];
  return `<section class="panel tracker" aria-label="Tiến trình hồ sơ"><ol>${stages.map((name,i)=>`<li class="${done(i)?'done':i===at?(attention.includes(a.status)?'warn':'current'):''}"${i===at?' aria-current="step"':''}><span>${done(i)?icon('check'):i+1}</span>${esc(name)}</li>`).join('')}</ol>${hint?`<p>${icon('arrow')}${esc(hint)}</p>`:''}</section>`;
}
const radios=(name,map,value,attrs='')=>`<div class="segmented" role="radiogroup">${Object.entries(map).map(([k,v])=>`<label><input type="radio" name="${esc(name)}" value="${esc(k)}"${same(k,value)?' checked':''} ${attrs}><span>${esc(v)}</span></label>`).join('')}</div>`;

function appRows(items,ctx) {
  const staff=ctx.user.role!=='CUSTOMER', appraiser=ctx.user.role==='APPRAISER';
  return table(['Hồ sơ vay',...(staff?['Khách hàng']:[]),'Số tiền đề nghị','Thời hạn','Trạng thái','Cập nhật','Thao tác'],items.map(a=>[
    `<div class="table-name"><span class="tile blue">${icon('file')}</span><div><strong>${esc(a.code)}</strong><small>${esc(types[a.type]||a.type)}</small></div></div>`,...(staff?[esc(a.customerName||'—')]:[]),`<strong class="nowrap">${money(a.loanAmount)}</strong>`,number(a.months,' tháng'),badge(a.status),date(a.updatedAt||a.createdAt),appraiser&&ctx.can('APPLICATION_REVIEW')&&claimable(a,ctx.user)?button('Tiếp nhận','secondary small',`data-claim="${esc(a.id)}"`):link(path(a.id),'Chi tiết','arrow','quiet small')]),'Không tìm thấy hồ sơ');
}
function bindClaim(ctx) {
  ctx.root.addEventListener('click',e=>{
    const b=e.target.closest('[data-claim]');
    if(b&&confirm('Tiếp nhận hồ sơ này để thẩm định?'))ctx.run(b,()=>updater(ctx,b.dataset.claim,'claim'),'Đã tiếp nhận hồ sơ.',()=>ctx.go(path(b.dataset.claim)));
  });
}
export function applicationList(items,ctx) {
  const role=ctx.user.role, staff=role!=='CUSTOMER', status=ctx.query.get('status');
  const title=role==='ADMIN'?'Hồ sơ vay':staff?(states[status]||'Hồ sơ thẩm định'):'Hồ sơ của tôi';
  const desc=role==='ADMIN'?'Xem toàn bộ hồ sơ ở chế độ chỉ đọc, thông tin định danh đã được che bớt.':staff?'Theo dõi hàng đợi, hồ sơ đang xử lý và báo cáo đã phát hành.':'Tìm kiếm và theo dõi tiến độ hồ sơ vay mua nhà.';
  return {html:heading(title,desc,staff||!ctx.can('APPLICATION_SUBMIT')?'':link('new','Tạo hồ sơ vay','plus','primary'))+
    panel('Danh sách hồ sơ',`<form data-filter class="filters">${input('q','Tìm kiếm','type="search" placeholder="Mã hồ sơ, tên khách hàng…"')}${select('status','Trạng thái',states,status,'Tất cả trạng thái')}${select('type','Loại nhà',types,'','Tất cả loại nhà')}${input('from','Cập nhật từ ngày','type="date"')}${select('sort','Sắp xếp',{new:'Mới nhất',old:'Cũ nhất'},'new','')}</form><div data-list></div><div class="pager" data-pager></div>`),bind(){
      listControl(ctx.root,items,(list,f)=>newest(list.filter(a=>matches(f.q,a.code,a.customerName)&&(!f.status||a.status===f.status)&&(!f.type||a.type===f.type)&&(!f.from||(a.updatedAt||a.createdAt||'').slice(0,10)>=f.from)),'updatedAt',f.sort==='old'),list=>appRows(list,ctx));
      if(role==='APPRAISER')bindClaim(ctx);
    }};
}
export function loanDashboard(items,ctx) {
  const staff=ctx.user.role==='APPRAISER', count=(...s)=>items.filter(a=>s.includes(a.status)).length;
  const cards=staff?[['Chờ tiếp nhận',count('PENDING_REVIEW'),'clock','blue','applications?status=PENDING_REVIEW'],['Đang xử lý',count('UNDER_REVIEW','RESUBMITTED'),'file','indigo','applications?status=UNDER_REVIEW'],['Chờ bổ sung',count('SUPPLEMENT_REQUIRED'),'plus','amber','applications?status=SUPPLEMENT_REQUIRED'],['Chờ tổng hợp báo cáo',count('PENDING_REPORT'),'download','blue','applications?status=PENDING_REPORT'],['Hoàn tất',count('COMPLETED'),'check','green','applications?status=COMPLETED']]:[['Tổng hồ sơ',items.length,'file','blue','applications'],['Bản nháp',count(...drafts),'clock','indigo','applications?status=DRAFT'],['Cần bổ sung',count('SUPPLEMENT_REQUIRED'),'plus','amber','applications?status=SUPPLEMENT_REQUIRED'],['Hoàn tất',count('COMPLETED'),'check','green','applications?status=COMPLETED']];
  const summary=Object.keys(states).map(s=>[s,count(s)]).filter(([,n])=>n).sort((a,b)=>b[1]-a[1]);
  const role=ctx.user.role, todo=newest(items.filter(a=>todoStates[role]?.includes(a.status)&&(role==='CUSTOMER'||same(a.assignedTo,ctx.user.id)||a.assignedTo==null)),'updatedAt').slice(0,5);
  const todoPanel=panel('Việc cần làm',todo.length?`<div class="todo-list">${todo.map(a=>`<article class="todo"><span class="tile ${attention.includes(a.status)?'amber':'blue'}">${icon(attention.includes(a.status)?'clock':'arrow')}</span><div><strong>${esc(a.code)}</strong><p>${esc(hints[role][a.status])}</p></div>${badge(a.status)}${link(path(a.id),'Thực hiện','arrow','secondary small')}</article>`).join('')}</div>`:empty('Không có việc cần làm','Các hồ sơ cần bạn thao tác sẽ hiện ở đây.','check'),'',`${todo.length} hồ sơ cần thao tác`);
  return {html:heading('Tổng quan',staff?'Không gian tiếp nhận và thẩm định hồ sơ vay mua nhà.':'Quản lý hồ sơ vay mua nhà và theo dõi những việc cần làm.',`<span class="date-chip">${icon('clock')}${date(Date.now())}</span>`)+
    `<section class="hero"><div class="hero-copy"><div class="overline"><i></i> ${staff?'TRUNG TÂM THẨM ĐỊNH':'HÀNH TRÌNH VỀ NHÀ MỚI'}</div><h2>Xin chào, ${esc(ctx.user.name||ctx.user.username)}</h2><p>${staff?'Tiếp nhận hồ sơ đã đạt sơ bộ, đối chiếu tài liệu và ghi nhận kết quả tiền thẩm định.':'Bắt đầu từ một hồ sơ, theo dõi từng bước và nắm rõ kết quả tiền thẩm định của bạn.'}</p>${staff?link('applications?status=PENDING_REVIEW','Mở hàng đợi','arrow','hero-btn'):link('new','Tạo hồ sơ vay','plus','hero-btn')}</div><img src="/blueprint.svg" alt=""></section>`+
    kpis(cards)+todoPanel+panel(staff?'Hồ sơ gần đây':'Hồ sơ của bạn',appRows(newest(items,'updatedAt').slice(0,5),ctx),link('applications','Xem tất cả','arrow','quiet'),'Các hồ sơ có cập nhật mới nhất.')+
    panel('Phân bố trạng thái',summary.length?`<div class="bars">${summary.map(([s,n])=>`<div><a href="#/applications?status=${s}">${esc(states[s])}</a><meter min="0" max="${items.length}" value="${n}" aria-label="${esc(states[s])}"></meter><strong>${number(n)}</strong></div>`).join('')}</div>`:empty('Chưa có hồ sơ để thống kê')),bind(){if(staff)bindClaim(ctx);}};
}
export function newApplication(loanTypes,ctx) {
  return {html:heading('Tạo hồ sơ vay','Bắt đầu bằng cách chọn loại nhà bạn dự định mua.',link('applications','Về danh sách','back'),'BƯỚC 1 / 6')+panel('Chọn loại hồ sơ',loanTypes.length?`<form id="new-loan" class="stack padded">${inline}<div class="type-grid">${loanTypes.map(t=>`<label class="type-card"><input type="radio" name="type" value="${esc(t.code)}" required><span class="tile blue">${icon(t.code==='HOUSE_CERTIFICATE'?'house':'file')}</span><strong>${esc(t.name)}</strong><small>${esc(t.description)}</small></label>`).join('')}</div><div class="actions">${button('Tạo bản nháp','primary','type="submit"','arrow')}</div></form>`:empty('Tạm ngừng nhận hồ sơ mới','Hiện chưa có loại hồ sơ nào đang mở. Vui lòng quay lại sau.')),bind(){
    const form=ctx.root.querySelector('form');if(!form)return;
    form.onsubmit=e=>{e.preventDefault();const data=formValues(e.currentTarget);ctx.run(e.submitter,()=>ctx.api('/applications','POST',data),'Đã tạo hồ sơ nháp.',result=>{const id=result.application?.id??result.id;return ctx.go(id!=null?`${path(id)}/personal`:'applications');});};
  }};
}
function field(name,title,kind,extra,value,disabled) {
  const attrs=`${disabled?'disabled':''} ${extra||''}`;
  if(typeof kind==='object')return select(name,title,kind,value,'Chọn một mục',attrs);
  if(numeric.includes(kind))return input(name,title,`type="number" min="0" step="${kind==='integer'?'1':'0.01'}" ${attrs.replace(/min="1"/,'').trim()}`.replace('min="0"',extra?.includes('min="1"')?'min="1"':'min="0"'),value);
  return input(name,title,`type="${kind||'text'}" ${attrs}`,kind==='date'?String(value??'').slice(0,10):value);
}
function displayValue(value,kind) {
  if(typeof kind==='object')return Object.hasOwn(kind,value)?kind[value]:value;
  if(kind==='money')return money(value);
  if(kind==='date')return date(value);
  if(kind==='decimal'||kind==='integer')return number(value);
  return value;
}
function validationView(result,names) {
  const v=result.validation??result;
  const problems=[...arr(v.missingFields??v.missing_fields),...arr(v.missingDocuments??v.missing_documents).map(x=>typeof x==='string'?`document.${x}`:x),...arr(v.validationErrors??v.validation_errors??v.errors??v.issues)];
  const warnings=arr(v.warnings);
  const valid=v.valid??v.isValid??v.is_valid??v.ok;
  const text=(item)=>typeof item==='object'&&item?`${names[item.key||item.field]||item.key||item.field||''} ${item.message||item.reason||item.error||item.code||''}`.trim():names[item]||item;
  return `<div class="callout ${valid===false||problems.length?'warning':''}"><strong>${valid===false||problems.length?'Hồ sơ cần hoàn thiện':valid===true?'Hồ sơ đã qua kiểm tra':'Đã thực hiện kiểm tra. Xem trạng thái hồ sơ và danh mục giấy tờ.'}</strong>${problems.length||warnings.length?`<ul>${[...problems,...warnings].map(p=>`<li>${esc(text(p))}</li>`).join('')}</ul>`:''}</div>`;
}
const criteriaNames={DTI_MAX:['DTI tối đa','%'],LTV_MAX:['LTV tối đa','%'],EQUITY_MIN:['Vốn tự có tối thiểu','%'],TERM_MAX:['Thời hạn tối đa',' tháng'],CASHFLOW_MIN:['Dòng tiền tối thiểu',' ₫'],DSR_MAX:['DSR tối đa','%'],AGE_MAX:['Tuổi khi hết hạn vay tối đa',' tuổi']};
// Bullet gauge: the shaded band is the allowed range, so "at most" and "at least" criteria read the same way.
function gauge(c) {
  if(c.value==null||c.threshold==null)return '';
  const [,unit]=criteriaNames[c.code]||[c.code,''], ok=c.outcome==='PASSED', atMost=c.operator==='LTE', gap=Math.abs(c.value-c.threshold);
  const amount=unit===' ₫'?money(gap):number(Math.round(gap*100)/100,unit==='%'?' điểm %':unit);
  const note=`<small class="gap ${ok?'ok':'bad'}">${esc(atMost?`${ok?'Còn cách':'Vượt'} mức tối đa ${amount}`:`${ok?'Cao hơn':'Thấp hơn'} mức tối thiểu ${amount}`)}</small>`;
  if(unit===' ₫'||!(c.threshold>0))return note;
  const scale=Math.max(c.value,c.threshold)*1.25, at=v=>Math.max(0,Math.min(100,v/scale*100)).toFixed(1), t=at(c.threshold);
  return `<div class="gauge ${ok?'ok':'bad'}" aria-hidden="true"><s style="${atMost?`left:0;width:${t}%`:`left:${t}%;right:0`}"></s><i style="width:${at(c.value)}%"></i><b style="left:${t}%"></b></div>${note}`;
}
function precheckView(p) {
  if(!p)return empty('Chưa có kết quả sơ bộ','Kết quả sẽ hiển thị sau khi hệ thống đánh giá hồ sơ đã nộp.');
  const metrics={income:['Tổng thu nhập / tháng'],available:['Thu nhập khả dụng / tháng'],emi:['Trả góp dự kiến (EMI) / tháng'],cashflow:['Dòng tiền còn lại / tháng'],dti:['Tỷ lệ nợ / thu nhập (DTI)','%'],ltv:['Tỷ lệ vay / tài sản (LTV)','%'],equity:['Tỷ lệ vốn tự có','%'],dsr:['Chi trả nợ / thu nhập sau chi phí (DSR)','%'],ageAtEnd:['Tuổi khi hết hạn vay',' tuổi']};
  const failed=new Set(arr(p.criteria).filter(c=>c.outcome!=='PASSED').map(c=>({DTI_MAX:'dti',LTV_MAX:'ltv',EQUITY_MIN:'equity',CASHFLOW_MIN:'cashflow',DSR_MAX:'dsr',AGE_MAX:'ageAtEnd'})[c.code]));
  const ops={LTE:'≤',GTE:'≥',LT:'<',GT:'>',EQ:'=',NEQ:'≠'};
  const s=p.suggestion, limits={ltv:'theo LTV',dti:'theo DTI',cashflow:'theo dòng tiền',dsr:'theo DSR'};
  const advice=s?`<div class="callout ${p.outcome==='PASSED'?'':'warning'} stack"><strong>${p.outcome==='PASSED'?'Hạn mức tham khảo':'Gợi ý điều chỉnh phương án vay'}</strong><p>Với thời hạn và lãi suất giả định hiện tại, số tiền vay tối đa để đạt các ngưỡng là <b>${money(s.maxLoan)}</b>. Vốn tự có tối thiểu theo giá nhà là <b>${money(s.minEquity)}</b>.</p><div class="chips">${Object.entries(s.limits||{}).map(([k,v])=>`<span>${esc(limits[k]||k)}: ${money(v)}</span>`).join('')}</div></div>`:'';
  const years=arr(p.schedule), interest=years.reduce((n,y)=>n+(y.interest||0),0);
  const plan=years.length?`<details class="schedule"><summary>${icon('list')}Lịch trả nợ dự kiến theo năm · tổng lãi ${money(interest)}</summary>${table(['Năm','Trả gốc','Trả lãi','Dư nợ cuối năm'],years.map(y=>[number(y.year),money(y.principal),money(y.interest),money(y.balance)]))}</details>`:'';
  return `<div class="padded stack"><div class="actions"><strong>Kết quả hệ thống</strong>${badge(p.outcome)}<small>Lãi suất giả định ${number(p.annualRate,'%/năm')} · bộ tiêu chí phiên bản ${esc(p.criteriaVersion??'—')}</small></div><div class="metric-grid">${Object.entries(metrics).filter(([k])=>p.metrics?.[k]!=null||k!=='dsr').map(([k,[title,unit]])=>`<div class="metric ${failed.has(k)?'bad':''}"><span>${esc(title)}</span><strong>${unit?number(p.metrics?.[k],unit):money(p.metrics?.[k])}</strong></div>`).join('')}</div>${arr(p.warnings).length?`<p class="callout warning">${arr(p.warnings).map(esc).join(' ')}</p>`:''}${advice}</div>`+table(['Tiêu chí','Giá trị ghi nhận','Ngưỡng','So với ngưỡng','Kết quả'],arr(p.criteria).map(c=>{const [title,unit]=criteriaNames[c.code]||[c.code,''];return [esc(title),number(c.value,unit),`${esc(ops[c.operator]||c.operator)} ${number(c.threshold,unit)}`,gauge(c),badge(c.outcome)];}),'Chưa có đối chiếu tiêu chí')+plan;
}
function reviewSummary(review) {
  return `<div class="padded stack">${details([['Kết luận',label(review.outcome)],['Giá trị tài sản thẩm định',review.appraisedValue?money(review.appraisedValue):'—'],['LTV theo giá trị thẩm định',number(review.appraisedLtv,'%')],['Nhận xét',review.note],['Căn cứ khác biệt',review.overrideReason]])}</div>`+table(['Mục đánh giá','Kết quả','Nhận xét','Người đánh giá','Thời điểm'],Object.entries(areaNames).map(([k,t])=>{const x=review.areas?.[k];return [esc(t),badge(x?.status||'NOT_CHECKED'),esc(x?.note||'—'),esc(x?.by||'—'),date(x?.at,true)];}));
}
function nextStepPanel(a,base) {
  const eligible=a.review?.outcome==='ELIGIBLE', originals=arr(a.checklist).filter(c=>c.required);
  const extra=eligible?(originals.length?`<strong>Giấy tờ cần mang bản gốc</strong><ul>${originals.map(c=>`<li>${esc(c.label||c.code)}</li>`).join('')}</ul>`:''):
    `<p>Các chỉ số chưa đạt và gợi ý điều chỉnh phương án vay nằm ở thẻ Kết quả sơ bộ.</p><div class="actions">${link(`${base}/precheck`,'Xem chỉ số chưa đạt','arrow','secondary')}</div>`;
  return panel('Hướng dẫn bước tiếp theo',`<div class="padded stack"><p>${esc(a.report?.nextStep)}</p>${extra}</div>`);
}
export function applicationDetail(a,ctx) {
  if(!a)return {html:heading('Không tìm thấy hồ sơ')};
  const role=ctx.user.role, staff=role==='APPRAISER', own=role==='CUSTOMER', viewer=role==='ADMIN', editor=own&&ctx.can('APPLICATION_SUBMIT'), downloads=ctx.can('DOCUMENT_DOWNLOAD'), base=path(a.id), apiBase=endpoint(a.id);
  const draft=editor&&drafts.includes(a.status), adding=editor&&a.status==='SUPPLEMENT_REQUIRED';
  const assigned=same(a.assignedTo?.id??a.assignedTo,ctx.user.id);
  const queued=staff&&a.status==='PENDING_REVIEW'&&!assigned;
  const reviewing=staff&&assigned&&ctx.can('APPLICATION_REVIEW')&&['UNDER_REVIEW','RESUBMITTED'].includes(a.status), publishing=staff&&assigned&&ctx.can('REPORT_PUBLISH')&&a.status==='PENDING_REPORT';
  const checklist=arr(a.checklist), docs=arr(a.documents), requests=arr(a.supplement?.items);
  const requiredKeys=new Set(requests.map(i=>i.key));
  const allowed=key=>draft||(adding&&requiredKeys.has(key));
  const editable=draft||adding;
  const uploadItems=[...checklist,...requests.filter(r=>r.key?.startsWith('document.')&&!checklist.some(c=>`document.${c.code}`===r.key)).map(r=>({code:r.key.slice(9),label:r.key.slice(9),required:true}))];
  const names=Object.fromEntries([...Object.keys(groups).flatMap(g=>rowsFor(g,a.type).map(([key,title])=>[`${g}.${key}`,`${groups[g]} · ${title}`])),...uploadItems.map(c=>[`document.${c.code}`,`Giấy tờ · ${c.label||c.code}`])]);
  const tabs=queued?{overview:'Tổng quan'}:{overview:editable?'Kiểm tra và nộp':'Tổng quan',...groups,documents:'Giấy tờ',precheck:'Kết quả sơ bộ',history:'Lịch sử',...(staff&&assigned||(viewer||own)&&a.review?{review:staff?'Thẩm định':'Kết quả thẩm định'}:{}),...(a.status==='COMPLETED'&&ctx.can('REPORT_DOWNLOAD')?{report:'Báo cáo'}:{})};
  const steps=['personal','loan','finance','property','documents','overview'];
  const stepNumber={personal:2,loan:2,finance:3,property:4,documents:5,overview:6};
  const current=Object.hasOwn(tabs,ctx.tab)?ctx.tab:draft?'personal':'overview';
  const act=(action,text,kind='primary',msg='')=>button(text,kind,`type="button" data-action="${action}" data-confirm="${esc(msg)}"`);
  let body='';
  if(Object.hasOwn(groups,current)) {
    const rows=rowsFor(current,a.type);
    const values=a[current]||{};
    const canEdit=rows.some(([k])=>allowed(`${current}.${k}`));
    const next=steps[steps.indexOf(current)+1];
    body=panel(groups[current],canEdit?`<form id="loan-fields" class="padded stack">${inline}<div class="form-grid">${rows.map(([k,title,kind,extra])=>field(k,title,kind,extra,values[k]??(k==='method'&&draft?'EMI':''),!allowed(`${current}.${k}`))).join('')}</div><div class="actions">${button('Lưu thay đổi','secondary','type="submit" value="save"')}${draft?button('Lưu và tiếp tục','primary','type="submit" value="next"','arrow'):''}</div></form>`:details(rows.map(([k,title,kind])=>[title,displayValue(values[k],kind)])));
    if(next&&draft)body+=`<p class="muted">Hãy lưu thay đổi trước khi chuyển sang bước khác.</p>`;
  } else if(current==='documents') {
    const docFor=c=>docs.find(d=>same(d.id,c.documentId))||docs.find(d=>d.code===c.code&&d.status!=='SUPERSEDED');
    const download=d=>!downloads?'':button('Tải xuống','quiet small',`type="button" data-document="${esc(d.id)}" data-name="${esc(d.name||d.code)}"`,'download');
    body=panel('Danh mục giấy tờ',uploadItems.length?`<div class="doc-list">${uploadItems.map(c=>{const d=docFor(c);return `<article class="doc"><span class="tile blue">${icon('file')}</span><div><strong>${esc(c.label||c.code)}</strong><small>${c.required?'Bắt buộc':'Tùy chọn'}${d?` · ${esc(d.name)}`:''}</small></div><div>${d?badge(d.status):'<span class="badge gray">Chưa tải lên</span>'}</div><div class="actions">${d?download(d):''}${allowed(`document.${c.code}`)?`<form data-upload="${esc(c.code)}" class="upload">${input('file','Chọn tệp',`required type="file" accept=".pdf,.jpg,.jpeg,.png"`)}${button(d?'Thay thế':'Tải lên','secondary small','type="submit"')}</form>`:''}</div></article>`;}).join('')}</div>`:empty('Chưa có giấy tờ áp dụng'),draft?link(`${base}/overview`,'Kiểm tra và nộp','arrow','quiet'):'','PDF, JPG, JPEG hoặc PNG, tối đa 10 MB mỗi tệp.');
    const other=docs.filter(d=>!uploadItems.some(c=>same(docFor(c)?.id,d.id)));
    if(other.length)body+=panel('Tệp khác và phiên bản trước',table(['Tên tệp','Mã','Trạng thái','Tải xuống'],other.map(d=>[esc(d.name),esc(d.code),badge(d.status),download(d)])));
  } else if(current==='precheck')body=panel('Đánh giá tài chính sơ bộ',precheckView(a.precheck),'','Chỉ số tính tự động từ dữ liệu đã nộp, so với bộ tiêu chí mô phỏng đang áp dụng.');
  else if(current==='history')body=panel('Lịch sử trạng thái',timeline(arr(a.history)));
  else if(current==='report')body=panel('Báo cáo tiền thẩm định',`<div class="padded stack">${details([['Mã báo cáo',a.report?.code||a.report?.number],['Kết quả',label(a.report?.outcome||a.review?.outcome)],['Phát hành',date(a.report?.publishedAt??a.report?.issuedAt??a.report?.at,true)],['Nhận xét',a.report?.note||a.review?.note]])}<p class="callout">Báo cáo không phải là quyết định cấp tín dụng hoặc giải ngân.</p><div class="actions">${button('Tải báo cáo PDF','primary','type="button" id="report-download"','download')}</div></div>`)+nextStepPanel(a,base);
  else if(current==='review') {
    const review=a.review||{};
    const checkOptions={PASSED:outcomes.PASSED,FAILED:outcomes.FAILED,NOT_APPLICABLE:outcomes.NOT_APPLICABLE};
    const finalOptions={ELIGIBLE:outcomes.ELIGIBLE,NOT_ELIGIBLE:outcomes.NOT_ELIGIBLE,NEED_MORE_INFORMATION:outcomes.NEED_MORE_INFORMATION};
    const suggested={PASSED:'ELIGIBLE',FAILED:'NOT_ELIGIBLE',INCOMPLETE:'NEED_MORE_INFORMATION'}[a.precheck?.outcome];
    const fileOf=c=>docs.find(d=>d.code===c.code&&d.status!=='SUPERSEDED');
    const docRows=checklist.map(c=>[`<strong>${esc(c.label||c.code)}</strong><small>${c.required?'Bắt buộc':'Tùy chọn'}</small>`,fileOf(c)&&downloads?button('Xem tệp','quiet small',`type="button" data-document="${esc(fileOf(c).id)}" data-name="${esc(fileOf(c).name)}"`,'download'):'<span class="badge gray">Chưa tải lên</span>',radios(`check.${c.code}`,checkOptions,review.checks?.[c.code],c.required?'required':'')]);
    const areaCards=Object.entries(areaNames).map(([k,t])=>{const x=review.areas?.[k];return `<fieldset class="area"><legend>${esc(t)}</legend>${radios(`area.${k}`,areaStates,x?.status||'NOT_CHECKED')}${textarea(`areaNote.${k}`,'Nhận xét','maxlength="1000" rows="2"',x?.note)}${x?.by?`<small>Cập nhật bởi ${esc(x.by)} · ${date(x.at,true)}</small>`:''}</fieldset>`;}).join('');
    const form=`<form id="review-form" class="stack">${inline}
      <div class="review-step"><h3><span class="step">1</span>Kiểm tra giấy tờ</h3>${table(['Giấy tờ','Tệp','Kết quả kiểm tra'],docRows,'Chưa có giấy tờ')}</div>
      <div class="review-step"><h3><span class="step">2</span>Đánh giá chuyên môn</h3><p class="muted">Mục không đạt hoặc cần bổ sung phải có nhận xét. Cần đánh giá đủ 5 mục trước khi xác nhận kết quả.</p><div class="area-grid">${areaCards}</div></div>
      <div class="review-step"><h3><span class="step">3</span>Giá trị tài sản bảo đảm</h3><div class="form-grid">${input('appraisedValue','Giá trị theo thẩm định viên (₫)','type="number" min="1" step="1"',review.appraisedValue)}<div class="metric"><span>Giá trị khách khai · LTV theo giá trị thẩm định</span><strong>${money(a.property?.value)} · <output id="appraised-ltv">${number(review.appraisedLtv,'%')}</output></strong></div></div></div>
      <div class="review-step"><h3><span class="step">4</span>Kết luận</h3><p class="callout">Kết quả hệ thống: ${badge(a.precheck?.outcome)} Kết luận tương ứng: <strong>${esc(label(suggested)||'—')}</strong>. Nếu chọn khác, hãy ghi căn cứ.</p><div class="form-grid">${select('outcome','Kết luận tiền thẩm định',finalOptions,review.outcome,'Chọn kết luận','required')}${textarea('overrideReason','Căn cứ nếu kết luận khác kết quả hệ thống','',review.overrideReason)}</div>${textarea('note','Nhận xét chung','required',review.note)}</div>
      <div class="actions">${button('Lưu đánh giá','primary','type="submit"','check')}</div></form>`;
    body=panel('Đánh giá của thẩm định viên',reviewing?`<div class="padded">${form}</div>`:review.outcome?reviewSummary(review):empty('Chưa có đánh giá'),
      reviewing&&review.outcome?act('finalize','Xác nhận kết quả','secondary','Xác nhận kết quả đã lưu và khóa đánh giá?'):publishing?act('publish','Phát hành báo cáo','primary','Phát hành báo cáo tiền thẩm định cho khách hàng?'):'');
    if(reviewing)body+=panel('Yêu cầu khách hàng bổ sung',`<form id="supplement-form" class="padded stack">${inline}<div id="supplement-items" class="stack"></div><div class="form-grid">${textarea('note','Hướng dẫn chung')}${input('dueDate','Hạn bổ sung (không bắt buộc)',`type="date" min="${new Date().toLocaleDateString('sv-SE')}"`)}</div><div class="actions">${button('Thêm mục','secondary','type="button" id="add-item"','plus')}${button('Gửi yêu cầu bổ sung','primary','type="submit"')}</div></form>`,'','Chỉ chọn những trường hoặc giấy tờ cần sửa; ghi rõ lý do cho từng mục.');
  } else {
    const stepsSummary=queued?[]:[['personal','Khách hàng',a.personal?.name],['loan','Số tiền vay',money(a.loan?.amount)],['finance','Nguồn thu nhập',displayValue(a.finance?.source,schemas.finance[0][2])],['property','Tài sản',a.property?.name],['documents','Giấy tờ bắt buộc',`${checklist.filter(c=>c.required&&(c.documentId!=null||docs.some(d=>d.code===c.code&&d.status!=='SUPERSEDED'))).length} / ${checklist.filter(c=>c.required).length}`]];
    let actions='';
    if(draft)actions=act('validate','Kiểm tra hồ sơ','secondary')+act('submit','Nộp hồ sơ','primary','Nộp hồ sơ để hệ thống đánh giá sơ bộ?');
    if(adding)actions=act('resubmit','Nộp bổ sung','primary','Nộp các thông tin và giấy tờ đã lưu để thẩm định viên kiểm tra lại?');
    if(editor&&a.status==='PRECHECK_PASSED')actions=act('continue','Xác nhận tiếp tục','primary','Chuyển hồ sơ sang hàng đợi thẩm định?');
    if(editor&&['PRECHECK_FAILED','PRECHECK_INCOMPLETE'].includes(a.status))actions=act('revise','Điều chỉnh hồ sơ');
    if(staff&&ctx.can('APPLICATION_REVIEW')&&claimable(a,ctx.user))actions=act('claim','Tiếp nhận hồ sơ','primary','Tiếp nhận hồ sơ này để thẩm định?');
    if(reviewing)actions=link(`${base}/review`,'Mở phiếu đánh giá','arrow','primary');
    if(publishing)actions=act('publish','Phát hành báo cáo','primary','Phát hành báo cáo tiền thẩm định cho khách hàng?');
    if(a.status==='COMPLETED'&&ctx.can('REPORT_DOWNLOAD'))actions=link(`${base}/report`,'Xem báo cáo','download','primary');
    if(viewer&&a.status!=='COMPLETED')actions='';
    body=panel('Tóm tắt hồ sơ',`<div class="padded stack">${details([['Loại hồ sơ',types[a.type]||a.type],['Mã hồ sơ',a.code],['Phiên bản',a.version]])}${stepsSummary.length?`<div class="summary-list">${stepsSummary.map(([s,k,v])=>`<div><span>${esc(k)}</span><strong>${esc(v||'—')}</strong>${link(`${base}/${s}`,'Xem','arrow','quiet small')}</div>`).join('')}</div>`:''}<div id="validation-result" role="status"></div>${actions?`<div class="actions">${actions}</div>`:''}</div>`);
    if(a.precheck&&!queued)body+=panel('Kết quả tiền thẩm định sơ bộ',precheckView(a.precheck));
  }
  if(requests.length&&!queued)body=`<section class="callout warning stack"><strong>${adding?'Nội dung cần bổ sung':'Yêu cầu bổ sung'}${a.supplement.due?` · hạn ${date(a.supplement.due)}`:''}</strong>${a.supplement.note?`<p class="preline">${esc(a.supplement.note)}</p>`:''}<ul>${requests.map(i=>{const target=i.key?.startsWith('document.')?'documents':i.key?.split('.')[0];return `<li>${esc(names[i.key]||i.key)}: ${esc(i.reason)} ${adding&&(target==='documents'||Object.hasOwn(groups,target))?link(`${base}/${target}`,'Bổ sung','arrow','quiet small'):''}</li>`;}).join('')}</ul></section>`+body;
  return {html:link('applications','Danh sách hồ sơ','back','quiet')+heading(a.code||'Chi tiết hồ sơ',types[a.type]||a.type,`<span id="loan-status">${badge(a.status)}</span>`,draft&&stepNumber[current]?`BƯỚC ${stepNumber[current]} / 6`:'CHI TIẾT HỒ SƠ')+
    (queued?'':tracker(a,role))+`<nav class="tabs" aria-label="Các mục hồ sơ">${Object.entries(draft?Object.fromEntries([...steps,...Object.keys(tabs).filter(k=>!steps.includes(k))].map(k=>[k,tabs[k]])):tabs).map(([key,text])=>`<a href="#/${base}/${key}" ${key===current?'aria-current="page"':''}>${draft&&stepNumber[key]?`<span class="step">${stepNumber[key]}</span>`:''}${esc(text)}</a>`).join('')}</nav>${body}`,bind(){
      const root=ctx.root;
      const form=root.querySelector('#loan-fields');
      if(form) {
        let dirty=false;
        form.addEventListener('input',()=>{dirty=true;});
        root.querySelector('.tabs').addEventListener('click',e=>{const target=e.target.closest('a');if(dirty&&target&&target.getAttribute('aria-current')!=='page'&&!confirm('Rời bước này mà chưa lưu thay đổi?'))e.preventDefault();});
        form.onsubmit=e=>{
          e.preventDefault();const values=formValues(form), patch={};
          for(const [k,,kind] of rowsFor(current,a.type))if(Object.hasOwn(values,k)) {
            const previous=a[current]?.[k]; const raw=values[k];
            if(raw===String(previous??''))continue;
            patch[k]=raw===''?null:numeric.includes(kind)?Number(raw):raw;
          }
          ctx.run(e.submitter,()=>Object.keys(patch).length?ctx.api(apiBase,'PATCH',{version:a.version,[current]:patch}):Promise.resolve(),'Đã lưu thay đổi.',()=>{dirty=false;return e.submitter?.value==='next'?ctx.go(`${base}/${steps[steps.indexOf(current)+1]}`):ctx.refresh();});
        };
      }
      root.querySelectorAll('[data-upload]').forEach(form=>form.onsubmit=e=>{e.preventDefault();const f=new FormData(form), file=f.get('file');if(!file?.size||file.size>10*1024*1024||!/\.(pdf|jpe?g|png)$/i.test(file.name)){ctx.announce('Chọn tệp PDF, JPG hoặc PNG từ 1 byte đến 10 MB.',true);return;}f.append('code',form.dataset.upload);ctx.run(e.submitter,()=>ctx.api(`${apiBase}/documents`,'POST',f),'Đã tải giấy tờ lên.');});
      root.querySelectorAll('[data-document]').forEach(b=>b.onclick=()=>ctx.run(b,()=>ctx.download(`${apiBase}/documents/${seg(b.dataset.document)}`,b.dataset.name),'',()=>{}));
      const download=root.querySelector('#report-download');if(download)download.onclick=()=>ctx.run(download,()=>ctx.download(`${apiBase}/report`,`${a.code||'bao-cao'}.pdf`),'',()=>{});
      let activeVersion=a.version;
      root.querySelectorAll('[data-action]').forEach(b=>b.onclick=()=>{
        const {action,confirm:prompt}=b.dataset;if(prompt&&!confirm(prompt))return;
        const validation=root.querySelector('#validation-result');
        const work=()=>updater(ctx,a.id,action,['validate','submit'].includes(action)?{version:activeVersion}:undefined);
        if(['validate','submit','resubmit'].includes(action))ctx.run(b,async()=>{
          try{return await work();}catch(err){if(err.data&&[400,422].includes(err.status))validation.innerHTML=validationView({...err.data,valid:false,issues:err.data.issues??[err.message]},names);throw err;}
        },'',result=>{
          const v=result.validation??result;
          if(result.application?.status)root.querySelector('#loan-status').innerHTML=badge(result.application.status);
          activeVersion=result.application?.version??activeVersion;
          if(action==='validate'||(v.valid??v.isValid??v.is_valid)===false){validation.innerHTML=validationView(result,names);return;}
          ctx.announce(action==='resubmit'?'Đã nộp bổ sung.':'Đã nộp hồ sơ.');
          return ctx.go(`${base}/overview`);
        });
        else ctx.run(b,work,'Đã cập nhật hồ sơ.',()=>ctx.go(`${base}/${action==='revise'?'personal':action==='publish'?'report':'overview'}`));
      });
      const reviewForm=root.querySelector('#review-form');
      if(reviewForm){
        reviewForm.querySelector('[name="outcome"]').onchange=()=>{const suggested={PASSED:'ELIGIBLE',FAILED:'NOT_ELIGIBLE',INCOMPLETE:'NEED_MORE_INFORMATION'}[a.precheck?.outcome];reviewForm.elements.overrideReason.required=Boolean(suggested&&reviewForm.elements.outcome.value&&reviewForm.elements.outcome.value!==suggested);};
        reviewForm.querySelector('[name="outcome"]').onchange();
        const value=reviewForm.elements.appraisedValue, ltv=reviewForm.querySelector('#appraised-ltv');
        value.oninput=()=>{const v=Number(value.value);ltv.textContent=v>0&&a.loan?.amount?number(Math.round(a.loan.amount/v*1e6)/1e4,'%'):'—';};
        reviewForm.addEventListener('change',e=>{const m=/^area\.(.+)$/.exec(e.target.name||'');if(m)reviewForm.elements[`areaNote.${m[1]}`].required=['FAILED','NEED_MORE'].includes(e.target.value);});
        reviewForm.onsubmit=e=>{e.preventDefault();const f=formValues(reviewForm), pick=prefix=>Object.fromEntries(Object.entries(f).filter(([k,v])=>k.startsWith(prefix)&&v).map(([k,v])=>[k.slice(prefix.length),v]));
          const notes=pick('areaNote.'), areas=Object.fromEntries(Object.keys(areaNames).map(k=>[k,{status:f[`area.${k}`]||'NOT_CHECKED',note:notes[k]||''}]));
          ctx.run(e.submitter,()=>updater(ctx,a.id,'review',{checks:pick('check.'),areas,appraisedValue:f.appraisedValue||null,outcome:f.outcome,note:f.note,overrideReason:f.overrideReason}),'Đã lưu đánh giá.');};
      }
      const supplement=root.querySelector('#supplement-form');
      if(supplement) {
        const list=supplement.querySelector('#supplement-items');
        function add() { const row=document.createElement('div');row.className='supp-row';row.innerHTML=select('key','Mục cần bổ sung',names,'','Chọn trường hoặc giấy tờ','required')+input('reason','Lý do','required maxlength="500"')+button('Bỏ mục','quiet small','type="button"');row.querySelector('button').onclick=()=>{if(list.children.length>1)row.remove();else row.querySelector('select').focus();};list.append(row);return row; }
        add();supplement.querySelector('#add-item').onclick=()=>add().querySelector('select').focus();
        supplement.onsubmit=e=>{e.preventDefault();const items=[...list.children].map(r=>({key:r.querySelector('select').value,reason:r.querySelector('input').value.trim()}));if(items.some(i=>!i.reason)||new Set(items.map(i=>i.key)).size!==items.length){ctx.announce('Mỗi mục phải khác nhau và có lý do bổ sung.',true);return;}if(confirm('Gửi các mục bổ sung này cho khách hàng?'))ctx.run(e.submitter,()=>updater(ctx,a.id,'supplement',{items,note:supplement.elements.note.value.trim(),dueDate:supplement.elements.dueDate.value||null}),'Đã gửi yêu cầu bổ sung.',()=>ctx.go(`${base}/overview`));};
      }
    }};
}
