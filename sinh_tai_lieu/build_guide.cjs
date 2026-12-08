// Builds the user guide docx from the guide part of spec/*.cjs. Usage: node build_guide.cjs <out.docx>
const os = require('os');
const path = require('path');
const D = require('./docx.cjs');

const meta = require('./spec/meta.cjs');
const groups = ['common', 'customer', 'appraiser', 'admin'].map(k => require(`./spec/${k}.cjs`));
const SHOTS = path.join(__dirname, 'shots');
const outFile = process.argv[2];
const CHAPTER = {
  common: 'Chức năng dùng chung',
  customer: 'Chức năng dành cho khách hàng',
  appraiser: 'Chức năng dành cho nhân viên thẩm định',
  admin: 'Chức năng dành cho quản trị viên',
};

const out = [];
const doc = D.createDocument();
const captions = new Set();
const steps = items => items.map((s, i) => D.bullet(`Bước ${i + 1}: ${s}`));

out.push(D.heading(1, 'Giới thiệu chung'), ...meta.guide.intro.map(D.bodyText));
out.push(D.heading(2, 'Truy cập hệ thống'), ...steps(meta.guide.access));

for (const g of groups) {
  out.push(D.heading(1, CHAPTER[g.key]), D.bodyText(g.overview));
  for (const f of g.funcs) {
    const shotTitles = new Map(f.shots);
    out.push(D.heading(2, f.title), D.bodyText(f.guide.intro), D.label('Thao tác:'), ...steps(f.guide.steps));
    for (const shot of f.guide.shots) {
      const title = shotTitles.get(shot);
      if (captions.has(title)) throw new Error('duplicate caption: ' + title);
      captions.add(title);
      out.push(doc.image(path.join(SHOTS, `${shot}.png`)), D.caption('Hình', title));
    }
  }
}

D.writeDocx({
  workDir: path.join(os.tmpdir(), 'qldacntt_guide'), outFile, coverTitle: meta.guide.coverTitle, date: meta.date,
  lists: ['figures'], content: out, images: doc.images, tocLevels: 2,
});
console.log('functions', groups.reduce((a, g) => a + g.funcs.length, 0), 'images', doc.images.length);
