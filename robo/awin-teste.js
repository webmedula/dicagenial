// Diagnóstico da Awin: lista os catálogos de produtos (feeds) que a conta pode usar e mostra uma amostra de um deles.
// Só escreve no log. Uso: node robo/awin-teste.js [termo para procurar na amostra]
import zlib from 'node:zlib';
const chave = (process.env.AWIN_FEED_KEY || '').trim();
const termo = (process.argv[2] || '').toLowerCase();
const lojaAmostra = (process.env.LOJA || '').toLowerCase();
if (!chave) { console.log('Falta o segredo AWIN_FEED_KEY.'); process.exit(0); }
console.log(`Chave do catálogo com ${chave.length} caracteres`);
const BASE = 'https://productdata.awin.com/datafeed';
// CSV simples com aspas
const csv = t => { const l = []; let c = [], v = '', q = false;
  for (let i = 0; i < t.length; i++) { const ch = t[i];
    if (q) { if (ch === '"' && t[i + 1] === '"') { v += '"'; i++; } else if (ch === '"') q = false; else v += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { c.push(v); v = ''; } else if (ch === '\n') { c.push(v); l.push(c); c = []; v = ''; } else if (ch !== '\r') v += ch; }
  if (v || c.length) { c.push(v); l.push(c); } return l; };

const r = await fetch(`${BASE}/list/apikey/${chave}`);
const txt = await r.text();
console.log(`[lista de catálogos] HTTP ${r.status}, ${txt.length} caracteres`);
if (!r.ok) { console.log(txt.slice(0, 300)); process.exit(0); }
const linhas = csv(txt); const cab = linhas.shift();
console.log(`Colunas: ${cab.join(' | ')}`);
const col = n => cab.findIndex(x => x.toLowerCase().includes(n));
const iAid = col('advertiser id');
const [iNome, iReg, iSt, iFid, iQtd, iLang] = ['advertiser name', 'region', 'membership', 'feed id', 'no of products', 'language'].map(col);
const br = linhas.filter(l => /BR|Brazil|Brasil/i.test(l[iReg] || '') || /Portug/i.test(l[iLang] || ''));
console.log(`Total de catálogos na Awin: ${linhas.length}; do Brasil ou em português: ${br.length}`);
const ativos = br.filter(l => /active/i.test(l[iSt] || ''));
console.log(`Com parceria ativa nesta conta: ${ativos.length}`);
for (const l of br.sort((a, b) => (a[iNome] || '').localeCompare(b[iNome] || ''))) console.log(` - ${l[iNome]} (anunciante ${l[iAid]}) | parceria: ${l[iSt]} | catálogo ${l[iFid]} | ${l[iQtd]} produtos | ${l[iReg]}`);

const alvo = ativos.find(l => !lojaAmostra || (l[iNome] || '').toLowerCase().includes(lojaAmostra));
if (alvo) {
  const fid = alvo[iFid];
  const cols = 'aw_deep_link,product_name,aw_product_id,merchant_product_id,merchant_image_url,search_price,rrp_price,currency,in_stock,ean,brand_name,merchant_name';
  const d = await fetch(`${BASE}/download/apikey/${chave}/language/pt/fid/${fid}/columns/${cols}/format/csv/delimiter/%2C/compression/gzip/`);
  console.log(`[amostra do catálogo ${fid} de ${alvo[iNome]}] HTTP ${d.status}`);
  if (d.ok) { const t = zlib.gunzipSync(Buffer.from(await d.arrayBuffer())).toString('utf8'); const ls = csv(t);
    console.log(`Colunas: ${ls[0].join(' | ')}`);
    if (termo === 'modelos') { // lista cada modelo uma vez (sem tamanho), com o menor preço
      const h = ls[0]; const iN = h.indexOf('product_name'), iP = h.indexOf('search_price'); const m = new Map();
      for (const l of ls.slice(1)) { const n = (l[iN] || '').replace(/\s+\d{2}(\.\d)?$/, ''); const p = +l[iP]; if (n && (!m.has(n) || p < m.get(n))) m.set(n, p); }
      console.log(`${m.size} modelos`); for (const [n, p] of [...m].sort()) console.log(` = ${n} | ${p}`); process.exit(0); }
    const achados = (termo ? ls.filter(l => l.join(' ').toLowerCase().includes(termo)) : ls.slice(1)).slice(0, 15);
    // O link de afiliado traz o número da conta; mostra só o começo.
    for (const l of achados) console.log(' > ' + l.map((x, i) => (ls[0][i] === 'aw_deep_link' ? x.slice(0, 40) + '...' : x)).join(' | ').slice(0, 400)); }
}
