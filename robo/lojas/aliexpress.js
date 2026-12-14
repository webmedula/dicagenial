// AliExpress pela API de Dropshipping (método aliexpress.ds.product.get): só leitura de
// preço, foto e disponibilidade de um produto pelo código. Nenhum pedido é criado.
// Segredos: ALIEXPRESS_APP_KEY, ALIEXPRESS_APP_SECRET e ALIEXPRESS_ACCESS_TOKEN
// (o token sai de `node robo/aliexpress-token.js`, ver README).
// id_loja no catálogo: o número do produto (o que aparece em /item/NUMERO.html) ou o link inteiro.
// Essa API não gera link de afiliado: o link de compra vem do Portals (coluna link_afiliado).
import { createHmac } from 'node:crypto';
import { buscarJson } from '../util.js';

const BASE = 'https://api-sg.aliexpress.com';
export const configurada = () =>
  !!(process.env.ALIEXPRESS_APP_KEY && process.env.ALIEXPRESS_APP_SECRET && process.env.ALIEXPRESS_ACCESS_TOKEN);

// Assinatura: (caminho, só nas chamadas de token) + chave e valor de cada parâmetro em ordem
// alfabética, com HMAC-SHA256 pelo App Secret, em hexadecimal maiúsculo.
export function assinar(params, segredo, caminho = '') {
  const base = caminho + Object.keys(params).sort().map(k => k + params[k]).join('');
  return createHmac('sha256', segredo).update(base, 'utf8').digest('hex').toUpperCase();
}

// Chamada de negócio (/sync) ou de sistema (/rest + caminho, usada para criar e renovar o token).
export async function chamar(metodo, extras = {}, { token } = {}) {
  const sistema = metodo.startsWith('/');
  const p = { ...extras, app_key: process.env.ALIEXPRESS_APP_KEY, sign_method: 'sha256', timestamp: String(Date.now()) };
  if (!sistema) { p.method = metodo; p.format = 'json'; p.v = '2.0'; }
  if (token) p.session = token;
  p.sign = assinar(p, process.env.ALIEXPRESS_APP_SECRET, sistema ? metodo : '');
  const r = await buscarJson(`${BASE}${sistema ? '/rest' + metodo : '/sync'}?${new URLSearchParams(p)}`, { method: 'POST' });
  const erro = r.error_response || (r.code && r.code !== '0' ? r : null);
  if (erro) {
    const texto = `${erro.code || ''} ${erro.msg || erro.message || erro.sub_msg || ''}`.trim();
    throw new Error(/token|session/i.test(texto)
      ? `AliExpress recusou o token (${texto}). Gere outro com robo/aliexpress-token.js e atualize o segredo ALIEXPRESS_ACCESS_TOKEN.`
      : `AliExpress: ${texto}`);
  }
  return r;
}

// A API às vezes devolve listas dentro de um objeto (ex.: { ae_item_sku_info_d_t_o: [...] }).
const lista = v => Array.isArray(v) ? v : v && typeof v === 'object' ? [Object.values(v)[0]].flat().filter(Boolean) : [];

export function interpretar(resposta) {
  const corpo = resposta.aliexpress_ds_product_get_response || resposta;
  const res = corpo.result;
  if (!res) throw new Error(`AliExpress sem dados do produto: ${corpo.rsp_msg || corpo.rsp_code || 'resposta vazia'}`);
  const info = res.ae_item_base_info_dto || {};
  const skus = lista(res.ae_item_sku_info_dtos).map(s => ({
    preco: Number(s.offer_sale_price) || Number(s.sku_price) || null,
    cheio: Number(s.sku_price) || null,
    estoque: Number(s.sku_available_stock ?? s.s_k_u_available_stock ?? s.ipm_sku_stock ?? (s.sku_stock ? 1 : 0)) > 0,
    moeda: s.currency_code, semImposto: s.price_include_tax === false,
  })).filter(s => s.preco);
  const comEstoque = skus.filter(s => s.estoque);
  const melhor = comEstoque.sort((a, b) => a.preco - b.preco)[0];
  const foto = String(res.ae_multimedia_info_dto?.image_urls || '').split(';')[0];
  const base = { imagem: foto ? foto.replace(/^http:/, 'https:') : undefined, achado: String(info.subject || '').slice(0, 70) };
  const aVenda = !info.product_status_type || info.product_status_type === 'onSelling';
  if (!aVenda || !melhor) return { ...base, disponivel: false };
  // Preço em outra moeda não serve para o site: melhor mostrar "Ver preço" do que um valor errado.
  if (melhor.moeda && melhor.moeda !== 'BRL') return { ...base, disponivel: true, preco: null, achado: `${base.achado} (preço veio em ${melhor.moeda}, ignorado)` };
  return { ...base, disponivel: true, preco: melhor.preco, precoDe: melhor.cheio > melhor.preco ? melhor.cheio : null,
    semImposto: melhor.semImposto || undefined };
}

export async function buscar(produto) {
  const id = (String(produto.id_loja).match(/(\d{8,})/) || [])[1];
  if (!id) throw new Error('id_loja do AliExpress deve ser o número do produto');
  const r = await chamar('aliexpress.ds.product.get',
    { product_id: id, ship_to_country: 'BR', target_currency: 'BRL', target_language: 'pt' },
    { token: process.env.ALIEXPRESS_ACCESS_TOKEN });
  return interpretar(r);
}
