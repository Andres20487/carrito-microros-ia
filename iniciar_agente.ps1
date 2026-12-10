# Inicia el agente micro-ROS (ROS 2 Humble) en Docker escuchando UDP 8888,
# y dentro del mismo contenedor el puente HTTP (puerto 8765) que usa el backend de 01_fundamentos.
# Usa la imagen carrito-agente (ros2/Dockerfile: agente + Pillow para la cámara virtual) y monta la carpeta
# ros2/ encima, para que los cambios en los scripts se usen sin reconstruir la imagen.
# Requiere Docker Desktop abierto. Ejecutar una vez como administrador para crear la regla de firewall.
#
#   .\iniciar_agente.ps1             agente + puente, para los ESP32 reales
#   .\iniciar_agente.ps1 -Simulado   además, el carrito simulado en la casa virtual (sin hardware;
#                                    su cámara virtual queda en http://localhost:8766)
#   -PuertoPuente 8775               si otro programa ya usa el 8765; el backend necesita entonces
#                                    ESP32_URL=http://127.0.0.1:8775 en backend/.env
param([switch]$Simulado, [int]$PuertoPuente = 8765)

$IMAGEN = "andres20487/carrito-agente:latest"

if (-not (Get-NetFirewallRule -DisplayName "micro-ROS UDP" -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName "micro-ROS UDP" -Direction Inbound -Protocol UDP -LocalPort 8888 -Action Allow
}

docker rm -f micro-ros-agent 2>$null | Out-Null

if (Get-NetTCPConnection -LocalPort $PuertoPuente -State Listen -ErrorAction SilentlyContinue) {
    Write-Host "El puerto $PuertoPuente ya lo usa otro programa. Usa otro, por ejemplo: .\iniciar_agente.ps1 -PuertoPuente 8775" -ForegroundColor Red
    Write-Host "y pon ESP32_URL=http://127.0.0.1:8775 en 01_fundamentos\backend\.env" -ForegroundColor Red
    exit 1
}

# La imagen se construye desde ros2/ (la primera vez tarda; después usa la caché y toma segundos)
Write-Host "Preparando la imagen $IMAGEN..."
docker build -q -t $IMAGEN "${PSScriptRoot}\ros2" | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Host "No se pudo construir la imagen del agente. Revisa que Docker Desktop esté abierto." -ForegroundColor Red
    exit 1
}

docker run -d --rm `
    -p 8888:8888/udp `
    -p "${PuertoPuente}:8765" `
    -p 8766:8766 `
    -v "${PSScriptRoot}\ros2:/ros2" `
    -e SIMULADO=$(if ($Simulado) { 1 } else { 0 }) `
    --name micro-ros-agent `
    $IMAGEN `
    udp4 --port 8888 -v4 | Out-Null

# Anuncia la IP del PC para que el carrito con cámara encuentre el agente aunque el hotspot cambie la IP.
# Corre en Windows (no en Docker); si ya había uno de una ejecución anterior, se reemplaza.
Get-CimInstance Win32_Process -Filter "name='python.exe' or name='pythonw.exe'" |
    Where-Object CommandLine -match 'anunciar_agente\.py' |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Process py -ArgumentList "-3.11", "`"${PSScriptRoot}\ros2\anunciar_agente.py`"" -WindowStyle Hidden

Write-Host "Agente micro-ROS en UDP 8888 y puente HTTP en http://localhost:$PuertoPuente"
Write-Host "Anunciando el agente en la red (UDP 8889) para que el carrito lo encuentre solo"
if ($Simulado) {
    Write-Host "Carrito SIMULADO en la casa virtual (cámara en http://localhost:8766/foto). No conectes el carrito real a la vez."
}
Write-Host "Mostrando el log del agente (Ctrl+C para dejar de verlo; el agente sigue corriendo)"
docker logs -f micro-ros-agent
