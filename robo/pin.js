// Gera imagens estáticas dos reviews para Pinterest (1000x1500) e Facebook/Instagram feed (1080x1350).
// Dois modelos por review, sem preço na arte (o pin vive meses e o preço muda):
//   <slug>-pin-nota.jpg  → foto grande, nome, nota e "para quem é"
//   <slug>-pin-pros.jpg  → prós e ponto de atenção do review
//   <slug>-feed.jpg      → versão 4:5 do modelo "nota", para o feed do Facebook/Instagram
// Usa as mesmas fontes e cores dos vídeos (robo/video/fontes, instaladas no sistema pelo workflow).
// Precisa de data/produtos-site.json (rode antes `node robo/gerar.js`).
// Nome longo demais na arte: ponha `nome_curto: ...` no cabeçalho do review.
// Uso: node robo/pin.js slug1,slug2 [--saida pasta]    (teste sem internet: VIDEO_FOTO_TESTE=foto.jpg)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { caminho, lerJson, lerConteudo } from './util.js';

const COR = { azul: '#1A6FD6', laranja: '#F7941D', tinta: '#101A33', suave: '#55607A', fundo: '#F4F6FB', linha: '#DBE1EE', verde: '#0B7A4B' };
const args = process.argv.slice(2);
const iSaida = args.indexOf('--saida');
const SAIDA = iSaida >= 0 ? path.resolve(args[iSaida + 1]) : caminho('dist-pins');
const slugs = args.filter((a, i) => !a.startsWith('--') && (iSaida < 0 || i !== iSaida + 1)).join(',').split(',').filter(Boolean);
const produtos = lerJson(caminho('data/produtos-site.json'), []);

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const nota = n => String(n).replace('.', ',');
function linhas(txt, tam, larg, max = 3, fator = 0.5) {
  const cabe = Math.floor(larg / (tam * fator));
  const out = [];
  let l = '';
  for (const p of String(txt).split(/\s+/)) {
    if ((l + ' ' + p).trim().length > cabe && l) { out.push(l); l = p; } else l = (l + ' ' + p).trim();
  }
  if (l) out.push(l);
  if (out.length > max) { out.length = max; out[max - 1] = out[max - 1].replace(/[\s,.;:]*\S*$/, '') + '…'; }
  return out;
}
const texto = (x, y, ls, { tam, cor = COR.tinta, fonte = 'DG Texto', peso = 400, ancora = 'start', alt = 1.2 }) =>
  `<text x="${x}" y="${y}" font-family="${fonte}" font-weight="${peso}" font-size="${tam}" fill="${cor}" text-anchor="${ancora}">${ls.map((s, i) => `<tspan x="${x}" dy="${i ? tam * alt : 0}">${esc(s)}</tspan>`).join('')}</text>`;
const logoSvg = fs.readFileSync(caminho('static/img/logo.svg'), 'utf8').replace(/^<svg[^>]*>|<\/svg>\s*$/g, '').replace(/<title>.*?<\/title>/, '');
const logo = (x, y, w, claro) => `<g transform="translate(${x},${y}) scale(${w / 466})">${claro ? logoSvg.replace(/#1A6FD6/g, '#FFFFFF') : logoSvg}</g>`;
const check = (cx, cy, r, cor) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${cor}"/><polyline points="${cx - r * .42},${cy + r * .02} ${cx - r * .1},${cy + r * .34} ${cx + r * .45},${cy - r * .3}" fill="none" stroke="#fff" stroke-width="${r * .22}" stroke-linecap="round" stroke-linejoin="round"/>`;
const alerta = (cx, cy, r) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${COR.laranja}"/><rect x="${cx - r * .1}" y="${cy - r * .5}" width="${r * .2}" height="${r * .58}" rx="${r * .1}" fill="#fff"/><circle cx="${cx}" cy="${cy + r * .38}" r="${r * .12}" fill="#fff"/>`;
const foto = (d, x, y, lado, r = 48) => `<rect x="${x}" y="${y + 16}" width="${lado}" height="${lado}" rx="${r}" fill="#0B1F45" opacity="0.10"/>`
  + `<clipPath id="cf"><rect x="${x}" y="${y}" width="${lado}" height="${lado}" rx="${r}"/></clipPath>`
  + `<rect x="${x}" y="${y}" width="${lado}" height="${lado}" rx="${r}" fill="${d.fundoFoto}"/>`
  + `<image href="${d.foto}" clip-path="url(#cf)" x="${x + lado * 0.04}" y="${y + lado * 0.04}" width="${lado * 0.92}" height="${lado * 0.92}" preserveAspectRatio="xMidYMid meet"/>`;
