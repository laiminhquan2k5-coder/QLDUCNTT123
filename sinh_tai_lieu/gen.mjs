// Turns a compact JSON spec into a .drawio file: node gen.mjs spec.json out.drawio
import { readFileSync, writeFileSync } from 'node:fs';

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const html = s => esc(String(s).split('\n').map(esc).join('<br>'));

function model() {
  const cells = [];
  let next = 2;
  const id = () => `c${next++}`;
  return {
    vertex(value, style, x, y, w, h, parent = '1', cellId = id()) {
      cells.push(`<mxCell id="${cellId}" value="${html(value)}" style="${style}" vertex="1" parent="${parent}"><mxGeometry x="${x}" y="${y}" width="${w}" height="${h}" as="geometry"/></mxCell>`);
      return cellId;
    },
    line(value, style, [x1, y1], [x2, y2], points = [], labelAt = 0) {
      const pts = points.length ? `<Array as="points">${points.map(([x, y]) => `<mxPoint x="${x}" y="${y}"/>`).join('')}</Array>` : '';
      cells.push(`<mxCell id="${id()}" value="${html(value)}" style="${style}" edge="1" parent="1"><mxGeometry relative="1" x="${labelAt}" as="geometry"><mxPoint x="${x1}" y="${y1}" as="sourcePoint"/><mxPoint x="${x2}" y="${y2}" as="targetPoint"/>${pts}</mxGeometry></mxCell>`);
    },
    link(value, style, source, target, points = []) {
      const pts = points.length ? `<Array as="points">${points.map(([x, y]) => `<mxPoint x="${x}" y="${y}"/>`).join('')}</Array>` : '';
      const edgeId = id();
      cells.push(`<mxCell id="${edgeId}" value="${html(value)}" style="${style}" edge="1" parent="1" source="${source}" target="${target}"><mxGeometry relative="1" as="geometry">${pts}</mxGeometry></mxCell>`);
      return edgeId;
    },
    endLabel(edgeId, text, x) {
      cells.push(`<mxCell id="${id()}" value="${html(text)}" style="edgeLabel;html=1;align=center;verticalAlign=middle;resizable=0;points=[];fontSize=11;labelBackgroundColor=#ffffff;" vertex="1" connectable="0" parent="${edgeId}"><mxGeometry x="${x}" relative="1" as="geometry"><mxPoint as="offset"/></mxGeometry></mxCell>`);
    },
    xml(name) {
      return `<mxfile host="drawio"><diagram name="${esc(name)}" id="d1"><mxGraphModel grid="0" page="0" math="0" shadow="0"><root><mxCell id="0"/><mxCell id="1" parent="0"/>${cells.join('')}</root></mxGraphModel></diagram></mxfile>`;
    },
  };
}

const FONT = 'fontFamily=Helvetica;fontSize=12;';
const TEXT = `text;html=1;strokeColor=none;fillColor=none;${FONT}`;

