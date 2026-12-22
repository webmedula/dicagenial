// Gerador do site de reviews: lê catalogo/, conteudo/ e data/precos.json e escreve dist/.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { ofertas, segmentos, categorias, lerPasta, config, caminho, lerJson, sim } from './util.js';

const cfg = config();
const precos = lerJson(caminho('data/precos.json'), {});
const segs = segmentos();
const cats = categorias();
const DIST = caminho('dist');
const agora = Date.now();
// Endereço de teste: com SITE_NOINDEX=1 o Google não indexa o site.
const NOINDEX = !!process.env.SITE_NOINDEX;
const LOJA = { shopee: 'Shopee', mercadolivre: 'Mercado Livre', amazon: 'Amazon', aliexpress: 'AliExpress', nike: 'Nike', lauri: 'Lauri Esporte', adidas: 'adidas', kabum: 'KaBuM!' };

const e = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const brl = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const num = v => Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const dataBr = iso => new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
const diaBr = d => new Date(d + 'T12:00:00Z').toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' });
const pares = l => (l || []).map(x => x.split('|').map(s => s.trim()));
const abs = u => (u.startsWith('/') ? cfg.url + u : u);

// Markdown mínimo: ## títulos, listas com "- ", **negrito**, [links internos](/caminho/), parágrafos.
const inl = s => e(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\[([^\]]+)\]\((\/[^)\s]*)\)/g, '<a href="$2">$1</a>');
// Texto puro (para o JSON-LD): tira os marcadores de negrito e link.
const puro = s => String(s ?? '').replace(/\*\*(.+?)\*\*/g, '$1').replace(/\[([^\]]+)\]\((\/[^)\s]*)\)/g, '$1');
function md(txt) {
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
  return { ...m, cat, seg, itens, faq: pares(m.faq), url: `/melhores/${m.slug}/` };
});

const temDemo = reviews.some(r => r.of.some(o => o.demo || /EXEMPLO/.test(o.link)));

const NOMES_REDES = { instagram: 'Instagram', pinterest: 'Pinterest', tiktok: 'TikTok', telegram: 'Telegram', whatsapp: 'WhatsApp' };
const redes = Object.entries(cfg.redes || {}).filter(([, u]) => u).map(([k, u]) => [NOMES_REDES[k] || k, u]);

// Segmentos que já têm review: só eles entram no menu, na home e no sitemap.
const segsAtivos = segs.filter(s => reviews.some(r => r.seg.slug === s.slug));
const ANO = new Date().getFullYear();
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
const lupa = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M16.5 16.5 21 21" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>';

