# Ejecuta opencv_bordes.py dentro del contenedor de OpenVINO (diapositivas 14 y 15).
# El proyecto se monta en /app: el resultado aparece en VML\resultados.
docker run --rm -u root `
    -v "${PSScriptRoot}:/app" -w /app `
    openvino/ubuntu24_dev:latest `
    bash -c "pip install -q opencv-python-headless && python3 opencv_bordes.py"

if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