function sequence(spec) {
  const m = model();
  const gap = spec.spacing ?? 230;
  const xs = spec.participants.map((_, i) => 90 + i * gap);
  const icons = { actor: ['shape=umlActor', 30, 50], boundary: ['shape=umlBoundary', 50, 40], control: ['ellipse;shape=umlControl', 40, 44], entity: ['ellipse;shape=umlEntity', 40, 40] };
  const rows = [];
  let y = 140;
  const frames = [];
  for (const step of spec.steps) {
    const [kind, ...args] = step;
    if (kind === 'msg' || kind === 'ret') {
      const lines = String(args[2]).split('\n').length;
      y += 16 * (lines - 1);
      rows.push({ kind, from: args[0], to: args[1], text: args[2], y });
      y += 38;
    } else if (kind === 'self') {
      rows.push({ kind, from: args[0], to: args[0], text: args[1], y });
      y += 50 + 16 * Math.max(0, String(args[1]).split('\n').length - 2);
    } else if (kind === 'alt' || kind === 'opt' || kind === 'loop') {
      frames.push({ kind, top: y - 6, guards: [{ y: y - 6, text: args[0] }] });
      y += 46;
    } else if (kind === 'else') {
      frames.at(-1).guards.push({ y, text: args[0] });
      y += 46;
    } else if (kind === 'end') {
      const frame = frames.findLast(f => f.bottom === undefined);
      frame.bottom = y - 10;
      y += 14;
    }
  }
  const bottom = y + 20;
  spec.participants.forEach(([label, kind], i) => {
    const [shape, w, h] = icons[kind];
    m.vertex('', `${shape};html=1;outlineConnect=0;`, xs[i] - w / 2, 20, w, h);
    m.vertex(label, `${TEXT}align=center;verticalAlign=top;fontStyle=1;`, xs[i] - 95, 76, 190, 34);
    m.line('', 'endArrow=none;dashed=1;html=1;strokeColor=#666666;', [xs[i], 112], [xs[i], bottom]);
  });
  spec.participants.forEach((_, i) => {
    const mine = rows.filter(r => r.from === i || r.to === i);
    if (!mine.length) return;
    const top = Math.min(...mine.map(r => r.y)) - 14, end = Math.max(...mine.map(r => r.y + (r.kind === 'self' ? 22 : 0))) + 14;
    m.vertex('', 'html=1;fillColor=#ffffff;strokeColor=#000000;', xs[i] - 6, top, 12, end - top);
  });
  const left = Math.min(...xs) - 70, right = Math.max(...xs) + 150;
  for (const f of frames) {
    m.vertex(f.kind, 'shape=umlFrame;whiteSpace=wrap;html=1;width=50;height=22;fontStyle=1;fillColor=none;' + FONT, left, f.top, right - left, f.bottom - f.top);
    f.guards.forEach((g, k) => {
      if (k > 0) m.line('', 'endArrow=none;dashed=1;html=1;', [left, g.y], [right, g.y]);
      m.vertex(`[${g.text}]`, `${TEXT}align=left;fontStyle=1;labelBackgroundColor=#ffffff;`, Math.min(...xs) + 14, g.y + 1, 300, 20);
    });
  }
  for (const r of rows) {
    const x1 = xs[r.from], x2 = xs[r.to];
    if (r.kind === 'self') {
      m.line('', 'html=1;endArrow=block;endFill=1;rounded=0;', [x1 + 6, r.y], [x1 + 6, r.y + 22], [[x1 + 36, r.y], [x1 + 36, r.y + 22]]);
      m.vertex(r.text, `${TEXT}align=left;verticalAlign=top;`, x1 + 42, r.y - 6, 220, 16 * String(r.text).split('\n').length + 4);
      continue;
    }
    const dir = Math.sign(x2 - x1);
    const style = (r.kind === 'ret' ? 'html=1;dashed=1;endArrow=open;endFill=0;' : 'html=1;endArrow=block;endFill=1;') + 'verticalAlign=bottom;labelBackgroundColor=#ffffff;';
    // On a message that crosses other lifelines, keep the label in the first gap next to the sender.
    const span = Math.abs(r.to - r.from);
    m.line(r.text, style + FONT, [x1 + 6 * dir, r.y], [x2 - 6 * dir, r.y], [], -(1 - 1 / span));
  }
  return m.xml(spec.title);
}

function useCase(spec) {
  const m = model();
  const ids = {};
  const b = spec.boundary;
  m.vertex('', 'rounded=0;whiteSpace=wrap;html=1;fillColor=none;dashed=1;', b.x, b.y, b.w, b.h);
  m.vertex(spec.title, `${TEXT}fontSize=18;fontStyle=1;align=center;`, b.x, b.y + 12, b.w, 30);
  for (const a of spec.actors) ids[a.id] = m.vertex(a.label, `shape=umlActor;verticalLabelPosition=bottom;verticalAlign=top;html=1;outlineConnect=0;${FONT}`, a.x, a.y, 30, 60);
  for (const u of spec.usecases) ids[u.id] = m.vertex(u.label, `ellipse;whiteSpace=wrap;html=1;${FONT}`, u.x, u.y, u.w ?? 150, u.h ?? 70);
  for (const [from, to, type = 'assoc'] of spec.links) {
    // leftEntry ends each association at the ellipse's leftmost point, so lines to a column never cut through its neighbours.
    if (type === 'assoc') m.link('', `endArrow=none;html=1;${spec.leftEntry ? 'entryX=0;entryY=0.5;entryDx=0;entryDy=0;' : ''}`, ids[from], ids[to]);
    else if (type === 'generalize') m.link('', 'endArrow=block;endFill=0;endSize=12;html=1;', ids[from], ids[to]);
    else m.link(`«${type}»`, `endArrow=open;endFill=0;dashed=1;html=1;fontSize=11;`, ids[from], ids[to]);
  }
  return m.xml(spec.title);
}

