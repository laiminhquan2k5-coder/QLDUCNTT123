import {esc,seg,icon,arr,same,date,number,link,button,heading,panel,empty,table,kpis,formValues,input,select,textarea,listControl,newest,matches,roles,states,types,label,badge,auditAction} from './ui.js';

const inline='<p class="form-error" role="alert" hidden></p>';
const staffRoles={APPRAISER:roles.APPRAISER,ADMIN:roles.ADMIN};
const parameters={annualRate:['Lãi suất giả định (%/năm)','min="0" step="any"'],dti:['DTI tối đa (%)','min="0" step="any"'],ltv:['LTV tối đa (%)','min="0" step="any"'],equity:['Vốn tự có tối thiểu (%)','min="0" step="any"'],term:['Thời hạn tối đa (tháng)','min="1" step="1"'],cashflow:['Dòng tiền còn lại tối thiểu (₫)','step="any"']};
const optional={dsr:['DSR tối đa (%), để trống nếu chỉ theo dõi','min="0" max="1000" step="any"'],ageMax:['Tuổi tối đa khi hết hạn vay, để trống nếu không xét','min="18" max="100" step="1"']};
const scopes=()=>({ALL:'Mọi loại hồ sơ',...types});
const conditions={ALWAYS:'Luôn yêu cầu',MARRIED:'Đã kết hôn',SINGLE:'Độc thân',SALARY:'Thu nhập từ lương',BUSINESS:'Thu nhập kinh doanh',BUSINESS_OWNER:'Chủ doanh nghiệp',OTHER_SOURCE:'Nguồn thu khác'};
const matrixRoles=['ADMIN','APPRAISER','CUSTOMER'];
function permissionMatrix(catalogue,grants) {
  const granted=new Set(grants.map(g=>`${g.role}:${g.permission}`));
  const cell=(p,role)=>{
    if(!p.roles.includes(role))return '<span class="na" title="Không áp dụng cho vai trò này">—</span>';
    const locked=p.locked?.includes(role);
    return `<input type="checkbox" name="${esc(p.code)}" value="${role}" aria-label="${esc(`${p.label}: ${roles[role]}`)}"${granted.has(`${role}:${p.code}`)?' checked':''}${locked?' disabled title="Luôn bật để quản trị viên không tự khóa hệ thống"':''}>`;
  };
  return `<div class="table-wrap"><table class="matrix"><thead><tr><th scope="col">Chức năng / màn hình</th>${matrixRoles.map(r=>`<th scope="col">${esc(roles[r])}</th>`).join('')}</tr></thead><tbody>${catalogue.map(p=>`<tr><td data-label="Chức năng"><div class="perm-name"><strong>${esc(p.label)}</strong><span class="chip">${esc(p.group)}</span></div><code>${esc(p.code)}</code></td>${matrixRoles.map(r=>`<td class="perm-cell" data-label="${esc(roles[r])}">${cell(p,r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function editDialog(id,title,fields) {
  return `<dialog id="${id}" aria-labelledby="${id}-title"><div class="split"><h2 id="${id}-title">${esc(title)}</h2><button class="icon-btn" data-close type="button" aria-label="Đóng">${icon('close')}</button></div><form class="stack">${inline}${fields}<div class="actions">${button('Lưu','primary','type="submit"','check')}</div></form></dialog>`;
}
function bindDialog(ctx,dialog,fill,send,success) {
  const form=dialog.querySelector('form');
  dialog.querySelector('[data-close]').onclick=()=>dialog.close();
  dialog.addEventListener('close',()=>{form.reset();form.querySelector('.form-error').hidden=true;});
  form.onsubmit=e=>{e.preventDefault();ctx.run(e.submitter,()=>send(formValues(form),form),success);};
  return item=>{fill(form,item);dialog.showModal();};
}
const check=(name,title,on)=>`<label class="check"><input type="checkbox" name="${name}"${on?' checked':''}> ${esc(title)}</label>`;
const actorName=who=>who?.name??who?.username??who;
const auditRows=items=>table(['Hành động','Tác nhân','Đối tượng','Thời điểm'],items.map(x=>[esc(auditAction(x.action)),esc(actorName(x.actor)||'—'),esc(x.target?.code??x.target?.name??x.target??'—'),date(x.at,true)]),'Không tìm thấy mục nhật ký');

export function adminPage(data,ctx,page) {
  const users=arr(data.users), audit=arr(data.audit), counts=arr(data.counts), criteria=data.criteria||{}, loanTypes=arr(data.loanTypes), checklist=arr(data.checklist);
  if(page==='home') {
    const sum=counts.reduce((total,row)=>total+(Number(row.count)||0),0);
    return {html:heading('Tổng quan quản trị','Giám sát hoạt động hệ thống, tài khoản và bộ tiêu chí tiền thẩm định.',`<span class="date-chip">${icon('clock')}${date(Date.now())}</span>`)+
      `<section class="hero admin"><div class="hero-copy"><div class="overline"><i></i> QUẢN TRỊ HỆ THỐNG</div><h2>Trung tâm điều hành</h2><p>Quản lý quyền truy cập qua tài khoản, cập nhật ngưỡng mô phỏng và theo dõi nhật ký nghiệp vụ.</p>${link('users','Quản lý tài khoản','arrow','hero-btn')}</div><span class="hero-symbol">${icon('shield')}</span></section>`+
      (data.users?kpis([['Tổng tài khoản',users.length,'users','blue','users'],['Đang hoạt động',users.filter(u=>u.active).length,'check','green','users?active=true'],['Đã khóa',users.filter(u=>!u.active).length,'shield','amber','users?active=false'],['Tổng hồ sơ',sum,'file','indigo','applications']]):'')+
      panel('Hồ sơ theo trạng thái',counts.length?`<div class="bars">${counts.map(x=>{const n=Math.max(0,Number(x.count)||0);return `<div><span>${esc(label(x.status))}</span><meter min="0" max="${Math.max(sum,n,1)}" value="${n}" aria-label="${esc(label(x.status))}"></meter><strong>${number(n)}</strong></div>`;}).join('')}</div>`:empty('Chưa có thống kê hồ sơ'))+
      panel('Hoạt động gần đây',auditRows(newest(audit,'at').slice(0,5)),link('audit','Xem nhật ký','arrow','quiet'))};
  }
  if(page==='criteria')return {html:heading('Bộ tiêu chí','Cấu hình các ngưỡng dùng cho đánh giá tài chính sơ bộ.')+
    panel('Tham số đang áp dụng',`<form id="criteria-form" class="stack padded">${inline}<div class="form-grid">${Object.entries(parameters).map(([key,[name,attrs]])=>input(key,name,`required type="number" ${attrs}`,criteria[key])).join('')}</div><h3>Tiêu chí bổ sung</h3>${check('dsrEnabled','Tính DSR (chi trả nợ so với thu nhập sau chi phí)',criteria.dsrEnabled)}<div class="form-grid">${Object.entries(optional).map(([key,[name,attrs]])=>input(key,name,`type="number" ${attrs}`,criteria[key]??'')).join('')}</div><p class="callout">Đây là tham số mô phỏng, không phải chính sách tín dụng chính thức.</p><div class="actions">${button('Lưu bộ tiêu chí','primary','type="submit"','check')}</div></form>`,`<span class="badge blue">Phiên bản ${esc(criteria.version??'—')}</span>`),bind(){
      const form=ctx.root.querySelector('form');form.onsubmit=e=>{e.preventDefault();const values=formValues(form);const params={...Object.fromEntries(Object.keys(parameters).map(k=>[k,Number(values[k])])),...Object.fromEntries(Object.keys(optional).map(k=>[k,values[k]===''?null:Number(values[k])])),dsrEnabled:form.elements.dsrEnabled.checked};if(confirm('Lưu bộ tiêu chí với các ngưỡng mới?'))ctx.run(e.submitter,()=>ctx.api('/admin/criteria','POST',params),'Đã cập nhật bộ tiêu chí.');};
    }};
  if(page==='audit'){
    const account=data.account, accounts=Object.fromEntries(arr(data.actors).map(a=>[a.id,`${a.name} (${a.username})`]));
    return {html:heading(account?`Hoạt động của ${account.name}`:'Nhật ký hệ thống',account?`Tài khoản ${account.username}, ${roles[account.role]||account.role}. Hiển thị tối đa 500 sự kiện gần nhất.`:'Tra cứu các sự kiện quản trị và nghiệp vụ đã được ghi nhận.',account?link('audit','Toàn bộ nhật ký','back'):'')+panel('Lịch sử hoạt động',`<form class="filters" data-filter>${select('account','Tài khoản nhân viên',accounts,account?.id??'','Tất cả tài khoản')}${input('q','Tìm kiếm','type="search" placeholder="Hành động, tác nhân, đối tượng…"')}${input('from','Từ ngày','type="date"')}${input('to','Đến ngày','type="date"')}</form><div data-list></div><div class="pager" data-pager></div>`),bind(){
      ctx.root.querySelector('[name="account"]').onchange=e=>ctx.go(e.target.value?`audit/${seg(e.target.value)}`:'audit');
      listControl(ctx.root,audit,(items,f)=>newest(items.filter(x=>matches(f.q,x.action,auditAction(x.action),actorName(x.actor),x.target?.code??x.target?.name??x.target)&&(!f.from||String(x.at||'').slice(0,10)>=f.from)&&(!f.to||String(x.at||'').slice(0,10)<=f.to)),'at'),auditRows);
    }};
  }
  if(page==='permissions'){
    const catalogue=arr(data.permissions);
    return {html:heading('Phân quyền','Cấp chức năng cho từng vai trò. Máy chủ kiểm tra theo ma trận này ngay sau khi lưu.',link('users','Phân quyền từng tài khoản','users','secondary'))+
      panel('Ma trận phân quyền hệ thống',`<form id="permission-form">${inline}${permissionMatrix(catalogue,arr(data.grants))}</form>`,button('Lưu phân quyền','primary','type="submit" form="permission-form"','check'),'Tích chọn quyền cho từng vai trò rồi bấm Lưu phân quyền. Phạm vi dữ liệu vẫn theo vai trò, dấu — là chức năng không áp dụng cho vai trò đó.')+
      `<p class="callout">Khách hàng chỉ thao tác trên hồ sơ của chính mình, thẩm định viên chỉ trên hồ sơ được giao. Muốn cấp thêm hoặc bớt quyền cho riêng một nhân viên, dùng nút Quyền ở trang Tài khoản. Người dùng đang đăng nhập thấy menu mới sau khi tải lại trang.</p>`,bind(){
        const form=ctx.root.querySelector('#permission-form');
        form.onsubmit=e=>{e.preventDefault();const grants=Object.fromEntries(catalogue.map(p=>[p.code,[...form.querySelectorAll(`input[name="${p.code}"]:checked`)].map(i=>i.value)]));if(confirm('Lưu ma trận phân quyền mới cho mọi vai trò?'))ctx.run(e.submitter,()=>ctx.api('/admin/permissions','POST',{grants}),'Đã lưu phân quyền.');};
      }};
  }
  if(page==='loan-types')return {html:heading('Loại hồ sơ','Đặt tên, mô tả và bật hoặc tắt việc nhận hồ sơ mới cho từng loại.')+
    panel('Danh sách loại hồ sơ',table(['Mã','Tên hiển thị','Mô tả','Trạng thái','Thao tác'],loanTypes.map(t=>[`<code>${esc(t.code)}</code>`,`<strong>${esc(t.name)}</strong>`,esc(t.description||'—'),badge(t.active?'ACTIVE':'INACTIVE'),button('Sửa','secondary small',`type="button" data-edit="${esc(t.code)}"`,'edit')]),'Chưa có loại hồ sơ'),'','Tắt một loại hồ sơ chỉ ngừng nhận hồ sơ mới, hồ sơ đang xử lý vẫn tiếp tục.')+
    editDialog('type-dialog','Sửa loại hồ sơ',input('name','Tên hiển thị','required maxlength="150"')+textarea('description','Mô tả','maxlength="500"')+check('active','Đang nhận hồ sơ mới')),bind(){
      const open=bindDialog(ctx,ctx.root.querySelector('#type-dialog'),(form,t)=>{form.dataset.code=t.code;form.elements.name.value=t.name;form.elements.description.value=t.description||'';form.elements.active.checked=!!t.active;},
        async(v,form)=>{await ctx.api(`/admin/loan-types/${seg(form.dataset.code)}`,'POST',{name:v.name,description:v.description,active:form.elements.active.checked});types[form.dataset.code]=v.name;},'Đã cập nhật loại hồ sơ.');
      ctx.root.querySelectorAll('[data-edit]').forEach(b=>b.onclick=()=>open(loanTypes.find(t=>t.code===b.dataset.edit)));
    }};
  if(page==='checklist')return {html:heading('Checklist giấy tờ','Danh mục giấy tờ khách hàng cần tải lên, theo loại hồ sơ và hoàn cảnh.',button('Thêm giấy tờ','primary','id="add-item" type="button"','plus'))+
    panel('Danh mục giấy tờ',`<form class="filters" data-filter>${input('q','Tìm kiếm','type="search" placeholder="Mã, tên giấy tờ…"')}${select('scope','Áp dụng cho',scopes(),'','Tất cả loại hồ sơ')}${select('active','Trạng thái',{true:'Đang dùng',false:'Ngừng sử dụng'},'','Tất cả trạng thái')}</form><div data-list></div><div class="pager" data-pager></div>`,'','Thay đổi áp dụng cho lần kiểm tra và nộp hồ sơ tiếp theo.')+
    editDialog('item-dialog','Giấy tờ',input('code','Mã giấy tờ (in hoa, ví dụ TAX_RECEIPT)','required pattern="[A-Za-z][A-Za-z0-9_]{2,39}" maxlength="40"')+input('label','Tên giấy tờ','required maxlength="150"')+`<div class="form-grid">${select('appliesTo','Áp dụng cho',scopes(),'ALL','','required')}${select('condition','Điều kiện',conditions,'ALWAYS','','required')}</div>`+check('required','Bắt buộc')+check('active','Đang sử dụng',true)),bind(){
      const dialog=ctx.root.querySelector('#item-dialog');
      const open=bindDialog(ctx,dialog,(form,c)=>{form.dataset.code=c?.code||'';form.elements.code.disabled=!!c;dialog.querySelector('h2').textContent=c?'Sửa giấy tờ':'Thêm giấy tờ';
          if(c){form.elements.code.value=c.code;form.elements.label.value=c.label;form.elements.appliesTo.value=c.applies_to;form.elements.condition.value=c.condition;form.elements.required.checked=!!c.required;form.elements.active.checked=!!c.active;}},
        (v,form)=>{const body={label:v.label,appliesTo:v.appliesTo,condition:v.condition,required:form.elements.required.checked,active:form.elements.active.checked};return form.dataset.code?ctx.api(`/admin/checklist/${seg(form.dataset.code)}`,'POST',body):ctx.api('/admin/checklist','POST',{...body,code:v.code});},'Đã lưu checklist giấy tờ.');
      ctx.root.querySelector('#add-item').onclick=()=>open(null);
      ctx.root.addEventListener('click',e=>{const b=e.target.closest('[data-edit]');if(b)open(checklist.find(c=>c.code===b.dataset.edit));});
      listControl(ctx.root,checklist,(items,f)=>items.filter(c=>matches(f.q,c.code,c.label)&&(!f.scope||c.applies_to===f.scope)&&(!f.active||String(Boolean(c.active))===f.active)),
        items=>table(['Giấy tờ','Áp dụng cho','Điều kiện','Yêu cầu','Trạng thái','Thao tác'],items.map(c=>[`<strong>${esc(c.label)}</strong><small><code>${esc(c.code)}</code></small>`,esc(scopes()[c.applies_to]||c.applies_to),esc(conditions[c.condition]||c.condition),c.required?'Bắt buộc':'Tùy chọn',badge(c.active?'ACTIVE':'INACTIVE'),button('Sửa','secondary small',`type="button" data-edit="${esc(c.code)}"`,'edit')]),'Không tìm thấy giấy tờ'));
    }};
  // Only holders of the permission right may grant or change the ADMIN role, mirroring the server check.
  const grantsAdmin=ctx.can('PERMISSION_MANAGE'), assignable=Object.fromEntries(Object.entries(staffRoles).filter(([role])=>role!=='ADMIN'||grantsAdmin));
  const catalogue=arr(data.permissions), overrides=arr(data.overrides), roleGrants=new Set(arr(data.grants).map(g=>`${g.role}:${g.permission}`));
  const ownGrants=id=>new Map(overrides.filter(o=>same(o.userId,id)).map(o=>[o.permission,Boolean(o.allowed)]));
  const staffActions=u=>u.role==='CUSTOMER'?'':(catalogue.length?button('Quyền','quiet small',`type="button" data-access-user="${esc(u.id)}"`,'key'):'')+(ctx.can('AUDIT_VIEW')?link(`audit/${seg(u.id)}`,'Hoạt động','clock','quiet small'):'');
  return {html:heading('Quản lý tài khoản','Xem tài khoản hiện có, cấp tài khoản nhân viên và quản lý trạng thái truy cập.')+
    panel('Danh sách tài khoản',`<form class="filters" data-filter>${input('q','Tìm kiếm','type="search" placeholder="Họ tên, tên đăng nhập…"')}${select('role','Vai trò',roles,'','Tất cả vai trò')}${select('active','Trạng thái',{true:'Hoạt động',false:'Đã khóa'},ctx.query.get('active'),'Tất cả trạng thái')}</form><div data-list></div><div class="pager" data-pager></div>`,button('Tạo tài khoản','primary','id="open-user" type="button"','plus'))+
    `<dialog id="user-dialog" aria-labelledby="dialog-title"><div class="split"><h2 id="dialog-title">Tạo tài khoản nhân viên</h2><button class="icon-btn" id="close-user" type="button" aria-label="Đóng">${icon('close')}</button></div><form id="create-user" class="stack">${inline}${input('name','Họ và tên','required maxlength="150"')}${input('username','Tên đăng nhập','required maxlength="100" autocomplete="off"')}${select('role','Vai trò',assignable,'','Chọn vai trò','required')}${input('password','Mật khẩu ban đầu','type="password" required autocomplete="new-password"')}<div class="actions">${button('Tạo tài khoản','primary','type="submit"')}</div></form></dialog>`+editDialog('edit-dialog','Sửa tài khoản',input('name','Họ và tên','required maxlength="150"')+select('role','Vai trò',assignable,'','Chọn vai trò','required')+'<p class="muted">Không thể tự đổi vai trò của mình, hạ quyền quản trị viên cuối cùng hay đổi vai trò thẩm định viên còn hồ sơ đang xử lý.</p>')+
    (catalogue.length?editDialog('access-dialog','Phân quyền riêng cho tài khoản','<p class="muted" data-access-note></p><div class="stack" data-access-list></div>'+button('Đặt lại theo vai trò','secondary small','type="button" data-reset-access')):''),bind(){
      const root=ctx.root, dialog=root.querySelector('#user-dialog'), form=root.querySelector('#create-user');
      const edit=bindDialog(ctx,root.querySelector('#edit-dialog'),(f,u)=>{f.dataset.user=u.id;f.elements.name.value=u.name;f.elements.role.value=u.role;},(v,f)=>ctx.api(`/admin/users/${seg(f.dataset.user)}`,'POST',{name:v.name,role:v.role}),'Đã cập nhật tài khoản.');
      root.querySelector('#open-user').onclick=()=>dialog.showModal();
      root.querySelector('#close-user').onclick=()=>dialog.close();
      dialog.addEventListener('close',()=>{form.reset();form.querySelector('.form-error').hidden=true;});
      form.onsubmit=e=>{e.preventDefault();const values=formValues(form);if(!values.name||!values.username){ctx.announce('Vui lòng nhập họ tên và tên đăng nhập.',true);return;}ctx.run(e.submitter,()=>ctx.api('/admin/users','POST',values),'Đã tạo tài khoản nhân viên.');};
      listControl(root,users,(items,f)=>[...items].filter(u=>matches(f.q,u.name,u.username)&&(!f.role||u.role===f.role)&&(!f.active||String(Boolean(u.active))===f.active)).sort((a,b)=>String(a.username).localeCompare(String(b.username),'vi')),items=>table(['Họ và tên','Tên đăng nhập','Vai trò','Trạng thái','Thao tác'],items.map(u=>[esc(u.name),`<strong>${esc(u.username)}</strong>`,esc(roles[u.role]||u.role)+(ownGrants(u.id).size?' <span class="chip">Quyền riêng</span>':''),badge(u.active?'ACTIVE':'LOCKED'),`<div class="actions">${staffActions(u)}${u.role==='CUSTOMER'||u.role==='ADMIN'&&!grantsAdmin?'':button('Sửa','quiet small',`type="button" data-edit-user="${esc(u.id)}"`,'edit')}${same(u.id,ctx.user.id)?'<span class="muted">Tài khoản của bạn</span>':u.role==='ADMIN'&&!grantsAdmin?'':button(u.active?'Khóa':'Mở khóa','secondary small',`data-user="${esc(u.id)}" data-active="${String(!u.active)}"`)}</div>`]),'Không tìm thấy tài khoản'));
      root.addEventListener('click',e=>{const target=e.target.closest('[data-edit-user]');if(target)edit(users.find(u=>same(u.id,target.dataset.editUser)));});
      if(catalogue.length){
        const access=bindDialog(ctx,root.querySelector('#access-dialog'),(f,u)=>{
          const own=ownGrants(u.id);f.dataset.user=u.id;
          f.querySelector('[data-access-note]').textContent=`${u.name} (${u.username}), ${roles[u.role]}. Ô khác với ma trận của vai trò sẽ được lưu thành quyền riêng.`;
          f.querySelector('[data-access-list]').innerHTML=catalogue.filter(p=>p.roles.includes(u.role)).map(p=>{
            const byRole=roleGrants.has(`${u.role}:${p.code}`);
            return `<label class="check"><input type="checkbox" name="permission" value="${esc(p.code)}" data-by-role="${byRole}"${own.get(p.code)??byRole?' checked':''}${p.locked?.includes(u.role)?' disabled':''}> ${esc(p.label)}${own.has(p.code)?' <span class="chip">Quyền riêng</span>':''}</label>`;
          }).join('');
        },(v,f)=>ctx.api(`/admin/users/${seg(f.dataset.user)}/permissions`,'POST',{permissions:[...f.querySelectorAll('[name="permission"]:checked:not(:disabled)')].map(i=>i.value)}),'Đã lưu quyền của tài khoản.');
        root.querySelector('[data-reset-access]').onclick=()=>root.querySelectorAll('#access-dialog [name="permission"]:not(:disabled)').forEach(i=>{i.checked=i.dataset.byRole==='true';});
        root.addEventListener('click',e=>{const b=e.target.closest('[data-access-user]');if(b)access(users.find(u=>same(u.id,b.dataset.accessUser)));});
      }
      root.addEventListener('click',e=>{const b=e.target.closest('[data-user]');if(!b)return;const active=b.dataset.active==='true';if(confirm(active?'Mở khóa tài khoản này?':'Khóa quyền truy cập của tài khoản này?'))ctx.run(b,()=>ctx.api(`/admin/users/${seg(b.dataset.user)}/status`,'POST',{active}),'Đã cập nhật trạng thái tài khoản.');});
    }};
}
