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
| **Contexto (`-c nome=valor`)** | Um valor passado na linha de comando do CDK, fora do código. Usamos para o que não pode ir ao Git ou é opcional: `alertEmail` e `domain`. |
| **Construct** | Uma peça, ou um grupo de peças, dentro de uma stack. Ex.: o construct `Auth` agrupa tudo do login. |
| **`cdk synth`** | Gera o CloudFormation **sem tocar na conta**. É como validamos tudo até a rodada final. |
| **`cdk deploy`** | Cria de verdade os recursos na conta. **Só na rodada final.** |
| **`cdk bootstrap`** | Preparação feita uma vez por conta/região, para o CDK ter onde guardar os pacotes. |
| **`CDKToolkit`** | A stack que o `cdk bootstrap` cria: o **canteiro de obras** do CDK, com um bucket para os `.zip` das Lambdas (o almoxarifado) e as roles que o deploy usa (os crachás da equipe). |
| **`ROLLBACK_COMPLETE`** | Estado de uma stack cuja criação falhou: o CloudFormation desfez tudo o que tinha criado. Ela não pode ser atualizada, só apagada antes de tentar de novo. |
| **Verificação de conta (CloudFront)** | Trava da AWS em contas novas ou com pouco uso: a primeira distribuição CloudFront só é criada depois que o suporte verifica a conta (caso grátis em Account and billing). |
| **`cdk destroy`** | Apaga a stack e tudo o que ela criou. Usado depois dos testes para voltar ao custo zero. |
| **`UPDATE_ROLLBACK_COMPLETE`** | Estado de uma stack cuja **atualização** falhou: o CloudFormation voltou tudo para a versão anterior, que continua funcionando. Diferente do `ROLLBACK_COMPLETE`, ela pode ser atualizada de novo normalmente (aconteceu com um `-c alertEmail=SEU_EMAIL` literal). |
| **Log group retido (`Retain`)** | Alguns recursos, como os logs das Lambdas, ficam na conta mesmo depois do `cdk destroy`, para ninguém perder histórico sem querer. Por isso, depois do `destroy`, eles são apagados à mão. |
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
| **Usuário root** | O **dono do prédio, com a chave-mestra**: o e-mail com que a conta AWS foi criada. Pode tudo e nada o limita, por isso fica guardado com MFA e só é usado para tarefas de dono. |
| **MFA** | O segundo fator do login (o código de 6 dígitos do app autenticador). Uma tranca extra: só a senha não basta para entrar. |
| **Access key** | O **crachá da máquina**: um ID e um segredo que deixam a CLI, o CDK e o Terraform falarem com a AWS. É uma senha: nunca vai para arquivo do projeto, print ou chat. |
| **Perfil da CLI** | Um conjunto de credenciais e região com nome, salvo em `~/.aws/` (fora do repositório). O nosso é `marketplace`; `export AWS_PROFILE=marketplace` diz ao terminal para usá-lo. |
| **Usuário IAM** | Um login seu, de desenvolvedor, para não usar a conta root no dia a dia (Fase 0.1, rodada final). |
| **Role (de execução)** | A "identidade" com que um serviço roda. Toda Lambda tem a sua. |
| **Política IAM** | A lista do que uma identidade pode fazer. A Lambda de pós-confirmação só pode `AdminAddUserToGroup` (e, desde a Fase 4.3, `sns:Subscribe` no tópico de pedidos). |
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
| **`.env`** | Arquivo com as variáveis do front (IDs do Cognito e, desde a 5.1, o endereço do site em `VITE_SITE_URL`), fora do Git. O modelo é o `.env.example`. O Vite lê o arquivo só no `npm run build` e embute os valores no site: ali só vai o que é público. |

