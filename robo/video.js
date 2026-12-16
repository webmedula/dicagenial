// Gera vídeos curtos verticais (1080x1920, 15 s) dos reviews para Reels, TikTok, Shorts e Pinterest.
// Cada vídeo: gancho com a foto do produto, 3 pontos fortes + 1 ponto de atenção (do review),
// nota, preço do robô e chamada para o link. Sem dependências: o Node desenha cada quadro em SVG
// e o ffmpeg (já instalado nos runners do GitHub) transforma em MP4.
// Precisa de data/produtos-site.json (rode antes `node robo/gerar.js`).
// Uso: node robo/video.js [slug1,slug2...] [--saida pasta]
//   Sem slugs: gera os da fila social (data/fila-social.json), ou seja, review novo ou queda de preço.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { caminho, config, lerJson, lerConteudo } from './util.js';
import { LOJAS_AWIN } from './lojas/awin.js';
import { trilha } from './video/trilha.js';

const L = 1080, A = 1920, FPS = 30, DUR = 15;
const COR = { azul: '#1A6FD6', azulEsc: '#1257AD', laranja: '#F7941D', tinta: '#101A33', suave: '#55607A', fundo: '#F4F6FB', linha: '#DBE1EE', verde: '#0B7A4B', vermelho: '#B93815' };
const LOJA = { shopee: 'Shopee', mercadolivre: 'Mercado Livre', amazon: 'Amazon', aliexpress: 'AliExpress', ...Object.fromEntries(Object.entries(LOJAS_AWIN).map(([k, v]) => [k, v.nome])) };

const args = process.argv.slice(2);
const iSaida = args.indexOf('--saida');
const SAIDA = iSaida >= 0 ? path.resolve(args[iSaida + 1]) : caminho('dist-videos');
const pedidos = args.filter((a, i) => !a.startsWith('--') && (iSaida < 0 || i !== iSaida + 1)).join(',').split(',').filter(Boolean);

const cfg = config();
const produtos = lerJson(caminho('data/produtos-site.json'), []);
const precos = lerJson(caminho('data/precos.json'), {});
const slugs = pedidos.length ? pedidos : lerJson(caminho('data/fila-social.json'), []).map(p => p.slug);

// ---------- desenho ----------
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const lim = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const fase = (t, ini, dur) => lim((t - ini) / dur);
const saida3 = x => 1 - (1 - x) ** 3;
const volta = x => { const c = 1.6; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
const brl = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }).replace(/\s/g, ' ');
const nota = n => String(n).replace('.', ',');

// Quebra o texto em linhas pela largura média das letras (sem medir a fonte de verdade).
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

