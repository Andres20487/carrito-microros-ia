# Levanta todo el proyecto con un solo comando (necesita Docker Desktop abierto).
#   .\iniciar.ps1            carrito simulado en la casa virtual, en http://localhost:8090
#   .\iniciar.ps1 -Publico   además lo publica en internet con contraseña (https://….trycloudflare.com)
#   .\iniciar.ps1 -Real      carrito real (ESP32 en la misma red WiFi que este PC)
#   .\iniciar.ps1 -Construir reconstruye las imágenes desde el código antes de levantar
#   .\iniciar.ps1 -Publico -CambiarClave   pide de nuevo el usuario y la contraseña de la página pública
# Para detener todo: .\detener.ps1
param([switch]$Real, [switch]$Construir, [switch]$Publico, [switch]$CambiarClave)
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

docker info *> $null
if ($LASTEXITCODE -ne 0) {
    # Docker Desktop cerrado: se abre solo y se espera a que el motor responda (hasta 3 min)
    $docker = Join-Path $env:ProgramFiles 'Docker\Docker\Docker Desktop.exe'
    if (-not (Test-Path $docker)) { throw 'No se encontró Docker Desktop. Instálalo desde https://www.docker.com/products/docker-desktop/' }
    Write-Host 'Abriendo Docker Desktop...'
    Start-Process $docker
    for ($i = 0; $i -lt 60; $i++) {
        Start-Sleep -Seconds 3
        docker info *> $null
        if ($LASTEXITCODE -eq 0) { break }
    }
    if ($LASTEXITCODE -ne 0) { throw 'Docker Desktop no terminó de arrancar. Espera a que la ballena quede quieta y vuelve a intentar.' }
}

$archivos = @('-f', 'docker-compose.yml')
if ($Publico) {
    $archivos += @('-f', 'docker-compose.tunel.yml')
    $credenciales = Join-Path $PSScriptRoot 'nube\.env.tunel'
    if ($CambiarClave -or -not (Test-Path $credenciales)) {
        Write-Host 'Usuario y contraseña que pedirá la página pública (compártelos con quien la vaya a usar).'
        $usuario = Read-Host 'Usuario'
        $segura = Read-Host 'Contraseña' -AsSecureString
        $clave = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($segura))
        if (-not $usuario -or -not $clave) { throw 'El usuario y la contraseña no pueden quedar vacíos.' }
        $hash = (docker run --rm caddy:2 caddy hash-password --plaintext $clave | Select-Object -Last 1).Trim()
        if ($LASTEXITCODE -ne 0 -or -not $hash) { throw 'No se pudo generar la contraseña con Caddy.' }
        # Sin BOM y con comillas simples: el hash tiene signos $ que Docker Compose no debe interpretar
        [IO.File]::WriteAllText($credenciales, "USUARIO=$usuario`nCLAVE_HASH='$hash'`n", (New-Object Text.UTF8Encoding $false))
        Write-Host 'Guardado en nube\.env.tunel (solo queda el hash, no la contraseña).'
    }
}

$env:SIMULADO = if ($Real) { '0' } else { '1' }
if ($Construir) {
    # El frontend se compila aquí: dentro de Docker npm falla (ver COMO_CORRER.md)
    Push-Location 01_fundamentos; npm run build; Pop-Location
    docker compose build
}
docker compose @archivos up -d --remove-orphans
if ($LASTEXITCODE -ne 0) { throw 'docker compose no pudo levantar los contenedores.' }

if ($Real) {
    # El carrito real busca al agente por broadcast UDP en la red: eso solo lo puede hacer el PC
    Get-CimInstance Win32_Process -Filter "Name like 'py%.exe'" |
        Where-Object CommandLine -match 'anunciar_agente\.py' |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
    Start-Process py -ArgumentList '-3.11', "`"$PSScriptRoot\ros2\anunciar_agente.py`"" -WindowStyle Hidden
    Write-Host 'Anunciando el agente al carrito en la red WiFi.'
}

Write-Host ''
Write-Host 'Listo. App en http://localhost:8090  (OmniVLA tarda hasta 4 min más en cargar el modelo)'
if ($Publico) {
    # Cloudflare asigna un enlace nuevo en cada arranque y lo escribe en el registro del contenedor.
    # Se recrea el contenedor para que su registro no tenga enlaces viejos de arranques anteriores.
    # docker escribe su progreso por stderr: con 'Stop', PowerShell 5.1 lo tomaría como error fatal
    $ErrorActionPreference = 'Continue'
    docker compose @archivos up -d --force-recreate --no-deps tunel 2>&1 | Out-Null
    $enlace = $null; $registrado = $false; $limitado = $false
    for ($i = 0; $i -lt 45 -and -not ($enlace -and $registrado) -and -not $limitado; $i++) {
        Start-Sleep -Seconds 2
        $registro = docker compose @archivos logs --no-log-prefix tunel 2>&1 | Out-String
        if ($registro -match 'https://[a-z0-9-]+\.trycloudflare\.com') { $enlace = $Matches[0] }
        $registrado = $registro -match 'Registered tunnel connection'
        $limitado = $registro -match 'provisioning failed|status 429'
    }
    if ($limitado) {
        Write-Warning 'Cloudflare no dio un enlace: limita los túneles gratuitos cuando se crean varios en poco tiempo (error 429). Espera unos 15-30 minutos y vuelve a ejecutar .\iniciar.ps1 -Publico. La app sigue funcionando en http://localhost:8090.'
        Start-Process 'http://localhost:8090'
    } elseif ($enlace -and $registrado) {
        Set-Clipboard $enlace
        Write-Host "Enlace público: $enlace  (copiado al portapapeles; funciona mientras este PC esté encendido)" -ForegroundColor Green
        Write-Host 'Si el navegador dice que no encuentra el sitio, espera 30 s y recarga: el dominio nuevo tarda un poco en aparecer.'
        Start-Sleep -Seconds 10
        Start-Process $enlace
    } else {
        Write-Warning 'No apareció el enlace de Cloudflare. Revísalo con: docker compose -f docker-compose.yml -f docker-compose.tunel.yml logs tunel'
    }
} else {
    Start-Process 'http://localhost:8090'
}
Write-Host 'Ver registros: docker compose logs -f     Detener: .\detener.ps1'
