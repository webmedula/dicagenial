// API do Mercado Livre. Hoje a API pede um token mesmo para dados públicos:
// crie um aplicativo em developers.mercadolivre.com.br e informe ML_CLIENT_ID e ML_CLIENT_SECRET.
// id_loja no catálogo: o código do anúncio (ex.: MLB1234567890).
// O link de afiliado vem do painel de afiliados do ML (coluna link_afiliado).
import { buscarJson } from '../util.js';

const API = 'https://api.mercadolibre.com';
export const configurada = () => !!(process.env.ML_CLIENT_ID && process.env.ML_CLIENT_SECRET);

let token;
async function obterToken() {
  if (token) return token;
  const r = await buscarJson(`${API}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: process.env.ML_CLIENT_ID,
      client_secret: process.env.ML_CLIENT_SECRET,
    }),
  });
  return (token = r.access_token);
}

export async function buscar(produto) {
  const id = produto.id_loja.replace(/[^A-Z0-9]/gi, '').toUpperCase();
  const item = await buscarJson(`${API}/items/${id}`, { headers: { Authorization: `Bearer ${await obterToken()}` } });
  const foto = item.pictures?.[0]?.secure_url || item.secure_thumbnail || item.thumbnail;
  return {
    disponivel: item.status === 'active' && (item.available_quantity ?? 1) > 0,
    preco: Number(item.price) || null,
    precoDe: Number(item.original_price) > Number(item.price) ? Number(item.original_price) : null,
    imagem: foto?.replace(/^http:/, 'https:'),
    freteGratis: !!item.shipping?.free_shipping,
  };
}