function quadro(t, d) {
  const g = [];
  // Cena 1 (0 a 3,4 s): gancho. Cena 2 (3,4 a 9,4 s): pontos. Cena 3 (9,4 a 12,8 s): nota e preço. Cena 4: chamada.
  const c2 = saida3(fase(t, 3.2, 0.7)), c3 = saida3(fase(t, 9.2, 0.6)), c4 = saida3(fase(t, 12.6, 0.6));

  // Fundo: claro, com faixa azul no alto que encolhe na cena 2 e volta a encher na cena 4.
  const faixa = 980 - 640 * c2 + 420 * c3 + (A + 100 - 760) * c4;
  g.push(`<rect width="${L}" height="${A}" fill="${COR.fundo}"/>`);
  g.push(`<path d="M0 0H${L}V${faixa - 60}Q${L / 2} ${faixa + 60} 0 ${faixa - 60}Z" fill="${COR.azul}"/>`);
  g.push(`<circle cx="${L - 80 + 40 * Math.sin(t / 2)}" cy="${180 + 30 * Math.cos(t / 2.5)}" r="260" fill="#FFFFFF" opacity="0.06"/>`);
  g.push(`<circle cx="${60 + 30 * Math.cos(t / 3)}" cy="${faixa - 220}" r="150" fill="${COR.laranja}" opacity="${0.18 * (1 - c4)}"/>`);
  g.push(logo(L / 2 - 210, 92, 420, true));

  // Foto do produto: entra grande, sobe e encolhe na cena 2, some na 3.
  const e1 = volta(fase(t, 0.15, 0.8));
  const s = (0.82 + 0.18 * e1) * (1 - 0.34 * c2) * (1 + 0.025 * Math.sin(t * 1.4));
  const fx = L / 2, fy = 1180 - 610 * c2 + 40 * (1 - e1);
  const lado = 800 * s, op = lim(fase(t, 0.1, 0.4)) * (1 - c3);
  if (op > 0) {
    g.push(`<g opacity="${op.toFixed(3)}"><rect x="${fx - lado / 2}" y="${fy - lado / 2 + 18}" width="${lado}" height="${lado}" rx="${56 * s}" fill="#0B1F45" opacity="0.10"/>`
      + `<clipPath id="cf"><rect x="${fx - lado / 2}" y="${fy - lado / 2}" width="${lado}" height="${lado}" rx="${56 * s}"/></clipPath>`
      + `<rect x="${fx - lado / 2}" y="${fy - lado / 2}" width="${lado}" height="${lado}" rx="${56 * s}" fill="${d.fundoFoto}"/>`
      + `<image href="${d.foto}" clip-path="url(#cf)" x="${fx - lado / 2}" y="${fy - lado / 2}" width="${lado}" height="${lado}" preserveAspectRatio="xMidYMid meet"/></g>`);
  }

  // Cena 1: selo, nome e pergunta.
  const o1 = 1 - c2;
  if (o1 > 0) {
    const e = saida3(fase(t, 0.3, 0.6)), e2 = saida3(fase(t, 0.6, 0.6));
    g.push(`<g opacity="${(o1 * e).toFixed(3)}" transform="translate(0,${30 * (1 - e)})"><rect x="${L / 2 - 210}" y="290" width="420" height="72" rx="36" fill="${COR.laranja}"/>`
      + texto(L / 2, 340, ['REVIEW HONESTO'], { tam: 34, cor: '#fff', peso: 700, ancora: 'middle' }) + '</g>');
    const nomeL = linhas(d.nomeCurto, 104, 940, 2, 0.52);
    g.push(`<g opacity="${(o1 * e2).toFixed(3)}" transform="translate(0,${40 * (1 - e2)})">`
      + texto(L / 2, 490, nomeL, { tam: 104, cor: '#fff', fonte: 'DG Titulo', peso: 700, ancora: 'middle', alt: 1.02 }) + '</g>');
    const e3 = volta(fase(t, 1.5, 0.6));
    g.push(`<g opacity="${(o1 * lim(e3)).toFixed(3)}" transform="translate(${L / 2},${1700}) scale(${0.6 + 0.4 * e3})">`
      + `<rect x="-330" y="-70" width="660" height="124" rx="62" fill="${COR.tinta}"/>`
      + texto(0, 12, ['Vale a pena?'], { tam: 64, cor: '#fff', fonte: 'DG Titulo', peso: 700, ancora: 'middle' }) + '</g>');
  }

  // Cena 2: 3 pontos fortes e 1 ponto de atenção.
  const o2 = c2 * (1 - c3);
  if (o2 > 0) {
    const eT = saida3(fase(t, 3.6, 0.5));
    g.push(`<g opacity="${(o2 * eT).toFixed(3)}">` + texto(80, 950, ['O que se destaca'], { tam: 62, fonte: 'DG Titulo', peso: 700 }) + '</g>');
    const itens = [...d.pros.map(p => [p, 'pro']), ...(d.contra ? [[d.contra, 'contra']] : [])];
    let y = 1000;
    itens.forEach(([txt, tipo], i) => {
      const e = saida3(fase(t, 4.0 + i * 0.9, 0.55));
      const ls = linhas(txt, 44, 760, 2, 0.5);
      const h = 76 + ls.length * 55;
      const rot = tipo === 'contra' ? 'Ponto de atenção' : null;
      const hh = h + (rot ? 40 : 0);
      g.push(`<g opacity="${(o2 * e).toFixed(3)}" transform="translate(${(1 - e) * 220},0)">`
        + `<rect x="60" y="${y}" width="${L - 120}" height="${hh}" rx="30" fill="#fff" stroke="${tipo === 'contra' ? COR.laranja : COR.linha}" stroke-width="${tipo === 'contra' ? 4 : 2}"/>`
        + (tipo === 'contra' ? alerta(130, y + hh / 2, 34) : check(130, y + hh / 2, 34, COR.verde))
        + (rot ? texto(196, y + 56, [rot.toUpperCase()], { tam: 28, cor: COR.laranja, peso: 700 }) : '')
        + texto(196, y + 70 + (rot ? 40 : 0) + 8, ls, { tam: 44, peso: 400, alt: 1.25 }) + '</g>');
      y += hh + 26;
    });
  }

  // Cena 3: nota e preço.
  const o3 = c3 * (1 - c4);
  if (o3 > 0) {
    const eN = saida3(fase(t, 9.5, 1.2));
    const r = 190, cx = L / 2, cy = 640, voltaC = 2 * Math.PI * r;
    g.push(`<g opacity="${o3.toFixed(3)}">`
      + texto(L / 2, 380, ['Nota do Dica Genial'], { tam: 46, cor: '#fff', peso: 700, ancora: 'middle' })
      + `<circle cx="${cx}" cy="${cy}" r="${r + 46}" fill="#fff"/>`
      + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${COR.linha}" stroke-width="34"/>`
      + `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${COR.laranja}" stroke-width="34" stroke-linecap="round" stroke-dasharray="${voltaC * d.nota / 10 * eN} ${voltaC}" transform="rotate(-90 ${cx} ${cy})"/>`
      + texto(cx, cy + 50, [nota((d.nota * eN).toFixed(1))], { tam: 150, fonte: 'DG Titulo', peso: 700, ancora: 'middle' })
      + texto(cx, cy + 120, ['de 10'], { tam: 40, cor: COR.suave, ancora: 'middle' }) + '</g>');
    const eP = volta(fase(t, 10.3, 0.6));
    const y = 1060;
    let p = `<rect x="60" y="${y}" width="${L - 120}" height="560" rx="40" fill="#fff" stroke="${COR.linha}" stroke-width="2"/>`;
    if (d.preco) {
      p += texto(L / 2, y + 110, [`Na ${d.loja}, a partir de`], { tam: 42, cor: COR.suave, ancora: 'middle' });
      if (d.precoDe) {
        p += texto(L / 2, y + 190, [brl(d.precoDe)], { tam: 54, cor: COR.suave, ancora: 'middle' });
        const w = brl(d.precoDe).length * 54 * 0.52;
        p += `<line x1="${L / 2 - w / 2}" y1="${y + 172}" x2="${L / 2 + w / 2}" y2="${y + 172}" stroke="${COR.vermelho}" stroke-width="6"/>`;
      }
      p += texto(L / 2, y + 340, [brl(d.preco)], { tam: 150, fonte: 'DG Titulo', peso: 700, cor: COR.azul, ancora: 'middle' });
      if (d.desconto >= 5) {
        const eB = volta(fase(t, 10.9, 0.5));
        p += `<g transform="translate(${L - 170},${y + 30}) rotate(8) scale(${eB})"><circle r="100" fill="${COR.laranja}"/>`
          + texto(0, 18, [`-${d.desconto}%`], { tam: 58, cor: '#fff', fonte: 'DG Titulo', peso: 700, ancora: 'middle' }) + '</g>';
      }
      p += texto(L / 2, y + 450, [`Preço conferido em ${d.dataPreco}.`, 'Pode mudar a qualquer momento.'], { tam: 32, cor: COR.suave, ancora: 'middle', alt: 1.35 });
    } else {
      p += texto(L / 2, y + 250, ['Preço atualizado', 'no link da bio'], { tam: 80, fonte: 'DG Titulo', peso: 700, cor: COR.azul, ancora: 'middle', alt: 1.1 });
    }
    g.push(`<g opacity="${(o3 * lim(eP)).toFixed(3)}" transform="translate(${L / 2},${y + 280}) scale(${0.85 + 0.15 * eP}) translate(${-L / 2},${-(y + 280)})">${p}</g>`);
  }

  // Cena 4: chamada.
  if (c4 > 0) {
    const eB = volta(fase(t, 13.1, 0.6)), pulso = 1 + 0.035 * Math.sin((t - 13.1) * 7) * fase(t, 13.7, 0.2);
    g.push(`<g opacity="${c4.toFixed(3)}">`
      + texto(L / 2, 560, linhas(d.nomeCurto, 92, 940, 2, 0.52), { tam: 92, cor: '#fff', fonte: 'DG Titulo', peso: 700, ancora: 'middle', alt: 1.05 })
      + texto(L / 2, 820, ['Review completo, prós, contras', 'e onde comprar mais barato'], { tam: 50, cor: '#fff', ancora: 'middle', alt: 1.3 })
      + `<g transform="translate(${L / 2},1150) scale(${eB * pulso})"><rect x="-380" y="-95" width="760" height="190" rx="95" fill="${COR.laranja}"/>`
      + texto(0, 28, ['Link na bio 👆'.replace(' 👆', '')], { tam: 80, cor: '#fff', fonte: 'DG Titulo', peso: 700, ancora: 'middle' }) + '</g>'
      + texto(L / 2, 1400, ['dicagenial.com.br'], { tam: 58, cor: '#fff', peso: 700, ancora: 'middle' })
      + '</g>');
  }
  // Aviso fixo exigido para link de afiliado.
  g.push(texto(L / 2, A - 70, ['#publi · links de afiliado · preços podem mudar'], { tam: 30, cor: c4 > 0.5 ? '#C9DCF7' : COR.suave, ancora: 'middle' }));
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${A}" viewBox="0 0 ${L} ${A}">${g.join('')}</svg>`;
}