function anel(cx, cy, r, n, tam) {
  const v = 2 * Math.PI * r;
  return `<circle cx="${cx}" cy="${cy}" r="${r + r * 0.24}" fill="#fff"/><circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${COR.linha}" stroke-width="${r * 0.18}"/>`
    + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${COR.laranja}" stroke-width="${r * 0.18}" stroke-linecap="round" stroke-dasharray="${v * n / 10} ${v}" transform="rotate(-90 ${cx} ${cy})"/>`
    + texto(cx, cy + tam * 0.34, [nota(Number(n).toFixed(1))], { tam, fonte: 'DG Titulo', peso: 700, ancora: 'middle' });
}
const svg = (L, A, g) => `<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${A}" viewBox="0 0 ${L} ${A}">${g}</svg>`;

// Modelo "nota": faixa azul com logo e nome, foto grande, cartão com nota e para quem é.
function modeloNota(d, L, A) {
  const g = [], k = L / 1000;
  const nomeL = linhas(d.nomeCurto, 80 * k, 900 * k, 2, 0.52);
  const yPerg = 240 * k + (nomeL.length - 1) * 82 * k + 70 * k;
  const fotoTopo = yPerg + 60 * k, cartaoH = 250 * k, rodape = 100 * k;
  const lado = Math.min(660 * k, A - fotoTopo - cartaoH - 40 * k - rodape);
  const faixa = fotoTopo + lado * 0.45;
  g.push(`<rect width="${L}" height="${A}" fill="${COR.fundo}"/>`);
  g.push(`<path d="M0 0H${L}V${faixa - 50 * k}Q${L / 2} ${faixa + 50 * k} 0 ${faixa - 50 * k}Z" fill="${COR.azul}"/>`);
  g.push(`<circle cx="${L - 60 * k}" cy="${140 * k}" r="${230 * k}" fill="#fff" opacity="0.06"/>`);
  g.push(logo(L / 2 - 170 * k, 54 * k, 340 * k, true));
  g.push(texto(L / 2, 240 * k, nomeL, { tam: 80 * k, cor: '#fff', fonte: 'DG Titulo', peso: 700, ancora: 'middle', alt: 1.02 }));
  g.push(texto(L / 2, yPerg, ['Vale a pena? Review honesto'], { tam: 42 * k, cor: '#FFD9A8', peso: 700, ancora: 'middle' }));
  g.push(foto(d, L / 2 - lado / 2, fotoTopo, lado));
  const cy = fotoTopo + lado + 40 * k, ch = cartaoH;
  g.push(`<rect x="${50 * k}" y="${cy}" width="${L - 100 * k}" height="${ch}" rx="${36 * k}" fill="#fff" stroke="${COR.linha}" stroke-width="2"/>`);
  const r = 76 * k;
  g.push(anel(50 * k + 36 * k + r * 1.24, cy + ch / 2, r, d.nota, r * 0.95));
  const tx = 50 * k + 72 * k + r * 2.48;
  const pq = linhas(d.paraQuem, 33 * k, L - tx - 70 * k, 3, 0.5);
  const ty = cy + ch / 2 - (pq.length * 41 * k) / 2 - 8 * k;
  g.push(texto(tx, ty, ['NOTA DO DICA GENIAL'], { tam: 28 * k, cor: COR.laranja, peso: 700 }));
  g.push(texto(tx, ty + 50 * k, pq, { tam: 33 * k, alt: 1.25 }));
  g.push(texto(L / 2, A - 46 * k, ['Review completo em dicagenial.com.br · #publi'], { tam: 30 * k, cor: COR.suave, peso: 700, ancora: 'middle' }));
  return svg(L, A, g.join(''));
}

