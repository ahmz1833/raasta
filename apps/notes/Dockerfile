FROM node:24-alpine AS build
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
RUN npm install -g "$(node -p 'require("./package.json").packageManager')"
COPY packages/ packages/
COPY apps/notes/ apps/notes/
RUN --mount=type=cache,target=/pnpm/store \
    pnpm --filter @raasta/notes... install --frozen-lockfile --store-dir=/pnpm/store
RUN pnpm --filter @raasta/notes build

FROM nginx:alpine
COPY --from=build /app/apps/notes/dist /usr/share/nginx/html
