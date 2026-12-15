// Robô de preços: lê catalogo/ofertas.csv (um produto pode ter várias lojas), consulta as lojas e grava data/precos.json.
// Uso: node robo/atualizar.js [--demo]
import { ofertas, caminho, lerJson, gravarJson } from './util.js';
import * as shopee from './lojas/shopee.js';
import * as mercadolivre from './lojas/mercadolivre.js';
import * as amazon from './lojas/amazon.js';
import * as aliexpress from './lojas/aliexpress.js';
import * as awin from './lojas/awin.js';

// Lojas da Awin usam o mesmo conector, cada uma com o seu número de anunciante.
const lojas = { shopee, mercadolivre, amazon, aliexpress, ...Object.fromEntries(Object.keys(awin.LOJAS_AWIN).map(k => [k, awin])) };
const demo = process.argv.includes('--demo');
const arquivo = caminho('data/precos.json');
const dados = lerJson(arquivo, {});
const amostra = demo ? lerJson(caminho('catalogo/demo-precos.json'), {}) : {};
const agora = new Date().toISOString();
const resumo = { ok: 0, semApi: 0, erro: 0 };

// FILTRO=texto roda só os produtos cujo nome contém o texto (útil para testar um ajuste).
const filtro = (process.env.FILTRO || '').trim();
for (const p of ofertas()) {
  if (filtro && !filtro.split(',').some(f => p.produto.includes(f.trim()))) continue;
  p.slug = `${p.produto}@${p.loja}`;
  const loja = lojas[p.loja];
  const anterior = dados[p.slug] || { historico: [] };
  let r = null;
  try {
    if (demo && amostra[p.slug]) r = amostra[p.slug];
    else if (!loja) throw new Error(`loja desconhecida: ${p.loja}`);
    else if (loja.configurada()) r = await loja.buscar(p);
  } catch (e) {
    resumo.erro++;
    console.warn(`! ${p.slug}: ${e.message}`);
    dados[p.slug] = { ...anterior, erro: e.message, tentativaEm: agora };
    continue;
  }
  if (!r) { resumo.semApi++; dados[p.slug] = { ...anterior, loja: p.loja }; continue; }
  resumo.ok++;
  const historico = anterior.historico || [];
  if (r.preco && historico.at(-1)?.preco !== r.preco) historico.push({ em: agora, preco: r.preco });
  dados[p.slug] = {
    ...r, imagem: r.imagem || anterior.imagem, loja: p.loja, demo: demo || undefined, atualizadoEm: agora,
    precoAnterior: anterior.preco && anterior.preco !== r.preco ? anterior.preco : anterior.precoAnterior ?? null,
    historico: historico.slice(-60),
  };
  console.log(`✓ ${p.slug}: ${r.disponivel === false ? 'indisponível' : r.preco ? 'R$ ' + r.preco : 'sem preço'}${r.achado ? ' <- ' + r.achado : ''}`);
}
gravarJson(arquivo, dados);
console.log(`Preços: ${resumo.ok} atualizados, ${resumo.semApi} sem API ligada, ${resumo.erro} com erro.`);
