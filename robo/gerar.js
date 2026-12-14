// Gerador do site de reviews: lê catalogo/, conteudo/ e data/precos.json e escreve dist/.
import fs from 'node:fs';
import path from 'node:path';
import { ofertas, segmentos, categorias, lerPasta, config, caminho, lerJson, sim } from './util.js';

const cfg = config();
const precos = lerJson(caminho('data/precos.json'), {});
const segs = segmentos();
const cats = categorias();
const DIST = caminho('dist');
const agora = Date.now();
// Endereço de teste: com SITE_NOINDEX=1 o Google não indexa o site.
const NOINDEX = !!process.env.SITE_NOINDEX;
const LOJA = { shopee: 'Shopee', mercadolivre: 'Mercado Livre', amazon: 'Amazon', aliexpress: 'AliExpress' };

const e = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const brl = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = v => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dataBr = iso => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const diaBr = d => new Date(d + 'T12:00:00Z').toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
const pares = l => (l || []).map(x => x.split('|').map(s => s.trim()));
const abs = u => (u.startsWith('/') ? cfg.url + u : u);

// Markdown mínimo: ## títulos, listas com "- ", **negrito**, parágrafos.
function md(txt) {
  const inl = s => e(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  return txt.split(/\n{2,}/).map(b => {
    b = b.trim();
    if (!b) return '';
    if (b.startsWith('## ')) return `<h2>${inl(b.slice(3))}</h2>`;
    if (b.split('\n').every(l => l.startsWith('- '))) return `<ul>${b.split('\n').map(l => `<li>${inl(l.slice(2))}</li>`).join('')}</ul>`;
    return `<p>${inl(b.replace(/\n/g, ' '))}</p>`;
  }).join('\n');
}

// Ofertas por produto. Preço só vale se foi conferido há pouco (regra das lojas).
const ordem = o => o.preco == null ? Infinity : o.maisImpostos ? 1e9 + o.preco : o.preco;
function ofertasDe(slug) {
  return ofertas().filter(o => o.produto === slug).map(o => {
    const d = precos[`${slug}@${o.loja}`] || {};
    const fresco = d.atualizadoEm && agora - Date.parse(d.atualizadoEm) < (cfg.precoValidoHoras || 24) * 36e5;
    const preco = fresco && d.disponivel !== false && d.preco ? d.preco : null;
    return {
      loja: o.loja, nomeLoja: LOJA[o.loja] || o.loja, preco,
      // Preço que a loja informa sem imposto de importação: aparece com aviso e não disputa o menor preço.
      maisImpostos: !!(preco && d.semImposto),
      precoDe: preco && d.precoDe > preco ? d.precoDe : null,
      indisponivel: !!(fresco && d.disponivel === false), freteGratis: !!(fresco && d.freteGratis),
      conferidoEm: preco ? d.atualizadoEm : null, imagem: d.imagem, demo: !!d.demo,
      // Amazon: sem link na planilha, monta pelo ASIN com a tag de associado.
      link: o.link_afiliado || d.linkGerado
        || (o.loja === 'amazon' && cfg.afiliados?.amazonTag && /^[A-Z0-9]{10}$/.test(o.id_loja)
          ? `https://www.amazon.com.br/dp/${o.id_loja}?tag=${cfg.afiliados.amazonTag}` : '#'),
    };
  }).filter(o => !o.indisponivel)
    .sort((a, b) => ordem(a) - ordem(b));
}

const reviews = lerPasta('conteudo/reviews').map(r => {
  const cat = cats.find(c => c.slug === r.categoria);
  const seg = segs.find(s => s.slug === cat?.segmento);
  if (!cat || !seg) throw new Error(`Review ${r.slug}: categoria "${r.categoria}" não existe em catalogo/categorias.csv`);
  const of = ofertasDe(r.slug);
  const melhor = of.find(o => o.preco && !o.maisImpostos) || null;
  return {
    ...r, cat, seg, of, melhor, nota: Number(r.nota), destaque: sim(r.destaque), testado: sim(r.testado),
    ficha: pares(r.ficha), notas: pares(r.notas), faq: pares(r.faq),
    // Foto: a do review, a de uma oferta ativa ou a que o robô guardou mesmo sem oferta válida.
    imagem: r.imagem || of.find(o => o.imagem)?.imagem
      || Object.entries(precos).find(([k, v]) => k.startsWith(r.slug + '@') && v.imagem)?.[1].imagem || `/img/seg-${seg.slug}.svg`,
    url: `/review/${r.slug}/`,
  };
}).sort((a, b) => (b.atualizado || '').localeCompare(a.atualizado || '') || b.nota - a.nota);

const melhores = lerPasta('conteudo/melhores').map(m => {
  const cat = cats.find(c => c.slug === m.categoria);
  const seg = segs.find(s => s.slug === cat?.segmento);
  if (!cat || !seg) throw new Error(`Comparativo ${m.slug}: categoria "${m.categoria}" não existe`);
  const itens = pares(m.produtos).map(([slug, selo]) => {
    const r = reviews.find(x => x.slug === slug);
    if (!r) throw new Error(`Comparativo ${m.slug}: review "${slug}" não existe`);
    return { r, selo };
  });
  return { ...m, cat, seg, itens, url: `/melhores/${m.slug}/` };
});

const temDemo = reviews.some(r => r.of.some(o => o.demo || /EXEMPLO/.test(o.link)));

const NOMES_REDES = { instagram: 'Instagram', pinterest: 'Pinterest', tiktok: 'TikTok', telegram: 'Telegram', whatsapp: 'WhatsApp' };
const redes = Object.entries(cfg.redes || {}).filter(([, u]) => u).map(([k, u]) => [NOMES_REDES[k] || k, u]);

function pagina({ titulo, descricao, url, corpo, ativo = '', jsonld, imagem, tipo = 'website', robots = '' }) {
  const canon = cfg.url + url;
  return `<!doctype html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${e(titulo)}</title>
<meta name="description" content="${e(descricao)}">
${NOINDEX ? '<meta name="robots" content="noindex,nofollow">' : robots ? `<meta name="robots" content="${robots}">` : ''}
<link rel="canonical" href="${e(canon)}">
<meta property="og:title" content="${e(titulo)}">
<meta property="og:description" content="${e(descricao)}">
<meta property="og:url" content="${e(canon)}">
<meta property="og:type" content="${tipo}">
<meta property="og:locale" content="pt_BR">
${imagem ? `<meta property="og:image" content="${e(abs(imagem))}">` : ''}
<link rel="alternate" type="application/rss+xml" title="${e(cfg.nome)}" href="/feed.xml">
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/img/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/img/apple-touch-icon.png">
<link rel="stylesheet" href="/estilo.css">
${[].concat(jsonld || []).map(j => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body>
${temDemo ? '<div class="aviso">Protótipo: os produtos, notas, preços e links desta prévia são de exemplo.</div>' : ''}
<header class="topo"><div class="w">
<a class="marca" href="/"><img src="/img/logo.svg" alt="${e(cfg.nome)}" width="164" height="38"></a>
<nav aria-label="Segmentos">${segs.map(s => `<a href="/${s.slug}/"${ativo === s.slug ? ' aria-current="page"' : ''}>${e(s.nome)}</a>`).join('')}</nav>
</div></header>
<main class="w">
${corpo}
</main>
<footer class="rodape"><div class="w">
<p><strong>Aviso de afiliado:</strong> o ${e(cfg.nome)} participa dos programas de afiliados da Amazon, do Mercado Livre, da Shopee e do AliExpress. No AliExpress, o preço mostrado não inclui os impostos de importação, que são cobrados no fechamento da compra. Quando você compra por um link do site, podemos receber uma comissão, sem custo extra para você. Isso não muda as nossas notas. Como associado da Amazon, ganhamos com compras qualificadas.</p>
<p>Preços e disponibilidade são conferidos automaticamente e podem mudar a qualquer momento. Vale sempre o preço mostrado na loja na hora da compra.</p>
${redes.length ? `<p class="redes">Siga o ${e(cfg.nome)}: ${redes.map(([n, u]) => `<a href="${e(u)}" rel="me noopener" target="_blank">${n}</a>`).join(' · ')}</p>` : ''}
<p><a href="/como-avaliamos/">Como avaliamos</a> · <a href="/sobre/">Sobre e política de afiliados</a> · © ${new Date().getFullYear()} ${e(cfg.nome)}</p>
</div></footer>
</body>
</html>
`;
}

const rel = 'rel="sponsored nofollow noopener" target="_blank"';
const medalha = n => `<span class="nota-n" title="Nota ${num(n)} de 10">${num(n)}</span>`;
const img = (r, t, alta) => `<img src="${e(r.imagem)}" alt="${e(r.produto)}" width="${t}" height="${t}" ${alta ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='/img/seg-${r.seg.slug}.svg'">`;
const aPartir = r => r.melhor ? `<span class="de">a partir de</span> ${brl(r.melhor.preco)}`
  : r.of[0]?.maisImpostos ? `<span class="de">a partir de</span> ${brl(r.of[0].preco)} <span class="de">+ impostos</span>`
  : '<span class="de">ver preço nas lojas</span>';
// Botões das demais lojas, para nenhuma ficar escondida atrás da de menor preço.
const outras = r => r.of.slice(1).map(o => `<a class="botao sec" href="${e(o.link)}" ${rel}>${o.preco ? `${brl(o.preco)}${o.maisImpostos ? ' + impostos' : ''} na ${o.nomeLoja}` : `Ver na ${o.nomeLoja}`} →</a>`).join('');
const botao = (o, txt) => `<a class="botao" href="${e(o.link)}" ${rel}>${txt || (o.preco ? `Comprar na ${o.nomeLoja}` : `Ver preço na ${o.nomeLoja}`)} →</a>`;

function cartao(r, i = 9) {
  return `<article class="cartao">
<div class="foto">${medalha(r.nota)}${img(r, 400, i < 4)}</div>
<div class="corpo"><span class="etq">${e(r.cat.nome)}</span>
<h3><a href="${r.url}">${e(r.produto)}</a></h3>
<p class="dica">${e(r.resumo)}</p>
<div class="pe"><div class="preco">${aPartir(r)}</div><span class="mini">Ler review →</span></div></div>
</article>`;
}
const grade = lista => `<div class="grade">${lista.map(cartao).join('\n')}</div>`;
const cartaoComp = m => `<a class="comp" href="${m.url}"><span class="etq">Comparativo · ${e(m.seg.nome)}</span><strong>${e(m.titulo)}</strong><span>${m.itens.length} produtos comparados →</span></a>`;

function ondeComprar(r) {
  if (!r.of.length) return '';
  const conf = r.of.find(o => o.conferidoEm)?.conferidoEm;
  return `<section class="bloco" id="onde-comprar"><h2>Onde comprar</h2>
<div class="lojas">${r.of.map((o, i) => `<div class="loja-l${i === 0 && o.preco && !o.maisImpostos ? ' top' : ''}">
<span class="selo loja-${o.loja}">${o.nomeLoja}</span>
<div class="lp">${o.preco ? `${o.precoDe ? `<s>${brl(o.precoDe)}</s> ` : ''}<b>${brl(o.preco)}</b>` : '<span class="de">Preço na loja</span>'}${i === 0 && o.preco && !o.maisImpostos && r.of.filter(x => x.preco && !x.maisImpostos).length > 1 ? '<em>Menor preço</em>' : ''}${o.maisImpostos ? '<em class="imp">+ impostos de importação</em>' : ''}${o.freteGratis ? '<em class="fg">Frete grátis</em>' : ''}</div>
${botao(o, o.preco ? 'Ir à loja' : 'Ver preço')}</div>`).join('')}</div>
<p class="nota">${conf ? `Preços conferidos em ${dataBr(conf)} (horário de Brasília). Podem mudar a qualquer momento. ` : ''}Links de afiliado: podemos ganhar comissão, sem custo extra para você.</p></section>`;
}

function gravar(rota, html) {
  const arq = path.join(DIST, rota.endsWith('/') ? rota + 'index.html' : rota);
  fs.mkdirSync(path.dirname(arq), { recursive: true });
  fs.writeFileSync(arq, html);
}
const org = { '@type': 'Organization', name: cfg.nome, url: cfg.url };
const migalha = itens => `<p class="migalha">${itens.map(([n, u]) => u ? `<a href="${u}">${e(n)}</a>` : e(n)).join(' › ')}</p>`;

fs.rmSync(DIST, { recursive: true, force: true });
fs.cpSync(caminho('static'), DIST, { recursive: true });
for (const s of segs) fs.writeFileSync(path.join(DIST, 'img', `seg-${s.slug}.svg`),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#f4eee2"/><text x="200" y="255" font-size="150" text-anchor="middle">${s.icone}</text></svg>`);

// ---------- Home
gravar('/', pagina({
  titulo: `${cfg.nome}: ${cfg.slogan}`,
  descricao: 'Reviews honestos e comparativos de produtos, com o menor preço conferido na Amazon, no Mercado Livre e na Shopee.',
  url: '/',
  corpo: `<section class="heroi"><h1>Reviews honestos para você <em>comprar certo</em></h1>
<p>Analisamos, comparamos e damos nota. Depois mostramos onde está mais barato: Amazon, Mercado Livre ou Shopee, com preço conferido várias vezes ao dia.</p></section>
<h2 class="sec">Segmentos</h2>
<div class="segs">${segs.map(s => { const n = reviews.filter(r => r.seg.slug === s.slug).length;
    return `<a class="seg" href="/${s.slug}/"><i>${s.icone}</i><strong>${e(s.nome)}</strong><span>${n ? `${n} review${n > 1 ? 's' : ''}` : 'em breve'}</span></a>`; }).join('')}</div>
${melhores.length ? `<h2 class="sec">Comparativos <small>os melhores de cada categoria</small></h2><div class="comps">${melhores.map(cartaoComp).join('')}</div>` : ''}
<h2 class="sec">Últimos reviews</h2>
${grade(reviews.slice(0, 12))}`,
  jsonld: { '@context': 'https://schema.org', '@type': 'WebSite', name: cfg.nome, url: cfg.url },
}));

// ---------- Segmentos
for (const s of segs) {
  const doSeg = reviews.filter(r => r.seg.slug === s.slug);
  const comps = melhores.filter(m => m.seg.slug === s.slug);
  const blocos = cats.filter(c => c.segmento === s.slug).map(c => {
    const l = doSeg.filter(r => r.cat.slug === c.slug);
    return l.length ? `<h2 class="sec" id="${c.slug}">${e(c.nome)} <small>${l.length} review${l.length > 1 ? 's' : ''}</small></h2>${grade(l)}` : '';
  }).join('');
  const futuras = cats.filter(c => c.segmento === s.slug && !doSeg.some(r => r.cat.slug === c.slug));
  gravar(`/${s.slug}/`, pagina({
    titulo: `${s.nome}: reviews e comparativos | ${cfg.nome}`, descricao: s.descricao, url: `/${s.slug}/`, ativo: s.slug,
    corpo: `<section class="heroi">${migalha([['Início', '/'], [s.nome]])}<h1>${s.icone} ${e(s.nome)}</h1><p>${e(s.descricao)}</p></section>
${comps.length ? `<div class="comps">${comps.map(cartaoComp).join('')}</div>` : ''}
${blocos || '<p class="vazio">Os primeiros reviews deste segmento estão a caminho.</p>'}
${futuras.length ? `<p class="vazio">Em breve: ${futuras.map(c => e(c.nome)).join(', ')}.</p>` : ''}`,
  }));
}

// ---------- Reviews
for (const r of reviews) {
  const comp = melhores.find(m => m.itens.some(i => i.r.slug === r.slug));
  const outros = reviews.filter(o => o.cat.slug === r.cat.slug && o.slug !== r.slug).slice(0, 4);
  const produtoLd = { '@context': 'https://schema.org', '@type': 'Product', name: r.produto, description: r.resumo, image: abs(r.imagem),
    review: { '@type': 'Review', author: org, publisher: org, datePublished: r.atualizado, reviewBody: r.resumo,
      reviewRating: { '@type': 'Rating', ratingValue: r.nota, bestRating: 10, worstRating: 0 },
      positiveNotes: { '@type': 'ItemList', itemListElement: (r.pros || []).map((n, i) => ({ '@type': 'ListItem', position: i + 1, name: n })) },
      negativeNotes: { '@type': 'ItemList', itemListElement: (r.contras || []).map((n, i) => ({ '@type': 'ListItem', position: i + 1, name: n })) } } };
  const comPreco = r.of.filter(o => o.preco && !o.maisImpostos);
  if (comPreco.length) produtoLd.offers = { '@type': 'AggregateOffer', priceCurrency: 'BRL', offerCount: comPreco.length,
    lowPrice: comPreco[0].preco.toFixed(2), highPrice: comPreco.at(-1).preco.toFixed(2) };
  const faqLd = r.faq.length ? { '@context': 'https://schema.org', '@type': 'FAQPage',
    mainEntity: r.faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })) } : [];
  gravar(r.url, pagina({
    titulo: `${r.titulo} | ${cfg.nome}`, descricao: r.resumo, url: r.url, ativo: r.seg.slug, imagem: r.imagem, tipo: 'article', jsonld: [produtoLd].concat(faqLd),
    corpo: `<article class="review">
${migalha([['Início', '/'], [r.seg.nome, `/${r.seg.slug}/`], [r.cat.nome, `/${r.seg.slug}/#${r.cat.slug}`]])}
<h1>${e(r.titulo)}</h1>
<p class="meta">Atualizado em ${diaBr(r.atualizado)} · ${r.testado ? 'Testado na prática' : 'Análise por pesquisa'} · <a href="/como-avaliamos/">Como avaliamos</a></p>
<div class="resumo">
<div class="foto">${img(r, 640, true)}</div>
<div class="veredito">
<div class="placar">${medalha(r.nota)}<div><b>Veredito</b><p>${e(r.resumo)}</p></div></div>
${r.notas.length ? `<ul class="barras">${r.notas.map(([k, v]) => `<li><span>${e(k)}</span><i><u style="width:${Math.min(100, v * 10)}%"></u></i><b>${num(v)}</b></li>`).join('')}</ul>` : ''}
${r.of[0] ? `<div class="cta"><div class="preco">${r.melhor || r.of[0].maisImpostos ? `${aPartir(r)} <span class="de">na ${(r.melhor || r.of[0]).nomeLoja}</span>` : ''}</div>${botao(r.of[0])}${outras(r)}</div>` : ''}
</div></div>
<div class="pc">
<div class="pros"><h2>Pontos fortes</h2><ul>${(r.pros || []).map(x => `<li>${e(x)}</li>`).join('')}</ul></div>
<div class="contras"><h2>Pontos fracos</h2><ul>${(r.contras || []).map(x => `<li>${e(x)}</li>`).join('')}</ul></div>
</div>
${r.para_quem || r.nao_para ? `<div class="quem">${r.para_quem ? `<p><b>Para quem é:</b> ${e(r.para_quem)}</p>` : ''}${r.nao_para ? `<p><b>Para quem não é:</b> ${e(r.nao_para)}</p>` : ''}</div>` : ''}
<div class="texto-r">${md(r.corpo)}</div>
${ondeComprar(r)}
${r.ficha.length ? `<section class="bloco"><h2>Ficha técnica</h2><table class="ficha">${r.ficha.map(([k, v]) => `<tr><th>${e(k)}</th><td>${e(v)}</td></tr>`).join('')}</table></section>` : ''}
${r.faq.length ? `<section class="bloco"><h2>Perguntas frequentes</h2>${r.faq.map(([q, a]) => `<details><summary>${e(q)}</summary><p>${e(a)}</p></details>`).join('')}</section>` : ''}
${comp ? `<div class="comps">${cartaoComp(comp)}</div>` : ''}
</article>
${outros.length ? `<h2 class="sec">Outros reviews de ${e(r.cat.nome)}</h2>${grade(outros)}` : ''}`,
  }));
}

// ---------- Comparativos ("melhores de")
for (const m of melhores) {
  const chaves = m.comparar || [];
  const val = (r, k) => r.ficha.find(([c]) => c.toLowerCase() === k.toLowerCase())?.[1] || 'n/d';
  gravar(m.url, pagina({
    titulo: `${m.titulo} | ${cfg.nome}`, descricao: m.resumo, url: m.url, ativo: m.seg.slug, imagem: m.itens[0]?.r.imagem, tipo: 'article',
    jsonld: { '@context': 'https://schema.org', '@type': 'ItemList', name: m.titulo,
      itemListElement: m.itens.map((i, n) => ({ '@type': 'ListItem', position: n + 1, name: i.r.produto, url: cfg.url + i.r.url })) },
    corpo: `<article class="review">
${migalha([['Início', '/'], [m.seg.nome, `/${m.seg.slug}/`], ['Comparativo']])}
<h1>${e(m.titulo)}</h1>
<p class="meta">Atualizado em ${diaBr(m.atualizado)} · <a href="/como-avaliamos/">Como avaliamos</a></p>
<p class="lide">${e(m.resumo)}</p>
<ol class="ranking">${m.itens.map(({ r, selo }, n) => `<li>
<div class="foto">${img(r, 240, n === 0)}</div>
<div class="rk"><span class="etq dest">${n + 1}º · ${e(selo || '')}</span>
<h2><a href="${r.url}">${e(r.produto)}</a></h2><p>${e(r.resumo)}</p>
<p class="mais"><span>+ ${e(r.pros?.[0] || '')}</span><span>− ${e(r.contras?.[0] || '')}</span></p></div>
<div class="rc">${medalha(r.nota)}<div class="preco">${aPartir(r)}</div>${r.of[0] ? botao(r.of[0], r.melhor ? `Ver na ${r.of[0].nomeLoja}` : 'Ver preço') : ''}${outras(r)}<a class="mini" href="${r.url}">Ler review completo</a></div>
</li>`).join('')}</ol>
<section class="bloco"><h2>Comparação lado a lado</h2>
<div class="rolar"><table class="tabela"><thead><tr><th></th>${m.itens.map(i => `<th><a href="${i.r.url}">${e(i.r.produto)}</a></th>`).join('')}</tr></thead><tbody>
<tr><th>Nota</th>${m.itens.map(i => `<td><b>${num(i.r.nota)}</b></td>`).join('')}</tr>
<tr><th>Destaque</th>${m.itens.map(i => `<td>${e(i.selo || '')}</td>`).join('')}</tr>
${chaves.map(k => `<tr><th>${e(k)}</th>${m.itens.map(i => `<td>${e(val(i.r, k))}</td>`).join('')}</tr>`).join('')}
<tr><th>Menor preço</th>${m.itens.map(i => `<td>${i.r.melhor ? `<b>${brl(i.r.melhor.preco)}</b><br><small>${i.r.melhor.nomeLoja}</small>` : 'Ver na loja'}</td>`).join('')}</tr>
</tbody></table></div></section>
<div class="texto-r">${md(m.corpo)}</div>
</article>`,
  }));
}

// ---------- Institucionais
gravar('/como-avaliamos/', pagina({
  titulo: `Como avaliamos | ${cfg.nome}`, descricao: `O método do ${cfg.nome} para dar nota aos produtos.`, url: '/como-avaliamos/',
  corpo: `<div class="texto"><h1>Como avaliamos</h1>
<p>Cada review do ${e(cfg.nome)} segue o mesmo roteiro, para que as notas sejam comparáveis dentro de cada categoria.</p>
<h2>De onde vêm as informações</h2>
<p>Reviews marcados como <strong>Análise por pesquisa</strong> são feitos a partir da ficha técnica do fabricante, de testes publicados por veículos especializados, de avaliações de compradores nas lojas e da comparação com os concorrentes diretos. Nesses casos, não tivemos o produto em mãos.</p>
<p>Reviews marcados como <strong>Testado na prática</strong> trazem também a nossa experiência de uso, com fotos próprias.</p>
<h2>Como a nota é formada</h2>
<p>Cada categoria tem de três a cinco critérios (por exemplo desempenho, facilidade de uso, limpeza e custo-benefício), cada um com nota de 0 a 10. A nota final resume esses critérios.</p>
<h2>Independência</h2>
<p>Ganhamos comissão quando você compra pelos nossos links, em qualquer uma das lojas. A comissão não depende da nota, e nenhuma marca paga para aparecer ou para ter nota maior.</p>
<h2>Preços</h2>
<p>Um robô confere preço e disponibilidade nas lojas várias vezes ao dia. Quando não conseguimos conferir, mostramos apenas o botão "Ver preço".</p></div>`,
}));
gravar('/sobre/', pagina({
  titulo: `Sobre e política de afiliados | ${cfg.nome}`, descricao: `Quem faz o ${cfg.nome} e como funcionam os links de afiliado.`, url: '/sobre/',
  corpo: `<div class="texto"><h1>Sobre o ${e(cfg.nome)}</h1>
<p>O ${e(cfg.nome)} publica reviews e comparativos para ajudar você a escolher bem e pagar menos.</p>
<h2>Como ganhamos dinheiro</h2>
<p>Os botões de compra são links de afiliado da Amazon, do Mercado Livre, da Shopee e do AliExpress. No AliExpress, o preço mostrado não inclui os impostos de importação, que são cobrados no fechamento da compra. Se você comprar por eles, a loja nos paga uma comissão. Você não paga nada a mais por isso. Como associado da Amazon, ganhamos com compras qualificadas.</p>
<h2>Privacidade</h2>
<p>Este site não pede cadastro. Ao clicar num link de compra, a loja de destino pode usar cookies para registrar a indicação.</p></div>`,
}));
gravar('/404.html', pagina({ titulo: `Página não encontrada | ${cfg.nome}`, descricao: 'Página não encontrada.', url: '/404.html',
  corpo: '<div class="texto"><h1>Ops, essa página sumiu</h1><p><a href="/">Voltar para o início</a></p></div>' }));

// ---------- /links: página do link da bio (Instagram, Pinterest). Fora do sitemap e sem indexação.
gravar('/links/', pagina({
  titulo: `${cfg.nome}: links`, descricao: 'Os reviews e comparativos mais recentes do Dica Genial.', url: '/links/', robots: 'noindex,follow',
  corpo: `<div class="texto links"><h1>${e(cfg.nome)}</h1><p>${e(cfg.slogan)}. Toque no que você viu no post:</p>
<ul>${[...melhores.map(m => [m.titulo, m.url, m.atualizado]), ...reviews.map(r => [r.titulo, r.url, r.atualizado])]
    .sort((a, b) => (b[2] || '').localeCompare(a[2] || '')).slice(0, 30)
    .map(([t, u]) => `<li><a href="${u}?utm_source=bio&utm_medium=social">${e(t)}</a></li>`).join('')}</ul>
<p><a href="/">Ver todos os reviews</a></p></div>`,
}));

// ---------- sitemap, robots, feed, cabeçalhos
const rotas = ['/', ...segs.map(s => `/${s.slug}/`), ...melhores.map(m => m.url), ...reviews.map(r => r.url), '/como-avaliamos/', '/sobre/'];
const hoje = new Date().toISOString().slice(0, 10);
// lastmod: data "atualizado" do review/comparativo; páginas de lista usam a mais recente do que mostram
const dataDe = new Map([...reviews, ...melhores].map(x => [x.url, x.atualizado]));
const maisRecente = l => l.map(x => x.atualizado).filter(Boolean).sort().at(-1);
segs.forEach(s => dataDe.set(`/${s.slug}/`, maisRecente([...reviews, ...melhores].filter(x => x.seg.slug === s.slug))));
dataDe.set('/', maisRecente([...reviews, ...melhores]));
gravar('/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rotas.map(r => `<url><loc>${cfg.url}${r}</loc><lastmod>${dataDe.get(r) || hoje}</lastmod></url>`).join('\n')}\n</urlset>\n`);
gravar('/robots.txt', NOINDEX ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\nSitemap: ${cfg.url}/sitemap.xml\n`);
gravar('/feed.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>${e(cfg.nome)}</title><link>${cfg.url}</link><description>${e(cfg.slogan)}</description><language>pt-BR</language>\n${[...melhores.map(m => [m.titulo, m.url, m.resumo]), ...reviews.map(r => [r.titulo, r.url, r.resumo])].map(([t, u, d]) => `<item><title>${e(t)}</title><link>${cfg.url}${u}</link><guid>${cfg.url}${u}</guid><description>${e(d)}</description></item>`).join('\n')}\n</channel></rss>\n`);
gravar('/_headers', `/estilo.css\n  Cache-Control: public, max-age=3600\n/img/*\n  Cache-Control: public, max-age=604800\n/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n`);

// Dados para o robô das redes sociais
fs.writeFileSync(caminho('data/produtos-site.json'), JSON.stringify(reviews.map(r => ({
  slug: r.slug, nome: r.produto, titulo: r.titulo, dica: r.resumo, nota: r.nota, segmento: r.seg.slug, categoria: r.cat.slug,
  url: r.url, imagem: r.imagem, preco: r.melhor?.preco ?? null, precoDe: r.melhor?.precoDe ?? null, loja: r.melhor?.loja ?? r.of[0]?.loja ?? null,
  indisponivel: !r.of.length,
})), null, 2));
console.log(`Site gerado: ${rotas.length + 1} páginas em dist/ (${reviews.length} reviews, ${melhores.length} comparativos)`);
