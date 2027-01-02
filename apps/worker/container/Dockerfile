# syntax=docker/dockerfile:1.7
# LEFA 작업 워커 컨테이너 (Cloudflare Containers = linux/amd64).
# 빌드 컨텍스트는 scripts/worker-image-context.sh 가 모은 폴더예요 (lefa 일부 + litor 소스). 설명: docs/cloudflare-worker-container.md
ARG NODE_IMAGE=node:24-bookworm-slim
ARG RUST_IMAGE=rust:1-bookworm

# 1) 변환기: litor-pack 리눅스 빌드 (wgpu는 링크만 되고 GPU는 안 써요 — 변환은 CPU로만 돌아요)
FROM --platform=linux/amd64 ${RUST_IMAGE} AS litor-pack
WORKDIR /litor
COPY litor/ ./
RUN --mount=type=cache,target=/usr/local/cargo/registry --mount=type=cache,target=/usr/local/cargo/git --mount=type=cache,target=/litor/target \
    cargo build --release --locked -p litor_pack --bin litor-pack \
 && install -D target/release/litor-pack /out/litor-pack

# 2) LDraw 부품 라이브러리 (공식판. 배포할 때의 최신판이 실려요). 변환에 필요한 parts · p · LDConfig만 남겨요 (models는 시드용이라 뺀다)
FROM --platform=linux/amd64 debian:bookworm-slim AS ldraw
ARG LDRAW_URL=https://library.ldraw.org/library/updates/complete.zip
RUN apt-get update && apt-get install -y --no-install-recommends unzip && rm -rf /var/lib/apt/lists/*
# RUN curl은 한 번 받은 파일이 캐시에 남아 옛 라이브러리가 계속 실려요. ADD는 빌드할 때마다 서버의 파일이 바뀌었는지 보고 다시 받아요
ADD ${LDRAW_URL} /tmp/complete.zip
RUN unzip -q /tmp/complete.zip -d /tmp/x && test -f /tmp/x/ldraw/LDConfig.ldr \
 && mkdir -p /out/ldraw && mv /tmp/x/ldraw/parts /tmp/x/ldraw/p /out/ldraw/ && cp /tmp/x/ldraw/LDConfig.ldr /tmp/x/ldraw/CAlicense.txt /out/ldraw/ && rm -rf /tmp/x /tmp/complete.zip

# 3) Node 의존성 (워커 + API 코드가 쓰는 패키지만. 웹 · Ultima는 들어오지 않아요)
FROM --platform=linux/amd64 ${NODE_IMAGE} AS deps
RUN npm install -g pnpm@11.15.1 --silent
WORKDIR /app
COPY lefa/package.json lefa/pnpm-lock.yaml lefa/pnpm-workspace.yaml ./
COPY lefa/apps/api/package.json apps/api/
COPY lefa/apps/web/package.json apps/web/
COPY lefa/apps/jobs-runner/package.json apps/jobs-runner/
COPY lefa/apps/worker/package.json apps/worker/
COPY lefa/packages/db/package.json packages/db/
COPY lefa/packages/pipeline/package.json packages/pipeline/
COPY lefa/packages/model-package/package.json packages/model-package/
COPY lefa/packages/viewer/package.json packages/viewer/
RUN --mount=type=cache,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile --filter '@lefa/worker...' --filter '@lefa/api...'
# API의 devDependencies(wrangler · vitest …)는 워커가 쓰지 않는다 — 큰 바이너리(workerd 등)만 덜어 낸다. tsx · fflate는 개발 의존성으로 선언돼 있어 남긴다
RUN cd node_modules/.pnpm && rm -rf workerd@* @cloudflare+workerd-* miniflare@* wrangler@* vitest@* @vitest+* @rolldown+* rolldown@* vite@* playwright* prettier@*

# 4) 실행 이미지
FROM --platform=linux/amd64 ${NODE_IMAGE}
ENV NODE_ENV=production LEFA_ENV=production \
    LDRAW_DIR=/opt/ldraw LITOR_PACK_BIN=/usr/local/bin/litor-pack LITOR_NO_SCAN_CACHE=1 \
    STORAGE_DRIVER=s3 PORT=8080 TMPDIR=/tmp
COPY --from=litor-pack /out/litor-pack /usr/local/bin/litor-pack
COPY --from=ldraw /out/ldraw /opt/ldraw
WORKDIR /app
COPY --from=deps /app/ ./
COPY lefa/apps/api/src apps/api/src
COPY lefa/apps/worker/src apps/worker/src
COPY lefa/apps/worker/tsconfig.json apps/worker/
COPY lefa/apps/api/tsconfig.json apps/api/
COPY lefa/tsconfig.base.json ./
COPY lefa/packages/db packages/db
COPY lefa/packages/pipeline packages/pipeline
COPY lefa/packages/model-package packages/model-package
RUN chown -R node:node /app
USER node
WORKDIR /app/apps/worker
EXPOSE 8080
# 컨테이너 진입점: 깨우기 · 상태 확인 HTTP + 표가 빌 때까지 처리 (src/container.ts). Node 방식(src/main.ts)은 그대로예요
CMD ["node_modules/.bin/tsx", "src/container.ts"]
