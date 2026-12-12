// API de Afiliados da Shopee (GraphQL).
// Credenciais: painel de afiliados > Open API. Variáveis: SHOPEE_APP_ID e SHOPEE_SECRET.
// id_loja no catálogo: "shopId:itemId" (os dois números que aparecem na URL do produto: i.SHOPID.ITEMID).
import crypto from 'node:crypto';
import { buscarJson } from '../util.js';

const URL_API = 'https://open-api.affiliate.shopee.com.br/graphql';
export const configurada = () => !!(process.env.SHOPEE_APP_ID && process.env.SHOPEE_SECRET);

// A API às vezes devolve "System Error" passageiro: tenta de novo com intervalo.
async function consulta(query) {
  for (let t = 0; ; t++) {
    try { return await consultaUma(query); }
    catch (e) { if (t >= 3) throw e; await new Promise(ok => setTimeout(ok, 5000 * (t + 1))); }
  }
}
async function consultaUma(query) {
  await new Promise(ok => setTimeout(ok, 1500)); // respeita o limite da API
  const corpo = JSON.stringify({ query });
  const ts = Math.floor(Date.now() / 1000);
  const { SHOPEE_APP_ID: id, SHOPEE_SECRET: segredo } = process.env;
  const assinatura = crypto.createHash('sha256').update(id + ts + corpo + segredo).digest('hex');
  const r = await buscarJson(URL_API, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `SHA256 Credential=${id}, Timestamp=${ts}, Signature=${assinatura}`,
    },
    body: corpo,
  });
  if (r.errors?.length) throw new Error(r.errors.map(e => e.message).join('; '));
  return r.data;
}

const CAMPOS = 'itemId shopId shopName shopType productName priceMin priceMax priceDiscountRate imageUrl offerLink ratingStar sales';

function formatar(n) {
  const preco = Number(n.priceMin);
  const desc = Number(n.priceDiscountRate) || 0;
  return {
    disponivel: true,
    preco,
    precoAte: Number(n.priceMax) > preco ? Number(n.priceMax) : null,
    precoDe: desc > 0 && desc < 100 ? +(preco / (1 - desc / 100)).toFixed(2) : null,
    imagem: n.imageUrl,
    nota: Number(n.ratingStar) || null,
    vendidos: Number(n.sales) || null,
    linkGerado: n.offerLink || null, // link de comissão gerado pela própria API
    achado: `${n.productName} | loja: ${n.shopName} | i.${n.shopId}.${n.itemId}`,
  };
}

// id_loja aceita dois formatos:
//   "shopId:itemId"                      -> produto exato
//   "busca:palavras|obrigatorio|min=150|max=900" -> procura por palavras; o nome precisa conter "obrigatorio"
//                                           e custar entre "min" e "max" (evita acessórios e anúncios absurdos).
//   Na busca, lojas oficiais (Shopee Mall) têm prioridade; depois, o mais vendido com nota 4,5+.
export async function buscar(produto) {
  const id = produto.id_loja.trim();
  if (id.startsWith('busca:')) {
    const [palavras, ...resto] = id.slice(6).split('|').map(s => s.trim());
    const min = Number(resto.find(r => r.startsWith('min='))?.slice(4)) || 0;
    const max = Number(resto.find(r => r.startsWith('max='))?.slice(4)) || Infinity;
    const soMall = resto.includes('mall'); // "mall": aceita apenas lojas oficiais (Shopee Mall)
    const exigidos = resto.filter(r => r && r !== 'mall' && !/^(min|max)=/.test(r)).map(r => r.toLowerCase());
    const limpo = t => String(t).toLowerCase().replace(/[\s-]/g, '');
    const d = await consulta(`{ productOfferV2(keyword: ${JSON.stringify(palavras)}, sortType: 2, limit: 50) { nodes { ${CAMPOS} } } }`);
    const ok = (d?.productOfferV2?.nodes || []).filter(n =>
      exigidos.every(x => limpo(n.productName).includes(limpo(x))) && Number(n.priceMin) >= min && Number(n.priceMin) <= max && (Number(n.ratingStar) || 0) >= 4.5);
    const mall = n => (n.shopType || []).includes(1) ? 1 : 0;
    if (soMall) { const m = ok.filter(mall); ok.length = 0; ok.push(...m); }
    ok.sort((a, b) => mall(b) - mall(a) || Number(b.sales) - Number(a.sales));
    if (ok[0]) return formatar(ok[0]);
    // Sem oferta que passe nos filtros: ainda assim aproveita a foto de um anúncio do mesmo produto.
    const nodes = d?.productOfferV2?.nodes || [];
    const foto = nodes.filter(n => exigidos.every(x => limpo(n.productName).includes(limpo(x))) && Number(n.priceMin) >= min && n.imageUrl)
      .sort((a, b) => mall(b) - mall(a) || Number(b.sales) - Number(a.sales))[0];
    return { disponivel: false, imagem: foto?.imageUrl,
      achado: foto ? `só a foto: ${foto.productName} | loja: ${foto.shopName}` : `nada com "${exigidos.join(' ')}" em ${nodes.length} resultados` };
  }
  const [shopId, itemId] = id.split(':').map(s => s.trim());
  if (!/^\d+$/.test(shopId || '') || !/^\d+$/.test(itemId || '')) throw new Error('id_loja deve ser shopId:itemId ou busca:...');
  const d = await consulta(`{ productOfferV2(shopId: ${shopId}, itemId: ${itemId}, limit: 1) { nodes { ${CAMPOS} } } }`);
  const n = d?.productOfferV2?.nodes?.[0];
  return n ? formatar(n) : { disponivel: false };
}
