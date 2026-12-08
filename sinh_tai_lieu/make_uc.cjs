// Writes one draw.io use case spec per function group, in the format of gen.mjs.
// Use cases stand in one column right of the actor: a line reaches the column only at its own ellipse, so no line crosses another.
const fs = require('fs');
const path = require('path');
const outDir = process.argv[2];
const W = 250, H = 64, GAP = 22, MARGIN = 110, OFFSET = 300;

function column(funcs) {
  const height = funcs.length * (H + GAP) - GAP;
  return funcs.map((f, i) => ({ id: `u${i + 1}`, label: f.title, x: OFFSET, y: Math.round(i * (H + GAP) - height / 2), w: W, h: H }));
}

function spec(group) {
  const raw = column(group.funcs);
  const left = Math.min(...raw.map(u => u.x)) - MARGIN, top = Math.min(...raw.map(u => u.y)) - 60;
  const roles = group.key === 'common' ? 220 : 0;
  const dx = 90 + roles, dy = -top;
  const usecases = raw.map(u => ({ ...u, x: u.x + dx, y: u.y + dy }));
  // The actor's centre is the origin, the umlActor shape is 30x60.
  const actors = [{ id: 'a', label: group.diagram.actor, x: dx - 15, y: dy - 30 }];
  const links = usecases.map(u => ['a', u.id]);
  if (roles) {
    // Every role signs in the same way, so the three roles specialise one generic user.
    ['Khách hàng', 'Nhân viên thẩm định', 'Quản trị viên'].forEach((label, i) => {
      actors.push({ id: `r${i}`, label, x: dx - 15 - roles, y: dy - 30 + (i - 1) * 150 });
      links.push([`r${i}`, 'a', 'generalize']);
    });
  }
  const boundaryX = left + dx;
  return {
    kind: 'useCase',
    leftEntry: true,
    title: group.diagram.title,
    boundary: { x: boundaryX, y: 0, w: Math.max(...usecases.map(u => u.x + u.w)) + MARGIN - boundaryX, h: Math.max(...usecases.map(u => u.y + u.h)) + 25 },
    actors,
    usecases,
    links,
  };
}

for (const key of ['common', 'customer', 'appraiser', 'admin']) {
  const group = require(`./spec/${key}.cjs`);
  const s = spec(group);
  fs.writeFileSync(path.join(outDir, `${group.diagram.file}.json`), JSON.stringify(s, null, 1));
  console.log(group.diagram.file, s.usecases.length, 'use cases', `${s.boundary.w}x${s.boundary.h}`);
}
