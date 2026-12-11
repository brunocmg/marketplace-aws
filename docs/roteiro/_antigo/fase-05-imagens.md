# Fase 5: Imagens de produtos (S3 + URL pré-assinada + CloudFront)

O vendedor envia a foto do produto **direto do navegador para o S3**, sem a imagem passar pela Lambda. As fotos são entregues pelo mesmo CloudFront do site, no caminho `/imagens/...`.

---

## Passo A: Bucket de imagens e rota no CloudFront

### O que estamos usando e o motivo
- **Bucket privado separado** do site: permissões e ciclo de vida independentes. O `BucketDeployment` do site apaga arquivos que não estão no `dist/`, e nunca queremos que ele apague fotos.
- **`addBehavior('imagens/*', ...)`**: o mesmo domínio do CloudFront passa a servir duas origens. `/` vem do bucket do site, e `/imagens/*` vem do bucket de imagens. Um domínio só: sem CORS para exibir as imagens e sem custo extra.
- **CORS no bucket** só para `POST`: é o método do upload direto do navegador (Passo B).
- **Regra de ciclo de vida** para uploads multipart incompletos: evita pagar por pedaços de arquivo abandonados.

### Código (`lib/constructs/imagens.ts`)
```typescript
import * as cdk from 'aws-cdk-lib/core';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import { Construct } from 'constructs';

export interface ImagensProps {
  distribuicao: cloudfront.Distribution;
}

export class Imagens extends Construct {
  public readonly bucket: s3.Bucket;

  constructor(scope: Construct, id: string, props: ImagensProps) {
    super(scope, id);

    this.bucket = new s3.Bucket(this, 'Bucket', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      cors: [{
        allowedMethods: [s3.HttpMethods.POST],
        allowedOrigins: ['*'], // pode restringir ao domínio do CloudFront
        allowedHeaders: ['*'],
      }],
      lifecycleRules: [{ abortIncompleteMultipartUploadAfter: cdk.Duration.days(1) }],
    });

    props.distribuicao.addBehavior('imagens/*', origins.S3BucketOrigin.withOriginAccessControl(this.bucket), {
      viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
      cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
    });
  }
}
```

---

## Passo B: Lambda que gera a URL de upload

### O que estamos usando e o motivo
Uma **URL pré-assinada** é uma autorização temporária: "quem tiver este link pode gravar *este* arquivo, *neste* lugar, pelos próximos 5 minutos". A Lambda só assina, o que custa milissegundos, e o arquivo vai do navegador direto para o S3.

Usamos o **POST pré-assinado** (`createPresignedPost`) em vez do PUT porque ele aceita **condições**: no máximo 2 MB e só `image/*`. O S3 recusa o resto, o que protege o bucket de alguém subir arquivos de 5 GB na sua conta.

O `@aws-sdk/s3-presigned-post` não vem no runtime da Lambda, então essa função **empacota** o SDK junto (`externalModules: []`).

### Comandos
```bash
npm install --save-dev @aws-sdk/client-s3 @aws-sdk/s3-presigned-post
```

### Código (`lambda/imagens/index.ts`)
```typescript
import { randomUUID } from 'node:crypto';
import { S3Client } from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { GetCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { db, nomeTabela } from '../compartilhado/dynamo';
import { chaves } from '../compartilhado/chaves';
import { rota, resposta, exigirGrupo, lerCorpo, ErroHttp } from '../compartilhado/http';

const s3 = new S3Client({});
const TIPOS: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const TAMANHO_MAXIMO = 2 * 1024 * 1024; // 2 MB

export const handler = rota(async (evento) => {
  const eu = exigirGrupo(evento, 'vendedor');
  const produtoId = evento.pathParameters!.id!;
  const { tipo } = lerCorpo(evento);
  if (typeof tipo !== 'string' || !TIPOS[tipo]) throw new ErroHttp(400, 'Use JPEG, PNG ou WebP');

  const r = await db.send(new GetCommand({ TableName: nomeTabela(), Key: chaves.produto(produtoId) }));
  if (!r.Item || r.Item.vendedorId !== eu.id) throw new ErroHttp(404, 'Produto não encontrado');

  const chave = `imagens/${produtoId}/${randomUUID()}.${TIPOS[tipo]}`;
  const upload = await createPresignedPost(s3, {
    Bucket: process.env.BUCKET_IMAGENS!,
    Key: chave,
    Conditions: [
      ['content-length-range', 1, TAMANHO_MAXIMO],
      ['eq', '$Content-Type', tipo],
    ],
    Fields: { 'Content-Type': tipo },
    Expires: 300, // 5 minutos
  });

  // Já associamos a chave ao produto. Se o upload falhar, a imagem simplesmente não carrega.
  await db.send(new UpdateCommand({
    TableName: nomeTabela(),
    Key: chaves.produto(produtoId),
    UpdateExpression: 'SET imagemKey = :k',
    ExpressionAttributeValues: { ':k': chave },
  }));

  return resposta(200, { url: upload.url, campos: upload.fields, imagemKey: chave });
});
```

