FROM node:24-alpine
WORKDIR /app
COPY server.cjs Multiplayer.html index.html camp.ogg battle.ogg boss.ogg ./
RUN node --check server.cjs
ENV HOST=0.0.0.0
USER node
CMD ["node", "server.cjs"]
