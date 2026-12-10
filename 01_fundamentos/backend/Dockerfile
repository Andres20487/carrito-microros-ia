# Imagen carrito-backend: API Node/Express (robots, plano, carrito, visión, OmniVLA).
# Las claves NO van en la imagen: se pasan como variables de entorno (docker-compose las lee de los .env).
FROM node:22-alpine
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY *.js ./

ENV NODE_ENV=production PORT=3000
EXPOSE 3000
USER node
CMD ["node", "server.js"]