// O endereço do CSS leva um código do conteúdo: quando o estilo muda, o navegador busca o novo em vez de usar a cópia guardada.
const VERSAO_CSS = crypto.createHash('sha1').update(fs.readFileSync(caminho('static/estilo.css'))).digest('hex').slice(0, 10);
function pagina({ titulo, descricao, url, corpo, ativo = '', jsonld, imagem, tipo = 'website', robots = '', fixa = '' }) {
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
<meta property="og:site_name" content="${e(cfg.nome)}">
<meta property="og:title" content="${e(titulo)}">
<meta property="og:description" content="${e(descricao)}">
<meta property="og:url" content="${e(canon)}">
<meta property="og:type" content="${tipo}">
<meta property="og:locale" content="pt_BR">
${imagem ? `<meta property="og:image" content="${e(abs(imagem))}">` : ''}
<meta name="theme-color" content="#ffffff">
<link rel="alternate" type="application/rss+xml" title="${e(cfg.nome)}" href="/feed.xml">
<link rel="icon" href="/img/favicon.svg" type="image/svg+xml">
<link rel="icon" href="/img/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/img/apple-touch-icon.png">
<link rel="preload" href="/fontes/instrument.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/estilo.css?v=${VERSAO_CSS}">
${[].concat(jsonld || []).map(j => `<script type="application/ld+json">${JSON.stringify(j).replace(/</g, '\\u003c')}</script>`).join('\n')}
</head>
<body${fixa ? ' class="tem-fixa"' : ''}>
<a class="pular" href="#conteudo">Pular para o conteúdo</a>
${temDemo ? '<div class="aviso">Protótipo: os produtos, notas, preços e links desta prévia são de exemplo.</div>' : ''}
<header class="topo"><div class="w">
<a class="marca" href="/"><img src="/img/logo.svg" alt="${e(cfg.nome)}, página inicial" width="164" height="38"></a>
<nav aria-label="Segmentos">${segsAtivos.map(s => `<a href="/${s.slug}/"${ativo === s.slug ? ' aria-current="page"' : ''}>${e(s.nome)}</a>`).join('')}<a href="/reviews/"${ativo === 'reviews' ? ' aria-current="page"' : ''}>Todos os reviews</a></nav>
<form class="busca" action="/reviews/" role="search"><label class="so-leitor" for="q-topo">Buscar um produto</label><input id="q-topo" name="q" type="search" placeholder="Buscar um produto" autocomplete="off"><button type="submit" aria-label="Buscar">${lupa}</button></form>
</div></header>
<main class="w" id="conteudo">
${corpo}
</main>
<footer class="rodape"><div class="w">
<div class="rod-cols">
<div><img src="/img/logo.svg" alt="" width="138" height="32" loading="lazy"><p>${e(cfg.slogan)}. Nota explicada, pontos fracos à mostra e preço conferido nas lojas.</p>
${redes.length ? `<p class="redes">${redes.map(([n, u]) => `<a href="${e(u)}" rel="me noopener" target="_blank">${n}</a>`).join('')}</p>` : ''}</div>
<nav aria-label="Segmentos no rodapé"><h2>Segmentos</h2><ul>${segsAtivos.map(s => `<li><a href="/${s.slug}/">${e(s.nome)}</a></li>`).join('')}<li><a href="/reviews/">Todos os reviews</a></li></ul></nav>
<nav aria-label="Comparativos"><h2>Comparativos</h2><ul>${melhores.map(m => `<li><a href="${m.url}">${e(m.cat?.nome || m.titulo)}</a></li>`).join('')}</ul></nav>
<nav aria-label="Sobre o site"><h2>${e(cfg.nome)}</h2><ul><li><a href="/como-avaliamos/">Como avaliamos</a></li><li><a href="/sobre/">Sobre e política de afiliados</a></li><li><a href="/privacidade/">Política de privacidade</a></li><li><a href="/termos/">Termos de uso</a></li></ul></nav>
</div>
<div class="rod-avisos">
<p><strong>Aviso de afiliado.</strong> O ${e(cfg.nome)} participa dos programas de afiliados da Amazon, do Mercado Livre, da Shopee, do AliExpress e de lojas da rede Awin, como Nike, adidas, KaBuM! e Lauri Esporte. Quando você compra por um link do site, podemos receber uma comissão, sem custo extra para você. Isso não muda as nossas notas. Como associado da Amazon, ganhamos com compras qualificadas.</p>
<p>Preços e disponibilidade são conferidos automaticamente e podem mudar a qualquer momento. Vale sempre o preço mostrado na loja na hora da compra. No AliExpress, o preço mostrado não inclui os impostos de importação, que são cobrados no fechamento da compra.</p>
<p>© ${ANO} ${e(cfg.nome)}</p>
</div>
</div></footer>
${fixa}
</body>
</html>
`;
}

const rel = 'rel="sponsored nofollow noopener" target="_blank"';
// Nota em forma de mostrador: o anel se enche conforme a nota (0 a 10).
const medalha = n => `<span class="nota-n" style="--n:${Number(n)}" title="Nota ${num(n)} de 10"><b>${num(n)}</b></span>`;
const img = (r, t, alta) => `<img src="${e(r.imagem)}" alt="${e(r.produto)}" width="${t}" height="${t}" ${alta ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async" referrerpolicy="no-referrer" onerror="this.onerror=null;this.src='/img/seg-${r.seg.slug}.svg'">`;
const aPartir = r => r.melhor ? `<span class="de">a partir de</span> ${brl(r.melhor.preco)}`
  : r.of[0]?.maisImpostos ? `<span class="de">a partir de</span> ${brl(r.of[0].preco)} <span class="de">+ impostos</span>`
  : '<span class="de">ver preço nas lojas</span>';
// Botões das demais lojas, para nenhuma ficar escondida atrás da de menor preço.
const outras = r => r.of.slice(1).map(o => `<a class="botao sec" href="${e(o.link)}" ${rel}>${o.preco ? `${brl(o.preco)}${o.maisImpostos ? ' + impostos' : ''} na ${o.nomeLoja}` : `Ver na ${o.nomeLoja}`}</a>`).join('');
const botao = (o, txt) => `<a class="botao" href="${e(o.link)}" ${rel}>${txt || (o.preco ? `Comprar na ${o.nomeLoja}` : `Ver preço na ${o.nomeLoja}`)}</a>`;

function cartao(r, i = 9) {
  return `<article class="cartao">
<div class="foto">${img(r, 400, i < 4)}${medalha(r.nota)}</div>
<div class="corpo"><p class="cat">${e(r.cat.nome)}</p>
<h3><a href="${r.url}">${e(r.produto)}</a></h3>
<p class="dica">${e(r.resumo)}</p>
<div class="preco">${aPartir(r)}</div></div>
</article>`;
}
const grade = lista => `<div class="grade">${lista.map(cartao).join('\n')}</div>`;
// Comparativo: fotos dos primeiros colocados empilhadas, para a pessoa reconhecer a categoria pelo produto.
// Perguntas frequentes: a resposta aceita **negrito** e [links internos](/caminho/).
const faqLd = faq => faq.length ? { '@context': 'https://schema.org', '@type': 'FAQPage',
  mainEntity: faq.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: puro(a) } })) } : [];
const faqHtml = faq => faq.length ? `<section class="bloco" id="perguntas"><h2>Perguntas frequentes</h2>${faq.map(([q, a]) => `<details><summary>${e(q)}</summary><p>${inl(a)}</p></details>`).join('')}</section>` : '';
const cartaoComp = m => `<a class="comp" href="${m.url}"><span class="pilha">${m.itens.slice(0, 3).map(i => img(i.r, 96)).join('')}</span><span class="ct"><strong>${e(m.titulo)}</strong><small>${plural(m.itens.length, 'produto comparado', 'produtos comparados')} em ${e(m.seg.nome)}</small></span></a>`;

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
const org = { '@type': 'Organization', name: cfg.nome, url: cfg.url, logo: `${cfg.url}/img/apple-touch-icon.png`, sameAs: redes.map(([, u]) => u) };
const migalha = itens => `<nav class="migalha" aria-label="Você está em"><ol>${itens.map(([n, u]) => `<li>${u ? `<a href="${u}">${e(n)}</a>` : `<span aria-current="page">${e(n)}</span>`}</li>`).join('')}</ol></nav>`;
// Trilha para o Google mostrar o caminho da página no resultado da busca.
const trilhaLd = (itens, url) => ({ '@context': 'https://schema.org', '@type': 'BreadcrumbList',
  itemListElement: itens.map(([n, u], i) => ({ '@type': 'ListItem', position: i + 1, name: n, item: cfg.url + (u ? u.split('#')[0] : url) })) });

