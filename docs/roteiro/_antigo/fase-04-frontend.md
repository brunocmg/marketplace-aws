# Fase 4: Frontend estático (S3 + CloudFront + React)

Agora o marketplace ganha uma cara: um site React hospedado no S3 e entregue pelo CloudFront, com cadastro (escolhendo cliente ou vendedor), confirmação de e-mail, login e catálogo. Também criamos um **modo demonstração**, que roda sem AWS nenhuma. Ele serve para desenvolver sem conta e, na Fase 10, para deixar o portfólio "no ar" de graça.

---

## Passo A: Projeto Vite + React

### O que estamos usando e o motivo
O **Vite** cria e compila um projeto React em TypeScript com recarga instantânea. O resultado do `npm run build` é só HTML, JS e CSS estáticos (pasta `dist/`), exatamente o que um bucket S3 consegue servir. Não precisa de servidor.

O **Amplify (só o módulo de Auth)** implementa o protocolo SRP do Cognito no navegador. É o motivo de o App Client da Fase 1 ter `userSrp: true`. Não usamos o "Amplify Hosting" nem o CLI do Amplify, só a biblioteca.

### Comandos
```bash
npm create vite@latest frontend -- --template react-ts
cd frontend && npm install && npm install aws-amplify && cd ..
```

O `frontend/` tem seu próprio `package.json`. Para o `tsc` da raiz (o do CDK) não tentar compilar o React, adicione a pasta ao `exclude` do `tsconfig.json` **da raiz**:
```json
"exclude": ["node_modules", "cdk.out", "frontend"]
```

---

## Passo B: Configuração carregada em tempo de execução

### O que estamos usando e o motivo
O site precisa saber o `userPoolId`, o `userPoolClientId` e a URL da API. Em vez de colar esses valores no código, o CDK vai **gerar um `config.json`** no deploy (Passo F), com os valores reais. O site lê esse arquivo ao abrir. Vantagens: nenhum id fica no Git, e o mesmo build funciona em qualquer ambiente.

Com `"modo": "demo"`, o site usa dados falsos em memória e não chama a AWS.

### Código (`frontend/public/config.json`, para desenvolvimento local)
```json
{ "modo": "demo" }
```
Quando tiver deploy, troque por `{ "modo": "aws", "userPoolId": "...", "userPoolClientId": "...", "apiUrl": "https://..." }` usando os outputs do `cdk deploy`.

### Código (`frontend/src/config.ts`)
```typescript
export interface Config {
  modo: 'aws' | 'demo';
  userPoolId?: string;
  userPoolClientId?: string;
  apiUrl?: string;
  cdnUrl?: string; // Fase 5 (imagens)
}

let config: Config = { modo: 'demo' };

export async function carregarConfig(): Promise<Config> {
  try {
    const r = await fetch('/config.json', { cache: 'no-store' });
    if (r.ok) config = await r.json();
  } catch {
    /* sem config: fica em modo demo */
  }
  return config;
}

export const obterConfig = () => config;
```

### Código (`frontend/src/main.tsx`)
```tsx
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Amplify } from 'aws-amplify';
import { carregarConfig } from './config';
import App from './App';

carregarConfig().then((config) => {
  if (config.modo === 'aws') {
    Amplify.configure({
      Auth: { Cognito: { userPoolId: config.userPoolId!, userPoolClientId: config.userPoolClientId! } },
    });
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode><App /></StrictMode>,
  );
});
```

---

## Passo C: Autenticação (real e demo)

### O que estamos usando e o motivo
Uma camada fina por cima do Amplify, com a **mesma interface** no modo demo. As telas não sabem se estão falando com o Cognito ou com o modo demo.

Usamos o **access token** nas chamadas à API: ele traz o `sub` e o `cognito:groups`, que é o que a Lambda lê.

> **Os grupos só aparecem no token depois do login.** A Lambda de pós-confirmação coloca o usuário no grupo *depois* do cadastro. Por isso o fluxo é: cadastrar → confirmar → **entrar**.

