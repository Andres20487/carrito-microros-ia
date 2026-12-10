# Copia al servidor lo necesario y levanta la app. Se puede repetir para actualizar.
#   .\nube\subir_a_nube.ps1 -Servidor carrito-andres.eastus2.cloudapp.azure.com
# Solo viajan los archivos de configuración y las claves (.env) por SSH: el código va en las imágenes de Docker Hub.
param([Parameter(Mandatory)][string]$Servidor, [string]$Usuario = 'azureuser')
$ErrorActionPreference = 'Stop'
$raiz = Split-Path $PSScriptRoot
$destino = "${Usuario}@${Servidor}"

ssh -o StrictHostKeyChecking=accept-new $destino 'mkdir -p carrito/nube carrito/01_fundamentos/backend carrito/VML'
if ($LASTEXITCODE -ne 0) { throw "No se pudo entrar por SSH a $destino." }

scp "$raiz\docker-compose.yml" "$raiz\docker-compose.nube.yml" "${destino}:carrito/"
scp "$raiz\nube\Caddyfile" "$raiz\nube\instalar.sh" "${destino}:carrito/nube/"

# Claves: viajan cifradas por SSH y quedan legibles solo para el usuario del servidor
$claves = @{
    '01_fundamentos\backend\.env'           = 'carrito/01_fundamentos/backend/.env'
    '01_fundamentos\atlas-credentials.env'  = 'carrito/01_fundamentos/atlas-credentials.env'
    'VML\.env'                              = 'carrito/VML/.env'
}
foreach ($local in $claves.Keys) {
    if (Test-Path "$raiz\$local") { scp "$raiz\$local" "${destino}:$($claves[$local])" }
}
ssh $destino 'chmod 600 carrito/01_fundamentos/backend/.env carrito/01_fundamentos/atlas-credentials.env carrito/VML/.env 2>/dev/null; true'

# -t: instalar.sh pregunta el dominio, el usuario y la contraseña de la página la primera vez
ssh -t $destino 'bash carrito/nube/instalar.sh'
