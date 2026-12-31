// Posta os vídeos dos reviews nas redes pelo Postiz (instalado no servidor do João), pela API pública dele.
// Regras: no máximo VIDEOS_POR_DIA vídeos por dia (padrão 1), agendados para o horário de
// site.config.json > postiz.horario (Brasília). Vai para cada review ainda sem vídeo e, de novo, quando o
// preço cai 10% ou mais desde o último vídeo. Guarda o que já foi em data/videos-postados.json.
// Segredos: POSTIZ_URL (endereço do Postiz, ex.: https://postiz.seudominio.com.br) e POSTIZ_API_KEY
// (Settings > Public API). Sem eles, não faz nada.
// Uso: node robo/postar.js [slug1,slug2] [--simular]   (slugs passam na frente da fila)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { caminho, config, lerJson, gravarJson } from './util.js';

const cfg = config(), pz = cfg.postiz || {};
const simular = process.argv.includes('--simular');
const base = (process.env.POSTIZ_URL || '').trim().replace(/\/+$/, '');
const chave = (process.env.POSTIZ_API_KEY || '').trim();
if ((!base || !chave) && !simular) { console.log('POSTIZ_URL/POSTIZ_API_KEY não definidos: nenhum vídeo postado.'); process.exit(0); }
const api = /\/api\/public\/v1$/.test(base) ? base : `${base}/api/public/v1`;
const porDia = Number(process.env.VIDEOS_POR_DIA || pz.videosPorDia || 1);

async function chamar(metodo, rota, corpo) {
  const r = await fetch(api + rota, {
    method: metodo, headers: { Authorization: chave, ...(corpo && !(corpo instanceof FormData) ? { 'Content-Type': 'application/json' } : {}) },
    body: corpo instanceof FormData ? corpo : corpo ? JSON.stringify(corpo) : undefined, signal: AbortSignal.timeout(180000),
  });
  const txt = await r.text();
  if (!r.ok) throw new Error(`Postiz ${metodo} ${rota}: HTTP ${r.status} ${txt.slice(0, 300)}`);
  return txt ? JSON.parse(txt) : {};
}

// --listar: só testa a chave e mostra os canais do Postiz (não posta nada).
if (process.argv.includes('--listar')) {
  const lista = await chamar('GET', '/integrations');
  for (const c of lista) console.log(`canal: ${c.name} | tipo ${c.identifier} | ${c.disabled ? 'desativado' : 'ativo'}`);
  console.log(`Postiz respondeu: ${lista.length} canal(is).`);
  process.exit(0);
}

// ---------- o que postar ----------
const produtos = lerJson(caminho('data/produtos-site.json'), []);
const feitos = lerJson(caminho('data/videos-postados.json'), {});
const hojeBR = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const jaHoje = Object.values(feitos).filter(f => f.dia === hojeBR).length;
const pedidos = process.argv.slice(2).filter(a => !a.startsWith('--')).join(',').split(',').filter(Boolean);
const prioridade = [...pedidos, ...(pz.prioridade || [])];
const pendentes = produtos
  .filter(p => !p.indisponivel && (!feitos[p.slug] || (p.preco && feitos[p.slug].preco && p.preco <= feitos[p.slug].preco * 0.9)))
  .sort((a, b) => (prioridade.includes(a.slug) ? prioridade.indexOf(a.slug) : 1e3) - (prioridade.includes(b.slug) ? prioridade.indexOf(b.slug) : 1e3));
const vez = process.argv.includes('--so') ? pendentes.filter(p => pedidos.includes(p.slug)) : pendentes.slice(0, Math.max(0, porDia - jaHoje));
if (!vez.length) { console.log(`Vídeos: nada a postar hoje (${jaHoje} já agendado(s), ${pendentes.length} na fila).`); process.exit(0); }

