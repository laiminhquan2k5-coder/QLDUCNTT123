// Scans every string in the specs and the fixed text of the builders for banned punctuation and citation-style phrasing.
// Text inside double quotes is app text shown verbatim, so it is exempt.
const fs = require('fs');
const files = ['common', 'customer', 'appraiser', 'admin', 'meta'].map(k => `./spec/${k}.cjs`);
const RULES = [
  ['en/em dash', /[–—]/],
  ['semicolon', /;/],
  ['arrow', /[←-⇿]|->|=>/],
  ['curly quote', /[“”‘’]/],
  ['citation lead-in', /(^|[.!?]\s+)(Theo (bảng|tài liệu|kết quả)|Từ (kết quả|bảng)|Kết quả cho thấy|Như vậy|Do đó có thể kết luận)/i],
  ['sentence starts with Vì', /(^|[.!?]\s+)Vì\s/],
];
const strings = [];
const walk = (v, where) => {
  if (typeof v === 'string') strings.push([where, v]);
  else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${where}[${i}]`));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, `${where}.${k}`);
};
for (const f of files) walk(require(f), f);
for (const f of ['build_srs.cjs', 'build_guide.cjs', 'build_test.cjs']) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/'([^'\n]*[À-ỹ][^'\n]*)'/g)) strings.push([f, m[1]]);
}
let hits = 0;
for (const [where, s] of strings) {
  const prose = s.replace(/"[^"]*"/g, '""');
  for (const [name, re] of RULES) if (re.test(prose)) { hits++; console.log(name.padEnd(24), where, JSON.stringify(s.slice(0, 140))); }
}
console.log('strings scanned', strings.length, 'hits', hits);