### Catálogo (Fase 2)
| Termo | O que é |
|---|---|
| **DynamoDB** | Banco NoSQL da AWS. Não tem tabelas relacionadas nem `JOIN`: você busca pelas chaves. |
| **Single-table design** | Todos os dados numa tabela só (`Marketplace`). O tipo de cada item é dado pelo formato da chave (`SELLER#…`, `PRODUCT#…`). |
| **`PK` / `SK`** | As duas chaves do item. A `PK` (partition key) é a **gaveta** (`SELLER#123`) e a `SK` (sort key) é a **pasta** dentro dela, em ordem (`PRODUCT#456`). |
| **`Query` × `Scan`** | `Query` abre **uma gaveta** pela chave, rápida e barata. `Scan` abre **todas as gavetas**: usamos só para "listar tudo", porque o catálogo é pequeno. |
| **GSI (índice secundário global)** | Uma "cópia reorganizada" da tabela por outra chave, como o catálogo por assunto de uma biblioteca. O `CategoryIndex` responde "produtos da categoria X". |
| **Índice esparso** | Só entram no índice os itens que têm o atributo da chave. No `CategoryIndex`, só os produtos (que têm `category`). |
| **Modo provisionado / RCU e WCU** | Capacidade fixa reservada: RCU são as "faixas" de leitura por segundo e WCU as de escrita. O free tier cobre 25/25 **somando tabela e índices**. Se passar, o DynamoDB recusa (*throttling*) em vez de cobrar. |
| **Paginação / `nextCursor`** | A lista vem em páginas de 20. O `nextCursor` é o "marcador de página" que o site devolve para buscar a próxima. |
| **Centavos** | Dinheiro sempre como inteiro em centavos (R$ 19,90 = `1990`), porque `0.1 + 0.2 !== 0.3` em JavaScript. |
| **URL pré-assinada (POST)** | O "código do armário": autoriza gravar **um** arquivo, **num** lugar, por **5 minutos**, com regras (até 2 MB, só imagem). O navegador envia a foto direto ao S3, sem credencial da AWS. |
| **Duas camadas de validação** | O site confere o tamanho da foto **antes** de enviar (a portaria do prédio), e o S3 confere de novo pela regra assinada (a fechadura do apartamento). Quem chama a API sem o site pula a portaria, mas não a fechadura: o S3 responde `400 EntityTooLarge`. Por isso a regra que vale é sempre a do servidor. |
| **CORS** | Regra que o navegador aplica quando um site chama **outro domínio**. O destino (o bucket de imagens, a API) precisa dizer que aceita. |
| **API Gateway (HTTP API)** | A **portaria** do backend: recebe as requisições e encaminha para a Lambda certa. A HTTP API é mais simples e barata que a REST API, mas não está no free tier permanente. |
| **Rota** | Método + caminho que a API atende, ex.: `GET /products`. |
| **Cognito Authorizer (JWT)** | O **segurança da portaria**: confere se o token é verdadeiro e válido **antes** de chamar a Lambda. Sem token, `401` na porta. Ele vê **quem você é**; **o que você pode** (ser vendedor) é a Lambda que confere, pelo grupo do token. |
| **Access token** | O JWT que o site envia no cabeçalho `Authorization` para as rotas protegidas. |
| **Throttling** | Limite de requisições por segundo (10, pico de 20). Protege o custo da API, que é paga por requisição. |
| **Behavior do CloudFront** | Uma regra "caminho → origem". O `products/*` faz o mesmo CloudFront do site buscar as fotos no bucket de imagens. |

