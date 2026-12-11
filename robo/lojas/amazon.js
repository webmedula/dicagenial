// Amazon: a API de produtos só é liberada depois das primeiras vendas qualificadas da conta
// de associado, e a Amazon proíbe mostrar preço que não venha da API. Por isso, enquanto a
// API não estiver ligada, o site mostra apenas "Ver preço na Amazon".
// Quando liberar: implementar buscar() aqui (id_loja = ASIN) e devolver o mesmo formato das outras lojas.
export const configurada = () => false;
export async function buscar() { return null; }