### Código (na stack principal, depois do `frontend`)
```typescript
import { Imagens } from './constructs/imagens';

const imagens = new Imagens(this, 'Imagens', { distribuicao: frontend.distribuicao });

const uploadImagem = criarFuncao(this, 'UploadImagem', 'imagens/index.ts',
  { ...ambiente, BUCKET_IMAGENS: imagens.bucket.bucketName },
  { bundling: { minify: true, externalModules: [] } },
);
banco.tabela.grantReadWriteData(uploadImagem);
imagens.bucket.grantPut(uploadImagem); // a assinatura herda as permissões da Lambda

api.adicionarRotas('ImagensIntegracao', uploadImagem, [
  { metodo: apigw.HttpMethod.POST, caminho: '/produtos/{id}/imagem' },
]);
```

O site precisa saber o endereço do CloudFront para montar a URL das fotos. No `frontend.ts` (Fase 4, Passo F), acrescente o domínio ao `config.json`. Não há dependência circular: o `BucketDeployment` já depende da distribuição.
```typescript
s3deploy.Source.jsonData('config.json', {
  ...props.config,
  cdnUrl: `https://${this.distribuicao.distributionDomainName}`,
}),
```
E no frontend:
```typescript
// frontend/src/config.ts
export const urlImagem = (chave?: string) =>
  !chave ? undefined : (config.cdnUrl ?? window.location.origin) + '/' + chave;
```
Em desenvolvimento local, coloque `"cdnUrl": "https://xxxx.cloudfront.net"` no `public/config.json`.

---

## Passo C: Upload no frontend

### O que estamos usando e o motivo
O navegador monta um `FormData` com os campos assinados **e o arquivo por último**. O S3 exige essa ordem.

### Código (`frontend/src/api.ts`, acrescentar)
```typescript
export async function enviarImagem(produtoId: string, arquivo: File) {
  if (arquivo.size > 2 * 1024 * 1024) throw new Error('Imagem maior que 2 MB');
  const { url, campos } = await chamar<{ url: string; campos: Record<string, string> }>(
    'POST', `/produtos/${produtoId}/imagem`, { tipo: arquivo.type },
  );
  if (obterConfig().modo === 'demo') return;

  const form = new FormData();
  Object.entries(campos).forEach(([k, v]) => form.append(k, v));
  form.append('file', arquivo); // sempre por último
  const r = await fetch(url, { method: 'POST', body: form });
  if (!r.ok) throw new Error('Falha no upload da imagem');
}
```

No `demo.ts`, acrescente a rota (sem upload de verdade):
```typescript
if (metodo === 'POST' && /^\/produtos\/[^/]+\/imagem$/.test(caminho)) return { url: '', campos: {} };
```

No `PainelVendedor.tsx`, ao lado de cada produto:
```tsx
<input type="file" accept="image/jpeg,image/png,image/webp"
  onChange={async (e) => {
    const arquivo = e.target.files?.[0];
    if (arquivo) { await enviarImagem(p.id, arquivo).catch((err) => setErro(err.message)); await carregar(); }
  }} />
```

No `Catalogo.tsx`, dentro do card:
```tsx
{p.imagemKey && <img src={urlImagem(p.imagemKey)} alt={p.nome} style={{ width: '100%', aspectRatio: '1', objectFit: 'cover' }} />}
```

---

## Passo D: Testes

### Código (`test/imagens.test.ts`)
```typescript
import * as cdk from 'aws-cdk-lib/core';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { ServerlessMarketplaceStack } from '../lib/serverless-marketplace-stack';

const template = Template.fromStack(new ServerlessMarketplaceStack(new cdk.App(), 'Teste'));

test('CloudFront tem a rota /imagens/*', () => {
  template.hasResourceProperties('AWS::CloudFront::Distribution', {
    DistributionConfig: Match.objectLike({
      CacheBehaviors: Match.arrayWith([Match.objectLike({ PathPattern: 'imagens/*' })]),
    }),
  });
});

test('bucket de imagens só aceita POST de CORS', () => {
  template.hasResourceProperties('AWS::S3::Bucket', {
    CorsConfiguration: { CorsRules: [Match.objectLike({ AllowedMethods: ['POST'] })] },
  });
});
```

---

## Passo E: Testar no ar 🔒 conta
```bash
cd frontend && npm run build && cd ..
npx cdk deploy
```
Entre como vendedor, envie uma foto de até 2 MB e confira no catálogo. Tente uma de 5 MB: o S3 deve recusar com `EntityTooLarge`.

> **Custo:** o S3 cobra ~US$ 0,023 por GB/mês. Cem fotos de 500 KB = 50 MB ≈ US$ 0,001/mês. O tráfego das imagens sai pelo CloudFront, que é *always free* até 1 TB.

> **Limitação conhecida:** as `errorResponses` do CloudFront valem para a distribuição inteira, então uma imagem inexistente devolve o `index.html`. Isso não atrapalha o uso. Para corrigir, a saída é uma CloudFront Function, que também é grátis até 2 milhões de execuções/mês.
