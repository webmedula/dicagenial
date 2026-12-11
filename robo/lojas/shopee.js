// API de Afiliados da Shopee (GraphQL).
// Credenciais: painel de afiliados > Open API. Variáveis: SHOPEE_APP_ID e SHOPEE_SECRET.
// id_loja no catálogo: "shopId:itemId" (os dois números que aparecem na URL do produto: i.SHOPID.ITEMID).
import crypto from 'node:crypto';
import { buscarJson } from '../util.js';

const URL_API = 'https://open-api.affiliate.shopee.com.br/graphql';
export const configurada = () => !!(process.env.SHOPEE_APP_ID && process.env.SHOPEE_SECRET);

async function consulta(query) {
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

export async function buscar(produto) {
  const [shopId, itemId] = produto.id_loja.split(':').map(s => s.trim());
  if (!/^\d+$/.test(shopId || '') || !/^\d+$/.test(itemId || '')) throw new Error('id_loja deve ser shopId:itemId');
  const d = await consulta(`{ productOfferV2(shopId: ${shopId}, itemId: ${itemId}, limit: 1) { nodes {
    productName priceMin priceMax priceDiscountRate imageUrl offerLink ratingStar sales commissionRate } } }`);
  const n = d?.productOfferV2?.nodes?.[0];
  if (!n) return { disponivel: false };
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
  };
}