### Carrinho e pedidos (Fase 3)
| Termo | O que é |
|---|---|
| **Formato de chave como "combinado"** | O DynamoDB só exige `PK` e `SK`. Carrinho (`USER#<sub>` / `CART#<productId>`) e pedidos (`USER#<sub>` / `ORDER#<orderId>`) não mudaram a tabela: são um acordo que as Lambdas seguem (em `lambda/shared/orders.ts`). |
| **Sort key do índice** | A ordem dos itens dentro de cada "gaveta" do índice. No `StatusIndex`, é o `createdAt`: os pedidos de um status saem do mais antigo para o mais novo, como uma fila de atendimento. |
| **ISO 8601** | Formato de data `2026-12-12T14:30:00Z`. Ordenado como texto, fica em ordem de tempo; por isso serve de sort key. |
| **SQS / fila** | O **trilho de comandas** da cozinha: a Lambda de pedidos pendura a mensagem "pedido criado" e responde na hora; quem processa (a `ProcessPayment`, Fase 4) pega depois, no seu ritmo. Se o processador cair, a comanda continua no trilho. |
| **Assíncrono** | Quem pede não espera o trabalho terminar: recebe um "anotado" (o pedido `PENDING`) e o resultado chega depois. O contrário (síncrono) seria o cliente esperar o pagamento na tela. |
| **Transação (`TransactWrite`)** | **Tudo ou nada**: o pedido é gravado **e** o carrinho é esvaziado juntos; se uma parte falha, nada acontece. Até 100 itens por transação (por isso o carrinho tem no máximo 20 produtos). |
| **Condição (`ConditionExpression`)** | Uma regra que o DynamoDB confere antes de gravar ou apagar. No checkout, cada linha do carrinho precisa ter a mesma quantidade lida: clique duplo ou carrinho alterado no meio faz a transação falhar (`409`). |
| **`BatchGet`** | Busca vários itens pelas chaves numa chamada só. O checkout usa para ler o **preço atual** de todos os produtos do carrinho. |
| **Leitura consistente (`ConsistentRead`)** | Garante ler o dado mais recente (ex.: o item adicionado um segundo antes). Custa o dobro de RCU de uma leitura comum. |
| **Nunca confiar no navegador** | Preço, dono e grupo vêm da tabela e do token, nunca do corpo da requisição: qualquer um pode editar o que o navegador envia. |
| **`PUT` como "definir"** | `PUT /cart/{productId}` põe o produto ou **troca** a quantidade; repetir a chamada dá o mesmo resultado (é *idempotente*). Não soma. |
| **Códigos HTTP usados** | `200` ok · `201` criado · `204` feito, sem conteúdo · `400` pedido inválido · `401` sem token · `403` sem permissão (grupo errado) · `404` não encontrado · `409` conflito (o carrinho mudou) · `503` ocupado, tente de novo. |
| **Padrão *outbox* / DynamoDB Streams** | A solução de produção para um limite conhecido: se o envio à fila falhar depois da transação, o pedido fica `PENDING` sem mensagem. Com Streams, a própria gravação na tabela dispara o envio. Fica para o "o que eu faria diferente" do portfólio. |

### Processamento assíncrono (Fase 4)
| Termo | O que é |
|---|---|
| **DLQ (dead-letter queue)** | A "pasta do gerente": a comanda que falhou várias vezes sai do trilho e fica guardada ali (14 dias) para alguém analisar, em vez de ser tentada para sempre. A nossa é a `marketplace-orders-dlq`. |
| **`maxReceiveCount` / redrive policy** | A regra da fila principal: "depois de **3** entregas sem sucesso, mova para a DLQ". Quem conta e move é o próprio SQS. |
| **Event source mapping** | O **garçom da AWS** que vigia o trilho: lê a fila e chama a Lambda com as mensagens. Se a Lambda termina bem, ele apaga a mensagem; se dá erro, a mensagem volta para a fila. Ele consulta a fila mesmo vazia (são requisições, dentro do free tier). |
| **`batchSize`** | Quantas mensagens o garçom entrega por chamada. Usamos **1**: a falha de um pedido não faz os outros serem tentados de novo. |
| **Visibility timeout** | Enquanto a Lambda trabalha, a mensagem fica **escondida** dos outros leitores. Se esse tempo acabar antes do fim, ela é entregue de novo no meio do preparo. Regra da AWS: 6x o tempo máximo da Lambda (aqui, 60 s para 10 s). |
| **Entrega "pelo menos uma vez"** | O SQS garante que a mensagem chega, mas **pode chegar duas vezes**. Quem consome precisa estar pronto para isso. |
| **Idempotência** | Repetir a operação não muda o resultado. A `ProcessPayment` só aprova pedido que ainda está `PENDING`: na segunda chegada, ela vê que já está aprovado e ignora. |
| **Pagamento simulado** | Não há cobrança: a Lambda espera 3 s e aprova. Um pagamento real (ex.: Stripe em modo de teste) fica como "próximos passos": só a Lambda mudaria. |
| **SNS / tópico** | O **alto-falante**: quem publica fala uma vez, e o SNS repete para todos os inscritos. Nosso tópico é o `marketplace-order-approved`. |
| **Inscrição (subscription) por e-mail** | Um endereço que recebe as mensagens do tópico. A AWS manda antes um e-mail "Subscription Confirmation", e **nada chega até a pessoa clicar** (proteção contra spam). |
| **Filter policy / atributo da mensagem** | O filtro da inscrição: `{ userId: [<sub>] }`. A mensagem leva a etiqueta `userId`, e o SNS só entrega a quem tem o filtro igual. **Sem ele, todo cliente receberia os pedidos de todo mundo.** |
| **"No máximo uma vez"** | O que escolhemos para o e-mail: se o envio ao SNS falhar depois da aprovação, a nova tentativa pula o pedido já `APPROVED` e o aviso se perde. Melhor perder um aviso raro do que repetir e-mails. |
| **SES** | O serviço de e-mail "de verdade" da AWS, sem inscrição a confirmar. Seria a escolha em produção; fica para o "o que eu faria diferente". |

