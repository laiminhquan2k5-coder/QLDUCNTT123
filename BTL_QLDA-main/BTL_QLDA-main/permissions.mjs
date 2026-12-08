const STAFF = ['APPRAISER','ADMIN'];

// `roles` lists where a permission has a data scope. Customers see only their own records and appraisers only
// their queue and assigned files, so a cell outside `roles` would grant nothing and is not offered.
export const permissions = [
  {code:'APPLICATION_SUBMIT',group:'Hồ sơ vay',label:'Tạo, khai báo và nộp hồ sơ vay',roles:['CUSTOMER'],defaults:['CUSTOMER']},
  {code:'APPLICATION_VIEW',group:'Hồ sơ vay',label:'Xem hồ sơ vay trong phạm vi của vai trò',roles:['CUSTOMER','APPRAISER','ADMIN'],defaults:['CUSTOMER','APPRAISER','ADMIN']},
  {code:'DOCUMENT_DOWNLOAD',group:'Hồ sơ vay',label:'Tải giấy tờ khách hàng',roles:['CUSTOMER','APPRAISER','ADMIN'],defaults:['CUSTOMER','APPRAISER']},
  {code:'APPLICATION_REVIEW',group:'Thẩm định',label:'Tiếp nhận, thẩm định và yêu cầu bổ sung',roles:['APPRAISER'],defaults:['APPRAISER']},
  {code:'REPORT_PUBLISH',group:'Thẩm định',label:'Phát hành báo cáo tiền thẩm định',roles:['APPRAISER'],defaults:['APPRAISER']},
  {code:'REPORT_DOWNLOAD',group:'Thẩm định',label:'Tải báo cáo đã phát hành',roles:['CUSTOMER','APPRAISER','ADMIN'],defaults:['CUSTOMER','APPRAISER','ADMIN']},
  {code:'SUPPORT_REQUEST',group:'Hỗ trợ',label:'Gửi và theo dõi yêu cầu hỗ trợ',roles:['CUSTOMER'],defaults:['CUSTOMER']},
  {code:'SUPPORT_HANDLE',group:'Hỗ trợ',label:'Trả lời yêu cầu hỗ trợ của khách hàng',roles:['APPRAISER'],defaults:['APPRAISER']},
  {code:'SUPPORT_FORWARDED',group:'Hỗ trợ',label:'Trả lời câu hỏi kỹ thuật được chuyển tiếp',roles:['ADMIN'],defaults:['ADMIN']},
  {code:'USER_MANAGE',group:'Quản trị',label:'Quản lý tài khoản nhân viên',roles:STAFF,defaults:['ADMIN']},
  {code:'CONFIG_MANAGE',group:'Quản trị',label:'Loại hồ sơ, checklist giấy tờ và bộ tiêu chí',roles:STAFF,defaults:['ADMIN']},
  {code:'AUDIT_VIEW',group:'Quản trị',label:'Xem nhật ký hệ thống',roles:STAFF,defaults:['ADMIN']},
  // Locked on so an administrator can always undo a bad matrix.
  {code:'PERMISSION_MANAGE',group:'Quản trị',label:'Phân quyền và cấp vai trò quản trị viên',roles:['ADMIN'],defaults:['ADMIN'],locked:['ADMIN']},
];

export function grantDefaults(db) {
  const grant = db.prepare('INSERT OR IGNORE INTO role_permissions(role,permission) VALUES(?,?)');
  if (!db.prepare('SELECT 1 FROM role_permissions LIMIT 1').get()) for (const p of permissions) for (const role of p.defaults) grant.run(role, p.code);
  // Relationship officers were merged into appraisers, so their support duty moves over and grants that no longer apply are dropped.
  if (db.prepare("SELECT 1 FROM role_permissions WHERE role='RELATIONSHIP_OFFICER' AND permission='SUPPORT_HANDLE'").get()) grant.run('APPRAISER','SUPPORT_HANDLE');
  const applicable = new Set(permissions.flatMap(p => p.roles.map(role => `${role} ${p.code}`)));
  const revoke = db.prepare('DELETE FROM role_permissions WHERE role=? AND permission=?');
  for (const {role,permission} of db.prepare('SELECT role, permission FROM role_permissions').all()) if (!applicable.has(`${role} ${permission}`)) revoke.run(role,permission);
}

// An account row overrides its role's grant, so one staff member can gain or lose a function without a role change.
export const grantedSql = code => `COALESCE((SELECT o.allowed FROM user_permissions o WHERE o.user_id = u.id AND o.permission = '${code}'),
  EXISTS (SELECT 1 FROM role_permissions p WHERE p.role = u.role AND p.permission = '${code}'))`;
export const permissionsOf = (db, user) => db.prepare(`SELECT permission FROM role_permissions WHERE role=?
  AND permission NOT IN (SELECT permission FROM user_permissions WHERE user_id=? AND allowed=0)
  UNION SELECT permission FROM user_permissions WHERE user_id=? AND allowed=1`).all(user.role, user.id, user.id).map(r => r.permission);
