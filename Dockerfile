# The game plus the room the two of them play in. No dependencies to install.
FROM node:22-alpine
WORKDIR /app
COPY server.mjs ./
COPY game ./game
COPY docs ./docs
ENV PORT=8080
EXPOSE 8080
CMD ["node", "server.mjs"]
