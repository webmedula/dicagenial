// Awin: catálogo de produtos (product feed) de cada loja parceira. Traz preço, preço cheio,
// estoque, foto e o link de afiliado pronto (aw_deep_link), tudo automático.
// Segredo: AWIN_FEED_KEY (o trecho depois de /apikey/ no endereço gerado em Toolbox > Create-a-Feed).
// Cada loja da Awin vira uma "loja" do site com o seu número de anunciante (ver LOJAS_AWIN abaixo).
// id_loja no catálogo: "busca:palavras|obrigatório|min=valor|max=valor", como na Shopee.
//   As palavras e os obrigatórios precisam estar todos no nome do produto. Vale o menor preço em estoque.
import zlib from 'node:zlib';

export const LOJAS_AWIN = { nike: { id: '17652', nome: 'Nike' }, lauri: { id: '118977', nome: 'Lauri Esporte' }, adidas: { id: '79926', nome: 'adidas' }, kabum: { id: '17729', nome: 'KaBuM!' } };
const BASE = 'https://productdata.awin.com/datafeed';
const COLUNAS = 'aw_deep_link,product_name,merchant_product_id,merchant_image_url,search_price,rrp_price,product_price_old,currency,in_stock,merchant_category';
const chave = () => (process.env.AWIN_FEED_KEY || '').trim();
export const configurada = () => !!chave();

// CSV com aspas, no formato que a Awin exporta.
export function lerCsv(t) {
  const linhas = []; let c = [], v = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"' && t[i + 1] === '"') { v += '"'; i++; } else if (ch === '"') q = false; else v += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { c.push(v); v = ''; }
    else if (ch === '\n') { c.push(v); linhas.push(c); c = []; v = ''; } else if (ch !== '\r') v += ch;
  }
  if (v || c.length) { c.push(v); linhas.push(c); }
  const cab = linhas.shift() || [];
  return linhas.filter(l => l.length === cab.length).map(l => Object.fromEntries(cab.map((k, i) => [k, l[i]])));
}

async function baixar(url) {
  for (let t = 0; ; t++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(120000) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) { if (t >= 2) throw new Error(`Awin: ${e.message}`); await new Promise(ok => setTimeout(ok, 5000 * (t + 1))); }
  }
}

// Baixa uma vez por rodada a lista de catálogos e, por loja, todos os catálogos ativos dela.
let lista;
const catalogos = new Map();
async function produtosDa(idLoja) {
  if (catalogos.has(idLoja)) return catalogos.get(idLoja);
  const tarefa = (async () => {
    lista ??= lerCsv((await baixar(`${BASE}/list/apikey/${chave()}`)).toString('utf8'));
    const feeds = lista.filter(f => f['Advertiser ID'] === idLoja && /active/i.test(f['Membership Status']));
    if (!feeds.length) throw new Error(`Awin: sem parceria ativa com a loja ${idLoja}`);
    const vistos = new Map();
    for (const f of feeds) {
      const gz = await baixar(`${BASE}/download/apikey/${chave()}/language/any/fid/${f['Feed ID']}/columns/${COLUNAS}/format/csv/delimiter/%2C/compression/gzip/`);
      for (const p of lerCsv(zlib.gunzipSync(gz).toString('utf8'))) {
        // O mesmo produto aparece em mais de um catálogo: fica a versão mais barata.
        const k = p.merchant_product_id || p.aw_deep_link;
        if (!vistos.has(k) || Number(p.search_price) < Number(vistos.get(k).search_price)) vistos.set(k, p);
      }
    }
    return [...vistos.values()];
  })();
  catalogos.set(idLoja, tarefa);
  return tarefa;
}

const normal = s => String(s).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

export function escolher(produtos, idBusca) {
  const [termos, ...regras] = String(idBusca).replace(/^busca:/, '').split('|').map(s => s.trim());
  const min = Number(regras.find(r => r.startsWith('min='))?.slice(4)) || 0;
  const max = Number(regras.find(r => r.startsWith('max='))?.slice(4)) || Infinity;
  const exigidos = [...normal(termos).split(' '), ...regras.filter(r => !/^(min|max)=/.test(r)).flatMap(r => normal(r).split(' '))].filter(Boolean);
  const candidatos = produtos.filter(p => {
    const nome = ` ${normal(p.product_name)} `;
    const preco = Number(p.search_price);
    return exigidos.every(t => nome.includes(` ${t} `)) && preco >= min && preco <= max && (p.currency || 'BRL') === 'BRL';
  });
  const emEstoque = candidatos.filter(p => p.in_stock !== '0').sort((a, b) => Number(a.search_price) - Number(b.search_price));
  return { melhor: emEstoque[0], candidatos, exigidos };
}

export async function buscar(produto) {
  const loja = LOJAS_AWIN[produto.loja];
  if (!loja) throw new Error(`loja ${produto.loja} não está em LOJAS_AWIN`);
  const { melhor: p, candidatos, exigidos } = escolher(await produtosDa(loja.id), produto.id_loja);
  if (!p) return { disponivel: false, imagem: candidatos[0]?.merchant_image_url,
    achado: candidatos.length ? `${candidatos.length} variações, todas sem estoque` : `nada com "${exigidos.join(' ')}" no catálogo` };
  const preco = Number(p.search_price);
  const cheio = Math.max(Number(p.rrp_price) || 0, Number(p.product_price_old) || 0);
  return {
    disponivel: true, preco, precoDe: cheio > preco ? cheio : null,
    imagem: p.merchant_image_url?.replace(/^http:/, 'https:'),
    linkGerado: p.aw_deep_link, // link de afiliado com o número da conta, pronto pela Awin
    achado: `${p.product_name} | ${candidatos.length} variações`,
  };
}
