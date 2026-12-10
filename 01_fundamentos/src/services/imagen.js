// Fotos de la cámara (video en vivo o archivo del celular) como data URL JPEG liviana para la API

// Ancho máximo de la foto enviada: suficiente para los modelos y liviana para la red
const ANCHO_MAXIMO = 640

export function aDataUrl(fuente, ancho, alto) {
  const escala = Math.min(1, ANCHO_MAXIMO / ancho)
  const lienzo = document.createElement('canvas')
  lienzo.width = Math.round(ancho * escala)
  lienzo.height = Math.round(alto * escala)
  lienzo.getContext('2d').drawImage(fuente, 0, 0, lienzo.width, lienzo.height)
  return lienzo.toDataURL('image/jpeg', 0.8)
}

export function fotoDeVideo(video) {
  return video.videoWidth ? aDataUrl(video, video.videoWidth, video.videoHeight) : null
}

export function fotoDeArchivo(archivo) {
  return new Promise((resolve, reject) => {
    const imagen = new Image()
    const url = URL.createObjectURL(archivo)
    imagen.onload = () => {
      URL.revokeObjectURL(url)
      resolve(aDataUrl(imagen, imagen.naturalWidth, imagen.naturalHeight))
    }
    imagen.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Ese archivo no es una imagen válida.'))
    }
    imagen.src = url
  })
}
