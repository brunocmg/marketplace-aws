# Glossário

Duas partes: os **conceitos** usados no projeto, explicados de forma simples, e a **tabela de nomes** do guia (em português) para o código (em inglês).

## Conceitos

### Ferramentas e base
| Termo | O que é, em poucas palavras |
|---|---|
| **AWS** | "Aluguel de peças" na nuvem (banco, login, arquivos, funções). Paga-se pelo uso; boa parte é grátis em volume pequeno. |
| **IaC (infraestrutura como código)** | Descrever a infraestrutura em arquivos de código, em vez de clicar no console. Tudo fica versionado no Git. |
| **CDK** | Ferramenta da AWS para fazer IaC em TypeScript (e outras linguagens). |
| **CloudFormation** | O "idioma" que a AWS entende para criar recursos. O CDK traduz o TypeScript para ele. |
| **Stack** | Um pacote de recursos que nasce e morre junto (`cdk deploy` cria, `cdk destroy` apaga). Temos duas: `BillingGuard` e `ServerlessMarketplace`. |
| **Construct** | Uma peça, ou um grupo de peças, dentro de uma stack. Ex.: o construct `Auth` agrupa tudo do login. |
| **`cdk synth`** | Gera o CloudFormation **sem tocar na conta**. É como validamos tudo até a rodada final. |
| **`cdk deploy`** | Cria de verdade os recursos na conta. **Só na rodada final.** |
| **`cdk bootstrap`** | Preparação feita uma vez por conta/região, para o CDK ter onde guardar os pacotes. |
| **`cdk destroy`** | Apaga a stack e tudo o que ela criou. Usado depois dos testes para voltar ao custo zero. |
| **Região** | Local físico dos servidores da AWS (ex.: `us-east-1`, na Virgínia). Alguns serviços de cobrança só existem em `us-east-1`. |
| **Free tier (always free)** | Cotas grátis para sempre em alguns serviços (Lambda, DynamoDB, Cognito, SQS, SNS, CloudFront…). É o que mantém o projeto quase de graça. |

### Custos (Fase 0)
| Termo | O que é |
|---|---|
| **AWS Budgets** | Orçamento que manda e-mail quando o gasto real, ou a **previsão** do mês, passa de um valor. Avisa, não bloqueia. |
| **Billing Alert / `EstimatedCharges`** | Métrica da AWS com o valor estimado da fatura do mês; um alarme do CloudWatch observa essa métrica. |
| **CloudWatch** | Serviço de métricas, logs e alarmes da AWS. |
| **SNS** | Serviço de envio de notificações (aqui, e-mails). Quem "assina" um tópico recebe as mensagens. |

### Identidade e permissões (Fases 0 e 1)
| Termo | O que é |
|---|---|
| **IAM** | O "controle de crachás" da AWS: quem pode fazer o quê. Por padrão, **tudo é proibido**. |
| **Usuário IAM** | Um login seu, de desenvolvedor, para não usar a conta root no dia a dia (Fase 0.1, rodada final). |
| **Role (de execução)** | A "identidade" com que um serviço roda. Toda Lambda tem a sua. |
| **Política IAM** | A lista do que uma identidade pode fazer. A Lambda de pós-confirmação só pode `AdminAddUserToGroup`. |
| **Least privilege (menor privilégio)** | Dar só a permissão mínima necessária, nada além. |
| **Cognito User Pool** | O cadastro de usuários: e-mail, senha, código de confirmação e login. |
| **App Client** | A credencial que deixa o site falar com o User Pool. Sem secret, porque o site roda no navegador. |
| **SRP** | Protocolo de login em que a senha não viaja pela rede em texto puro. |
| **Grupo (`customer` / `seller`)** | Uma etiqueta de permissão do usuário. A API vai usar os grupos para decidir quem pode o quê. |
| **Atributo customizado (`custom:role`)** | Um campo extra do cadastro. Aqui, guarda se a pessoa quer ser cliente ou vendedor. |
| **Lambda** | Um pedaço de código que a AWS roda sob demanda, sem servidor ligado. Você paga só quando ele executa. |
| **Trigger (gatilho)** | A ligação "quando X acontecer, chame esta Lambda". Aqui: depois da confirmação do e-mail. |
| **JWT (token)** | O "crachá digital" que o usuário recebe no login. Diz quem ele é e em quais grupos está. |