### Código (`frontend/src/auth.ts`)
```typescript
import {
  signUp, confirmSignUp, signIn, signOut, fetchAuthSession,
} from 'aws-amplify/auth';
import { obterConfig } from './config';

export type Perfil = 'cliente' | 'vendedor';
export interface Sessao { token: string; grupos: string[]; sub: string }

const demo = () => obterConfig().modo === 'demo';
const CHAVE_DEMO = 'marketplace-demo-sessao';

export async function cadastrar(email: string, senha: string, perfil: Perfil) {
  if (demo()) {
    localStorage.setItem(CHAVE_DEMO + ':pendente', perfil);
    return;
  }
  await signUp({
    username: email,
    password: senha,
    options: { userAttributes: { email, 'custom:role': perfil } },
  });
}

export async function confirmar(email: string, codigo: string) {
  if (demo()) return;
  await confirmSignUp({ username: email, confirmationCode: codigo });
}

export async function entrar(email: string, senha: string) {
  if (demo()) {
    const perfil = localStorage.getItem(CHAVE_DEMO + ':pendente') ?? 'cliente';
    localStorage.setItem(CHAVE_DEMO, JSON.stringify({ token: 'demo', grupos: [perfil], sub: email }));
    return;
  }
  await signIn({ username: email, password: senha });
}

export async function sair() {
  if (demo()) return localStorage.removeItem(CHAVE_DEMO);
  await signOut();
}

export async function sessaoAtual(): Promise<Sessao | null> {
  if (demo()) {
    const salvo = localStorage.getItem(CHAVE_DEMO);
    return salvo ? JSON.parse(salvo) : null;
  }
  const s = await fetchAuthSession();
  const token = s.tokens?.accessToken;
  if (!token) return null;
  return {
    token: token.toString(),
    grupos: (token.payload['cognito:groups'] as string[] | undefined) ?? [],
    sub: String(token.payload.sub),
  };
}
```

---

## Passo D: Cliente da API (real e demo)

### O que estamos usando e o motivo
Uma função `chamar()` que coloca o token no cabeçalho `Authorization`. O API Gateway lê esse cabeçalho no autorizador JWT. No modo demo, um "banco" em memória responde as mesmas rotas. As fases seguintes só acrescentam rotas aos dois lados.

### Código (`frontend/src/api.ts`)
```typescript
import { obterConfig } from './config';
import { sessaoAtual } from './auth';
import { apiDemo } from './demo';

export interface Produto {
  id: string;
  nome: string;
  descricao: string;
  precoCentavos: number;
  estoque: number;
  vendedorId: string;
  imagemKey?: string;
}

export async function chamar<T>(metodo: string, caminho: string, corpo?: unknown): Promise<T> {
  const config = obterConfig();
  const sessao = await sessaoAtual();
  if (config.modo === 'demo') return apiDemo(metodo, caminho, corpo, sessao) as Promise<T>;

  const r = await fetch(config.apiUrl + caminho, {
    method: metodo,
    headers: {
      'content-type': 'application/json',
      ...(sessao ? { authorization: `Bearer ${sessao.token}` } : {}),
    },
    body: corpo === undefined ? undefined : JSON.stringify(corpo),
  });
  const texto = await r.text();
  const dados = texto ? JSON.parse(texto) : undefined;
  if (!r.ok) throw new Error(dados?.erro ?? `Erro ${r.status}`);
  return dados as T;
}

export const formatarPreco = (centavos: number) =>
  (centavos / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
```

### Código (`frontend/src/demo.ts`)
```typescript
import type { Produto } from './api';
import type { Sessao } from './auth';

const produtos: Produto[] = [
  { id: 'd1', nome: 'Caneca de cerâmica', descricao: 'Produto de demonstração', precoCentavos: 3990, estoque: 10, vendedorId: 'demo-vendedor' },
  { id: 'd2', nome: 'Camiseta do clube', descricao: 'Produto de demonstração', precoCentavos: 5990, estoque: 5, vendedorId: 'demo-vendedor' },
];

export async function apiDemo(metodo: string, caminho: string, corpo: any, sessao: Sessao | null): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 200)); // simula rede
  const rota = `${metodo} ${caminho.split('?')[0]}`;

  if (rota === 'GET /produtos') return { produtos, proximo: null };
  if (rota === 'GET /meus-produtos') return { produtos: produtos.filter((p) => p.vendedorId === sessao?.sub) };
  if (rota === 'POST /produtos') {
    if (!sessao?.grupos.includes('vendedor')) throw new Error('Apenas vendedores podem fazer isso');
    const novo = { ...corpo, id: crypto.randomUUID(), vendedorId: sessao.sub };
    produtos.unshift(novo);
    return novo;
  }
  // Fases 6 e 7 acrescentam carrinho e pedidos aqui
  throw new Error(`Rota não disponível no modo demo: ${rota}`);
}
```

