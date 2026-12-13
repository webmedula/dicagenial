// Troca o código de autorização do AliExpress pelo token de acesso (ou renova um token).
// Rode no SEU computador, nunca cole o resultado em chat: ele vai direto para os Secrets do GitHub.
//   ALIEXPRESS_APP_KEY=... ALIEXPRESS_APP_SECRET=... node robo/aliexpress-token.js CODIGO
//   ALIEXPRESS_APP_KEY=... ALIEXPRESS_APP_SECRET=... node robo/aliexpress-token.js --renovar REFRESH_TOKEN
// Sem argumentos, mostra o endereço para autorizar o aplicativo e obter o CODIGO.
import { chamar } from './lojas/aliexpress.js';

const [a, b] = process.argv.slice(2);
if (!process.env.ALIEXPRESS_APP_KEY || !process.env.ALIEXPRESS_APP_SECRET) {
  console.error('Defina ALIEXPRESS_APP_KEY e ALIEXPRESS_APP_SECRET antes de rodar.');
  process.exit(1);
}
if (!a) {
  console.log('1. Abra este endereço logado na conta do AliExpress e autorize o aplicativo:');
  console.log(`   https://api-sg.aliexpress.com/oauth/authorize?response_type=code&force_auth=true&client_id=${process.env.ALIEXPRESS_APP_KEY}&redirect_uri=ENDERECO_DE_RETORNO_DO_APP`);
  console.log('2. Você será levado ao endereço de retorno com ?code=XXXX no final. Copie o XXXX.');
  console.log('3. Rode de novo: node robo/aliexpress-token.js XXXX');
  process.exit(0);
}
const r = a === '--renovar'
  ? await chamar('/auth/token/refresh', { refresh_token: b })
  : await chamar('/auth/token/create', { code: a });
const dia = ms => ms ? new Date(Number(ms)).toLocaleDateString('pt-BR') : 'não informado';
console.log('ALIEXPRESS_ACCESS_TOKEN =', r.access_token);
console.log('Vale até:', dia(r.expire_time));
console.log('Refresh token (guarde para renovar) =', r.refresh_token);
console.log('Refresh vale até:', dia(r.refresh_token_valid_time));
