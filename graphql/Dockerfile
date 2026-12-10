# Imagen carrito-graphql: ejemplos de GraphQL y Apollo Server. Por defecto corre el GraphQL del carrito (07).
# Para otro ejemplo: docker run -p 4002:4002 andres20487/carrito-graphql node 03_libros/index.js
FROM node:22-alpine
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY 01_hola ./01_hola
COPY 02_estudiantes ./02_estudiantes
COPY 03_libros ./03_libros
COPY 04_rick_morty ./04_rick_morty
COPY 05_anime ./05_anime
COPY 06_casa ./06_casa
COPY 07_carrito ./07_carrito

ENV NODE_ENV=production BACKEND_URL=http://backend:3000/api
EXPOSE 4000 4001 4002 4003 4004 4005 4006
USER node
CMD ["node", "07_carrito/index.js"]