fs.rmSync(DIST, { recursive: true, force: true });
fs.cpSync(caminho('static'), DIST, { recursive: true });
for (const s of segs) fs.writeFileSync(path.join(DIST, 'img', `seg-${s.slug}.svg`),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><rect width="400" height="400" fill="#eef2f9"/><text x="200" y="255" font-size="150" text-anchor="middle">${s.icone}</text></svg>`);

// ---------- Home
const porNota = [...reviews].sort((a, b) => b.nota - a.nota);
gravar('/', pagina({
  titulo: `${cfg.nome}: ${cfg.slogan}`,
  descricao: 'Reviews honestos e comparativos de produtos, com nota explicada e o menor preço conferido na Amazon, no Mercado Livre e na Shopee.',
  url: '/',
  corpo: `<section class="heroi">
<div class="h-txt"><h1>Antes de comprar, veja a nota.</h1>
<p>Cada produto ganha uma nota de 0 a 10, com os pontos fracos à mostra. Depois mostramos em qual loja ele está mais barato, com preço conferido várias vezes ao dia.</p>
<form class="busca grande" action="/reviews/" role="search"><label class="so-leitor" for="q-home">Buscar um produto</label><input id="q-home" name="q" type="search" placeholder="Qual produto você está pesquisando?" autocomplete="off"><button type="submit">${lupa}<span>Buscar</span></button></form>
<p class="atalhos">${segsAtivos.map(s => `<a href="/${s.slug}/"><i aria-hidden="true">${s.icone}</i>${e(s.nome)}</a>`).join('')}</p></div>
<div class="h-top"><h2>Maiores notas do site</h2><ol>${porNota.slice(0, 4).map(r => `<li><a href="${r.url}">${medalha(r.nota)}<span><strong>${e(r.produto)}</strong><small>${e(r.cat.nome)}</small></span></a></li>`).join('')}</ol>
<a class="mais-l" href="/reviews/">Ver os ${reviews.length} reviews</a></div>
</section>
${melhores.length ? `<section class="faixa"><div class="cab"><h2>Comparativos</h2><p>Os melhores de cada categoria, lado a lado.</p></div><div class="comps">${melhores.map(cartaoComp).join('')}</div></section>` : ''}
${segsAtivos.map(s => { const l = porNota.filter(r => r.seg.slug === s.slug);
    return `<section class="faixa"><div class="cab"><h2><a href="/${s.slug}/">${e(s.nome)}</a></h2><p>${e(s.descricao)}</p><a class="mais-l" href="/${s.slug}/">Ver ${plural(l.length, 'review', 'reviews')}</a></div>${grade(l.slice(0, 4))}</section>`; }).join('\n')}
<section class="metodo"><h2>Como a nota é formada</h2>
<ol><li><strong>Pesquisa.</strong> Ficha técnica do fabricante, testes de veículos especializados e avaliações de quem comprou.</li>
<li><strong>Critérios.</strong> De três a cinco por categoria, cada um com nota de 0 a 10.</li>
<li><strong>Preço.</strong> Um robô confere as lojas várias vezes ao dia. Sem conferência recente, o preço não aparece.</li></ol>
<a class="mais-l" href="/como-avaliamos/">Ler o método completo</a></section>`,
  jsonld: [{ '@context': 'https://schema.org', '@type': 'WebSite', name: cfg.nome, url: cfg.url,
    potentialAction: { '@type': 'SearchAction', target: `${cfg.url}/reviews/?q={q}`, 'query-input': 'required name=q' } },
  { '@context': 'https://schema.org', ...org }],
}));

// ---------- Segmentos
for (const s of segs) {
  const doSeg = reviews.filter(r => r.seg.slug === s.slug);
  const comps = melhores.filter(m => m.seg.slug === s.slug);
  const comReview = cats.filter(c => c.segmento === s.slug && doSeg.some(r => r.cat.slug === c.slug));
  const blocos = comReview.map(c => {
    const l = doSeg.filter(r => r.cat.slug === c.slug);
    return `<section class="faixa" id="${c.slug}"><div class="cab"><h2>${e(c.nome)}</h2><p>${plural(l.length, 'review', 'reviews')}</p></div>${grade(l)}</section>`;
  }).join('');
  const futuras = cats.filter(c => c.segmento === s.slug && !doSeg.some(r => r.cat.slug === c.slug));
  const trilha = [['Início', '/'], [s.nome]];
  gravar(`/${s.slug}/`, pagina({
    titulo: `${s.nome}: reviews e comparativos | ${cfg.nome}`, descricao: s.descricao, url: `/${s.slug}/`, ativo: s.slug,
    // Segmento ainda sem review: fica fora do Google até ter conteúdo.
    robots: doSeg.length ? '' : 'noindex,follow', jsonld: trilhaLd(trilha, `/${s.slug}/`),
    corpo: `<section class="cab-pag">${migalha(trilha)}<h1><i aria-hidden="true">${s.icone}</i> ${e(s.nome)}</h1><p>${e(s.descricao)}</p>
${comReview.length > 1 ? `<p class="pular-para"><span>Ir para</span>${comReview.map(c => `<a href="#${c.slug}">${e(c.nome)}</a>`).join('')}</p>` : ''}</section>
${comps.length ? `<section class="faixa"><div class="cab"><h2>Comparativos</h2></div><div class="comps">${comps.map(cartaoComp).join('')}</div></section>` : ''}
${blocos || `<p class="vazio">Ainda não há reviews de ${e(s.nome)}. Enquanto isso, veja <a href="/reviews/">todos os reviews publicados</a>.</p>`}
${futuras.length && doSeg.length ? `<p class="vazio">Em breve: ${futuras.map(c => e(c.nome)).join(', ')}.</p>` : ''}`,
  }));
}

// ---------- Reviews
for (const r of reviews) {
  // Primeiro o comparativo em que o produto aparece, depois os outros do mesmo segmento (ex.: tênis de entrada e premium).
  const comp = melhores.find(m => m.itens.some(i => i.r.slug === r.slug));
  const compsR = [comp, ...melhores.filter(m => m !== comp && m.seg.slug === r.seg.slug)].filter(Boolean).slice(0, 3);
  const outros = reviews.filter(o => o.cat.slug === r.cat.slug && o.slug !== r.slug).slice(0, 4);
  const produtoLd = { '@context': 'https://schema.org', '@type': 'Product', name: r.produto, description: r.resumo, image: abs(r.imagem),
    review: { '@type': 'Review', author: org, publisher: org, datePublished: r.atualizado, reviewBody: r.resumo,
      reviewRating: { '@type': 'Rating', ratingValue: r.nota, bestRating: 10, worstRating: 0 },
      positiveNotes: { '@type': 'ItemList', itemListElement: (r.pros || []).map((n, i) => ({ '@type': 'ListItem', position: i + 1, name: n })) },
      negativeNotes: { '@type': 'ItemList', itemListElement: (r.contras || []).map((n, i) => ({ '@type': 'ListItem', position: i + 1, name: n })) } } };
  const comPreco = r.of.filter(o => o.preco && !o.maisImpostos);
  if (comPreco.length) produtoLd.offers = { '@type': 'AggregateOffer', priceCurrency: 'BRL', offerCount: comPreco.length,
    lowPrice: comPreco[0].preco.toFixed(2), highPrice: comPreco.at(-1).preco.toFixed(2) };
  const trilha = [['Início', '/'], [r.seg.nome, `/${r.seg.slug}/`], [r.cat.nome, `/${r.seg.slug}/#${r.cat.slug}`], [r.produto]];
  const indice = [['Veredito', '#veredito'], ['Pontos fortes e fracos', '#pros-contras'], r.of.length && ['Onde comprar', '#onde-comprar'],
    r.ficha.length && ['Ficha técnica', '#ficha'], r.faq.length && ['Perguntas', '#perguntas']].filter(Boolean);
  gravar(r.url, pagina({
    titulo: `${r.titulo} | ${cfg.nome}`, descricao: r.resumo, url: r.url, ativo: r.seg.slug, imagem: r.imagem, tipo: 'article',
    jsonld: [produtoLd, trilhaLd(trilha, r.url)].concat(faqLd(r.faq)),
    // No celular, o botão de compra fica sempre à mão no pé da tela.
    fixa: r.of[0] ? `<div class="fixa"><div class="preco">${r.melhor || r.of[0].maisImpostos ? aPartir(r) : `<span class="de">${e(r.produto)}</span>`}</div>${botao(r.of[0])}</div>` : '',
    corpo: `<article class="review">
${migalha(trilha)}
<h1>${e(r.titulo)}</h1>
<p class="meta"><span>Atualizado em ${diaBr(r.atualizado)}</span><span class="tipo${r.testado ? ' testado' : ''}">${r.testado ? 'Testado na prática' : 'Análise por pesquisa'}</span><a href="/como-avaliamos/">Como avaliamos</a></p>
<div class="resumo" id="veredito">
<div class="foto">${img(r, 640, true)}</div>
<div class="veredito">
<div class="placar">${medalha(r.nota)}<div><h2>Veredito</h2><p>${e(r.resumo)}</p></div></div>
${r.notas.length ? `<ul class="barras">${r.notas.map(([k, v]) => `<li><span>${e(k)}</span><i><u style="width:${Math.min(100, v * 10)}%"></u></i><b>${num(v)}</b></li>`).join('')}</ul>` : ''}
${r.of[0] ? `<div class="cta"><div class="preco">${r.melhor || r.of[0].maisImpostos ? `${aPartir(r)} <span class="de">na ${(r.melhor || r.of[0]).nomeLoja}</span>` : ''}</div>${botao(r.of[0])}${outras(r)}</div>` : ''}
</div></div>
<nav class="indice" aria-label="Neste review"><span>Neste review</span>${indice.map(([n, u]) => `<a href="${u}">${n}</a>`).join('')}</nav>
<div class="pc" id="pros-contras">
<div class="pros"><h2>Pontos fortes</h2><ul>${(r.pros || []).map(x => `<li>${e(x)}</li>`).join('')}</ul></div>
<div class="contras"><h2>Pontos fracos</h2><ul>${(r.contras || []).map(x => `<li>${e(x)}</li>`).join('')}</ul></div>
</div>
${r.para_quem || r.nao_para ? `<div class="quem">${r.para_quem ? `<p><b>Para quem é:</b> ${e(r.para_quem)}</p>` : ''}${r.nao_para ? `<p><b>Para quem não é:</b> ${e(r.nao_para)}</p>` : ''}</div>` : ''}
<div class="texto-r">${md(r.corpo)}</div>
${ondeComprar(r)}
${r.ficha.length ? `<section class="bloco" id="ficha"><h2>Ficha técnica</h2><table class="ficha">${r.ficha.map(([k, v]) => `<tr><th>${e(k)}</th><td>${e(v)}</td></tr>`).join('')}</table></section>` : ''}
${faqHtml(r.faq)}
${compsR.length ? `<section class="bloco"><h2>Compare com os concorrentes</h2><div class="comps">${compsR.map(cartaoComp).join('')}</div></section>` : ''}
</article>
${outros.length ? `<section class="faixa"><div class="cab"><h2>Outros reviews de ${e(r.cat.nome)}</h2></div>${grade(outros)}</section>` : ''}`,
  }));
}

