# syntax=docker/dockerfile:1

# The context and prompts folders of the repository are named build contexts,
# so the image carries the context and prompts of its own commit. Build it from
# the repository root:
#   docker build --build-context context=context --build-context prompts=prompts analytics-reporting-mcp

ARG NODE_IMAGE=node:26-alpine

# The output is plain JavaScript, so every stage but the last runs on the
# build machine's platform and no emulation is needed for a multi-arch image.
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS production-dependencies
WORKDIR /app
ARG VERSION=0.0.0-dev
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts \
  && npm pkg set version="${VERSION}"

FROM ${NODE_IMAGE}
ARG VERSION=0.0.0-dev
LABEL org.opencontainers.image.source="https://github.com/interledger/analytics-reports" \
      org.opencontainers.image.description="MCP server that turns a site's Umami analytics into a checked, tagged PDF report, and serves the prompts and context the agent needs." \
      org.opencontainers.image.version="${VERSION}"
# Chromium prints the report PDF (renderReport; renderer.browserPath defaults
# to /usr/bin/chromium). DejaVu covers the glyphs the bundled Poppins lacks,
# such as ▲ and ▼.
RUN apk add --no-cache chromium font-dejavu
ENV NODE_ENV=production \
    CONFIG_FILE=/etc/analytics-reporting-mcp/config/config.yaml \
    SECRETS_FILE=/etc/analytics-reporting-mcp/secrets/secrets.yaml
WORKDIR /app
COPY --from=production-dependencies /app/package.json ./
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY assets ./assets
COPY --from=context . ./context
COPY --from=prompts . ./prompts
USER 1337:1337
EXPOSE 3000
CMD ["node", "dist/main.js"]
