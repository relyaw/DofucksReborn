# Dofucks

Después de tantos años, revive Dofucks. Soy kaycert y he luchado para revivir este proyecto.
Basado en [DofucksReborn](https://github.com/jomisoac/DofucksReborn), publicado por jomisoac. Se conserva la licencia MIT.



[English](README.md)

**El uso de esta herramienta podría conllevar un baneo en el juego. No me hago responsable de ninguna cuenta que resulte baneada. No deberías utilizar esta herramienta en tu cuenta principal. Por favor, respeta el juego y a los demás jugadores.**

Esta herramienta proporciona acceso al cliente oficial, pero **aquí no se aloja ningún archivo fuente**.

# Resumen
- [DEMO](#demo)
- [Instalación y ejecución](#instalación-y-ejecución) | [Contacto](#contacto) | [Arquitectura](#arquitectura) | [Donaciones](#donaciones)

# Donaciones

Tu apoyo me ayuda a seguir trabajando en el proyecto. Si quieres contribuir, puedes donar por [PayPal](https://paypal.me/KaycertDev). ¡Gracias por ayudar a mantener vivo Dofucks!

# DEMO

![Vista previa](Dofucks-preview.png)

Dofucks ahora permite hacer exos.

![Anillo](Dofucks-anillo.png)

![Cinturón](Dofucks-cinturon.png)

# Instalación y ejecución

## Instalador para Windows

Si prefieres el .exe, abre la [versión preliminar para Windows x64](https://github.com/relyaw/DofucksReborn/releases/tag/v1.0.18-windows). En «Assets» (Activos), descarga `DofucksSetup.exe` y ejecútalo.

## Ejecutar desde el código fuente

En la página del repositorio, selecciona «Code» > «Download ZIP» y descomprime el archivo, o clona el repositorio. Abre una terminal en la carpeta que contiene `package.json`.

Utiliza Node.js 22.12 o una versión superior para instalar las dependencias fijadas y compilar el renderizador.

```sh
npm ci --legacy-peer-deps
```

Realiza la compilación una vez con `npm run prod`, o inicia el servidor de desarrollo con `npm run watch`.
El servidor de desarrollo escucha en `127.0.0.1:8080`.

`npm start` inicia la aplicación Electron. Esta utiliza el paquete de producción local si está presente; de ​​lo contrario, requiere que el servidor de desarrollo esté en funcionamiento.
Para el inicio, es necesario obtener el manifiesto del juego y el mapa de recursos (*asset map*) desde el servidor configurado en `src/electron/constants.js`. La compilación del renderizador no verifica dicha conexión.

# Contacto

Puedes contactarme en Discord: [kaycert](https://discord.com/users/551657353293070346).


# Arquitectura

```
├── Dofucks
│   ├── src
│   │   ├── assets                      # Recursos (assets) utilizados desde otras carpetas, como imágenes
│   │   ├── browser                     # Ruta pública para la página cargada en Electron
│   │   │   ├── build                   # Aquí se almacenan las compilaciones (bundle.js)
│   │   │   ├── sounds                  # Sonidos utilizados para las notificaciones
│   │   │   ├── client                  # Código fuente del bot, compilado en src/browser/build/bundle.js
│   │   │   │   ├── app                 # Contiene la lógica de pestañas y ventanas
│   │   │   │   │   ├── Analytics.js    # Muy experimental; no se utiliza actualmente.
│   │   │   │   │   ├── App.js          # Lógica de pestañas y renderizado.
│   │   │   │   │   ├── Game.js         # Renderiza el iframe que dirige al juego.
│   │   │   │   ├── bot                 # Contiene las funcionalidades del bot
│   │   │   │   │   ├── db              # Exportaciones de bases de datos DT utilizadas por el bot
│   │   │   │   │   ├── modules         # Cada módulo es parte de un widget; desarrollado con React
│   │   │   │   │   ├── util            # Utilidades que constituyen el núcleo de la lógica (sin interfaz de usuario)
│   │   │   │   │   ├── widgets         # Widgets desarrollados con React; actúan como contenedores para los módulos.
│   │   │   │   │   ├── Bot.js          # Archivo principal, renderizado por App.js; actúa como contenedor para todos los widgets.
│   │   │   │   │   ├── Module.js       # Clase base que deben extender todos los módulos. #### Requiere más documentación: explicar tag, setValue y setOptionValue.
│   │   │   │   │   ├── Notification.js # Clase base que deben extender todas las notificaciones en la interfaz de usuario. Las notificaciones no tienen una «util» asociada.
│   │   │   │   ├── Options.js          # Este archivo contiene opciones; por ejemplo, opciones de notificación.
│   │   │   ├── Dofucks.js              # Punto de entrada del bot; es el archivo principal.
│   │   │   ├── dofucks.less
│   │   │   ├── variables.less          # Experimental, pero «funciona».
│   │   ├── electron                    # Lógica de Electron (actualizaciones automáticas, etc.).
├── create_asar.sh                      # No ejecutar en Windows (a menos que se disponga de Git Bash); se utiliza para crear el archivo ASAR para producción.
├── gruntfile.js                        # Configuración para crear el instalador de Windows.
├── main.js                             # Punto de entrada de Electron.
├── make_new_version.sh                 # Permite subir una nueva versión simplemente ejecutando este archivo; no usar, modificar ni ejecutar.
├── pack_n_sign.sh                      # Atajo para firmar la aplicación para Mac.
├── package.json
├── paths.json
├── webpack.common.js                   # Utilizado tanto para producción como para desarrollo.
├── webpack.dev.js
├── webpack.prod.js
```