// ---------- Comparativos ("melhores de")
for (const m of melhores) {
  const chaves = m.comparar || [];
  const val = (r, k) => r.ficha.find(([c]) => c.toLowerCase() === k.toLowerCase())?.[1] || 'n/d';
  const trilha = [['Início', '/'], [m.seg.nome, `/${m.seg.slug}/`], [m.titulo]];
  const vejaComp = melhores.filter(o => o !== m && o.seg.slug === m.seg.slug);
  gravar(m.url, pagina({
    titulo: `${m.titulo} | ${cfg.nome}`, descricao: m.resumo, url: m.url, ativo: m.seg.slug, imagem: m.itens[0]?.r.imagem, tipo: 'article',
    jsonld: [{ '@context': 'https://schema.org', '@type': 'ItemList', name: m.titulo,
      itemListElement: m.itens.map((i, n) => ({ '@type': 'ListItem', position: n + 1, name: i.r.produto, url: cfg.url + i.r.url })) }, trilhaLd(trilha, m.url)].concat(faqLd(m.faq)),
    corpo: `<article class="review">
${migalha(trilha)}
<h1>${e(m.titulo)}</h1>
<p class="meta"><span>Atualizado em ${diaBr(m.atualizado)}</span><a href="/como-avaliamos/">Como avaliamos</a><a href="#lado-a-lado">Ver tabela lado a lado</a></p>
<p class="lide">${e(m.resumo)}</p>
<ol class="ranking">${m.itens.map(({ r, selo }, n) => `<li>
<div class="foto">${img(r, 240, n === 0)}</div>
<div class="rk"><p class="pos"><b>${n + 1}º lugar</b>${selo ? `<span>${e(selo)}</span>` : ''}</p>
<h2><a href="${r.url}">${e(r.produto)}</a></h2><p>${e(r.resumo)}</p>
<ul class="mais"><li class="mp">${e(r.pros?.[0] || '')}</li><li class="mc">${e(r.contras?.[0] || '')}</li></ul></div>
<div class="rc">${medalha(r.nota)}<div class="preco">${aPartir(r)}</div>${r.of[0] ? botao(r.of[0], r.melhor ? `Ver na ${r.of[0].nomeLoja}` : 'Ver preço') : ''}${outras(r)}<a class="mini" href="${r.url}">Ler review completo</a></div>
</li>`).join('')}</ol>
<section class="bloco" id="lado-a-lado"><h2>Comparação lado a lado</h2>
<div class="rolar"><table class="tabela"><thead><tr><th></th>${m.itens.map(i => `<th><a href="${i.r.url}">${e(i.r.produto)}</a></th>`).join('')}</tr></thead><tbody>
<tr><th>Nota</th>${m.itens.map(i => `<td><b>${num(i.r.nota)}</b></td>`).join('')}</tr>
<tr><th>Destaque</th>${m.itens.map(i => `<td>${e(i.selo || '')}</td>`).join('')}</tr>
${chaves.map(k => `<tr><th>${e(k)}</th>${m.itens.map(i => `<td>${e(val(i.r, k))}</td>`).join('')}</tr>`).join('')}
<tr><th>Menor preço</th>${m.itens.map(i => `<td>${i.r.melhor ? `<b>${brl(i.r.melhor.preco)}</b><br><small>${i.r.melhor.nomeLoja}</small>` : 'Ver na loja'}</td>`).join('')}</tr>
</tbody></table></div></section>
<div class="texto-r">${md(m.corpo)}</div>
${faqHtml(m.faq)}
${vejaComp.length ? `<section class="bloco"><h2>Veja também</h2><div class="comps">${vejaComp.map(cartaoComp).join('')}</div></section>` : ''}
</article>`,
  }));
}