// ---------- dados ----------
async function fotoBase64(url, tmp) {
  let buf;
  if (process.env.VIDEO_FOTO_TESTE) buf = fs.readFileSync(process.env.VIDEO_FOTO_TESTE); // só para testar o layout sem internet
  else if (url.startsWith('/')) buf = fs.readFileSync(caminho('static', url));
  else {
    const r = await fetch(url, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`foto respondeu ${r.status}`);
    buf = Buffer.from(await r.arrayBuffer());
  }
  const ent = path.join(tmp, 'foto-orig'), sai = path.join(tmp, 'foto.jpg');
  fs.writeFileSync(ent, buf);
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', ent, '-vf', 'scale=760:760:force_original_aspect_ratio=decrease:flags=lanczos', '-q:v', '3', sai]);
  // Cor do canto da foto, para o cartão continuar o fundo dela (a Nike usa cinza-claro, outras lojas branco).
  const px = execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', sai, '-vf', 'crop=4:4:2:2,scale=1:1', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-']);
  const fundo = '#' + [...px.subarray(0, 3)].map(v => v.toString(16).padStart(2, '0')).join('');
  return { foto: 'data:image/jpeg;base64,' + fs.readFileSync(sai).toString('base64'), fundo };
}

function dadosDe(p) {
  const r = lerConteudo(caminho('conteudo/reviews', p.slug + '.md'));
  const curto = s => s.replace(/\s*\([^)]*\)/g, '').trim();
  const reg = precos[`${p.slug}@${p.loja}`];
  const quando = reg?.atualizadoEm ? new Date(reg.atualizadoEm) : new Date();
  return {
    slug: p.slug,
    nomeCurto: p.nome.replace(/^(Tênis|Fone( de ouvido)?|Air fryer|Fritadeira)\s+/i, ''),
    nota: Number(p.nota),
    pros: (r.pros || []).slice(0, 3).map(curto),
    contra: (r.contras || [])[0] ? curto(r.contras[0]) : null,
    preco: p.preco, precoDe: p.precoDe && p.precoDe > p.preco ? p.precoDe : null,
    desconto: p.precoDe && p.precoDe > p.preco ? Math.round((1 - p.preco / p.precoDe) * 100) : 0,
    loja: LOJA[p.loja] || p.loja,
    dataPreco: quando.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }),
    imagem: p.imagem,
  };
}

