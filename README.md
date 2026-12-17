# Dica Genial: site de reviews + robô de preços

Site estático de reviews e comparativos em vários segmentos, com links de afiliado
(Amazon, Mercado Livre, Shopee). Um robô confere os preços nas lojas, regenera o site e prepara os
posts das redes. Só precisa do Node 22, sem dependências.

## Onde fica cada coisa

| Arquivo | O que é |
|---|---|
| `catalogo/segmentos.csv` | Os segmentos do menu (Casa e Cozinha, Eletrônicos...). |
| `catalogo/categorias.csv` | Categorias dentro de cada segmento (Air fryers, Fones Bluetooth...). |
| `catalogo/ofertas.csv` | Onde cada produto é vendido: uma linha por loja. |
| `conteudo/reviews/*.md` | Um arquivo por review. O nome do arquivo é o endereço (`/review/nome/`). |
| `conteudo/melhores/*.md` | Comparativos "melhores de" (`/melhores/nome/`). |
| `robo/atualizar.js` | Consulta as lojas e grava `data/precos.json` (com histórico). |
| `robo/gerar.js` | Gera o site em `dist/`. |
| `robo/social.js` | Monta `data/fila-social.json` (review novo ou queda de 10%+) e envia ao webhook. |
| `robo/video.js` | Vídeo vertical de 15 s por review (foto, prós, nota, preço, trilha própria) em `dist-videos/`. |
| `robo/postar.js` | Gera o vídeo do dia e agenda no Postiz (Instagram e Pinterest). Ajustes em `postiz` no `site.config.json`. |
| `.github/workflows/robo.yml` | Confere os preços a cada 6 horas e faz commit em `data/`. O Cloudflare Pages publica a cada commit (comando `node robo/gerar.js`, pasta `dist`). |

## Escrever um review

Copie um arquivo de `conteudo/reviews/`, troque os campos do cabeçalho (`titulo`, `produto`, `categoria`,
`nota`, `resumo`, `notas`, `pros`, `contras`, `para_quem`, `nao_para`, `ficha`, `faq`) e escreva o texto
depois da linha `---`. Use `testado: sim` só quando o produto foi usado de verdade: o selo muda de
"Análise por pesquisa" para "Testado na prática". Depois adicione as lojas em `catalogo/ofertas.csv`
usando o mesmo nome do arquivo na coluna `produto`.

`id_loja`: Amazon = ASIN (o link sai sozinho com a tag de `site.config.json`); Mercado Livre = código `MLB...`;
Shopee = `shopId:itemId`; AliExpress = número do produto (o de `/item/NUMERO.html`), com o link de afiliado
do Portals na coluna `link_afiliado` (a API de Dropshipping só lê preço, foto e estoque, não gera link).

## Regras de preço

- O preço só aparece se foi conferido nas últimas 24 h. Senão o botão vira "Ver preço".
- Amazon fica em "Ver preço" até a API da conta de associado ser liberada.
- Loja sem estoque some do quadro "Onde comprar".

## Rodar

```
npm run demo   # preços de exemplo, sem enviar nada
npm run tudo   # produção: precisa dos segredos abaixo
```

Segredos: `SHOPEE_APP_ID`, `SHOPEE_SECRET`, `ML_CLIENT_ID`, `ML_CLIENT_SECRET`,
`SOCIAL_WEBHOOK_URL`, `POSTIZ_URL`, `POSTIZ_API_KEY`, `ALIEXPRESS_APP_KEY`, `ALIEXPRESS_APP_SECRET`, `ALIEXPRESS_ACCESS_TOKEN`.

Token do AliExpress: rode `node robo/aliexpress-token.js` no seu computador (ele explica os passos) e
guarde o resultado direto nos Secrets do GitHub. Quando o token vencer, o robô avisa no log.
