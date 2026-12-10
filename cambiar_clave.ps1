# Cambia el usuario y la contraseña de la página pública sin recrear el túnel:
# el enlace https://….trycloudflare.com sigue siendo el mismo.
#   .\cambiar_clave.ps1
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$usuario = Read-Host 'Nuevo usuario'
$segura = Read-Host 'Nueva contraseña' -AsSecureString
$clave = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($segura))
if (-not $usuario -or -not $clave) { throw 'El usuario y la contraseña no pueden quedar vacíos.' }

$hash = (docker run --rm caddy:2 caddy hash-password --plaintext $clave | Select-Object -Last 1).Trim()
if ($LASTEXITCODE -ne 0 -or -not $hash) { throw 'No se pudo generar la contraseña con Caddy.' }
# Sin BOM y con comillas simples: el hash tiene signos $ que Docker Compose no debe interpretar
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'nube\.env.tunel'), "USUARIO=$usuario`nCLAVE_HASH='$hash'`n", (New-Object Text.UTF8Encoding $false))

# Solo se reinicia Caddy (la contraseña); el contenedor del túnel no se toca
$ErrorActionPreference = 'Continue'
docker compose -f docker-compose.yml -f docker-compose.tunel.yml up -d --force-recreate --no-deps caddy-tunel 2>&1 | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'No se pudo reiniciar Caddy.' }
Write-Host "Listo: la página pública ahora pide el usuario '$usuario'. El enlace no cambió." -ForegroundColor Green
