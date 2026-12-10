# Imagen carrito-flask: estadísticas de recorridos (SQLite). La base queda en /datos (montar un volumen).
FROM python:3.11-slim
WORKDIR /app

COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt

COPY app.py ./
RUN mkdir /datos

ENV FLASK_HOST=0.0.0.0 FLASK_PORT=5000 FLASK_DEBUG=0 FLASK_DB_PATH=/datos/recorridos.db
EXPOSE 5000
VOLUME /datos
CMD ["python", "app.py"]
