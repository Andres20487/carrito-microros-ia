# Servicio de visión (OpenRouter). La clave OPENROUTER_API_KEY llega por variable de entorno, nunca va en la imagen.
FROM python:3.11-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1
COPY requirements-docker.txt .
RUN pip install --no-cache-dir -r requirements-docker.txt
COPY app.py openrouter_vision.py muestras.py opencv_bordes.py ./
COPY interfaz ./interfaz
EXPOSE 7860
# "vml" es el nombre del servicio en docker-compose.yml: así lo llama el backend
CMD ["python", "app.py", "--no-abrir", "--permitir", "vml"]