### Frontend (Fase 1.2 e 1.3)
| Termo | O que é |
|---|---|
| **S3 / bucket** | Armazenamento de arquivos. O bucket é a "pasta" (o **depósito**) onde ficam os originais do site. |
| **Bucket privado × público** | Público: qualquer um baixa os arquivos direto pelo link. Privado: o bucket recusa quem chega direto; só entra quem tem permissão (aqui, o CloudFront). |
| **Block Public Access** | Trava do S3 que impede o bucket de ficar público, mesmo por engano. Usamos `BLOCK_ALL`. |
| **CloudFront / distribuição** | A rede de **lojas** da AWS: atende o visitante pelo ponto mais próximo, com HTTPS. Criamos uma distribuição; a AWS cuida das lojas. |
| **Edge location e cache** | Cada "loja" do CloudFront. Ela busca o arquivo no bucket uma vez, guarda uma **cópia** (cache) e entrega as próximas visitas sem voltar ao bucket. |
| **Origem (origin)** | De onde o CloudFront busca os originais. Aqui, o bucket S3. |
| **OAC (Origin Access Control)** | O **crachá** do CloudFront: ele assina cada pedido ao S3, e a política do bucket só aceita pedidos assinados **por esta** distribuição. |
| **Política do bucket** | As regras de acesso escritas no próprio bucket. O CDK escreve a do OAC sozinho. |
| **`autoDeleteObjects`** | Faz o `cdk destroy` esvaziar o bucket antes de apagá-lo (o S3 não apaga bucket com arquivos). Cria uma Lambda auxiliar. |
| **React** | Biblioteca para montar telas no navegador em componentes. |
| **Vite** | Ferramenta que cria o projeto React, roda o site localmente (`npm run dev`) e gera a versão final (`npm run build` → pasta `dist`). |
| **Amplify (`aws-amplify/auth`)** | Biblioteca da AWS que é o **interfone** com o Cognito: `signUp`, `confirmSignUp`, `signIn`, `signOut`, `fetchAuthSession`. |
| **ID token** | O JWT com os dados da pessoa (e-mail e `cognito:groups`). A tela lê o grupo daqui. |
| **`.env.local`** | Arquivo de configuração local do front (IDs do Cognito), fora do Git. O modelo é o `.env.example`. |

### Próximas fases (prévia)
| Termo | O que é |
|---|---|
| **DynamoDB / single-table** | Banco NoSQL; todos os dados numa tabela só, separados pelo formato da chave (`PK`/`SK`). |
| **GSI** | Índice que reorganiza a tabela por outra chave, para responder outras perguntas (ex.: produtos por categoria). |
| **API Gateway (HTTP API)** | A "porta de entrada" da API; valida o token antes de chamar a Lambda. |
| **URL pré-assinada** | Link temporário que permite enviar um arquivo ao S3 sem dar credencial ao usuário. |
| **SQS** | Fila de mensagens: um lado coloca, o outro processa depois (assíncrono). |
| **Route 53** | DNS da AWS, para usar domínio próprio. **Não será usado** (sem domínio). |

## Nomes: guia (PT) → código (EN)

| Guia | Código |
|---|---|
| `lib/constructs/autenticacao.ts`, classe `Autenticacao` | `lib/constructs/auth.ts`, classe `Auth` |
| `lambda/pos-confirmacao/` | `lambda/post-confirmation/` |
| `posConfirmacao` | `postConfirmation` |
| grupos `cliente` / `vendedor` | `customer` / `seller` |
| `GrupoCliente` / `GrupoVendedor` | `CustomerGroup` / `SellerGroup` |
| `GRUPOS_PERMITIDOS`, `GRUPO_PADRAO`, `perfilEscolhido`, `grupo` | `ALLOWED_GROUPS`, `DEFAULT_GROUP`, `chosenRole`, `group` |
| `userPoolName: 'marketplace-usuarios'` | `'marketplace-users'` |
| frontend estático (Fase 1.2; o guia não dá nomes) | `lib/constructs/frontend.ts`, classe `Frontend`, recursos `SiteBucket` e `SiteDistribution`, outputs `SiteUrl` e `SiteBucketName` |
| tela de login/cadastro (Fase 1.3; o guia não dá nomes) | `frontend/` (React + Vite), telas `signIn`, `signUp`, `confirm`, `signedIn` em `src/App.tsx` |
| tabela `Marketplace` | `Marketplace` (igual) |
| `PK=SELLER#…`, `SK=PRODUCT#…`, `USER#`, `CART#`, `ORDER#` | iguais (o guia já usa inglês) |
| status `PENDENTE` / `APROVADO` | `PENDING` / `APPROVED` |
| atributo `custom:role` (o guia também cita `custom:perfil`, que é um erro) | `custom:role` |
