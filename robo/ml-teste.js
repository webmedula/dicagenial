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
  const q = encodeURIComponent(termo);
  const b = await ver('busca de anúncios', `${API}/sites/MLB/search?q=${q}&limit=3`, h);
  const c = await ver('busca no catálogo', `${API}/products/search?status=active&site_id=MLB&q=${q}&limit=3`, h);
  const item = b?.results?.[0]?.id; const prod = c?.results?.[0]?.id;
  if (item) await ver(`anúncio ${item}`, `${API}/items/${item}`, h);
  if (prod) { await ver(`produto ${prod}`, `${API}/products/${prod}`, h); await ver(`ofertas do produto ${prod}`, `${API}/products/${prod}/items?limit=3`, h); }
}
