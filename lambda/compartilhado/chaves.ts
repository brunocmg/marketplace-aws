import { randomUUID } from 'node:crypto';

export const chaves = {
  produto: (id: string) => ({ PK: `PRODUTO#${id}`, SK: 'METADADOS' }),
  itemCarrinho: (usuarioId: string, produtoId: string) => ({
    PK: `USUARIO#${usuarioId}`,
    SK: `CARRINHO#${produtoId}`,
  }),
  pedido: (usuarioId: string, pedidoId: string) => ({
    PK: `USUARIO#${usuarioId}`,
    SK: `PEDIDO#${pedidoId}`,
  }),
  usuario: (usuarioId: string) => `USUARIO#${usuarioId}`,
  vendedor: (vendedorId: string) => `VENDEDOR#${vendedorId}`,
};

/** Id ordenável pelo tempo: os pedidos mais novos ficam no fim da partição. */
export function novoIdPedido(): string {
  return `${Date.now()}-${randomUUID().slice(0, 8)}`;
}

/** Remove os campos internos (PK, SK, GSI…) antes de devolver para o frontend. */
export function semChaves<T extends Record<string, unknown>>(item: T) {
  const { PK, SK, GSI1PK, GSI1SK, GSI2PK, GSI2SK, ...resto } = item;
  return resto;
}
