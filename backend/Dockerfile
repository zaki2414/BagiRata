# syntax=docker/dockerfile:1

# The "runtime" stage is the app itself, used by docker compose. The last stage adds the
# one file AWS Lambda needs on top.
# Debian rather than Alpine because ONNX Runtime ships no musl build.
FROM node:22-slim AS base
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

# Everything including the Prisma CLI. docker compose also runs this stage once, to
# apply database migrations - the final image doesn't need the CLI.
FROM base AS build
# Skips a ~500 MB CUDA download on x64 Linux; the models run on the CPU.
ENV ONNXRUNTIME_NODE_INSTALL=skip
COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --no-audit --no-fund

FROM build AS production-deps
# The Prisma CLI is also an optional peer of @prisma/client, which would keep it here
# without --legacy-peer-deps.
# Then the parts of packages that are never loaded: Prisma's engines for other databases
# and hosts, sharp's WebAssembly fallback, source maps, and the ONNX Runtime binaries of
# every other OS and CPU.
RUN npm prune --omit=dev --legacy-peer-deps --no-audit --no-fund \
  && find node_modules/@prisma/client/runtime -type f ! -name 'library.*' -delete \
  && rm -rf node_modules/@img/sharp-wasm32 \
  && find node_modules -name '*.map' -delete \
  && cd node_modules/onnxruntime-node/bin/napi-v* \
  && rm -rf darwin win32 \
  && find linux -mindepth 1 -maxdepth 1 ! -name "$(node -p process.arch)" -exec rm -rf {} +

FROM base AS runtime
ENV NODE_ENV=production PORT=3001
COPY --from=production-deps /app/node_modules ./node_modules
COPY package.json ./
COPY models ./models
COPY src ./src
USER node
EXPOSE 3001
HEALTHCHECK --interval=10s --timeout=3s --start-period=15s \
  CMD ["node", "-e", "fetch(`http://localhost:${process.env.PORT}/health`).then((r) => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "src/index.js"]

# Lets the plain Express server run on Lambda unchanged, by turning each Lambda event
# into a normal HTTP request. Its own stage because AWS's registry limits anonymous
# downloads, which made CI fail now and then for a file it doesn't use.
FROM runtime AS lambda
COPY --from=public.ecr.aws/awsguru/aws-lambda-adapter:1.1.0 /lambda-adapter /opt/extensions/lambda-adapter
# ASYNC_INIT keeps a slow start from failing: Lambda allows only 10 seconds for it.
ENV AWS_LWA_READINESS_CHECK_PATH=/health AWS_LWA_ASYNC_INIT=true
