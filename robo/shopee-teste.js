// Teste temporário: lista anúncios da Shopee para cada termo (só log).
import crypto from 'node:crypto';
const termos = (process.env.TERMOS || '').split(';').map(s => s.trim()).filter(Boolean);
async function bruto(palavras) {
  await new Promise(ok => setTimeout(ok, 1600));
  const corpo = JSON.stringify({ query: `{ productOfferV2(keyword: ${JSON.stringify(palavras)}, sortType: 2, limit: 20) { nodes { shopName shopType productName priceMin ratingStar sales shopId itemId } } }` });
  const ts = Math.floor(Date.now() / 1000);
  const { SHOPEE_APP_ID: id, SHOPEE_SECRET: s } = process.env;
  const sig = crypto.createHash('sha256').update(id + ts + corpo + s).digest('hex');
  const r = await fetch('https://open-api.affiliate.shopee.com.br/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `SHA256 Credential=${id}, Timestamp=${ts}, Signature=${sig}` }, body: corpo });
  const j = await r.json(); return j.data?.productOfferV2?.nodes || [];
}
for (const t of termos) {
  console.log(`\n=== ${t}`);
  let ns = []; for (let k = 0; k < 5; k++) { ns = await bruto(t); if (ns.length) break; await new Promise(o => setTimeout(o, 6000)); }
  for (const n of ns) console.log(`R$ ${n.priceMin} | ${n.ratingStar} | ${n.sales} vend | ${(n.shopType||[]).includes(1)?'MALL ':''}${n.shopName} | ${n.productName} | ${n.shopId}:${n.itemId}`);
}
