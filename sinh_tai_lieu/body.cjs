// Split <w:body> into top-level blocks: {kind:'p'|'tbl'|'other', xml}
const fs=require('fs');
function splitBody(xml){
  const bStart=xml.indexOf('<w:body>')+8, bEnd=xml.lastIndexOf('</w:body>');
  const body=xml.slice(bStart,bEnd); const blocks=[]; let i=0;
  const re=/<(\/?)(w:p|w:tbl|w:sdt|w:sectPr|w:bookmarkStart|w:bookmarkEnd)\b[^>]*?(\/?)>/g;
  while(i<body.length){
    re.lastIndex=i; const m=re.exec(body); if(!m) {blocks.push({kind:'other',xml:body.slice(i)});break;}
    if(m.index>i) blocks.push({kind:'other',xml:body.slice(i,m.index)});
    const tag=m[2];
    if(m[3]==='/'){ blocks.push({kind:tag.slice(2),xml:m[0]}); i=re.lastIndex; continue; }
    // find matching close, counting nesting of same tag
    let depth=1, j=re.lastIndex; const r2=new RegExp("<(/?)"+tag+"(?=[ />])[^>]*?(/?)>","g");
    while(depth>0){ r2.lastIndex=j; const n=r2.exec(body); if(!n) throw new Error("unclosed "+tag+" at "+m.index+": "+body.slice(m.index,m.index+300)); j=r2.lastIndex; if(n[2]==='/')continue; depth+= n[1]?-1:1; }
    blocks.push({kind:tag.slice(2),xml:body.slice(m.index,j)}); i=j;
  }
  return {head:xml.slice(0,bStart),blocks,tail:xml.slice(bEnd)};
}
const text=x=>[...x.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map(m=>m[1]).join('');
module.exports={splitBody,text};
if(require.main===module){
  const {blocks}=splitBody(fs.readFileSync(process.argv[2],'utf8'));
  const kinds={}; blocks.forEach(b=>kinds[b.kind]=(kinds[b.kind]||0)+1); console.log(kinds);
  const want=process.argv.slice(3).map(s=>new RegExp(s));
  blocks.forEach((b,k)=>{ if(b.kind!=='p')return; const t=text(b.xml); if(want.some(r=>r.test(t))) console.log('\n#'+k, b.xml.slice(0,1500)); });
}
