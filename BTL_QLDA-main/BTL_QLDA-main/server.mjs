import { createServer } from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { chmodSync, mkdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { applicationRoute, checklistConditions, defaultCriteria, now, sha } from './applications.mjs';
import * as support from './support.mjs';
import { permissions, grantDefaults, permissionsOf } from './permissions.mjs';
import { seedApplications } from './seed.mjs';

const directory = fileURLToPath(new URL('.', import.meta.url));
const host = '127.0.0.1';
const port = Number(process.env.PORT || 3000);
const data = resolve(process.env.HLC_DATA_DIR || join(directory,'data'));
mkdirSync(data,{recursive:true,mode:0o700});
const db = new DatabaseSync(join(data,'housing.sqlite'));
chmodSync(join(data,'housing.sqlite'),0o600);
db.exec(readFileSync(join(directory,'schema.sql'),'utf8'));
// Databases created before supplement deadlines existed lack this column; CREATE TABLE IF NOT EXISTS cannot add it.
if(!db.prepare("SELECT 1 FROM pragma_table_info('supplements') WHERE name='due'").get())db.exec('ALTER TABLE supplements ADD COLUMN due TEXT');
// Relationship officers were merged into appraisers, who now answer customer support themselves.
db.exec("UPDATE users SET role='APPRAISER' WHERE role='RELATIONSHIP_OFFICER'");
support.initSupport(db);
grantDefaults(db);
const roles = ['CUSTOMER','APPRAISER','ADMIN'];
const projection = 'id, username, name, role, active';
const byUsername = db.prepare('SELECT * FROM users WHERE username=?');
const addUser = db.prepare('INSERT INTO users(username,name,role,password_hash) VALUES(?,?,?,?) RETURNING id,username,name,role,active');
const roleGrant = db.prepare('SELECT 1 FROM role_permissions WHERE role=? AND permission=?');
const granted = db.prepare(`SELECT COALESCE((SELECT allowed FROM user_permissions WHERE user_id=? AND permission=?),
  EXISTS (SELECT 1 FROM role_permissions WHERE role=? AND permission=?)) AS ok`);
const can = (user,code) => Boolean(granted.get(user.id,code,user.role,code).ok);
const auditLog = db.prepare(`SELECT a.action,COALESCE(u.name,'Hệ thống') AS actor,a.at,a.target FROM audit_log a LEFT JOIN users u ON u.id=a.actor_id
  WHERE ?1 IS NULL OR a.actor_id=?1 ORDER BY a.id DESC LIMIT ?2`);
const auditActors = db.prepare("SELECT DISTINCT u.id,u.name,u.username FROM audit_log a JOIN users u ON u.id=a.actor_id WHERE u.role<>'CUSTOMER' ORDER BY u.name");
const loginAttempts = new Map(), loginQueues = new Map();
// Password checks from one address run one at a time, so the failure limit stays exact under a burst,
// while other addresses and all other requests keep running.
function queued(address,work) {
  const result=(loginQueues.get(address)??Promise.resolve()).then(work);
  const tail=result.catch(()=>{});
  loginQueues.set(address,tail);
  tail.then(()=>{if(loginQueues.get(address)===tail)loginQueues.delete(address);});
  return result;
}
const dummy = `${'0'.repeat(32)}:${'0'.repeat(128)}`;
// Async scrypt runs on libuv's thread pool, so a burst of logins no longer blocks every other request.
const scryptAsync = promisify(scrypt);
const passwordHash = async (password,salt=randomBytes(16).toString('hex')) => `${salt}:${(await scryptAsync(password,salt,64)).toString('hex')}`;
const checkPassword = async (password,hash) => timingSafeEqual(Buffer.from(await passwordHash(password,hash.split(':')[0])),Buffer.from(hash));
const ttl=8*60*60;
const session = db.prepare(`SELECT ${projection.split(', ').map(c=>`u.${c}`).join(', ')} FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires>? AND u.active=1`);
const cookie = (token,age) => `hlc_session=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}`;
const notify = (userId,title,body,link) => db.prepare('INSERT INTO notifications(user_id,title,body,link,at) VALUES(?,?,?,?,?)').run(userId,title,body,link,now());
const audit = (actor,action,target) => db.prepare('INSERT INTO audit_log(actor_id,action,target,at) VALUES(?,?,?,?)').run(actor??null,action,String(target??''),now());
function tx(run) {
  db.exec('BEGIN IMMEDIATE');
  try { const out=run();db.exec('COMMIT');return out; }
  catch (e) {db.exec('ROLLBACK');throw e;}
}
function fail(status,message) {throw Object.assign(new Error(message),{status});}
const object = value => value && typeof value==='object' && !Array.isArray(value);

if (!db.prepare('SELECT 1 FROM users LIMIT 1').get()) {
  const password=process.env.HLC_DEMO_PASSWORD||'HousingDemo!2026';
  if(password.length<12||password.length>128)throw new Error('HLC_DEMO_PASSWORD must be 12–128 characters.');
  const accounts = [
      ['admin01','Quản trị hệ thống','ADMIN'],['appraisal01','Nguyễn Minh Anh','APPRAISER'],['appraisal02','Trần Gia Huy','APPRAISER'],['appraisal03','Lê Kim Ngân','APPRAISER'],
      ...['Hà Minh Châu','Đỗ Nhật Minh','Ngô Thảo Vy','Lý Bảo Long','Dương Hoài An','Trịnh Mai Anh'].map((name,i)=>[`customer0${i+1}`,name,'CUSTOMER']),
  ];
  const hashes=await Promise.all(accounts.map(()=>passwordHash(password)));
  tx(()=>{
    accounts.forEach(([username,name,role],i)=>addUser.get(username,name,role,hashes[i]));
    db.prepare('INSERT INTO criteria_sets VALUES(?,?,?)').run(1,0,JSON.stringify({...defaultCriteria,annualRate:9}));
    db.prepare('INSERT INTO criteria_sets VALUES(?,?,?)').run(2,1,JSON.stringify(defaultCriteria));
  });
}

function adminRoute({user,path,method,body,json}) {
  if(path!=='/api/admin'&&!path.startsWith('/api/admin/'))return false;
  const has=code=>can(user,code), need=code=>{if(!has(code))fail(403,'Vai trò của bạn chưa được cấp quyền cho chức năng này.');};
  if(!['USER_MANAGE','CONFIG_MANAGE','AUDIT_VIEW','PERMISSION_MANAGE'].some(has))fail(403,'Chỉ quản trị viên được truy cập.');
  return (async()=>{
    if (path==='/api/admin'&&method==='GET') {
      const current=db.prepare('SELECT version,payload FROM criteria_sets WHERE active=1').get();
      return json({counts:db.prepare('SELECT status,COUNT(*) AS count FROM applications GROUP BY status').all(),
        ...(has('USER_MANAGE')?{users:db.prepare(`SELECT ${projection} FROM users ORDER BY id DESC`).all()}:{}),
        ...(has('CONFIG_MANAGE')?{loanTypes:db.prepare('SELECT * FROM loan_types ORDER BY sort, code').all(),checklist:db.prepare('SELECT * FROM checklist_items ORDER BY sort, code').all(),criteria:{version:current.version,...JSON.parse(current.payload)}}:{}),
        ...(has('AUDIT_VIEW')?{audit:auditLog.all(null,100),actors:auditActors.all()}:{}),
        ...(has('PERMISSION_MANAGE')?{permissions,grants:db.prepare('SELECT role,permission FROM role_permissions ORDER BY permission, role').all(),
          overrides:db.prepare('SELECT user_id AS userId,permission,allowed FROM user_permissions').all()}:{})});
    }
    const activity=/^\/api\/admin\/audit\/(\d+)$/.exec(path);
    if (activity&&method==='GET') {
      need('AUDIT_VIEW');
      const account=db.prepare(`SELECT ${projection} FROM users WHERE id=?`).get(+activity[1]);
      if(!account)fail(404,'Không tìm thấy tài khoản.');
      return json({account,audit:auditLog.all(account.id,500),actors:auditActors.all()});
    }
    if (method!=='POST')return false;
    const input=await body();
    if (path==='/api/admin/permissions'){
      need('PERMISSION_MANAGE');
      if(!object(input.grants)||Object.keys(input.grants).some(code=>!permissions.some(p=>p.code===code)))fail(400,'Danh sách quyền không hợp lệ.');
      const rows=permissions.flatMap(p=>{
        const chosen=input.grants[p.code]??[];
        if(!Array.isArray(chosen)||chosen.some(role=>!p.roles.includes(role)))fail(400,`Vai trò không áp dụng cho quyền ${p.code}.`);
        return [...new Set([...chosen,...(p.locked??[])])].map(role=>[role,p.code]);
      });
      return json(tx(()=>{
        db.prepare('DELETE FROM role_permissions').run();
        const grant=db.prepare('INSERT INTO role_permissions(role,permission) VALUES(?,?)');
        for(const row of rows)grant.run(...row);
        audit(user.id,'UPDATE_PERMISSIONS',`${rows.length} quyền`);
        return {grants:db.prepare('SELECT role,permission FROM role_permissions ORDER BY permission, role').all()};
      }));
    }
    if (path==='/api/admin/users'){
      need('USER_MANAGE');
      // Granting the ADMIN role hands over every permission, so it needs the right to change permissions.
      if(input.role==='ADMIN')need('PERMISSION_MANAGE');
      const username=typeof input.username==='string'?input.username.trim().toLowerCase():'';
      const name=typeof input.name==='string'?input.name.trim():'';
      if(!/^[a-z0-9_.-]{3,40}$/.test(username)||!name||name.length>150||!roles.slice(1).includes(input.role)||typeof input.password!=='string'||input.password.length<12||input.password.length>128)
        fail(400,'Kiểm tra tên đăng nhập, tên nhân viên, vai trò và mật khẩu từ 12 đến 128 ký tự.');
      if(byUsername.get(username))fail(409,'Tên đăng nhập đã được sử dụng.');
      const hash=await passwordHash(input.password);
      return json(tx(()=>{
        if(byUsername.get(username))fail(409,'Tên đăng nhập đã được sử dụng.');
        const created=addUser.get(username,name,input.role,hash);audit(user.id,'CREATE_USER',username);return {user:created};
      }),201);
    }
    const text=(value,max,title,required=true)=>{
      const v=typeof value==='string'?value.trim():'';
      if((required&&!v)||v.length>max)fail(400,`${title} không hợp lệ (tối đa ${max} ký tự).`);
      return v;
    };
    const flag=(value,title)=>{if(typeof value!=='boolean')fail(400,`${title} không hợp lệ.`);return +value;};
    const edit=/^\/api\/admin\/users\/(\d+)$/.exec(path);
    if (edit) {
      need('USER_MANAGE');
      const name=text(input.name,150,'Họ và tên');
      if(!roles.slice(1).includes(input.role))fail(400,'Chỉ gán được vai trò nhân viên hoặc quản trị viên.');
      return json(tx(()=>{
        const target=db.prepare(`SELECT ${projection} FROM users WHERE id=?`).get(+edit[1]);
        if(!target)fail(404,'Không tìm thấy tài khoản.');
        if(target.role==='CUSTOMER')fail(409,'Tài khoản khách hàng được đồng bộ từ ngân hàng, không đổi vai trò tại đây.');
        if(target.role==='ADMIN'||input.role==='ADMIN')need('PERMISSION_MANAGE');
        if(target.role!==input.role){
          if(target.id===user.id)fail(409,'Không thể tự thay đổi vai trò của chính mình.');
          if(target.role==='ADMIN'&&target.active&&db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='ADMIN' AND active=1").get().n<=1)fail(409,'Không thể hạ quyền quản trị viên cuối cùng.');
          if(target.role==='APPRAISER'&&db.prepare("SELECT 1 FROM applications WHERE assigned_to=? AND status<>'COMPLETED'").get(target.id))fail(409,'Thẩm định viên còn hồ sơ đang phụ trách. Hãy hoàn tất trước khi đổi vai trò.');
        }
        db.prepare('UPDATE users SET name=?,role=? WHERE id=?').run(name,input.role,target.id);
        // Account-level permissions were chosen for the old role's functions.
        if(target.role!==input.role)db.prepare('DELETE FROM user_permissions WHERE user_id=?').run(target.id);
        if(target.role==='APPRAISER'&&input.role!==target.role)support.requeueSupport(db,target.id);
        audit(user.id,target.role===input.role?'UPDATE_USER':'CHANGE_ROLE',`${target.username}${target.role===input.role?'':`: ${target.role} -> ${input.role}`}`);
        return {user:db.prepare(`SELECT ${projection} FROM users WHERE id=?`).get(target.id)};
      }));
    }
    const access=/^\/api\/admin\/users\/(\d+)\/permissions$/.exec(path);
    if (access) {
      need('PERMISSION_MANAGE');
      if(!Array.isArray(input.permissions))fail(400,'Danh sách quyền không hợp lệ.');
      return json(tx(()=>{
        const target=db.prepare(`SELECT ${projection} FROM users WHERE id=?`).get(+access[1]);
        if(!target)fail(404,'Không tìm thấy tài khoản.');
        if(target.role==='CUSTOMER')fail(409,'Chỉ phân quyền riêng cho tài khoản nhân viên.');
        const applicable=permissions.filter(p=>p.roles.includes(target.role)&&!p.locked?.includes(target.role)), chosen=new Set(input.permissions);
        if([...chosen].some(code=>!applicable.some(p=>p.code===code)))fail(400,'Có quyền không áp dụng cho vai trò của tài khoản này.');
        db.prepare('DELETE FROM user_permissions WHERE user_id=?').run(target.id);
        const add=db.prepare('INSERT INTO user_permissions(user_id,permission,allowed) VALUES(?,?,?)');
        for(const p of applicable)if(chosen.has(p.code)!==Boolean(roleGrant.get(target.role,p.code)))add.run(target.id,p.code,+chosen.has(p.code));
        // Without a support permission the account can no longer open its tickets or forwards, so they go back to the queue.
        if(!can(target,'SUPPORT_HANDLE')&&!can(target,'SUPPORT_FORWARDED'))support.requeueSupport(db,target.id);
        audit(user.id,'UPDATE_USER_PERMISSIONS',target.username);
        return {permissions:permissionsOf(db,target)};
      }));
    }
    const loanType=/^\/api\/admin\/loan-types\/([A-Z_]+)$/.exec(path);
    if (loanType) {
      need('CONFIG_MANAGE');
      const name=text(input.name,150,'Tên loại hồ sơ'), description=text(input.description??'',500,'Mô tả',false), active=flag(input.active,'Trạng thái sử dụng');
      return json(tx(()=>{
        if(!db.prepare('UPDATE loan_types SET name=?,description=?,active=? WHERE code=?').run(name,description,active,loanType[1]).changes)fail(404,'Không tìm thấy loại hồ sơ.');
        if(!db.prepare('SELECT 1 FROM loan_types WHERE active=1').get())fail(409,'Cần giữ ít nhất một loại hồ sơ đang nhận hồ sơ mới.');
        audit(user.id,'UPDATE_LOAN_TYPE',loanType[1]);return {ok:true};
      }));
    }
    const item=/^\/api\/admin\/checklist(?:\/([A-Z0-9_]+))?$/.exec(path);
    if (item) {
      need('CONFIG_MANAGE');
      const label=text(input.label,150,'Tên giấy tờ');
      if(!['ALL','HOUSE_CERTIFICATE','HOUSE_DEVELOPER'].includes(input.appliesTo)||!Object.hasOwn(checklistConditions,input.condition))fail(400,'Phạm vi hoặc điều kiện áp dụng không hợp lệ.');
      const values=[label,input.appliesTo,input.condition,flag(input.required,'Bắt buộc'),flag(input.active,'Trạng thái sử dụng')];
      return json(tx(()=>{
        if(item[1]){
          if(!db.prepare('UPDATE checklist_items SET label=?,applies_to=?,condition=?,required=?,active=? WHERE code=?').run(...values,item[1]).changes)fail(404,'Không tìm thấy mục checklist.');
          audit(user.id,'UPDATE_CHECKLIST',item[1]);return {ok:true};
        }
        const code=typeof input.code==='string'?input.code.trim().toUpperCase():'';
        if(!/^[A-Z][A-Z0-9_]{2,39}$/.test(code))fail(400,'Mã giấy tờ gồm 3 đến 40 ký tự in hoa, số hoặc gạch dưới.');
        if(db.prepare('SELECT 1 FROM checklist_items WHERE code=?').get(code))fail(409,'Mã giấy tờ đã tồn tại.');
        db.prepare('INSERT INTO checklist_items VALUES(?,?,?,?,?,?,(SELECT COALESCE(MAX(sort),0)+10 FROM checklist_items))').run(code,...values);
        audit(user.id,'CREATE_CHECKLIST',code);return {ok:true};
      }),item[1]?200:201);
    }
    const status=/^\/api\/admin\/users\/(\d+)\/status$/.exec(path);
    if (status) {
      need('USER_MANAGE');
      if(typeof input.active!=='boolean')fail(400,'Trạng thái tài khoản không hợp lệ.');
      return json(tx(()=>{
        const target=db.prepare(`SELECT ${projection} FROM users WHERE id=?`).get(+status[1]);
        if(!target)fail(404,'Không tìm thấy tài khoản.');
        if(target.role==='ADMIN')need('PERMISSION_MANAGE');
        if(!!target.active===input.active)return {ok:true};
        if(!input.active && (target.id===user.id||(target.role==='ADMIN'&&db.prepare("SELECT COUNT(*) AS n FROM users WHERE role='ADMIN' AND active=1").get().n<=1)))fail(409,'Không thể tự khóa hoặc khóa quản trị viên cuối cùng.');
        db.prepare('UPDATE users SET active=? WHERE id=?').run(+input.active,target.id);
        if(!input.active){db.prepare('DELETE FROM sessions WHERE user_id=?').run(target.id);support.requeueSupport(db,target.id);}
        audit(user.id,input.active?'UNLOCK_USER':'LOCK_USER',target.username);return {ok:true};
      }));
    }
    if (path==='/api/admin/criteria'){
      need('CONFIG_MANAGE');
      const ranges={annualRate:[0,100],dti:[0,1000],ltv:[0,1000],equity:[0,100],term:[1,1200],cashflow:[-1e12,1e12],dsr:[0,1000,true],ageMax:[18,100,true]};
      const rules={};
      for(const [field,[min,max,optional]] of Object.entries(ranges)){
        const raw=input[field], blank=raw==null||String(raw).trim()==='';
        if(optional&&blank){rules[field]=null;continue;}
        const number=['number','string'].includes(typeof raw)&&!blank?Number(raw):NaN;
        if(!Number.isFinite(number)||number<min||number>max||(['term','ageMax'].includes(field)&&!Number.isInteger(number)))fail(400,`Ngưỡng không hợp lệ: ${field}.`);
        rules[field]=number;
      }
      rules.dsrEnabled=input.dsrEnabled===true;
      if(rules.dsr!==null&&!rules.dsrEnabled)fail(400,'Cần bật tính DSR trước khi đặt ngưỡng DSR.');
      return json(tx(()=>{
        const version=db.prepare('SELECT MAX(version)+1 AS n FROM criteria_sets').get().n;
        db.prepare('UPDATE criteria_sets SET active=0 WHERE active=1').run();
        db.prepare('INSERT INTO criteria_sets VALUES(?,1,?)').run(version,JSON.stringify(rules));
        audit(user.id,'ACTIVATE_CRITERIA',version);return {criteria:{version,...rules}};
      }));
    }
    return false;
  })();
}

const assetTypes={html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',svg:'image/svg+xml',png:'image/png',woff2:'font/woff2',ico:'image/x-icon'};
const listener=createServer(async(req,res)=>{
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','same-origin');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
  const method=req.method;
  const path=new URL(req.url,`http://${host}`).pathname;
  const token=/(?:^|;\s*)hlc_session=([a-f0-9]{64})(?:;|$)/.exec(req.headers.cookie||'')?.[1];
  const tokenHash=token&&sha(token);
  const getSession=()=>tokenHash&&session.get(tokenHash,Date.now());
  const json=(payload,status=200)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(payload));return true;};
  const binary=(payload,mime,name)=>{
    const encoded=encodeURIComponent(name).replace(/['()*]/g,c=>`%${c.charCodeAt(0).toString(16)}`);
    res.writeHead(200,{'Content-Type':mime,'Content-Disposition':`attachment; filename*=UTF-8''${encoded}`,'Cache-Control':'private, no-store'});res.end(Buffer.from(payload));return true;
  };
  async function buffer(max){
    const chunks=[];let size=0;
    if(Number(req.headers['content-length'])>max){req.resume();fail(413,'Dữ liệu gửi lên quá lớn.');}
    for await(const chunk of req.iterator({destroyOnReturn:false})){
      size+=chunk.length;if(size>max){req.resume();fail(413,'Dữ liệu gửi lên quá lớn.');}chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
  const sameSession=()=>{if(!getSession())fail(401,'Phiên đăng nhập không còn hiệu lực.');};
  const body=async (authenticated=true)=>{
    const raw=await buffer(256*1024);
    if(authenticated)sameSession();
    if(!raw.length)return {};
    if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))fail(415,'Yêu cầu dữ liệu JSON.');
    let result;
    try{result=JSON.parse(raw.toString('utf8'));}catch{fail(400,'JSON không hợp lệ.');}
    if(!object(result))fail(400,'Dữ liệu không hợp lệ.');return result;
  };
  const multipart=async()=>{
    const type=req.headers['content-type'];
    if(!/^multipart\/form-data;/.test(type||''))fail(415,'Yêu cầu dạng multipart/form-data.');
    const raw=await buffer(10*1024*1024+64*1024);
    let parsed;
    try{parsed=await new Response(raw,{headers:{'Content-Type':type}}).formData();}catch{fail(400,'Không đọc được tệp gửi lên.');}
    sameSession();return parsed;
  };
  try{
    if(!['localhost',host].some(name=>req.headers.host===name||req.headers.host===`${name}:${listener.address().port}`))fail(403,'Địa chỉ truy cập không hợp lệ.');
    if(!path.startsWith('/api/')){
      if(method!=='GET'&&method!=='HEAD')fail(405,'Phương thức không được hỗ trợ.');
      const isAsset=/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.([a-z0-9]+)$/.exec(path);
      const ext=isAsset?.[1]||'html';
      if(!Object.hasOwn(assetTypes,ext))fail(404,'Không tìm thấy tệp.');
      let file;
      try{file=readFileSync(join(directory,'public',isAsset?path.slice(1):'index.html'));}catch{fail(404,'Không tìm thấy giao diện hoặc tệp.');}
      res.writeHead(200,{'Content-Type':assetTypes[ext],'Cache-Control':'no-cache'});res.end(method==='HEAD'?undefined:file);return;
    }
    if(!['GET','HEAD'].includes(method) && (req.headers['sec-fetch-site']==='cross-site'||(req.headers.origin&&req.headers.origin!==`http://${req.headers.host}`)))fail(403,'Nguồn yêu cầu không hợp lệ.');
    if(path==='/api/login'&&method==='POST'){
      const input=await body(false);
      const username=typeof input.username==='string'?input.username.trim().toLowerCase():'';
      const password=typeof input.password==='string'?input.password:'';
      if(!/^[a-z0-9_.-]{3,40}$/.test(username)||!password||password.length>128)fail(401,'Tên đăng nhập hoặc mật khẩu không đúng.');
      const key=req.socket.remoteAddress;
      const raw=await queued(key,async()=>{
        const now=Date.now();
        for(const [address,entry] of loginAttempts)if(entry.until<=now)loginAttempts.delete(address);
        const attempts=loginAttempts.get(key)??{count:0,until:now+60_000};
        if(attempts.count>=20)fail(429,'Thử đăng nhập quá nhiều. Hãy thử lại sau một phút.');
        const found=byUsername.get(username), valid=await checkPassword(password,found?.password_hash||dummy), fresh=found&&byUsername.get(username);
        if(!valid||!fresh?.active||fresh.password_hash!==found.password_hash){attempts.count++;loginAttempts.set(key,attempts);audit(null,'LOGIN_FAILED','auth');fail(401,'Tên đăng nhập hoặc mật khẩu không đúng.');}
        return fresh;
      });
      const t=Date.now();
      const newToken=randomBytes(32).toString('hex');
      tx(()=>{db.prepare('DELETE FROM sessions WHERE expires<=? OR token_hash=?').run(t,tokenHash||'');db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(sha(newToken),raw.id,t+ttl*1000);audit(raw.id,'LOGIN','auth');});
      res.setHeader('Set-Cookie',cookie(newToken,ttl));const {password_hash,...user}=raw;return json({user});
    }
    if(path==='/api/logout'&&method==='POST'){
      const u=getSession();if(u)tx(()=>{db.prepare('DELETE FROM sessions WHERE token_hash=?').run(tokenHash);audit(u.id,'LOGOUT','auth');});
      res.setHeader('Set-Cookie',cookie('',0));return json({ok:true});
    }
    const user=getSession();if(!user)fail(401,'Vui lòng đăng nhập.');
    if(path==='/api/me'&&method==='GET')return json({user:{...user,permissions:permissionsOf(db,user)}});
    if(path==='/api/loan-types'&&method==='GET')return json({loanTypes:db.prepare('SELECT code,name,description FROM loan_types WHERE active=1 ORDER BY sort, code').all()});
    if(path==='/api/me/password'&&method==='POST'){
      const input=await body();
      const current=typeof input.current==='string'?input.current:'', next=typeof input.next==='string'?input.next:'';
      if(next.length<12||next.length>128)fail(400,'Mật khẩu mới cần từ 12 đến 128 ký tự.');
      if(next===current)fail(400,'Mật khẩu mới phải khác mật khẩu hiện tại.');
      const raw=db.prepare('SELECT password_hash FROM users WHERE id=?').get(user.id);
      if(current.length>128||!await checkPassword(current,raw.password_hash))fail(400,'Mật khẩu hiện tại không đúng.');
      const hash=await passwordHash(next);
      sameSession();
      tx(()=>{
        if(!db.prepare('UPDATE users SET password_hash=? WHERE id=? AND password_hash=?').run(hash,user.id,raw.password_hash).changes)fail(409,'Mật khẩu vừa được thay đổi ở nơi khác. Hãy thử lại.');
        db.prepare('DELETE FROM sessions WHERE user_id=? AND token_hash<>?').run(user.id,tokenHash);
        audit(user.id,'CHANGE_PASSWORD','auth');
      });
      return json({ok:true});
    }
    if(path==='/api/notifications'&&method==='GET')return json({notifications:db.prepare('SELECT id,title,body,link,read,at FROM notifications WHERE user_id=? ORDER BY id DESC LIMIT 100').all(user.id)});
    const n=/^\/api\/notifications\/(\d+)\/read$/.exec(path);
    if(n&&method==='POST'){
      if(!db.prepare('UPDATE notifications SET read=1 WHERE id=? AND user_id=?').run(+n[1],user.id).changes)fail(404,'Không tìm thấy thông báo.');
      return json({ok:true});
    }
    const ctx={db,user,path,method,body,json,fail,tx,notify,audit,binary,multipart,reconcile:support.reconcileSupport,can:code=>can(user,code)};
    if(await applicationRoute(ctx)||await support.supportRoute(ctx)||await adminRoute(ctx))return;
    fail(404,'Không tìm thấy chức năng.');
  }catch(error){
    if(res.headersSent){res.destroy();return;}
    if(!error.status)console.error(error);
    json({error:error.status?error.message:'Có lỗi hệ thống. Vui lòng thử lại.'},error.status||500);
  }
});
if(process.env.HLC_SEED_SAMPLES!=='0'){
  await seedApplications({db,tx,notify,audit,fail,can,reconcile:support.reconcileSupport});
  support.seedSupport(db);
}
listener.listen(port,host,()=>console.log(`HousingLoanChecker: http://${host}:${listener.address().port}`));