// ---------- Todos os reviews, com busca. Sem JavaScript a lista completa continua visível.
gravar('/reviews/', pagina({
  titulo: `Todos os reviews | ${cfg.nome}`, descricao: `Lista completa dos ${reviews.length} reviews e ${melhores.length} comparativos do ${cfg.nome}, com busca por produto, marca ou categoria.`,
  url: '/reviews/', ativo: 'reviews', jsonld: trilhaLd([['Início', '/'], ['Todos os reviews']], '/reviews/'),
  corpo: `<section class="cab-pag">${migalha([['Início', '/'], ['Todos os reviews']])}<h1>Todos os reviews</h1>
<form class="busca grande" role="search" onsubmit="return false"><label class="so-leitor" for="q">Filtrar por produto, marca ou categoria</label><input id="q" name="q" type="search" placeholder="Filtrar por produto, marca ou categoria" autocomplete="off"><button type="submit">${lupa}<span>Buscar</span></button></form>
<p class="contagem" id="contagem" aria-live="polite">${reviews.length} reviews e ${melhores.length} comparativos</p></section>
<ul class="lista" id="lista">
${melhores.map(m => `<li data-b="${e(`${m.titulo} ${m.seg.nome} comparativo melhores`.toLowerCase())}"><a href="${m.url}"><span class="pilha">${m.itens.slice(0, 2).map(i => img(i.r, 96)).join('')}</span><span class="lt"><strong>${e(m.titulo)}</strong><small>Comparativo de ${e(m.seg.nome)}</small></span></a></li>`).join('\n')}
${porNota.map(r => `<li data-b="${e(`${r.produto} ${r.titulo} ${r.cat.nome} ${r.seg.nome}`.toLowerCase())}"><a href="${r.url}">${medalha(r.nota)}<span class="lt"><strong>${e(r.produto)}</strong><small>${e(r.cat.nome)}</small></span><span class="preco">${aPartir(r)}</span></a></li>`).join('\n')}
</ul>
<p class="vazio" id="nada" hidden>Nenhum review com esse termo. Tente a marca ou o tipo de produto, como "air fryer" ou "fone".</p>
<script>
(function(){var q=document.getElementById('q'),itens=[].slice.call(document.querySelectorAll('#lista li')),c=document.getElementById('contagem'),nada=document.getElementById('nada'),total=c.textContent;
function limpa(s){return s.toLowerCase().normalize('NFD').replace(/[\\u0300-\\u036f]/g,'')}
itens.forEach(function(li){li._b=limpa(li.getAttribute('data-b'))});
function filtra(){var t=limpa(q.value).split(/\\s+/).filter(Boolean),n=0;itens.forEach(function(li){var ok=t.every(function(p){return li._b.indexOf(p)>=0});li.hidden=!ok;if(ok)n++});
c.textContent=t.length?(n+(n===1?' resultado':' resultados')):total;nada.hidden=n>0}
q.value=new URLSearchParams(location.search).get('q')||'';q.addEventListener('input',filtra);if(q.value)filtra()})();
</script>`,
}));

