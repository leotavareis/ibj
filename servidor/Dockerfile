# API do site da IBJ. O contexto do build é a raiz do projeto:
#   docker compose -f servidor/docker-compose.yml up -d --build
FROM node:22-alpine
WORKDIR /site
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY api ./api
COPY servidor ./servidor
USER node
EXPOSE 3000
CMD ["node", "servidor/server.js"]
