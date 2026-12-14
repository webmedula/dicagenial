// Diagnóstico do Mercado Livre: mostra no log o que a API responde, sem gravar nada.
// Uso: node robo/ml-teste.js "termo de busca"
const API = 'https://api.mercadolibre.com';
const id = process.env.ML_CLIENT_ID || '', seg = process.env.ML_CLIENT_SECRET || '';
const termo = process.argv[2] || 'amazfit bip 6';
console.log(`Client ID com ${id.length} dígitos, termina em ${id.slice(-4)}; Client Secret com ${seg.length} caracteres`);

async function ver(nome, url, opcoes) {
  try {
    const r = await fetch(url, opcoes); const t = await r.text(); let j; try { j = JSON.parse(t); } catch { j = t; }
    console.log(`[${nome}] HTTP ${r.status}: ${JSON.stringify(j).slice(0, 700)}`);
    return r.ok ? j : null;
  } catch (e) { console.log(`[${nome}] falhou: ${e.message}`); return null; }
}
const tk = await fetch(`${API}/oauth/token`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
  body: new URLSearchParams({ grant_type: 'client_credentials', client_id: id, client_secret: seg }) }).then(r => r.json()).catch(e => ({ error: e.message }));
console.log(`[token] ${tk.access_token ? `ok, vale ${tk.expires_in} s, escopo "${tk.scope}"` : JSON.stringify(tk).slice(0, 300)}`);
if (tk.access_token) {
  const h = { headers: { Authorization: `Bearer ${tk.access_token}` } };
  const pega = async u => { const r = await fetch(u, h); return { st: r.status, j: await r.json().catch(() => ({})) }; };
  const c = await pega(`${API}/products/search?status=active&site_id=MLB&q=${encodeURIComponent(termo)}&limit=8`);
  console.log(`[catálogo] HTTP ${c.st}, ${c.j.paging?.total ?? 0} produtos`);
  let itemTeste;
  for (const p of c.j.results || []) {
    const d = (await pega(`${API}/products/${p.id}`)).j; const w = d.buy_box_winner;
    console.log(`[produto ${p.id}] ${String(p.name).slice(0, 60)} | domínio ${p.domain_id} | vencedor: ${w ? `item ${w.item_id}, R$ ${w.price}, de R$ ${w.original_price}, ${w.currency_id}, vendedor ${w.seller_id}, frete grátis ${w.shipping?.free_shipping}` : 'nenhum'} | link "${d.permalink}" | foto ${d.pictures?.[0]?.url || ''}`);
    const o = await pega(`${API}/products/${p.id}/items?limit=5`);
    console.log(`   ofertas: HTTP ${o.st} ${o.st === 200 ? (o.j.results || []).map(x => `${x.item_id} R$ ${x.price} (de ${x.original_price}) vendedor ${x.seller_id} ${x.official_store_id ? 'loja oficial' : ''} frete grátis ${x.shipping?.free_shipping}`).join(' ; ') : JSON.stringify(o.j).slice(0, 160)}`);
    if (w && !itemTeste) { itemTeste = w.item_id; console.log(`[campos do vencedor] ${Object.keys(w).join(', ')}`); }
  }
  if (itemTeste) await ver(`anúncio ${itemTeste}`, `${API}/items/${itemTeste}`, h);
}
