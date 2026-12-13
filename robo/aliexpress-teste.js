// Diagnóstico: consulta produtos do AliExpress e mostra o que a API devolve, sem gravar nada.
// Uso: node robo/aliexpress-teste.js ID [ID...]
import { chamar, interpretar } from './lojas/aliexpress.js';

for (const id of process.argv.slice(2).join(',').split(/[,\s]+/).filter(Boolean)) {
  console.log(`\n===== produto ${id} =====`);
  try {
    const r = await chamar('aliexpress.ds.product.get',
      { product_id: id, ship_to_country: 'BR', target_currency: 'BRL', target_language: 'pt' },
      { token: process.env.ALIEXPRESS_ACCESS_TOKEN });
    const res = (r.aliexpress_ds_product_get_response || r).result;
    if (res?.ae_item_base_info_dto) { delete res.ae_item_base_info_dto.detail; delete res.ae_item_base_info_dto.mobile_detail; }
    if (res) delete res.ae_item_properties;
    console.log('Resposta bruta (resumida):', JSON.stringify(r).slice(0, 5000));
    console.log('Como o robô leu:', interpretar(r));
  } catch (e) { console.log('ERRO:', e.message); }
}