### Distribuição e observabilidade (Fase 5)
| Termo | O que é |
|---|---|
| **CloudFront na frente da API** | A "recepção" do site também leva ao "balcão de atendimento": `<site>/api/...` vai para o API Gateway. Site, fotos e API num **endereço só**, e o site publicado não precisa mais de CORS. |
| **Origem HTTP (`HttpOrigin`)** | Uma origem do CloudFront que não é bucket, e sim um endereço web qualquer. Aqui, o domínio da HTTP API (`<id>.execute-api.<região>.amazonaws.com`). |
| **Cache policy `CachingDisabled`** | O CloudFront só repassa, nunca guarda cópia. Obrigatório para a API: carrinho e pedidos mudam toda hora. |
| **Origin request policy `AllViewerExceptHostHeader`** | O que o CloudFront repassa à origem: todos os cabeçalhos (o token em `Authorization`) e a *query string* (`?category=...`), **menos** o `Host`, que precisa ser o da própria API para o API Gateway saber qual API é. |
| **Stage da API** | A "versão publicada" da API, com endereço próprio. O `$default` fica na raiz (`/products`); o nosso se chama `api`, e o endereço termina em `/api`, o mesmo caminho do CloudFront. Assim, nada precisa reescrever o caminho. |
| **DNS / Route 53** | A "lista telefônica" da internet: traduz `meudominio.com` para o endereço do servidor. O Route 53 é o DNS da AWS. |
| **Hosted zone** | A **página** do seu domínio nessa lista, com os registros dele. Custa cerca de US$ 0,50 por mês (o único item pago do guia). |
| **Name servers (NS)** | Os endereços da hosted zone. O lugar onde o domínio foi comprado (o registrador) aponta para eles, e é assim que a internet acha a página certa. |
| **Certificado (ACM)** | O "documento" que prova que o site é mesmo aquele domínio e permite HTTPS. É grátis e validado por um registro no DNS. **Para o CloudFront, só vale se for criado em `us-east-1`.** |
| **Registro de alias (A / AAAA)** | A linha da lista "`meudominio.com` → este CloudFront". `A` é para IPv4 e `AAAA` para IPv6. |
| **Código desligado por flag** | O recurso só é criado quando a flag existe (`-c domain=...`). É como instalar a fiação do ar-condicionado sem comprar o aparelho: pronto para usar, sem custo. |
| **Métricas de serviço** | Números que Lambda, DynamoDB e SQS mandam ao CloudWatch sozinhos e de graça. O painel usa só elas, sem nenhuma métrica customizada. |
| **Dashboard do CloudWatch** | O **painel de instrumentos** do sistema: o nosso (`marketplace`) tem 7 gráficos em 3 linhas (Lambda, DynamoDB, SQS). O free tier cobre 3 dashboards de até 50 métricas. |
| **Invocações / erros / duração** | As três perguntas sobre uma Lambda: ela está sendo chamada? Está falhando? Está lenta? |
| **Capacidade consumida × provisionada** | Quanto das "faixas" reservadas (5/5) o DynamoDB está usando por segundo. Se a consumida encostar na provisionada, vêm os *throttles*. |
| **Throttle (DynamoDB)** | Pedido recusado por falta de capacidade. Deve ficar em zero. |
| **Expressão matemática (metric math)** | Uma conta feita em cima de métricas. Usamos `consumido / PERIOD(consumido)` para transformar "total em 5 minutos" em "por segundo". |
| **Alarme** | Uma regra que observa uma métrica e muda de estado (`OK` → `ALARM`) quando ela passa de um valor; pode mandar e-mail por SNS. O nosso, `marketplace-orders-dlq-not-empty`, dispara com 1 mensagem na DLQ. |
| **`treatMissingData: NOT_BREACHING`** | O que o alarme faz quando não chega dado: considera "tudo bem". Uma fila parada não manda métricas, e isso não é problema. |