---

## Passo E: Telas

### O que estamos usando e o motivo
Para manter o foco na AWS, as telas são simples e a "navegação" é um `useState`. Se quiser, troque por React Router e estilize como preferir: nada disso muda a infraestrutura.

### Código (`frontend/src/App.tsx`)
```tsx
import { useEffect, useState } from 'react';
import { sessaoAtual, sair, type Sessao } from './auth';
import { obterConfig } from './config';
import Entrar from './telas/Entrar';
import Catalogo from './telas/Catalogo';
import PainelVendedor from './telas/PainelVendedor';

type Tela = 'catalogo' | 'entrar' | 'vendedor';

export default function App() {
  const [tela, setTela] = useState<Tela>('catalogo');
  const [sessao, setSessao] = useState<Sessao | null>(null);

  const atualizarSessao = () => sessaoAtual().then(setSessao).catch(() => setSessao(null));
  useEffect(() => { atualizarSessao(); }, []);

  const ehVendedor = sessao?.grupos.includes('vendedor');

  return (
    <main style={{ maxWidth: 900, margin: '0 auto', padding: 16, fontFamily: 'system-ui' }}>
      {obterConfig().modo === 'demo' && (
        <p style={{ background: '#fff3cd', padding: 8 }}>
          Modo demonstração: dados fictícios, nenhuma chamada à AWS.
        </p>
      )}
      <nav style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <button onClick={() => setTela('catalogo')}>Catálogo</button>
        {ehVendedor && <button onClick={() => setTela('vendedor')}>Meus produtos</button>}
        {sessao
          ? <button onClick={async () => { await sair(); setSessao(null); setTela('catalogo'); }}>Sair</button>
          : <button onClick={() => setTela('entrar')}>Entrar / Cadastrar</button>}
      </nav>

      {tela === 'catalogo' && <Catalogo />}
      {tela === 'entrar' && <Entrar aoEntrar={async () => { await atualizarSessao(); setTela('catalogo'); }} />}
      {tela === 'vendedor' && ehVendedor && <PainelVendedor />}
    </main>
  );
}
```

### Código (`frontend/src/telas/Entrar.tsx`)
```tsx
import { useState, type FormEvent } from 'react';
import { cadastrar, confirmar, entrar, type Perfil } from '../auth';

export default function Entrar({ aoEntrar }: { aoEntrar: () => void }) {
  const [etapa, setEtapa] = useState<'entrar' | 'cadastrar' | 'confirmar'>('entrar');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [perfil, setPerfil] = useState<Perfil>('cliente');
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');

  async function enviar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    try {
      if (etapa === 'cadastrar') { await cadastrar(email, senha, perfil); setEtapa('confirmar'); }
      else if (etapa === 'confirmar') { await confirmar(email, codigo); setEtapa('entrar'); }
      else { await entrar(email, senha); aoEntrar(); }
    } catch (err) {
      setErro((err as Error).message);
    }
  }

  return (
    <form onSubmit={enviar} style={{ display: 'grid', gap: 8, maxWidth: 320 }}>
      <h2>{{ entrar: 'Entrar', cadastrar: 'Criar conta', confirmar: 'Confirmar e-mail' }[etapa]}</h2>
      <input type="email" placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} required />
      {etapa !== 'confirmar' && (
        <input type="password" placeholder="Senha (8+, maiúscula, minúscula, número)" value={senha}
          onChange={(e) => setSenha(e.target.value)} required />
      )}
      {etapa === 'cadastrar' && (
        <select value={perfil} onChange={(e) => setPerfil(e.target.value as Perfil)}>
          <option value="cliente">Quero comprar</option>
          <option value="vendedor">Quero vender</option>
        </select>
      )}
      {etapa === 'confirmar' && (
        <input placeholder="Código recebido por e-mail" value={codigo} onChange={(e) => setCodigo(e.target.value)} required />
      )}
      <button type="submit">Continuar</button>
      {erro && <p style={{ color: 'crimson' }}>{erro}</p>}
      {etapa === 'entrar'
        ? <button type="button" onClick={() => setEtapa('cadastrar')}>Não tenho conta</button>
        : <button type="button" onClick={() => setEtapa('entrar')}>Já tenho conta</button>}
    </form>
  );
}
```

