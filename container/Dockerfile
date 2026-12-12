# Phase 6.3a: image for the bonus environment (ECS/Fargate).
# Two stages: the first compiles TypeScript; the second has only what runs.

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.json ./
RUN npm ci
COPY src ./src
RUN npx tsc

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
# AWS certificate bundle, so the app can verify the RDS TLS certificate.
ADD --chmod=644 https://truststore.pki.rds.amazonaws.com/global/global-bundle.pem ./rds-ca.pem
# Do not run as root.
USER node
EXPOSE 8080
CMD ["node", "dist/index.js"]