### Bônus: rede, container e banco relacional (Fase 6)
| Termo | O que é |
|---|---|
| **Terraform** | Outra ferramenta de IaC, da HashiCorp (não da AWS). Em vez de TypeScript, usa a linguagem **HCL** (arquivos `.tf`) e fala direto com a AWS, sem CloudFormation. Ter CDK e Terraform no portfólio mostra as duas escolas. |
| **Provider** | O "plugin" do Terraform para um serviço. O `hashicorp/aws` (versão `~> 6.0`) sabe criar os recursos da AWS. |
| **Arquivo de estado (`terraform.tfstate`)** | O **caderno** em que o Terraform anota o que criou, para saber o que mudar ou apagar depois. Pode guardar senhas e IDs da conta: **nunca vai para o Git**. O nosso é local, porque o ambiente vive poucas horas. |
| **`.terraform.lock.hcl`** | A "nota fiscal" das versões exatas dos providers. Vai para o Git, para todo mundo usar as mesmas. |
| **`init` / `fmt` / `validate`** | `init` baixa o provider; `fmt` arruma a formatação; `validate` confere se o código faz sentido. Os três rodam **sem conta**: é como validamos a Fase 6. |
| **`plan` / `apply` / `destroy`** | `plan` mostra o que será criado, mudado ou apagado, sem fazer nada; `apply` faz; `destroy` apaga tudo. Equivalem a `cdk diff`, `cdk deploy` e `cdk destroy`. |
| **`-target`** | Aplica só um recurso. Usamos para criar o ECR antes do resto, porque o container precisa da imagem lá dentro para subir. |
| **VPC** | O **condomínio fechado**: a sua rede isolada dentro da AWS. A nossa usa os endereços `10.0.0.0/16`. |
| **CIDR** | O jeito de escrever uma faixa de endereços. `10.0.0.0/16` são cerca de 65 mil endereços; `10.0.1.0/24`, 256. |
| **Subnet pública** | Uma **rua** do condomínio com saída para a internet (rota até o Internet Gateway). Temos duas, em zonas diferentes. |
| **Zona de disponibilidade (AZ)** | Um prédio de data center separado dentro da região. O RDS exige subnets em pelo menos **duas**, mesmo sendo Single-AZ. |
| **Internet Gateway** | A **portaria** do condomínio: a saída para a internet. É grátis. |
| **NAT Gateway** | A saída para a internet de quem está numa subnet **privada**. Custa cerca de US$ 32 por mês, mesmo parado; por isso o guia pede subnet pública com IP próprio. |
| **Tabela de rotas** | As **placas** do condomínio: "o que não é da VPC (`0.0.0.0/0`) segue para a portaria". |
| **Security group** | O **porteiro** de cada recurso: diz quais portas aceitam entrada e de quem. Pode apontar para outro porteiro: o do banco aceita a porta 5432 **só de quem tem o porteiro do container**. |
| **Banco relacional / PostgreSQL** | Banco com **tabelas, linhas e SQL**, que liga dados com `JOIN`. É o oposto do DynamoDB (buscas só pelas chaves). O PostgreSQL é o banco relacional de código aberto mais pedido em vagas. |
| **RDS** | O PostgreSQL **administrado pela AWS**: ela instala, atualiza e cuida do disco; você só usa. O nosso é o menor (`db.t4g.micro`, 20 GB). |
| **Single-AZ × Multi-AZ** | Single-AZ: uma cópia só, numa zona (barato, bom para demo). Multi-AZ: uma reserva pronta em outra zona, que assume se a primeira cair (o dobro do preço, para produção). |
| **DB subnet group** | A lista das ruas onde o RDS pode morar: as duas subnets públicas. Mesmo nelas, o banco **não tem IP público**: é uma casa sem porta para a rua. |
| **Secrets Manager** | O **cofre** de senhas da AWS. Com `manage_master_user_password`, o próprio RDS cria a senha e a guarda lá: ninguém a vê, nem o código, nem o arquivo de estado. |
| **TLS / pacote de certificados** | A conexão criptografada com o banco, que o RDS exige. A imagem leva o pacote oficial de certificados da AWS (`rds-ca.pem`) para conferir que fala com o banco certo. |
| **Snapshot** | Uma "foto" do disco do banco. Por padrão, o RDS tira uma ao ser apagado, e ela é cobrada todo mês; com `skip_final_snapshot`, o `destroy` não deixa nada para trás. |
| **Container / imagem** | O programa **empacotado com tudo de que precisa** para rodar igual em qualquer lugar. A imagem é a "receita congelada"; o container é ela rodando. |
| **Docker / `Dockerfile`** | A ferramenta que monta e roda imagens, e o arquivo com a receita. O nosso tem dois estágios (*multi-stage*): o primeiro "cozinha" (compila o TypeScript) e o segundo leva só o prato pronto. |
| **ECR** | O **armário** de imagens Docker da AWS, de onde o ECS puxa o container. |
| **ECS / Fargate** | O ECS mantém containers rodando; o Fargate é o modo **sem servidor para cuidar**: você diz CPU e memória (o mínimo: 0,25 vCPU e 512 MB) e a AWS arruma a máquina. Paga-se por hora ligada. |
| **Cluster** | O agrupamento lógico onde as tasks rodam. Sozinho, não custa nada. |
| **Task definition / task** | A task definition é a **ficha** do container (imagem, CPU, memória, porta, variáveis, segredos, logs); a task é uma cópia rodando dessa ficha. |
| **Service** | Garante que sempre haja **N tasks** rodando (aqui, 1): se uma cai, ele sobe outra. Cada task nova ganha um **IP público novo**. |
| **Role de execução × task role** | A role de execução é a permissão do **ECS** (puxar a imagem, ler o segredo, gravar logs); a task role seria a da **aplicação** para chamar a AWS. A nossa API não chama a AWS, então não tem task role. |
| **`secrets` na task definition** | O ECS busca a chave `password` do segredo e a entrega ao container como a variável `DB_PASSWORD`, sem ela passar pelo código. |
| **SIGTERM** | O aviso "vou desligar você" que o ECS manda antes de parar uma task. A API termina as requisições abertas e fecha as conexões com o banco. |
| **Load balancer (ALB)** | Um "recepcionista" com endereço fixo e HTTPS que distribui as visitas entre as tasks. Não usamos (cobra por hora; o guia pede IP próprio); fica para o "o que eu faria diferente". |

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
| modelagem DynamoDB (Fase 2.1; o guia não dá nomes) | `lib/constructs/database.ts`, classe `Database`, `.table`; GSI `CategoryIndex` (atributo `category`) |
| S3 para imagens (Fase 2.2) | `lib/constructs/images.ts`, classe `Images`, recurso `ImagesBucket`; Lambda `ImageUpload` em `lambda/image-upload/` |
| API de catálogo (Fase 2.3) | `lib/constructs/api.ts`, classe `Api`, `marketplace-api`; Lambdas `ListProducts` e `CreateProduct` (`lambda/list-products/`, `lambda/create-product/`); utilitários em `lambda/shared/`; output `ApiUrl` |
| endpoints listar / criar produto / upload de imagem | `GET /products`, `POST /products`, `POST /products/{productId}/image` |
| campos do produto | `productId`, `sellerId`, `name`, `description`, `priceCents`, `category`, `imageKey`, `createdAt` |
| categorias | `electronics`, `fashion`, `home`, `books`, `sports`, `other` |
| telas: vitrine e cadastro do vendedor (Fase 2.4) | `frontend/src/Showcase.tsx`, `frontend/src/SellerForm.tsx`, cliente da API em `frontend/src/api.ts` |
| status `PENDENTE` / `APROVADO` | `PENDING` / `APPROVED` |
| GSI por status do pedido (Fase 3.1; o guia não dá nome) | `StatusIndex` (`status` + `createdAt`) em `lib/constructs/database.ts` |
| fila SQS (Fase 4.1, criada na 3.2) | `lib/constructs/queue.ts`, classe `OrdersQueue`, `.queue`, nome `marketplace-orders`; DLQ (além do guia) `.deadLetterQueue`, nome `marketplace-orders-dlq` |
| Lambda consumidora (Fase 4.2) | `lib/constructs/payment.ts`, classe `Payment`; Lambda `ProcessPayment` (`lambda/process-payment/`) |
| SNS, tópico de e-mail (Fase 4.3) | `lib/constructs/notifications.ts`, classe `Notifications`, `.orderApprovedTopic`, nome `marketplace-order-approved` |
| "Seu pedido #123 foi aprovado!" | `Your order #<8 primeiros caracteres do orderId> was approved!` |
| filtro da inscrição (além do guia) | atributo da mensagem `userId`, filter policy `{ userId: [<sub>] }` |
| carrinho (Fase 3; o guia não dá rotas) | `GET /cart`, `PUT /cart/{productId}`, `DELETE /cart/{productId}`; Lambdas `GetCart`, `SetCartItem`, `RemoveCartItem` (`lambda/get-cart/`, `lambda/set-cart-item/`, `lambda/remove-cart-item/`) |
| Lambda de pedidos / endpoint "criar pedido" (Fase 3.2) | `POST /orders`, Lambda `CreateOrder` (`lambda/create-order/`) |
| "Meus pedidos" (além do guia, aprovado) | `GET /orders`, Lambda `ListOrders` (`lambda/list-orders/`), tela `frontend/src/Orders.tsx` |
| campos do item do carrinho | `productId`, `sellerId`, `name`, `priceCents`, `imageKey`, `quantity` |
| campos do pedido | `orderId`, `userId`, `status`, `items`, `totalCents`, `createdAt` |
| mensagem "pedido criado" | `{ orderId, userId, totalCents }` |
| CloudFront na frente do API Gateway (Fase 5.1, opcional) | behavior `api/*` em `lib/constructs/api.ts`; stage `api` (antes `$default`); variável única do front `VITE_SITE_URL` (antes `VITE_API_URL` e `VITE_IMAGES_URL`) |
| Route 53, domínio próprio (Fase 5.2; o guia não dá nomes) | `lib/constructs/domain.ts`, classe `Domain` (`HostedZone`, `Certificate`, `SiteAliasIPv4`, `SiteAliasIPv6`, método `pointTo`); flag `-c domain=...`; output `NameServers` |
| dashboard CloudWatch (Fase 5.3; o guia não dá nomes) | `lib/constructs/monitoring.ts`, classe `Monitoring`, dashboard `marketplace` |
| alarme da DLQ (além do guia, aprovado) | `marketplace-orders-dlq-not-empty`, tópico `AlertsTopic` ("Marketplace alerts"), e-mail por `-c alertEmail=...` |
| tela de checkout (Fase 3.3) | `frontend/src/Cart.tsx`; botões "Add to cart" / "Sign in to buy" em `Showcase.tsx` |
| atributo `custom:role` (o guia também cita `custom:perfil`, que é um erro) | `custom:role` |
| segundo ambiente em Terraform, "workspace separado" (Fase 6) | pasta `terraform/` com estado local próprio: `versions.tf`, `network.tf`, `database.tf`, `container.tf`, `outputs.tf` |
| subnet pública, sem NAT (Fase 6; o guia não dá nomes) | `aws_vpc.main` (`10.0.0.0/16`), `aws_subnet.public` (2), `aws_internet_gateway.main`, `aws_route_table.public` |
| RDS Single-AZ (Fase 6; o guia não dá nomes) | `aws_db_instance.main`, identificador `marketplace-db` (PostgreSQL 17), banco `marketplace`, usuário `marketplace_admin`; *subnet group* e *security group* `marketplace-db`; outputs `db_endpoint` e `db_secret_arn` |
| ECS/Fargate (Fase 6; o guia não diz o que roda) | API em `container/` (`GET /health`, `GET /products`, tabela `products`); ECR `marketplace-container`, cluster `marketplace`, task definition `marketplace-container`, service `marketplace-app`, role `marketplace-container-execution`, *security group* `marketplace-app`, log group `/ecs/marketplace-container` |
| variáveis do container | `DB_HOST`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` (do segredo do RDS), `PORT` (8080), `DB_SSL=false` só no teste local |
