FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json server.js api.js familia.js db.js sorteio.js ./
ENV DB_PATH=/data/familia.sqlite
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 3000
CMD ["node", "server.js"]
