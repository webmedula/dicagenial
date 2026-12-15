// Diagnóstico: busca páginas e mostra status, título e dados de produto (JSON-LD), só no log.
// Uso: node robo/pagina-teste.js URL [URL...]
for (const u of process.argv.slice(2).join(' ').split(/[\s,]+/).filter(Boolean)) {
  try {
    const r = await fetch(u, { redirect: 'follow', headers: { 'User-Agent': 'DicaGenialBot/1.0 (+https://www.dicagenial.com.br/sobre/)', 'Accept-Language': 'pt-BR' }, signal: AbortSignal.timeout(20000) });
    const t = await r.text();
    console.log(`\n== ${u}\nHTTP ${r.status}, final ${r.url}, ${t.length} caracteres, servidor ${r.headers.get('server')}`);
    if (/robots\.txt$/.test(u)) { console.log(t.slice(0, 1500)); continue; }
    console.log(`título: ${(t.match(/<title[^>]*>([^<]*)/) || [])[1] || ''}`);
    for (const m of t.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g)) {
      try { const j = JSON.parse(m[1]); for (const x of [].concat(j)) if (x['@type'] === 'Product') console.log(`produto: ${x.name} | sku ${x.sku} | ofertas ${JSON.stringify(x.offers).slice(0, 300)} | foto ${[].concat(x.image)[0]}`); } catch {}
    }
    const nd = t.match(/"price":\s*"?([\d.]+)"?/); console.log(`primeiro "price" no HTML: ${nd ? nd[1] : 'nenhum'}`);
  } catch (e) { console.log(`\n== ${u}\nfalhou: ${e.message}`); }
}
