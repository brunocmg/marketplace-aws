# Serverless Marketplace on AWS

**English** · [Português](README.pt-BR.md)

![AWS CDK](https://img.shields.io/badge/AWS%20CDK-TypeScript-232F3E?logo=amazonwebservices) ![Terraform](https://img.shields.io/badge/Terraform-ECS%20%2B%20RDS-7B42BC?logo=terraform) ![React](https://img.shields.io/badge/React-Vite%20%2B%20Amplify-61DAFB?logo=react) ![License: MIT](https://img.shields.io/badge/License-MIT-green)

A full marketplace built **100% serverless on AWS** and written as code with the **AWS CDK in TypeScript**. Customers and sellers sign up, sellers publish products with photos, and customers fill a cart and place orders. Payment is **processed asynchronously** through a queue, and the customer gets an e-mail when the order is approved.

It was built by following the study guide of the **AWS Student Builder Group at UNIFACS (AWS SBG UNIFACS)**. Everything was designed to stay in the **AWS Free Tier**: the stack was deployed, tested and recorded, then destroyed, so the project costs **zero** today.

![An order goes from PENDING to APPROVED in "My orders"](docs/images/order-flow.gif)

*An order placed in the cart shows up as `PENDING` and becomes `APPROVED` after the payment runs in the background.*

![Serverless architecture](docs/images/architecture.png)

## Contents

- [What it does](#what-it-does)
- [How an order flows](#how-an-order-flows)
- [How it was tested](#how-it-was-tested)
- [The original guide](#the-original-guide)
- [Additions beyond the guide](#additions-beyond-the-guide)
- [Cost and security](#cost-and-security)
- [What I would do differently in production](#what-i-would-do-differently-in-production)
- [Tech stack and project structure](#tech-stack-and-project-structure)
- [Run it yourself](#run-it-yourself)
- [Credits and license](#credits-and-license)

## What it does

- **Sign up and sign in** with Amazon Cognito. Each user is placed in the `customer` or `seller` group automatically after confirming the e-mail.
- **Sellers** publish products (6 fixed categories) and upload a photo straight to S3 with a presigned POST (images only, up to 2 MB).
- **Everyone** browses the showcase with category and seller filters, pagination and a product detail view. Visitors see "Sign in to buy".
- **Customers** manage a cart, place an order and follow its status in "My orders".
- **Payment** is simulated by a Lambda that reads the orders queue and moves the order from `PENDING` to `APPROVED`.
- **E-mail** "Your order was approved!" goes only to the customer who placed the order.
- **Monitoring:** a CloudWatch dashboard (Lambda, DynamoDB, SQS), an alarm when a message reaches the dead-letter queue and AWS Budgets alerts.

![Product showcase with 12 products in 6 categories](docs/images/showcase.png)

## How an order flows

1. The customer clicks **Place order**. The request goes through CloudFront (`/api/*`) to the HTTP API, which checks the Cognito token.
2. The `CreateOrder` Lambda reads the **current price** of each product, then saves the order as `PENDING` and empties the cart in **one DynamoDB transaction** (all or nothing).
3. It sends an "order created" message to **SQS** and answers right away: the customer doesn't wait for the payment.
4. `ProcessPayment` is triggered by the queue (event source mapping, one message at a time) and simulates the payment.
5. The order becomes `APPROVED` in DynamoDB (idempotent: a retry never approves twice).
6. A message goes to **SNS**, which e-mails only that customer (subscription filter by `userId`).

If a message fails 3 times, it moves to a **dead-letter queue** and a CloudWatch alarm sends an e-mail.

<img src="docs/images/order-email.png" alt="E-mail: Your order was approved!" width="500">

Products, carts and orders all live in **one DynamoDB table** (single-table design): the key prefix says what each item is.

![DynamoDB single table with SELLER#/PRODUCT# and USER#/ORDER# items](docs/images/dynamodb-single-table.png)

The `marketplace` dashboard during the tests. The red widget is the DLQ alarm firing on purpose (see below).

![CloudWatch dashboard: Lambda, DynamoDB, SQS and the DLQ alarm](docs/images/dashboard.png)

## How it was tested

Everything was deployed to a real AWS account and tested by hand, scenario by scenario, before being destroyed. Some results worth mentioning:

- **Upload limit enforced by S3 itself:** a photo over 2 MB sent straight to S3, bypassing the site, was rejected by the signed policy (`EntityTooLarge`).
- **The server sets the price:** an order sent straight to the API, without the site, used the price stored in DynamoDB, never a price from the client.
- **Failure path:** a message that kept failing was retried 3 times, one minute apart (visibility timeout), moved to the DLQ, fired the alarm and sent the e-mail.
- **Queue as a buffer:** with the payment trigger switched off, the order stayed `PENDING` with its message waiting in the queue; switching it back on approved it.
- **Privacy of e-mails:** with two customers, each one received only their own order (SNS filter by `userId`).
- **Least privilege:** with its IAM policy removed, the post-confirmation Lambda got `AccessDeniedException`; with the policy back, the new user landed in the `seller` group.

## The original guide

The guide ([English translation](docs/guide/official-guide.pdf) · [original in Portuguese](docs/guide/guia-oficial.pdf)) lists what to build, phase by phase. This is how each item became code:

| Phase | What the guide asks | How it was built |
|---|---|---|
| **0 · Foundations** | IAM user with least privilege, CDK skeleton, $1 and $5 budgets, billing alarm | Dev IAM user with MFA (root protected with MFA and kept out of daily use), one execution role per Lambda with only the actions it needs, `BillingGuard` stack deployed **first** |
| **1 · Identity and frontend** | Cognito with customer/seller groups, static site on S3 behind CloudFront with OAC, sign-in with Amplify | `Auth` construct with a post-confirmation Lambda; private bucket + CloudFront with Origin Access Control; React (Vite) app with Amplify |
| **2 · Catalog** | Single-table DynamoDB with a category GSI, image bucket with presigned uploads, HTTP API with Cognito authorizer, showcase and seller screens | Table `Marketplace` (`PK`/`SK`) + `CategoryIndex`; private image bucket; `GET /products`, `POST /products`, `POST /products/{productId}/image` |
| **3 · Cart and orders** | Cart and orders in the same table, status GSI, orders Lambda that saves `PENDING` and publishes to SQS, checkout screen | `USER#` / `CART#` / `ORDER#` items, `StatusIndex` (`status` + `createdAt`), `POST /orders`, checkout screen |
| **4 · Async processing** | SQS, consumer Lambda that simulates payment and sets `APPROVED`, SNS e-mail | Queue `marketplace-orders`, `ProcessPayment` Lambda, topic `marketplace-order-approved` |
| **5 · Distribution and observability** | CloudFront (optionally in front of the API too), Route 53 domain, CloudWatch dashboard | The optional part was done: site, photos and API on one CloudFront address. Route 53 is **coded but switched off** (`-c domain=...`) to keep the cost at zero. Dashboard `marketplace` with 7 widgets |
| **6 · Bonus** | Second environment with Terraform: ECS/Fargate in a public subnet (no NAT) and Single-AZ RDS, recorded and then destroyed | `terraform/`: VPC with 2 public subnets, Fargate task with a public IP, RDS PostgreSQL 17 with the password managed in Secrets Manager. Applied for a few hours, tested and destroyed |

![Phase 6 architecture](docs/images/architecture-phase6.png)

<img src="docs/images/phase6-health.png" alt="curl /health answering with PostgreSQL 17.9" width="500">

*The Fargate container answering `/health` with the RDS PostgreSQL version, then listing products from the database.*

## Additions beyond the guide

The guide says *what* to build. These are the extras I added, each for a concrete reason:

| Addition | Why |
|---|---|
| **Two fixes to the guide's code** | The post-confirmation Lambda was never attached to Cognito, and it read `custom:perfil` while the attribute created was `custom:role`. Without these fixes, sign-up wouldn't assign groups. |
| **Checkout safety** | The order uses the product's current price (never the browser's), and saving the order + emptying the cart is one transaction, so a double click returns `409` instead of a duplicate order. |
| **Cart stored in the table** with `GET /cart`, `PUT /cart/{productId}`, `DELETE /cart/{productId}` | The guide models `CART#` items but has no cart routes. Limits (20 products, 10 units each) keep the checkout within one DynamoDB transaction. |
| **"My orders"** (`GET /orders` + screen) | Makes the asynchronous processing visible: the order shows `PENDING` and then `APPROVED`. |
| **Per-customer e-mail** | Each customer is subscribed to the SNS topic at sign-up with a filter by `userId`, so nobody receives other people's orders. |
| **Dead-letter queue + alarm** | A broken message stops after 3 attempts instead of retrying for days, and the alarm e-mails me when it happens. |
| **Photos served by CloudFront** (`products/*`, OAC) | The image bucket stays private and the photos get HTTPS and caching. |
| **Upload limits** | Presigned POST accepts only images up to 2 MB, and S3 rejects anything else. |
| **API throttling (10 req/s), CORS and fixed categories** | Throttling caps the cost of a pay-per-request API; CORS allows local development; fixed categories keep the filter reliable. |
| **`autoDeleteObjects` on the buckets** | Lets `cdk destroy` remove buckets that still have files, which is essential for a deploy-test-destroy project. |
| **Container API for Phase 6** | The guide doesn't say what the container runs. A small Node.js API reading products from PostgreSQL shows the network, the container and the database working together. |
| **Architecture diagrams** | Source in [`docs/images/architecture.drawio`](docs/images/architecture.drawio). |

## Cost and security

- **Free Tier by design:** Lambda, DynamoDB **provisioned** at 5/5 for the table and each GSI (15 of the 25 free RCU/WCU), SQS, SNS, Cognito and CloudFront. No NAT Gateway and no always-on servers.
- **Guarded from day one:** the `BillingGuard` stack ($1 and $5 budgets + `EstimatedCharges` alarm) was the first thing deployed. After the tests, everything was destroyed.

  ![AWS Budgets: $1 and $5 budgets, $0.00 used](docs/images/budgets.png)

- **Paid items stay off:** the Route 53 domain code only runs with `-c domain=...`, which is never used. Phase 6 (RDS, Fargate, Secrets Manager) lived for a few hours and was destroyed the same day.
- **Least privilege:** every Lambda has its own role with only the DynamoDB/S3/SQS/SNS actions it uses, and the ECS execution role can only pull its own image, read its own secret and write its own logs.
- **Nothing public that doesn't need to be:** both buckets are private behind CloudFront with OAC; sellers upload with a short-lived presigned POST and never get credentials; the database has no public IP and only accepts the container's security group.
- **Authorization twice:** the API Gateway authorizer validates the token, and each Lambda checks the user's group (`403` for the wrong role).
- **No secrets in the repo:** e-mails and account IDs come in as CDK context (`-c alertEmail=...`), and the database password is generated by RDS and read by ECS from Secrets Manager.

## What I would do differently in production

- **Catalog listing:** the "all products" view uses a paginated `Scan` (fine for a demo). In production it would be a dedicated GSI.
- **Order → queue consistency:** if sending to SQS fails after the transaction, the order stays `PENDING`. DynamoDB Streams or the outbox pattern would fix that.
- **E-mails:** SES instead of SNS, so customers don't need to confirm a subscription.
- **Real payments:** e.g. Stripe in test mode with a webhook. Only the payment Lambda would change, because the queue already isolates it.
- **Phase 6:** an Application Load Balancer with HTTPS and tasks in private subnets, instead of a public IP on port 8080.
- **Automated tests and CI/CD:** left out on purpose to keep this a focused study project. They would be the next step.

## Tech stack and project structure

**AWS:** CDK (TypeScript), Lambda (Node.js 22), API Gateway HTTP API, DynamoDB, S3, CloudFront, Cognito, SQS, SNS, CloudWatch, AWS Budgets, IAM · **Phase 6:** Terraform, VPC, ECS Fargate, ECR, RDS PostgreSQL, Secrets Manager · **Frontend:** React, Vite, AWS Amplify · **Container:** Node.js, Docker.

```
bin/            CDK entry point: BillingGuard and ServerlessMarketplace stacks
lib/            stacks and constructs (auth, frontend, database, images, api, queue, payment, notifications, monitoring, domain)
lambda/         one folder per Lambda + shared helpers
frontend/       React app (showcase, seller form, cart, my orders)
terraform/      Phase 6: network, database, container (ECS)
container/      Phase 6: Node.js API run by ECS
docs/guide/     the study guide (original in Portuguese + English translation)
docs/images/    diagrams (draw.io source) and media
```

## Run it yourself

> ⚠️ This creates real resources in your AWS account. Most of them are in the Free Tier, but check your own account and **destroy everything at the end**.

Requirements: Node.js 22, AWS CLI with a profile, and AWS CDK (`npx cdk`).

```bash
npm ci
npx cdk synth                                    # generates CloudFormation, no account needed
npx cdk bootstrap                                # once per account/region
npx cdk deploy BillingGuard -c alertEmail=you@example.com
npx cdk deploy ServerlessMarketplace -c alertEmail=you@example.com
```

Then publish the site with the stack outputs:

```bash
cp frontend/.env.example frontend/.env           # fill in UserPoolId and UserPoolClientId
cd frontend && npm ci && npm run build
aws s3 sync dist s3://<SiteBucketName> --delete  # open <SiteUrl>
```

Clean up:

```bash
npx cdk destroy ServerlessMarketplace -c alertEmail=you@example.com
# also delete the retained /aws/lambda/ServerlessMarketplace* log groups
```

Phase 6 (RDS and Fargate are **paid by the hour**, so destroy right after the demo). Requires Terraform and Docker:

```bash
cd terraform
terraform init
terraform apply -target=aws_ecr_repository.app   # 1) the image repository first: the service needs the image
REPO=$(terraform output -raw ecr_repository_url)
aws ecr get-login-password | docker login --username AWS --password-stdin "${REPO%%/*}"
docker build --platform linux/amd64 -t "$REPO:latest" ../container
docker push "$REPO:latest"
terraform apply                                    # 2) everything else; RDS takes 5 to 10 minutes
# public IP of the container (changes with every new task)
TASK=$(aws ecs list-tasks --cluster marketplace --service-name marketplace-app --query 'taskArns[0]' --output text)
ENI=$(aws ecs describe-tasks --cluster marketplace --tasks "$TASK" --query "tasks[0].attachments[0].details[?name=='networkInterfaceId'].value" --output text)
IP=$(aws ec2 describe-network-interfaces --network-interface-ids "$ENI" --query 'NetworkInterfaces[0].Association.PublicIp' --output text)
curl "http://$IP:8080/health"
terraform destroy                                  # 3) right after the demo
```

## Credits and license

- Study guide provided by the **AWS Student Builder Group at UNIFACS (AWS SBG UNIFACS)**. The guide is theirs and isn't covered by this repository's license.
- Code under the [MIT License](LICENSE).