// ---------- Institucionais
const contato = cfg.contato
  ? `pelo e-mail <a href="mailto:${e(cfg.contato)}">${e(cfg.contato)}</a>`
  : redes.length ? `por mensagem no nosso ${redes.map(([n, u]) => `<a href="${e(u)}" rel="noopener" target="_blank">${n}</a>`).join(' ou ')}` : 'pelos canais indicados nesta página';
const institucional = (rota, tit, desc, html, atualizado) => gravar(rota, pagina({
  titulo: `${tit} | ${cfg.nome}`, descricao: desc, url: rota, jsonld: trilhaLd([['Início', '/'], [tit]], rota),
  corpo: `<div class="texto">${migalha([['Início', '/'], [tit]])}<h1>${tit}</h1>${atualizado ? `<p class="meta"><span>Última atualização: ${diaBr(atualizado)}</span></p>` : ''}${html}</div>`,
}));

institucional('/como-avaliamos/', 'Como avaliamos', `O método do ${cfg.nome} para dar nota aos produtos.`, `
<p>Cada review do ${e(cfg.nome)} segue o mesmo roteiro, para que as notas sejam comparáveis dentro de cada categoria.</p>
<h2>De onde vêm as informações</h2>
<p>Reviews marcados como <strong>Análise por pesquisa</strong> são feitos a partir da ficha técnica do fabricante, de testes publicados por veículos especializados, de avaliações de compradores nas lojas e da comparação com os concorrentes diretos. Nesses casos, não tivemos o produto em mãos.</p>
<p>Reviews marcados como <strong>Testado na prática</strong> trazem também a nossa experiência de uso, com fotos próprias.</p>
<h2>Como a nota é formada</h2>
<p>Cada categoria tem de três a cinco critérios (por exemplo desempenho, facilidade de uso, limpeza e custo-benefício), cada um com nota de 0 a 10. A nota final resume esses critérios.</p>
<h2>Independência</h2>
<p>Ganhamos comissão quando você compra pelos nossos links, em qualquer uma das lojas. A comissão não depende da nota, e nenhuma marca paga para aparecer ou para ter nota maior.</p>
<h2>Preços</h2>
<p>Um robô confere preço e disponibilidade nas lojas várias vezes ao dia. Quando não conseguimos conferir, mostramos apenas o botão "Ver preço".</p>`);

institucional('/sobre/', 'Sobre e política de afiliados', `Quem faz o ${cfg.nome} e como funcionam os links de afiliado.`, `
<p>O ${e(cfg.nome)} publica reviews e comparativos para ajudar você a escolher bem e pagar menos.</p>
<h2>Como ganhamos dinheiro</h2>
<p>Os botões de compra são links de afiliado da Amazon, do Mercado Livre, da Shopee, do AliExpress e de lojas da rede Awin, como Nike, adidas, KaBuM! e Lauri Esporte. Se você comprar por eles, a loja nos paga uma comissão. Você não paga nada a mais por isso. Como associado da Amazon, ganhamos com compras qualificadas.</p>
<p>No AliExpress, o preço mostrado não inclui os impostos de importação, que são cobrados no fechamento da compra.</p>
<h2>Fale com a gente</h2>
<p>Achou um erro em um review ou quer sugerir um produto? Fale ${contato}.</p>
<h2>Privacidade e termos</h2>
<p>Este site não pede cadastro. Os detalhes estão na <a href="/privacidade/">Política de privacidade</a> e nos <a href="/termos/">Termos de uso</a>.</p>`);

