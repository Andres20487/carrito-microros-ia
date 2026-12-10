# Correr todo sin abrir terminales

## En tu PC (un solo comando)
Con Docker Desktop abierto:

```powershell
.\iniciar.ps1              # carrito simulado en la casa virtual
.\iniciar.ps1 -Real        # carrito real (ESP32 en la misma WiFi)
.\iniciar.ps1 -Construir   # reconstruye las imágenes desde el código
.\detener.ps1              # apaga todo
```

La app queda en <http://localhost:8090>. VML y OmniVLA ya corren dentro de Docker, así que no hace falta abrirlos aparte.

## Publicarla en internet desde tu PC (gratis, sin cuenta)

```powershell
.\iniciar.ps1 -Publico                 # la primera vez pide el usuario y la contraseña de la página
.\iniciar.ps1 -Publico -CambiarClave   # para cambiarlos
```

- **Qué hace:** levanta todo y abre un túnel rápido de Cloudflare.
- **El enlace:** se ve así: `https://palabras-al-azar.trycloudflare.com`. Lo copia al portapapeles y lo abre.
- **Para compartir:** envía el enlace junto con el usuario y la contraseña.

```
Navegador ──HTTPS──▶ Cloudflare ──túnel──▶ cloudflared ──▶ Caddy (usuario y contraseña) ──▶ frontend ──▶ …
```

- **Sin configurar nada:** no se abre ningún puerto del router y no hace falta IP pública. HTTPS lo pone Cloudflare, así que en el celular también funcionan la cámara del navegador y las suscripciones de GraphQL.
- **El enlace cambia en cada arranque** de `.\iniciar.ps1 -Publico`. Hay que volver a compartirlo.
- **Solo funciona mientras el PC esté encendido** con Docker abierto. `.\detener.ps1` lo cierra.
- **Contraseña:** queda en `nube\.env.tunel` solo como hash (bcrypt). Ese archivo no va en las imágenes.
- **Si el enlace no aparece o no abre:** el túnel usa HTTP/2 por el puerto 443 porque muchas redes bloquean QUIC (UDP). Revisa el registro con `docker compose -f docker-compose.yml -f docker-compose.tunel.yml logs tunel`. Debe decir `Registered tunnel connection`.
- **Error 429 ("quick tunnel provisioning failed"):** Cloudflare limita los túneles gratuitos cuando se crean varios en poco tiempo. Espera 15 a 30 minutos y vuelve a ejecutar `.\iniciar.ps1 -Publico`. Mientras tanto la app sigue en <http://localhost:8090>.
- **Límite de Cloudflare:** corta las peticiones que tardan más de 100 s. Las operaciones del carrito tardan menos, incluido "ir a la cocina".

## En un servidor en la nube (Azure for Students)
Esta opción **no está disponible para el Politécnico JIC**: `elpoli.edu.co` no aparece en la lista de instituciones de Azure for Students. Los archivos quedan listos para cualquier servidor Ubuntu con Docker (DigitalOcean, Oracle Cloud, etc.). Solo cambia cómo se crea la máquina.

```
Internet ──HTTPS──▶ Caddy (usuario y contraseña) ──▶ frontend (nginx) ──▶ backend, GraphQL, Flask
                                                                          ├─▶ VML ──▶ OpenRouter
                                                                          ├─▶ OmniVLA (CPU)
                                                                          └─▶ agente + carrito simulado
```

Solo los puertos 80 y 443 quedan abiertos. Las claves (.env) se copian por SSH y nunca entran en las imágenes.

### Pasos (una sola vez)
1. Activa Azure for Students (100 USD, sin tarjeta). Hazlo desde <https://education.github.com/pack>: busca **Microsoft Azure** y valídalo con tu cuenta de GitHub. Si en Azure aparece "No cumple los requisitos para obtener una cuenta gratuita", **no aceptes el pago por uso**: estás en la prueba normal, la que pide tarjeta.
2. Instala Azure CLI e inicia sesión:
   ```powershell
   winget install -e --id Microsoft.AzureCLI
   az login
   ```
3. Crea el servidor. El nombre pasa a ser parte del dominio:
   ```powershell
   .\nube\crear_servidor_azure.ps1 -Nombre carrito-andres
   ```
4. Sube la app. La primera vez pide el dominio, el usuario y la contraseña de la página:
   ```powershell
   .\nube\subir_a_nube.ps1 -Servidor carrito-andres.eastus2.cloudapp.azure.com
   ```
5. Abre `https://carrito-andres.eastus2.cloudapp.azure.com` e ingresa el usuario y la contraseña.

### Actualizar después de cambiar código
```powershell
.\iniciar.ps1 -Construir     # construye y prueba en local
docker compose push          # sube las imágenes a Docker Hub
.\nube\subir_a_nube.ps1 -Servidor <dominio>
```

### Cuidar el crédito (100 USD)
- La máquina B2s cuesta unos 30 USD al mes si está siempre encendida.
- Se apaga sola cada noche a las 12:00 a. m. (hora de Colombia).
- Para encenderla o apagarla a mano:
  ```powershell
  az vm start --resource-group carrito-rg --name carrito-andres
  az vm deallocate --resource-group carrito-rg --name carrito-andres
  ```
- Al encenderse, la app arranca sola.
- Para borrar todo: `az group delete --name carrito-rg`.

### Si algo falla
- Registros: `ssh azureuser@<dominio>`, luego `cd carrito` y `sudo docker compose -f docker-compose.yml -f docker-compose.nube.yml logs -f`.
- "Región no permitida": Azure for Students limita las regiones. Repite el paso 3 con `-Region eastus`, `centralus` o `westus2`.
- La primera visita tarda: el certificado HTTPS demora alrededor de 1 minuto y OmniVLA hasta 4 minutos en cargar (mientras tanto la página dice que se está cargando).
