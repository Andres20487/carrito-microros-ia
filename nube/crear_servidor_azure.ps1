# Crea el servidor en Azure (una sola vez). Antes: az login con la cuenta de Azure for Students.
#   .\nube\crear_servidor_azure.ps1 -Nombre carrito-andres
# El nombre se vuelve el dominio: carrito-andres.<region>.cloudapp.azure.com (debe ser único en la región).
param(
    [Parameter(Mandatory)][string]$Nombre,
    [string]$Region = 'eastus2',
    # B2s: 2 CPU y 4 GB de RAM (~30 USD/mes encendido todo el día; apagado no cobra la CPU)
    [string]$Tamano = 'Standard_B2s',
    [string]$Grupo = 'carrito-rg',
    # Hora (UTC) a la que se apaga sola cada día para no gastar el crédito. 0500 UTC = 12:00 a. m. en Colombia
    [string]$ApagarA = '0500'
)
$ErrorActionPreference = 'Stop'

az group create --name $Grupo --location $Region --output none
if ($LASTEXITCODE -ne 0) { throw "No se pudo crear el grupo en $Region. Prueba otra región con -Region (p. ej. eastus, centralus, westus2)." }

Write-Host "Creando la máquina virtual $Nombre ($Tamano en $Region). Tarda 1-3 minutos..."
az vm create --resource-group $Grupo --name $Nombre --image Ubuntu2404 --size $Tamano `
    --admin-username azureuser --generate-ssh-keys --os-disk-size-gb 64 `
    --public-ip-sku Standard --public-ip-address-dns-name $Nombre --output none
if ($LASTEXITCODE -ne 0) { throw 'No se pudo crear la máquina. Revisa el mensaje de az (nombre ocupado, tamaño no disponible en la región...).' }

# Solo la web: 80 (para el certificado HTTPS) y 443. SSH (22) lo abre az vm create.
az vm open-port --resource-group $Grupo --name $Nombre --port 80,443 --priority 1010 --output none
az vm auto-shutdown --resource-group $Grupo --name $Nombre --time $ApagarA --output none

$dominio = az vm show --resource-group $Grupo --name $Nombre --show-details --query fqdns --output tsv
Write-Host ''
Write-Host "Servidor listo: $dominio"
Write-Host "Siguiente paso: .\nube\subir_a_nube.ps1 -Servidor $dominio"