### Código (`frontend/src/telas/Catalogo.tsx`)
```tsx
import { useEffect, useState } from 'react';
import { chamar, formatarPreco, type Produto } from '../api';

export default function Catalogo() {
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [erro, setErro] = useState('');

  useEffect(() => {
    chamar<{ produtos: Produto[] }>('GET', '/produtos')
      .then((r) => setProdutos(r.produtos))
      .catch((e) => setErro(e.message));
  }, []);

  if (erro) return <p style={{ color: 'crimson' }}>{erro}</p>;
  return (
    <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 12 }}>
      {produtos.map((p) => (
        <article key={p.id} style={{ border: '1px solid #ddd', padding: 12, borderRadius: 8 }}>
          <h3>{p.nome}</h3>
          <p>{p.descricao}</p>
          <strong>{formatarPreco(p.precoCentavos)}</strong>
          <p><small>{p.estoque} em estoque</small></p>
        </article>
      ))}
      {produtos.length === 0 && <p>Nenhum produto ainda.</p>}
    </section>
  );
}
```

### Código (`frontend/src/telas/PainelVendedor.tsx`)
```tsx
import { useEffect, useState, type FormEvent } from 'react';
import { chamar, formatarPreco, type Produto } from '../api';

export default function PainelVendedor() {
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [nome, setNome] = useState('');
  const [preco, setPreco] = useState('');
  const [estoque, setEstoque] = useState('1');
  const [erro, setErro] = useState('');

  const carregar = () =>
    chamar<{ produtos: Produto[] }>('GET', '/meus-produtos').then((r) => setProdutos(r.produtos));
  useEffect(() => { carregar().catch((e) => setErro(e.message)); }, []);

  async function criar(e: FormEvent) {
    e.preventDefault();
    setErro('');
    try {
      await chamar('POST', '/produtos', {
        nome,
        descricao: '',
        precoCentavos: Math.round(Number(preco.replace(',', '.')) * 100),
        estoque: Number(estoque),
      });
      setNome(''); setPreco('');
      await carregar();
    } catch (err) {
      setErro((err as Error).message);
    }
  }

  return (
    <section>
      <h2>Meus produtos</h2>
      <form onSubmit={criar} style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <input placeholder="Nome" value={nome} onChange={(e) => setNome(e.target.value)} required />
        <input placeholder="Preço (ex.: 29,90)" value={preco} onChange={(e) => setPreco(e.target.value)} required />
        <input type="number" min={0} value={estoque} onChange={(e) => setEstoque(e.target.value)} />
        <button>Cadastrar</button>
      </form>
      {erro && <p style={{ color: 'crimson' }}>{erro}</p>}
      <ul>
        {produtos.map((p) => <li key={p.id}>{p.nome} · {formatarPreco(p.precoCentavos)} · estoque {p.estoque}</li>)}
      </ul>
    </section>
  );
}
```

### Comandos (rodar sem conta)
```bash
cd frontend && npm run dev
```
Abra o endereço que o Vite mostrar, cadastre-se como "Quero vender" (no modo demo qualquer código serve), entre e crie um produto.

---

## Passo F: Hospedagem (S3 + CloudFront)

### O que estamos usando e o motivo
- **S3 privado** (`BLOCK_ALL`): ninguém acessa o bucket direto, só o CloudFront.
- **OAC (Origin Access Control)**: é a forma atual de dar ao CloudFront, e só a ele, permissão de leitura no bucket. `S3BucketOrigin.withOriginAccessControl` cria a política do bucket sozinho.
- **CloudFront**: HTTPS grátis no domínio `xxxx.cloudfront.net` e cache perto do usuário. O *always free* cobre 1 TB/mês de transferência e 10 milhões de requisições.
- **`PRICE_CLASS_100`**: usa só os pontos de presença mais baratos (América do Norte e Europa). Para estudo, a diferença de velocidade não importa.
- **`errorResponses` 403/404 → `index.html`**: em um SPA, uma URL como `/produto/123` não existe como arquivo, e quem resolve é o React.
- **`BucketDeployment`**: envia o `frontend/dist` e o `config.json` gerado no deploy, e limpa o cache do CloudFront (até 1.000 invalidações/mês são grátis).