// Modelo "prós": título, foto menor, 3 pontos fortes e 1 ponto de atenção.
function modeloPros(d, L, A) {
  const g = [], k = L / 1000;
  g.push(`<rect width="${L}" height="${A}" fill="${COR.fundo}"/>`);
  g.push(`<rect width="${L}" height="${430 * k}" fill="${COR.azul}"/>`);
  g.push(logo(60 * k, 50 * k, 280 * k, true));
  g.push(`<rect x="${60 * k}" y="${150 * k}" width="${330 * k}" height="${58 * k}" rx="${29 * k}" fill="${COR.laranja}"/>`);
  g.push(texto(225 * k, 190 * k, ['PRÓS E CONTRAS'], { tam: 28 * k, cor: '#fff', peso: 700, ancora: 'middle' }));
  g.push(texto(60 * k, 290 * k, linhas(d.nomeCurto, 64 * k, 540 * k, 2, 0.52), { tam: 64 * k, cor: '#fff', fonte: 'DG Titulo', peso: 700, alt: 1.04 }));
  g.push(foto(d, 640 * k, 110 * k, 300 * k, 36 * k));
  g.push(`<g transform="translate(${880 * k},${440 * k})">${anel(0, 0, 52 * k, d.nota, 50 * k)}</g>`);
  let y = 520 * k;
  const itens = [...d.pros.map(p => [p, 'pro']), ...(d.contra ? [[d.contra, 'contra']] : [])];
  for (const [txt, tipo] of itens) {
    const ls = linhas(txt, 40 * k, 720 * k, 2, 0.5);
    const rot = tipo === 'contra';
    const h = (64 + ls.length * 50 + (rot ? 38 : 0)) * k;
    g.push(`<rect x="${50 * k}" y="${y}" width="${L - 100 * k}" height="${h}" rx="${28 * k}" fill="#fff" stroke="${rot ? COR.laranja : COR.linha}" stroke-width="${rot ? 4 : 2}"/>`);
    g.push(rot ? alerta(115 * k, y + h / 2, 30 * k) : check(115 * k, y + h / 2, 30 * k, COR.verde));
    if (rot) g.push(texto(170 * k, y + 50 * k, ['PONTO DE ATENÇÃO'], { tam: 26 * k, cor: COR.laranja, peso: 700 }));
    g.push(texto(170 * k, y + (rot ? 98 : 62) * k, ls, { tam: 40 * k, alt: 1.25 }));
    y += h + 22 * k;
  }
  const yb = Math.min(y + 30 * k, A - 185 * k);
  g.push(`<rect x="${L / 2 - 330 * k}" y="${yb}" width="${660 * k}" height="${100 * k}" rx="${50 * k}" fill="${COR.tinta}"/>`);
  g.push(texto(L / 2, yb + 64 * k, ['Review completo no link'], { tam: 42 * k, cor: '#fff', fonte: 'DG Titulo', peso: 700, ancora: 'middle' }));
  g.push(texto(L / 2, A - 40 * k, ['dicagenial.com.br · #publi · links de afiliado'], { tam: 28 * k, cor: COR.suave, peso: 700, ancora: 'middle' }));
  return svg(L, A, g.join(''));
}

async function fotoBase64(url, tmp) {
  let buf;
  if (process.env.VIDEO_FOTO_TESTE) buf = fs.readFileSync(process.env.VIDEO_FOTO_TESTE);
  else if (url.startsWith('/')) buf = fs.readFileSync(caminho('static', url));
  else {
    const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`foto respondeu ${r.status}`);
    buf = Buffer.from(await r.arrayBuffer());
  }
  const ent = path.join(tmp, 'foto-orig'), sai = path.join(tmp, 'foto.jpg');
  fs.writeFileSync(ent, buf);
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', ent, '-vf', 'scale=760:760:force_original_aspect_ratio=decrease:flags=lanczos', '-q:v', '3', sai]);
  const px = execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', sai, '-vf', 'crop=4:4:2:2,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  return { foto: 'data:image/jpeg;base64,' + fs.readFileSync(sai).toString('base64'), fundo: '#' + [...px.subarray(0, 3)].map(v => v.toString(16).padStart(2, '0')).join('') };
}

function dadosDe(p) {
  const r = lerConteudo(caminho('conteudo/reviews', p.slug + '.md'));
  const curto = s => s.replace(/\s*\([^)]*\)/g, '').trim();
  return {
    nomeCurto: r.nome_curto || p.nome.replace(/^(Tênis|Fone( de ouvido)?|Air fryer|Fritadeira)\s+/i, '').replace(/\s*\([^)]*\)/g, '').replace(/\s+\d+x\d+\s*cm$/i, '').replace(/\s+\d+([,.]\d+)?\s*kg$/i, '').trim(),
    nota: Number(p.nota),
    paraQuem: 'Para ' + (r.para_quem || p.dica || '').replace(/^Para\s+/i, '').replace(/^./, c => c.toLowerCase()),
    pros: (r.pros || []).slice(0, 3).map(curto),
    contra: (r.contras || [])[0] ? curto(r.contras[0]) : null,
    imagem: p.imagem,
  };
}

function jpg(svgTxt, tmp, nome) {
  const s = path.join(tmp, nome + '.svg');
  fs.writeFileSync(s, svgTxt);
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', s, '-q:v', '2', path.join(SAIDA, nome + '.jpg')]);
}

let falhas = 0;
fs.mkdirSync(SAIDA, { recursive: true });
for (const slug of slugs) {
  const p = produtos.find(x => x.slug === slug);
  if (!p) { console.warn(`! ${slug}: não está em data/produtos-site.json`); falhas++; continue; }
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pin-'));
  try {
    const d = dadosDe(p);
    ({ foto: d.foto, fundo: d.fundoFoto } = await fotoBase64(d.imagem, tmp));
    jpg(modeloNota(d, 1000, 1500), tmp, `${slug}-pin-nota`);
    jpg(modeloPros(d, 1000, 1500), tmp, `${slug}-pin-pros`);
    jpg(modeloNota(d, 1080, 1350), tmp, `${slug}-feed`);
    console.log(`📌 ${slug}: 3 imagens em ${path.relative(process.cwd(), SAIDA)}`);
  } catch (e) { console.warn(`! ${slug}: ${e.message}`); falhas++; }
  finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}
if (falhas && falhas === slugs.length) process.exitCode = 1;
