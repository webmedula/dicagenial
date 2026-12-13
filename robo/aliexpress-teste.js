// Diagnóstico: consulta produtos do AliExpress e mostra o que a API devolve, sem gravar nada.
// Uso: node robo/aliexpress-teste.js ID [ID...]
import { chamar, interpretar, assinar } from './lojas/aliexpress.js';

const t = (process.env.ALIEXPRESS_ACCESS_TOKEN || '').trim();
const ids = process.argv.slice(2).join(',').split(/[,\s]+/).filter(Boolean);
console.log(`Token: ${t.length} caracteres, começa com "${t.slice(0, 2)}"; App Key: ${(process.env.ALIEXPRESS_APP_KEY || '').length} caracteres`);

const k = process.env.ALIEXPRESS_APP_KEY || '', sg = process.env.ALIEXPRESS_APP_SECRET || '';
console.log(`App Key: só números ${/^\d+$/.test(k)}, espaço nas pontas ${k !== k.trim()}; App Secret: ${sg.length} caracteres, espaço nas pontas ${sg !== sg.trim()}, só letras e números ${/^[A-Za-z0-9]+$/.test(sg.trim())}, igual ao App Key ${sg === k}, igual ao token ${sg === t}`);
console.log(`Tipo pelo prefixo do token: ${t.startsWith('50000') ? 'access token (50000)' : t.startsWith('50001') ? 'REFRESH token (50001)' : 'prefixo diferente de 50000 e 50001'}; só letras e números: ${/^[A-Za-z0-9]+$/.test(t)}`);
// Variações da mesma chamada, para descobrir o que o AliExpress recusa.
const prod = { product_id: ids[0], ship_to_country: 'BR', target_currency: 'BRL', target_language: 'pt' };
const tentar = async (nome, f) => { try { const r = await f(); console.log(`[${nome}] OK: ${JSON.stringify(r).slice(0, 300)}`); } catch (e) { console.log(`[${nome}] ${e.message.slice(0, 160)}`); } };
await tentar('produto sem token', () => chamar('aliexpress.ds.product.get', prod));
await tentar('produto com token falso', () => chamar('aliexpress.ds.product.get', prod, { token: 'abc123' }));
await tentar('categorias com token', () => chamar('aliexpress.ds.category.get', {}, { token: t }));
await tentar('categorias sem token', () => chamar('aliexpress.ds.category.get', {}));
await tentar('produto no formato do SDK (GET, simplify)', async () => {
  const p = { ...prod, method: 'aliexpress.ds.product.get', session: t, app_key: process.env.ALIEXPRESS_APP_KEY, simplify: 'true', sign_method: 'sha256', timestamp: String(Date.now()) };
  p.sign = assinar(p, process.env.ALIEXPRESS_APP_SECRET);
  const r = await (await fetch(`https://api-sg.aliexpress.com/sync?${new URLSearchParams(p)}`)).json();
  if (r.error_response) throw new Error(JSON.stringify(r.error_response));
  return Object.keys(r);
});

for (const id of ids) {
  console.log(`\n===== produto ${id} =====`);
  try {
    const r = await chamar('aliexpress.ds.product.get', { ...prod, product_id: id }, { token: t });
    const res = (r.aliexpress_ds_product_get_response || r).result;
    if (res?.ae_item_base_info_dto) { delete res.ae_item_base_info_dto.detail; delete res.ae_item_base_info_dto.mobile_detail; }
    if (res) delete res.ae_item_properties;
    console.log('Resposta bruta (resumida):', JSON.stringify(r).slice(0, 5000));
    console.log('Como o robô leu:', interpretar(r));
  } catch (e) { console.log('ERRO:', e.message); }
}
