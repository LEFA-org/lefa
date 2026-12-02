# LEFA 이미지 — api · web · worker가 같은 이미지에서 명령만 달리 돈다 (docker-compose.yml).
# litor-pack(변환기)은 이미지에 넣지 않는다: 서버에서 Linux용으로 빌드한 것을 마운트한다 (compose의 LITOR_PACK_HOST).
# 변환기가 서버(Ubuntu)와 같은 glibc를 쓰도록 기반도 ubuntu다.
FROM ubuntu:26.04
ENV DEBIAN_FRONTEND=noninteractive
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl git nodejs npm \
 && npm install -g pnpm@11.15.1 && rm -rf /var/lib/apt/lists/*

# 웹은 디자인 시스템을 file:../../../../ultima 로 쓴다. 저장소를 /build/lefa 에 두면 apps/web 에서 네 단계 위는 /ultima
RUN git clone --depth 1 https://github.com/officeshinyujun/ultima.git /ultima && cd /ultima && npm ci && npm run build

WORKDIR /build/lefa
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build

ENV NODE_ENV=production
EXPOSE 3300 3100
