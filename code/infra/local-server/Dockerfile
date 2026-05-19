FROM node:25-alpine

WORKDIR /srv/liner31-crm
ENV NODE_ENV=production

RUN apk add --no-cache postgresql-client

COPY package.json package-lock.json ./
COPY apps ./apps
COPY packages ./packages
COPY db ./db
COPY tools ./tools

RUN npm ci --omit=dev && npm cache clean --force

CMD ["node", "apps/api/src/index.ts"]