const LEGAL = '2026-12-18';
institucional('/privacidade/', 'Política de privacidade', `Quais dados o ${cfg.nome} trata, para quê, e quais são os seus direitos pela LGPD.`, `
<p>Esta política explica, em linguagem direta, quais dados são tratados quando você visita o ${e(cfg.nome)} (${e(cfg.url.replace('https://', ''))}) e o que acontece quando você clica em um link de compra. Ela segue a Lei Geral de Proteção de Dados (Lei nº 13.709/2018, a LGPD).</p>
<h2>Resumo</h2>
<ul><li>O site não tem cadastro, login, comentários nem newsletter. Não pedimos nome, e-mail, CPF ou telefone.</li>
<li>Não usamos cookies próprios de publicidade nem de rastreamento.</li>
<li>Medimos a audiência de forma agregada, sem identificar quem visita.</li>
<li>Ao clicar em um botão de compra, você vai para o site da loja, que tem as próprias regras e cookies.</li></ul>
<h2>Dados tratados quando você visita o site</h2>
<p><strong>Registros técnicos.</strong> O site é hospedado na Cloudflare. Como em qualquer site, o servidor recebe o endereço IP, o tipo de navegador e de aparelho, a página pedida e o horário do acesso. Esses registros servem para entregar as páginas, manter o site no ar e protegê-lo contra ataques.</p>
<p><strong>Estatísticas de audiência.</strong> Usamos o Cloudflare Web Analytics para saber quais páginas são mais lidas e de onde vêm as visitas. Segundo a Cloudflare, a ferramenta não usa cookies nem armazenamento no seu navegador e não monta perfil individual de visitantes. Vemos apenas números agregados, como total de visitas por página, país, tipo de aparelho e site de origem.</p>
<p><strong>Imagens de produtos.</strong> Algumas fotos são carregadas diretamente dos servidores das lojas ou dos fabricantes. Para exibir a imagem, seu navegador se conecta a esses servidores, que recebem seu endereço IP, como acontece em qualquer página com conteúdo externo.</p>
<h2>Links de afiliado e cookies das lojas</h2>
<p>Os botões de compra são links de afiliado da Amazon, do Mercado Livre, da Shopee, do AliExpress e de lojas da rede Awin, como Nike, adidas, KaBuM! e Lauri Esporte. Quando você clica, o endereço leva um código que avisa à loja que a visita veio do ${e(cfg.nome)}. A partir desse momento você está no site da loja, que pode gravar cookies no seu navegador para registrar a indicação e para os próprios fins, conforme a política de privacidade dela.</p>
<p>As lojas nos informam apenas relatórios de vendas e comissões, sem identificar quem comprou. Não recebemos seu nome, endereço ou dados de pagamento.</p>
<h2>Para que usamos os dados e com qual base legal</h2>
<ul><li>Entregar e proteger o site: legítimo interesse (art. 7º, IX, da LGPD).</li>
<li>Estatísticas agregadas de audiência: legítimo interesse em melhorar o conteúdo, com dados que não identificam você.</li>
<li>Responder mensagens que você nos enviar: atendimento ao seu pedido.</li></ul>
<h2>Com quem os dados são compartilhados</h2>
<p>Com a Cloudflare, que hospeda o site e fornece as estatísticas, e que pode processar dados em servidores fora do Brasil. Não vendemos nem alugamos dados pessoais.</p>
<h2>Por quanto tempo</h2>
<p>Não mantemos banco de dados de visitantes. Os registros técnicos e as estatísticas ficam com a Cloudflare pelos prazos definidos por ela. Mensagens que você nos enviar ficam guardadas pelo tempo necessário para responder.</p>
<h2>Publicidade</h2>
<p>Hoje o site não exibe anúncios de redes de publicidade. Se isso mudar, esta política será atualizada antes, com a explicação sobre os cookies usados pelos anunciantes e sobre como recusar a personalização.</p>
<h2>Seus direitos</h2>
<p>A LGPD garante a você, entre outros, o direito de confirmar se tratamos seus dados, de acessá-los, corrigi-los, pedir a eliminação e se opor ao tratamento. Como o site não identifica visitantes, na maior parte dos casos não temos dados ligados a você. Para qualquer pedido ou dúvida, fale ${contato}. Você também pode recorrer à Autoridade Nacional de Proteção de Dados (ANPD).</p>
<h2>Como controlar cookies</h2>
<p>Você pode apagar ou bloquear cookies nas configurações do seu navegador. Isso não atrapalha a leitura do ${e(cfg.nome)}. Nas lojas, bloquear cookies pode afetar o funcionamento do carrinho e do login.</p>
<h2>Crianças e adolescentes</h2>
<p>O site é voltado a adultos que pesquisam produtos para comprar e não coleta dados de crianças e adolescentes de forma intencional.</p>
<h2>Mudanças nesta política</h2>
<p>Quando esta política mudar, a data no alto da página será atualizada. Mudanças importantes serão destacadas nesta página.</p>`, LEGAL);

