FROM node:24-bookworm-slim AS source
WORKDIR /workspace
COPY . .

FROM source AS backend-build
RUN npm ci --workspace @ridemate/bff --include-workspace-root=false
RUN npm run build:backend
RUN npm ci --omit=dev --workspace @ridemate/bff --include-workspace-root=false

FROM node:24-bookworm-slim AS backend
WORKDIR /workspace/apps/bff
ENV NODE_ENV=production
RUN install -d -o node -g node /data
COPY --from=backend-build /workspace/node_modules /workspace/node_modules
COPY --from=backend-build /workspace/apps/bff/package.json ./package.json
COPY --from=backend-build /workspace/apps/bff/dist ./dist
USER node
EXPOSE 4000
CMD ["node", "dist/index.js"]

FROM source AS web-build
RUN npm ci
ARG EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY
ARG EXPO_PUBLIC_GOOGLE_MAPS_WEB_MAP_ID
ENV EXPO_PUBLIC_API_URL=same-origin \
    EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY=${EXPO_PUBLIC_GOOGLE_MAPS_WEB_API_KEY} \
    EXPO_PUBLIC_GOOGLE_MAPS_WEB_MAP_ID=${EXPO_PUBLIC_GOOGLE_MAPS_WEB_MAP_ID} \
    CI=1 \
    EXPO_OFFLINE=1
RUN npm run build:web

FROM nginx:1.28-alpine AS web
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=web-build /workspace/apps/mobile/dist /usr/share/nginx/html
