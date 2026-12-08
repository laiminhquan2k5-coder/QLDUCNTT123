// Finds each quoted spec message in the app source. A {placeholder} matches any short text.
const fs = require('fs'), path = require('path');
const appDir = process.argv[2];
const files = ['applications.mjs', 'finance.mjs', 'permissions.mjs', 'server.mjs', 'support.mjs', 'public/admin.js', 'public/app.js', 'public/loans.js', 'public/support.js', 'public/ui.js', 'public/index.html'];
const source = files.map(f => fs.readFileSync(path.join(appDir, f), 'utf8')).join('\n');
const groups = ['common', 'customer', 'appraiser', 'admin'].map(k => require(`./spec/${k}.cjs`));
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pattern = msg => new RegExp(msg.split(/\{[^}]+\}/).map(escapeRe).join('[\\s\\S]{0,120}?'));
const messages = new Map();
const add = (msg, where) => messages.set(msg, [...(messages.get(msg) || []), where]);
for (const g of groups) for (const f of g.funcs) {
  for (const [s, , msg] of f.fail) add(msg, `${g.key}.${f.key} ${s}`);
  for (const [, text] of [...f.main, ...f.alt.map(a => [a[1], a[2]])]) for (const m of text.matchAll(/"([^"]+[.?!])"/g)) add(m[1], `${g.key}.${f.key} main`);
}
const missing = [...messages].filter(([msg]) => !pattern(msg).test(source));
console.log('messages', messages.size, 'found', messages.size - missing.length);
for (const [msg, where] of missing) console.log('MISSING', JSON.stringify(msg), where.join(', '));
console.log('control (made-up message) found?', pattern('Thông báo không có thật trong app.').test(source));
module.exports = { messages };
