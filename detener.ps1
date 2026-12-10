# Detiene todos los contenedores del proyecto (también el túnel público) y el anunciador del agente.
Set-Location $PSScriptRoot
Get-CimInstance Win32_Process -Filter "Name like 'py%.exe'" |
    Where-Object CommandLine -match 'anunciar_agente\.py' |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
docker compose -f docker-compose.yml -f docker-compose.tunel.yml down --remove-orphans
Write-Host 'Todo detenido.'