function legenda(d, p) {
  const preco = d.preco ? `${d.precoDe ? `De ${brl(d.precoDe)} por ` : 'A partir de '}${brl(d.preco)} na ${d.loja} (conferido em ${d.dataPreco}).` : 'Veja o preço atualizado no link.';
  return `💡 ${d.nomeCurto} vale a pena? Nota ${nota(d.nota)}/10 no Dica Genial.\n\n${d.pros.map(x => `✅ ${x}`).join('\n')}${d.contra ? `\n⚠️ ${d.contra}` : ''}\n\n${preco}\n👉 Review completo e link na bio: dicagenial.com.br${p.url}\n\n#dicagenial #review #publi`;
}

// ---------- vídeo ----------
async function gerar(p) {
  const d = dadosDe(p);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'video-'));
  try {
    ({ foto: d.foto, fundo: d.fundoFoto } = await fotoBase64(d.imagem, tmp));
    const total = FPS * DUR;
    for (let i = 0; i < total; i++) fs.writeFileSync(path.join(tmp, `q${String(i).padStart(4, '0')}.svg`), quadro(i / FPS, d));
    fs.mkdirSync(SAIDA, { recursive: true });
    const mp4 = path.join(SAIDA, `${p.slug}.mp4`);
    fs.writeFileSync(path.join(tmp, 'trilha.wav'), trilha(DUR, p.slug));
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-framerate', String(FPS), '-i', path.join(tmp, 'q%04d.svg'),
      '-i', path.join(tmp, 'trilha.wav'), '-shortest',
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-c:a', 'aac', '-b:a', '128k', mp4]);
    // Capa (quadro da nota e preço) para o Pinterest e a prévia do Reels.
    fs.writeFileSync(path.join(tmp, 'capa.svg'), quadro(11.4, d));
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', path.join(tmp, 'capa.svg'), '-q:v', '2', path.join(SAIDA, `${p.slug}-capa.jpg`)]);
    fs.writeFileSync(path.join(SAIDA, `${p.slug}.txt`), legenda(d, p) + '\n');
    console.log(`🎬 ${p.slug}: ${path.relative(process.cwd(), mp4)}`);
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
}

let falhas = 0, feitos = 0;
for (const slug of slugs) {
  const p = produtos.find(x => x.slug === slug);
  if (!p) { console.warn(`! ${slug}: não está em data/produtos-site.json`); falhas++; continue; }
  try { await gerar(p); feitos++; } catch (e) { console.warn(`! ${slug}: ${e.message}`); falhas++; }
}
if (!slugs.length) console.log('Nenhum vídeo para gerar (fila social vazia).');
if (falhas && !feitos) process.exitCode = 1;
