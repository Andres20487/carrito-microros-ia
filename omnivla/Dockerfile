# OmniVLA-edge en CPU, con los pesos (omnivla-edge ~415 MB y CLIP ViT-B/32 ~338 MB) dentro de la imagen
FROM python:3.11-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1
RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*
COPY requirements-docker.txt .
RUN pip install --no-cache-dir -r requirements-docker.txt
COPY upstream/inference ./upstream/inference
COPY modelos ./modelos
COPY modelo.py servicio.py ./
EXPOSE 7870
# "omnivla" es el nombre del servicio en docker-compose.yml: así lo llama el backend
CMD ["python", "servicio.py", "--dispositivo", "cpu", "--permitir", "omnivla"]
