# Fase 9: Domínio próprio (Route 53 + ACM): documentado, não implantado

> **Esta fase custa dinheiro**, então o código fica pronto, mas **desligado por padrão**. Sem o contexto `dominio`, a stack ignora tudo o que está aqui, e o site continua em `xxxx.cloudfront.net`. No README final, isso aparece como "implementado, não implantado por custo".

| Item | Custo |
|---|---|
| Registro do domínio | `.com` ≈ US$ 13–15/ano no Route 53; `.com.br` ≈ R$ 40/ano no Registro.br |
| Hosted zone no Route 53 | US$ 0,50/mês por zona (não tem free tier) |
| Certificado HTTPS (ACM) | grátis |
| Consultas DNS | US$ 0,40 por milhão (desprezível) |

---

## Passo A: Certificado e zona DNS

### O que estamos usando e o motivo
- **Route 53 hosted zone:** é onde ficam os registros DNS do domínio. Ela é criada quando você registra o domínio na AWS, ou à mão, se o domínio for de outro registrador.
- **ACM (Certificate Manager):** emite o certificado HTTPS de graça. A validação por DNS é automática quando a zona está no Route 53.
- **O certificado do CloudFront precisa estar em `us-east-1`**, independentemente da região da stack. Por isso esta fase exige a stack em `us-east-1` (é o jeito mais simples).
- `HostedZone.fromLookup` consulta a conta durante o `synth`, então a stack **precisa de `env`** (conta e região). É a única fase que tira o "funciona sem credenciais".

### Código (`lib/constructs/dominio.ts`)
```typescript
import * as route53 from 'aws-cdk-lib/aws-route53';
import * as targets from 'aws-cdk-lib/aws-route53-targets';
import * as acm from 'aws-cdk-lib/aws-certificatemanager';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import { Construct } from 'constructs';

export interface DominioProps {
  dominio: string; // ex.: meumarketplace.com.br
}

export class Dominio extends Construct {
  public readonly zona: route53.IHostedZone;
  public readonly certificado: acm.Certificate;

  constructor(scope: Construct, id: string, props: DominioProps) {
    super(scope, id);

    this.zona = route53.HostedZone.fromLookup(this, 'Zona', { domainName: props.dominio });

    this.certificado = new acm.Certificate(this, 'Certificado', {
      domainName: props.dominio,
      subjectAlternativeNames: [`www.${props.dominio}`],
      validation: acm.CertificateValidation.fromDns(this.zona),
    });
  }

  apontarPara(distribuicao: cloudfront.IDistribution, nomes: string[]) {
    nomes.forEach((nome, i) => {
      const alvo = route53.RecordTarget.fromAlias(new targets.CloudFrontTarget(distribuicao));
      new route53.ARecord(this, `A${i}`, { zone: this.zona, recordName: nome, target: alvo });
      new route53.AaaaRecord(this, `Aaaa${i}`, { zone: this.zona, recordName: nome, target: alvo });
    });
  }
}
```

---

## Passo B: Ligar ao CloudFront (só se houver domínio)

### Código (`lib/constructs/frontend.ts`, alterações)
```typescript
import * as acm from 'aws-cdk-lib/aws-certificatemanager';

export interface FrontendProps {
  config: Record<string, string>;
  dominios?: string[];              // NOVO
  certificado?: acm.ICertificate;   // NOVO
}

// dentro do new cloudfront.Distribution(...):
domainNames: props.dominios,
certificate: props.certificado,
```

### Código (na stack principal, **antes** do `new Frontend(...)`)
```typescript
import { Dominio } from './constructs/dominio';

const nomeDominio: string | undefined = this.node.tryGetContext('dominio');
const dominio = nomeDominio ? new Dominio(this, 'Dominio', { dominio: nomeDominio }) : undefined;

const frontend = new Frontend(this, 'Frontend', {
  config: { /* ... igual à Fase 4 ... */ },
  dominios: nomeDominio ? [nomeDominio, `www.${nomeDominio}`] : undefined,
  certificado: dominio?.certificado,
});

dominio?.apontarPara(frontend.distribuicao, ['', 'www']);
```

### Código (`bin/serverless-marketplace.ts`, só para esta fase)
```typescript
const usarDominio = Boolean(app.node.tryGetContext('dominio'));

new ServerlessMarketplaceStack(app, 'ServerlessMarketplace', {
  // fromLookup exige conta/região conhecidas; o certificado do CloudFront exige us-east-1
  env: usarDominio
    ? { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'us-east-1' }
    : undefined,
});
```

---

## Passo C: Teste (sem domínio, nada muda)

### Código (`test/dominio.test.ts`)
```typescript
import * as cdk from 'aws-cdk-lib/core';
import { Template } from 'aws-cdk-lib/assertions';
import { ServerlessMarketplaceStack } from '../lib/serverless-marketplace-stack';

test('sem contexto "dominio" não cria nada pago do Route 53', () => {
  const template = Template.fromStack(new ServerlessMarketplaceStack(new cdk.App(), 'Teste'));
  template.resourceCountIs('AWS::Route53::RecordSet', 0);
  template.resourceCountIs('AWS::CertificateManager::Certificate', 0);
});
```

---

## Passo D: Se um dia quiser ligar 🔒 conta 💲 pago
```bash
npx cdk deploy -c dominio=meumarketplace.com.br
```
**Alternativa mais barata:** compre o domínio no Registro.br e use o DNS gratuito de lá, ou o da Cloudflare, em vez do Route 53. Você cria o certificado no ACM e faz a validação com um registro CNAME no seu provedor de DNS. Depois aponta um CNAME para `xxxx.cloudfront.net`. Isso elimina os US$ 0,50/mês da hosted zone, mas o domínio continua pago.
