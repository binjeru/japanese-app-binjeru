FROM oven/bun:1-alpine
WORKDIR /app
COPY . .
ENV PORT=8080 DB_PATH=/data/binjeru.sqlite
EXPOSE 8080
CMD ["bun", "server/server.js"]
