// Prepara os posts das redes sociais a partir do site gerado.
// - Review novo -> post de "review"
// - Queda de preço de 10% ou mais -> post de "baixou"
// Grava data/fila-social.json. Se SOCIAL_WEBHOOK_URL existir (ex.: webhook do n8n que chama o Postiz),
// envia até SOCIAL_MAX_POR_RODADA posts por rodada e marca como enviados em data/publicados.json.
// Uso: node robo/social.js [--simular]
import { caminho, config, lerJson, gravarJson } from './util.js';

const cfg = config();
const simular = process.argv.includes('--simular');
const produtos = lerJson(caminho('data/produtos-site.json'), []);
const precos = lerJson(caminho('data/precos.json'), {});
const publicados = lerJson(caminho('data/publicados.json'), {});
const brl = v => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const LOJA = { shopee: 'Shopee', mercadolivre: 'Mercado Livre', amazon: 'Amazon' };
const TAGS = { 'casa-cozinha': '#casaecozinha', eletronicos: '#tech #eletronicos', beleza: '#beleza', 'esporte-fitness': '#fitness',
  pet: '#pet', bebes: '#bebe #maternidade', ferramentas: '#ferramentas', games: '#games #gamer' };

const fila = [];
for (const p of produtos) {
  if (p.indisponivel) continue;
  const ja = publicados[p.slug];
  const queda = p.preco && ja?.preco && p.preco <= ja.preco * 0.9;
  if (ja && !queda) continue;
  const link = `${cfg.url}${p.url}?utm_source=social&utm_medium=post&utm_campaign=${queda ? 'baixou' : 'review'}`;
  const notaTxt = `Nota ${String(p.nota).replace('.', ',')}/10`;
  const precoTxt = p.preco ? `${p.precoDe ? `De ${brl(p.precoDe)} por ` : 'A partir de '}${brl(p.preco)} na ${LOJA[p.loja]}` : 'Veja o preço nas lojas';
  const abre = queda ? `📉 Baixou! ${p.nome} (${notaTxt})` : `💡 Review: ${p.nome} · ${notaTxt}`;
  const tags = `#dicagenial #review ${TAGS[p.segmento] || ''}`;
  const aviso = '#publi (link de afiliado; preço pode mudar)';
  fila.push({
    slug: p.slug, tipo: queda ? 'baixou' : 'novo', preco: p.preco, imagem: p.imagem.startsWith('/') ? cfg.url + p.imagem : p.imagem, link,
    textos: {
      // Instagram/Facebook: link não é clicável na legenda do Instagram, por isso "link na bio"
      instagram: `${abre}\n\n${p.dica}\n\n${precoTxt}.\n👉 Link na bio ou em dicagenial.com.br\n\n${tags}\n${aviso}`,
      facebook: `${abre}\n\n${p.dica}\n\n${precoTxt}.\n👉 ${link}\n\n${aviso}`,
      telegram: `${abre}\n\n${p.dica}\n\n💰 ${precoTxt}\n🛒 ${link}\n\n${aviso}`,
      pinterest: { titulo: p.nome.slice(0, 100), descricao: `${p.dica} ${tags}`.slice(0, 500), link },
      x: `${abre}\n${precoTxt}\n${link} #publi`.slice(0, 280),
    },
  });
}
gravarJson(caminho('data/fila-social.json'), fila);
console.log(`Fila social: ${fila.length} post(s) prontos em data/fila-social.json`);

const webhook = process.env.SOCIAL_WEBHOOK_URL;
if (!webhook || simular) {
  if (!simular) console.log('SOCIAL_WEBHOOK_URL não definido: nada foi enviado.');
} else {
  const max = Number(process.env.SOCIAL_MAX_POR_RODADA || 2);
  for (const post of fila.slice(0, max)) {
    const r = await fetch(webhook, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(post) });
    if (!r.ok) { console.warn(`! ${post.slug}: webhook respondeu ${r.status}`); continue; }
    publicados[post.slug] = { em: new Date().toISOString(), preco: post.preco, tipo: post.tipo };
    console.log(`→ enviado: ${post.slug}`);
  }
  gravarJson(caminho('data/publicados.json'), publicados);
}