function activity(spec) {
  const m = model();
  const laneH = spec.laneHeight ?? 170, head = 40, width = spec.width;
  m.vertex(spec.title, `rounded=0;whiteSpace=wrap;html=1;horizontal=0;fontStyle=1;fontSize=14;`, 0, 0, head, laneH * spec.lanes.length);
  spec.lanes.forEach((label, i) => {
    m.vertex(label, 'rounded=0;whiteSpace=wrap;html=1;horizontal=0;fontStyle=1;' + FONT, head, i * laneH, head, laneH);
    m.vertex('', 'rounded=0;whiteSpace=wrap;html=1;fillColor=none;', head * 2, i * laneH, width, laneH);
  });
  const ids = {};
  const shapes = {
    start: ['ellipse;html=1;fillColor=#d5e8d4;strokeColor=#82b366;', 34, 34],
    end: ['ellipse;html=1;fillColor=#f8cecc;strokeColor=#b85450;strokeWidth=3;', 34, 34],
    task: [`rounded=1;whiteSpace=wrap;html=1;fillColor=#dae8fc;strokeColor=#6c8ebf;${FONT}`, 130, 60],
    gateway: [`rhombus;whiteSpace=wrap;html=1;fillColor=#fff2cc;strokeColor=#d6b656;labelPosition=center;verticalLabelPosition=top;align=center;verticalAlign=bottom;whiteSpace=nowrap;${FONT}`, 44, 44],
  };
  // A gateway label sits above the diamond unless an edge leaves from there.
  const labelPlaces = {
    below: 'verticalLabelPosition=bottom;verticalAlign=top;',
    topLeft: 'labelPosition=left;verticalLabelPosition=top;align=right;verticalAlign=bottom;',
    topRight: 'labelPosition=right;verticalLabelPosition=top;align=left;verticalAlign=bottom;',
    bottomLeft: 'labelPosition=left;verticalLabelPosition=bottom;align=right;verticalAlign=top;',
  };
  for (const n of spec.nodes) {
    const [style, w, h] = shapes[n.type];
    const cy = n.lane * laneH + (n.dy ?? laneH / 2);
    ids[n.id] = m.vertex(n.label ?? '', style + (labelPlaces[n.labelAt] ?? ''), head * 2 + n.x - w / 2, cy - h / 2, w, h);
  }
  for (const [from, to, label = '', extra = '', points = []] of spec.edges) {
    m.link(label, `edgeStyle=orthogonalEdgeStyle;rounded=0;html=1;endArrow=block;endFill=1;fontSize=11;labelBackgroundColor=#ffffff;${extra}`, ids[from], ids[to], points);
  }
  return m.xml(spec.title);
}

// Boxes with a bold header row and one text row per line; used for both the ERD and the class diagram.
function boxes(spec) {
  const m = model();
  const ids = {};
  const rowH = 18;
  for (const box of spec.boxes) {
    const sections = box.sections ?? [box.rows];
    const lines = sections.reduce((n, s) => n + s.length, 0);
    const h = 26 + lines * rowH + (sections.length - 1) * 8;
    const parent = m.vertex(box.title, `swimlane;fontStyle=1;childLayout=stackLayout;horizontal=1;startSize=26;horizontalStack=0;resizeParent=1;collapsible=0;html=1;fillColor=${box.fill ?? '#dae8fc'};strokeColor=#6c8ebf;${FONT}`, box.x, box.y, box.w ?? 200, h);
    ids[box.id] = parent;
    let y = 26;
    sections.forEach((rows, k) => {
      if (k > 0) { m.vertex('', 'line;strokeWidth=1;fillColor=none;align=left;verticalAlign=middle;spacingTop=-1;spacingLeft=3;spacingRight=3;rotatable=0;labelPosition=right;points=[];portConstraint=eastwest;', 0, y, box.w ?? 200, 8, parent); y += 8; }
      for (const row of rows) {
        const style = row.startsWith('PK ') ? 'fontStyle=5;' : row.startsWith('FK ') ? 'fontStyle=2;' : '';
        m.vertex(row, `text;strokeColor=none;fillColor=none;align=left;verticalAlign=middle;spacingLeft=6;html=1;fontFamily=Helvetica;fontSize=11;${style}`, 0, y, box.w ?? 200, rowH, parent);
        y += rowH;
      }
    });
  }
  const ends = { '1': 'ERmandOne', 'n': 'ERmany', '0..1': 'ERzeroToOne', '0..n': 'ERzeroToMany' };
  for (const [from, to, kind = '1:n', label = '', points = []] of spec.links) {
    let style;
    if (kind === 'logical') style = 'endArrow=none;dashed=1;html=1;';
    else if (kind.startsWith('uml:')) {
      const [, a, b] = kind.split(':');
      const edge = m.link(label, 'endArrow=none;html=1;fontSize=11;', ids[from], ids[to], points);
      m.endLabel(edge, a, -0.8); m.endLabel(edge, b, 0.8);
      continue;
    } else {
      const [a, b] = kind.split(':');
      style = `html=1;startArrow=${ends[a]};endArrow=${ends[b]};startFill=0;endFill=0;startSize=10;endSize=10;`;
    }
    m.link(label, style + 'fontSize=11;', ids[from], ids[to], points);
  }
  return m.xml(spec.title);
}

const [specPath, outPath] = process.argv.slice(2);
const spec = JSON.parse(readFileSync(specPath, 'utf8'));
const build = { sequence, useCase, activity, boxes }[spec.kind];
writeFileSync(outPath, build(spec));