// Horário: hoje no horário marcado (Brasília, UTC-3) ou, se já passou, daqui a 10 minutos.
function quando(i) {
  if (process.env.VIDEO_DATA) return new Date(process.env.VIDEO_DATA).toISOString();
  const [h, m] = String(pz.horario || '12:00').split(':').map(Number);
  let d = new Date(`${hojeBR}T${String(h).padStart(2, '0')}:${String(m || 0).padStart(2, '0')}:00-03:00`);
  d = new Date(d.getTime() + i * 3 * 3600e3);
  const minimo = Date.now() + 10 * 60e3;
  return new Date(Math.max(d.getTime(), minimo)).toISOString();
}

// Canais: os do Postiz cujo tipo está em postiz.canais (padrão: Instagram e Pinterest; Facebook quando a página estiver no Postiz).
const tipos = pz.canais || ['instagram-standalone', 'instagram', 'pinterest'];
const canais = simular && !chave ? tipos.map(t => ({ id: `teste-${t}`, identifier: t, name: t })) : (await chamar('GET', '/integrations')).filter(c => tipos.includes(c.identifier) && !c.disabled);
if (!canais.length) { console.warn(`! Postiz: nenhum canal dos tipos ${tipos.join(', ')}. Conecte o Instagram/Pinterest no Postiz.`); process.exit(1); }
console.log(`Postiz: canais ${canais.map(c => `${c.name} (${c.identifier})`).join(', ')}`);

const html = t => t.split('\n').map(l => `<p>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`).join('');
function ajustes(c, p, texto) {
  const link = `${cfg.url}${p.url}?utm_source=${c.identifier.split('-')[0]}&utm_medium=video&utm_campaign=review`;
  if (c.identifier.startsWith('instagram')) return { __type: c.identifier, post_type: 'post', is_trial_reel: false, collaborators: [] };
  if (c.identifier === 'pinterest') {
    if (!pz.pinterestPasta) throw new Error('falta postiz.pinterestPasta (id da pasta do Pinterest) em site.config.json');
    return { __type: 'pinterest', board: pz.pinterestPasta, title: `${p.nome}: vale a pena? Nota ${String(p.nota).replace('.', ',')}`.slice(0, 100), link };
  }
  if (c.identifier === 'facebook') return { __type: 'facebook' };
  if (c.identifier === 'youtube') return { __type: 'youtube', title: `${p.nome}: vale a pena? #shorts`.slice(0, 100), type: 'public' };
  return { __type: c.identifier };
}

for (const [i, p] of vez.entries()) {
  try {
    execFileSync('node', [caminho('robo/video.js'), p.slug], { stdio: 'inherit' });
    const mp4 = caminho('dist-videos', `${p.slug}.mp4`);
    const texto = fs.readFileSync(caminho('dist-videos', `${p.slug}.txt`), 'utf8').trim();
    const data = quando(i);
    if (simular) { console.log(`(simulação) ${p.slug} → ${canais.map(c => c.identifier).join(', ')} em ${data}`); continue; }
    const form = new FormData();
    form.append('file', new Blob([fs.readFileSync(mp4)], { type: 'video/mp4' }), path.basename(mp4));
    const midia = await chamar('POST', '/upload', form);
    const posts = [];
    for (const c of canais) {
      // No Facebook o link na legenda é clicável: troca o "link na bio" pelo endereço do review.
      const txt = c.identifier === 'facebook'
        ? texto.replace(/👉.*$/m, `👉 Review completo, prós, contras e onde comprar: ${cfg.url}${p.url}?utm_source=facebook&utm_medium=video&utm_campaign=review`)
        : texto;
      try { posts.push({ integration: { id: c.id }, value: [{ content: html(txt), image: [{ id: midia.id, path: midia.path }] }], settings: ajustes(c, p, texto) }); }
      catch (e) { console.warn(`! ${p.slug} em ${c.name}: ${e.message}`); }
    }
    if (!posts.length) continue;
    await chamar('POST', '/posts', { type: 'schedule', date: data, shortLink: false, tags: [], posts });
    feitos[p.slug] = { dia: new Date(data).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }), em: data, preco: p.preco, canais: posts.length };
    gravarJson(caminho('data/videos-postados.json'), feitos);
    console.log(`📲 ${p.slug}: agendado para ${data} em ${posts.length} canal(is)`);
  } catch (e) { console.warn(`! ${p.slug}: ${e.message}`); process.exitCode = 1; }
}
