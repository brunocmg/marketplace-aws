# Glossário PT → EN

O código do projeto está **100% em inglês**. Este roteiro continua em português como material de estudo, então os trechos de código dele usam os nomes antigos. Ao aplicar um passo, **use os nomes em inglês desta tabela**.

| Roteiro (PT) | Código (EN) |
|---|---|
| `lib/constructs/autenticacao.ts`, classe `Autenticacao` | `lib/constructs/auth.ts`, classe `Auth` |
| `lib/constructs/banco.ts`, classe `Banco`, `.tabela` | `lib/constructs/database.ts`, classe `Database`, `.table` |
| `lambda/pos-confirmacao/` | `lambda/post-confirmation/` |
| `lambda/compartilhado/` | `lambda/shared/` |
| `chaves.ts` / `chaves.produto(...)` | `keys.ts` / `keys.product(...)` |
| `chaves.itemCarrinho`, `chaves.pedido`, `chaves.usuario`, `chaves.vendedor` | `keys.cartItem`, `keys.order`, `keys.user`, `keys.seller` |
| `novoIdPedido()`, `semChaves()` | `newOrderId()`, `withoutKeys()` |
| `nomeTabela()`, variável `TABELA` | `tableName()`, variável `TABLE_NAME` |
| prefixos `PRODUTO#`, `USUARIO#`, `CARRINHO#`, `PEDIDO#`, `VENDEDOR#` | `PRODUCT#`, `USER#`, `CART#`, `ORDER#`, `SELLER#` |
| `SK = METADADOS` | `SK = METADATA` |
| grupos Cognito `cliente` / `vendedor` | `customer` / `seller` |
| atributo `custom:role` | igual (já era inglês) |
| output `TabelaNome` | `TableName` |
| tag `projeto` | `project` |

## Nomes a usar nas próximas fases

| Roteiro (PT) | Código (EN) |
|---|---|
| `produtos` (Lambda/rota `/produtos`) | `products` (`/products`) |
| `meus-produtos` | `my-products` |
| `carrinho` (`/carrinho`) | `cart` (`/cart`) |
| `pedidos` (`/pedidos`) | `orders` (`/orders`) |
| `pagamento` | `payment` |
| `imagens` (`/imagem`) | `images` (`/image`) |
| `PENDENTE` / `PAGO` / `RECUSADO` | `PENDING` / `PAID` / `DECLINED` |
| campos `nome`, `descricao`, `precoCentavos`, `estoque` | `name`, `description`, `priceCents`, `stock` |
| `vendedorId`, `usuarioId`, `produtoId`, `pedidoId` | `sellerId`, `userId`, `productId`, `orderId` |
| `quantidade`, `totalCentavos`, `criadoEm` | `quantity`, `totalCents`, `createdAt` |
| `ErroHttp`, `resposta()`, `exigirGrupo()`, `lerCorpo()`, `rota()` | `HttpError`, `response()`, `requireGroup()`, `readBody()`, `route()` |
| `Api`, `Frontend`, `Imagens`, `Pedidos`, `Monitoramento`, `Dominio` | `Api`, `Frontend`, `Images`, `Orders`, `Monitoring`, `Domain` |
| `criarFuncao()` | `createFunction()` |

Mensagens de erro da API e textos da tela também ficam em inglês no código.
