# Imagen carrito-frontend: la app Vue compilada, servida por nginx (ver nginx.conf).
#
# Antes de construirla, compila la app en el PC:
#   npm run build          (crea la carpeta dist/)
#   docker compose build frontend
#
# Se compila fuera de Docker porque, con la red de prueba, `npm ci` dentro del contenedor fallaba
# siempre ("npm error Exit handler never called") al bajar las más de mil dependencias de Vue CLI.
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY dist /usr/share/nginx/html
EXPOSE 80
