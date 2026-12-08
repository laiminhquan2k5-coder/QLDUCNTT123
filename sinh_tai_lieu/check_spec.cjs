const fs = require('fs');
const groups = ['common', 'customer', 'appraiser', 'admin'].map(g => require(`./spec/${g}.cjs`));
const shots = new Set(fs.readdirSync('shots').map(f => f.replace('.png', '')));
const used = new Set(), apis = [], uis = [];
let funcs = 0, tests = 0;
for (const g of groups) for (const f of g.funcs) {
  funcs++;
  for (const [s] of f.shots) { if (!shots.has(s)) console.log('missing shot', f.key, s); used.add(s); }
  for (const s of f.guide.shots) if (!f.shots.some(([x]) => x === s)) console.log('guide shot not in srs', f.key, s);
  for (const t of f.tests) {
    tests++;
    if (t.api) apis.push(t.api);
    if (t.uiCheck) uis.push(t.uiCheck);
    if (t.ui && !shots.has(t.ui)) console.log('ui shot missing', t.ui);
    if (!t.ui && !t.api && !t.uiCheck) console.log('test without check', f.key, t.name);
  }
  for (const k of ['title', 'req', 'actor', 'desc', 'trigger', 'pre', 'post']) if (!f[k]) console.log('empty', f.key, k);
}
const dup = apis.filter((a, i) => apis.indexOf(a) !== i);
console.log({ funcs, tests, api: apis.length, uiCheck: uis.length, dupApi: dup, unusedShots: [...shots].filter(s => !used.has(s)) });