institucional('/termos/', 'Termos de uso', `As regras para usar o ${cfg.nome}: conteúdo, preços, links de afiliado e responsabilidades.`, `
<p>Ao usar o ${e(cfg.nome)} (${e(cfg.url.replace('https://', ''))}), você concorda com estes termos. Se não concordar, pedimos que não use o site.</p>
<h2>O que o site é</h2>
<p>O ${e(cfg.nome)} publica reviews, notas e comparativos de produtos, e mostra em quais lojas eles podem ser comprados. O site não vende produtos, não recebe pagamentos e não participa da entrega.</p>
<h2>Conteúdo e notas</h2>
<p>Os reviews trazem a nossa opinião, formada pelo método descrito em <a href="/como-avaliamos/">Como avaliamos</a>. Cada review informa se é uma análise por pesquisa ou um teste na prática. Fazemos o possível para manter as informações corretas e atualizadas, mas fabricantes mudam especificações e erros podem acontecer. Antes de comprar, confira as características do produto na página da loja ou do fabricante.</p>
<p>O conteúdo é informativo e não substitui orientação profissional, por exemplo de saúde, de segurança ou de instalação elétrica.</p>
<h2>Preços e disponibilidade</h2>
<p>Os preços são conferidos automaticamente nas lojas e exibidos com a data e a hora da conferência. Eles podem mudar a qualquer momento. Vale sempre o preço, o frete e as condições mostrados na loja no momento da compra. No AliExpress, o preço exibido não inclui os impostos de importação, cobrados no fechamento do pedido.</p>
<h2>Links de afiliado</h2>
<p>Os botões de compra são links de afiliado. Se você comprar por eles, podemos receber uma comissão da loja, sem custo extra para você. Como associado da Amazon, ganhamos com compras qualificadas. A comissão não altera as notas. Saiba mais em <a href="/sobre/">Sobre e política de afiliados</a>.</p>
<h2>Compras feitas nas lojas</h2>
<p>A compra acontece no site da loja, com as regras dela. Pagamento, entrega, troca, devolução, garantia e atendimento são responsabilidade da loja e do fabricante. O ${e(cfg.nome)} não é parte desse contrato e não responde por problemas no pedido, embora queira saber se uma loja indicada deixou você na mão.</p>
<h2>Sites de terceiros</h2>
<p>O site tem links para lojas e para outros sites. Não controlamos o conteúdo nem as práticas de privacidade deles.</p>
<h2>Propriedade intelectual</h2>
<p>Os textos, as notas, a marca e o visual do ${e(cfg.nome)} são nossos. Você pode citar trechos com crédito e link para a página original. Não é permitido copiar reviews inteiros nem reproduzir o site de forma automatizada para republicação.</p>
<p>Marcas, nomes e fotos de produtos pertencem aos respectivos fabricantes e lojas e aparecem aqui apenas para identificar os produtos avaliados.</p>
<h2>Limitação de responsabilidade</h2>
<p>O site é oferecido como está. Na medida permitida pela lei, não respondemos por prejuízos decorrentes do uso das informações publicadas, de indisponibilidade do site ou de compras feitas em sites de terceiros. Nada nestes termos reduz direitos que a lei garante a você como consumidor.</p>
<h2>Privacidade</h2>
<p>O tratamento de dados está descrito na <a href="/privacidade/">Política de privacidade</a>.</p>
<h2>Mudanças nestes termos</h2>
<p>Podemos atualizar estes termos. A data no alto da página indica a versão em vigor.</p>
<h2>Lei aplicável e contato</h2>
<p>Estes termos seguem as leis do Brasil. Para dúvidas, correções ou reclamações, fale ${contato}.</p>`, LEGAL);

gravar('/404.html', pagina({ titulo: `Página não encontrada | ${cfg.nome}`, descricao: 'Página não encontrada.', url: '/404.html', robots: 'noindex,follow',
  corpo: `<div class="texto"><h1>Esta página não existe</h1><p>O endereço pode ter mudado ou o review foi retirado. Procure o produto abaixo ou volte para o <a href="/">início</a>.</p>
<form class="busca grande" action="/reviews/" role="search"><label class="so-leitor" for="q-404">Buscar um produto</label><input id="q-404" name="q" type="search" placeholder="Qual produto você está pesquisando?" autocomplete="off"><button type="submit">${lupa}<span>Buscar</span></button></form></div>` }));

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
const rotas = ['/', ...segsAtivos.map(s => `/${s.slug}/`), ...melhores.map(m => m.url), ...reviews.map(r => r.url), '/reviews/', '/como-avaliamos/', '/sobre/', '/privacidade/', '/termos/'];
const hoje = new Date().toISOString().slice(0, 10);
// lastmod: data "atualizado" do review/comparativo; páginas de lista usam a mais recente do que mostram
const dataDe = new Map([...reviews, ...melhores].map(x => [x.url, x.atualizado]));
const maisRecente = l => l.map(x => x.atualizado).filter(Boolean).sort().at(-1);
segs.forEach(s => dataDe.set(`/${s.slug}/`, maisRecente([...reviews, ...melhores].filter(x => x.seg.slug === s.slug))));
dataDe.set('/', maisRecente([...reviews, ...melhores]));
dataDe.set('/reviews/', maisRecente([...reviews, ...melhores]));
dataDe.set('/privacidade/', LEGAL); dataDe.set('/termos/', LEGAL);
gravar('/sitemap.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${rotas.map(r => `<url><loc>${cfg.url}${r}</loc><lastmod>${dataDe.get(r) || hoje}</lastmod></url>`).join('\n')}\n</urlset>\n`);
gravar('/robots.txt', NOINDEX ? 'User-agent: *\nDisallow: /\n' : `User-agent: *\nAllow: /\nSitemap: ${cfg.url}/sitemap.xml\n`);
gravar('/feed.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<rss version="2.0"><channel><title>${e(cfg.nome)}</title><link>${cfg.url}</link><description>${e(cfg.slogan)}</description><language>pt-BR</language>\n${[...melhores.map(m => [m.titulo, m.url, m.resumo]), ...reviews.map(r => [r.titulo, r.url, r.resumo])].map(([t, u, d]) => `<item><title>${e(t)}</title><link>${cfg.url}${u}</link><guid>${cfg.url}${u}</guid><description>${e(d)}</description></item>`).join('\n')}\n</channel></rss>\n`);
gravar('/_headers', `/estilo.css\n  Cache-Control: public, max-age=3600\n/img/*\n  Cache-Control: public, max-age=604800\n/fontes/*\n  Cache-Control: public, max-age=31536000, immutable\n/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n`);

// Dados para o robô das redes sociais
fs.writeFileSync(caminho('data/produtos-site.json'), JSON.stringify(reviews.map(r => ({
  slug: r.slug, nome: r.produto, titulo: r.titulo, dica: r.resumo, nota: r.nota, segmento: r.seg.slug, categoria: r.cat.slug,
  url: r.url, imagem: r.imagem, preco: r.melhor?.preco ?? null, precoDe: r.melhor?.precoDe ?? null, loja: r.melhor?.loja ?? r.of[0]?.loja ?? null,
  indisponivel: !r.of.length,
})), null, 2));
console.log(`Site gerado: ${rotas.length + 1} páginas em dist/ (${reviews.length} reviews, ${melhores.length} comparativos)`);