### Código (`lib/constructs/frontend.ts`)
```typescript
import * as cdk from 'aws-cdk-lib/core';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as logs from 'aws-cdk-lib/aws-logs';
import { Construct } from 'constructs';
import * as fs from 'fs';
import * as path from 'path';

export interface FrontendProps {
  config: Record<string, string>; // vira o /config.json do site
}

export class Frontend extends Construct {
  public readonly distribuicao: cloudfront.Distribution;

  constructor(scope: Construct, id: string, props: FrontendProps) {
    super(scope, id);

    const bucket = new s3.Bucket(this, 'Site', {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true, // permite o `cdk destroy` apagar o bucket com arquivos
    });

    const paraIndex = (httpStatus: number): cloudfront.ErrorResponse => ({
      httpStatus, responseHttpStatus: 200, responsePagePath: '/index.html', ttl: cdk.Duration.seconds(0),
    });

    this.distribuicao = new cloudfront.Distribution(this, 'Cdn', {
      defaultBehavior: {
        origin: origins.S3BucketOrigin.withOriginAccessControl(bucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
      },
      defaultRootObject: 'index.html',
      errorResponses: [paraIndex(403), paraIndex(404)],
      priceClass: cloudfront.PriceClass.PRICE_CLASS_100,
    });

    // Sem build do frontend (ex.: nos testes ou no CI) usamos uma página provisória
    const dist = path.join(__dirname, '../../frontend/dist');
    const site = fs.existsSync(dist)
      ? s3deploy.Source.asset(dist)
      : s3deploy.Source.data('index.html', '<p>Rode <code>npm run build</code> em frontend/</p>');

    new s3deploy.BucketDeployment(this, 'Publicacao', {
      destinationBucket: bucket,
      sources: [site, s3deploy.Source.jsonData('config.json', props.config)],
      distribution: this.distribuicao,
      distributionPaths: ['/*'],
      logGroup: new logs.LogGroup(this, 'PublicacaoLogs', {
        retention: logs.RetentionDays.ONE_WEEK,
        removalPolicy: cdk.RemovalPolicy.DESTROY,
      }),
    });
  }
}
```

### Código (na stack principal, depois da API)
```typescript
import { Frontend } from './constructs/frontend';

const frontend = new Frontend(this, 'Frontend', {
  config: {
    modo: 'aws',
    userPoolId: autenticacao.userPool.userPoolId,
    userPoolClientId: autenticacao.userPoolClient.userPoolClientId,
    apiUrl: api.httpApi.apiEndpoint,
  },
});

new cdk.CfnOutput(this, 'SiteUrl', {
  value: `https://${frontend.distribuicao.distributionDomainName}`,
});
```

> `Source.jsonData` aceita valores que só existem no deploy (como o id do User Pool). O CDK resolve esses valores na hora de gravar o arquivo.

### Código (teste, `test/frontend.test.ts`)
```typescript
import * as cdk from 'aws-cdk-lib/core';
import { Template, Match } from 'aws-cdk-lib/assertions';
import { ServerlessMarketplaceStack } from '../lib/serverless-marketplace-stack';

const template = Template.fromStack(new ServerlessMarketplaceStack(new cdk.App(), 'Teste'));

test('bucket do site é privado', () => {
  template.hasResourceProperties('AWS::S3::Bucket', {
    PublicAccessBlockConfiguration: {
      BlockPublicAcls: true, BlockPublicPolicy: true, IgnorePublicAcls: true, RestrictPublicBuckets: true,
    },
  });
});

test('CloudFront força HTTPS e usa a classe de preço mais barata', () => {
  template.hasResourceProperties('AWS::CloudFront::Distribution', {
    DistributionConfig: Match.objectLike({
      PriceClass: 'PriceClass_100',
      DefaultCacheBehavior: Match.objectLike({ ViewerProtocolPolicy: 'redirect-to-https' }),
    }),
  });
});
```

---

## Passo G: Publicar 🔒 conta
```bash
cd frontend && npm run build && cd ..
npx cdk deploy
```
Abra o `SiteUrl` do output. A primeira criação do CloudFront leva alguns minutos. Faça o fluxo completo: cadastrar como vendedor → código do e-mail → entrar → criar produto → ver no catálogo.

> Sempre que mudar o frontend: `npm run build` dentro de `frontend/`, depois `npx cdk deploy` na raiz.
