# Build stage: install dependencies
FROM dhi.io/node:26-alpine3.24-dev AS build
WORKDIR /app

# Copy everything, so that it uses local dependencies
COPY . .
RUN corepack enable && pnpm ci
# Build all packages, then extract the trifid package with only its production
# dependencies (the workspace packages it depends on are copied in, as published)
RUN pnpm run build \
  && pnpm --filter trifid deploy --prod /out \
  && chmod +x /out/dist/server.js

# Runtime stage
FROM dhi.io/node:26-alpine3.24 AS runtime

EXPOSE 8080

# Configure some default values
ENV TRIFID_CONFIG="instances/docker-sparql/config.yaml"

# Some default values for the 'docker-fetch' instance
ENV FETCH_HANDLER_FILE="https://raw.githubusercontent.com/zazuko/tbbt-ld/master/dist/tbbt.nt"
ENV FETCH_HANDLER_FILE_TYPE="application/n-triples"

WORKDIR /app/packages/trifid/dist

ENTRYPOINT [ "/app/packages/trifid/dist/server.js" ]

COPY --from=build /out/ /app/packages/trifid/
