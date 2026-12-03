# Xmas

**Gestiones Xmas** organiza las campañas de Navidad de una familia desde los dos móviles de los padres. Usa una cuenta compartida de Supabase y un código de seis dígitos distinto en cada dispositivo si así se desea.

**Dirección de producción prevista** · [Gestiones Xmas](https://candavid.github.io/Xmas/)

## Qué incluye

- Inicio con cuenta atrás, progreso por celebración, comparación por destinatario y resumen de compras, gastos y liquidaciones.
- Campañas anuales editables y archivables, con reutilización de personas, tiendas, ubicaciones y celebraciones. Los presupuestos se pueden copiar al crear una campaña.
- Alta de regalos por nombre, enlace o foto. Incluye galería, cámara, aviso de posibles duplicados, historial, filtros y listas de compra, recepción y preparación.
- Presupuestos independientes. Los regalos cancelados se excluyen del gasto activo y se muestran por separado si queda gasto sin reembolsar.
- Liquidaciones familiares parciales y completas. Se registran ingresos, devoluciones, adelantos y ajustes. Cuando un regalo tiene precio real y consta que los padres lo pagaron, su ficha aporta el adelanto al saldo. Un movimiento vinculado de adelanto se utiliza cuando ese gasto todavía no está recogido en la ficha. Para eliminar un regalo vinculado a movimientos, quita el vínculo desde Liquidaciones. El movimiento se conserva.
- Exportación CSV para Excel y copia ZIP de todas las campañas con las fotos. La restauración importa los registros como copia, con identificadores nuevos y sus relaciones, después de mostrar una previsualización y pedir confirmación.
- PWA instalable, modo claro y oscuro, teclado de PIN y bloqueo al ocultar, recargar, agotar el tiempo de inactividad o tocar el candado.

## Arquitectura

React, TypeScript y Vite generan un sitio estático en `/Xmas/`. La navegación vive en la propia aplicación, de modo que GitHub Pages siempre sirve la misma entrada. PostgreSQL almacena filas relacionadas con UUID, importes en céntimos y políticas de seguridad por fila. Supabase Auth verifica la cuenta y la lista privada `xmas_private.allowed_account` restringe el acceso a un solo UUID. Las imágenes se convierten en JPEG en el navegador, con hasta 1200 píxeles en el lado mayor. El bucket privado permite un máximo de cinco imágenes por regalo y 512 KiB por archivo. La aplicación busca comprimirse por debajo de 300 KiB por imagen y muestra las fotos mediante URLs firmadas de dos minutos.

El navegador guarda la sesión de Supabase y un verificador del PIN derivado con PBKDF2-SHA-256 y salt aleatorio. Los datos familiares se consultan tras desbloquear y se retiran del DOM al bloquear. El service worker guarda los archivos públicos de la aplicación para abrir el acceso sin red. Sin conexión, las operaciones con Supabase requieren recuperar Internet. Una aplicación web no puede garantizar la ocultación de todas las vistas previas del selector de apps de iOS ni proteger la sesión frente a quien tenga acceso técnico al navegador.

## Instalación local y comprobaciones

Requisitos para desarrollar · Node.js 24 y npm.

```sh
npm ci
npm run dev
npm run typecheck
npm run lint
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

Copia `.env.example` a `.env.local` y completa `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` con los datos públicos de tu proyecto. Vite muestra la dirección local, normalmente `http://localhost:5173/Xmas/`. Al cambiar variables, reinicia Vite. Cualquier variable `VITE_*` incluida en el frontend será pública. Conserva las credenciales de administración y la clave `service_role` en los sistemas de Supabase.

Vitest cubre PIN, bloqueo, importes, presupuestos, cancelaciones, liquidaciones, duplicados, tiendas, campañas, CSV y ZIP. Las pruebas SQL ejecutan las migraciones en PostgreSQL embebido, con funciones simuladas para representar los límites de Auth y Storage. Playwright prueba la navegación y el bloqueo con perfil móvil Chromium y un servicio de prueba. Los datos ficticios están en las pruebas. Para validar Supabase gestionado, las URL firmadas, el Realtime entre dispositivos y Safari instalado en un iPhone, sigue las comprobaciones de [SETUP.md](SETUP.md).

## Activación y uso

[SETUP.md](SETUP.md) describe la creación del proyecto Free, las dos migraciones SQL, el usuario familiar, la configuración de GitHub Actions y la instalación en iPhone. Primero se inicia sesión con correo y contraseña. Después se elige el PIN del dispositivo. Puedes cambiarlo en **Más → Ajustes** o recuperar el acceso con la contraseña de Supabase. Tras seis intentos fallidos se requiere volver a iniciar sesión con las credenciales.

### Sincronización

Cada cambio de datos incrementa una revisión privada de la cuenta. Realtime avisa a los dispositivos desbloqueados y estos vuelven a consultar todos los datos en una misma lectura. También se consulta periódicamente durante el uso, al recuperar Internet, al volver a la app y mediante el botón de actualizar. Las ediciones y eliminaciones comprueban `updated_at`; si se te avisa de un cambio simultáneo, actualiza y vuelve a abrir la ficha.

### Enlaces comerciales

Pegar un enlace permite detectar la tienda por dominio. En las tiendas iniciales que expongan datos legibles desde el navegador, puedes pedir una búsqueda de nombre, precio en EUR, referencia e imagen. Cada importación depende de CORS y de la publicación de metadatos de la tienda. Si no responde, se conserva el enlace y puedes completar la ficha o añadir una captura. OCR queda fuera de esta versión.

### Copias y recuperación

Ve a **Más → Copias de seguridad**. El CSV usa UTF-8 y separador de punto y coma. El ZIP incluye un documento JSON versionado y las fotos comprimidas almacenadas. El límite local de la copia es de 64 MiB. Usa **Compartir archivo** cuando el dispositivo lo ofrezca para guardar en iCloud Drive o Google Drive. Haz una copia al acabar cada campaña. Si restauras tras reinstalar, entra en **Restaurar una copia existente** desde el asistente inicial y luego activa la campaña importada desde **Campañas**. Si restauras sobre datos existentes, las campañas, personas y catálogos importados aparecerán como copias adicionales.

### Problemas habituales

| Situación | Qué revisar |
| --- | --- |
| La conexión todavía no está configurada | Deben existir las dos variables de Vite en el entorno de compilación. Vuelve a compilar después del cambio. |
| La cuenta no está autorizada | En Supabase, compara el UUID de Authentication con el de la lista privada. |
| Error al cargar o editar | Revisa la conexión y si el proyecto Supabase está pausado. Actualiza el listado tras recuperar la conexión. |
| Error al subir una foto | Prueba una captura PNG o una foto JPEG. Algunos navegadores no decodifican HEIC. |
| Se muestra una versión anterior | Abre la app con conexión. El service worker actualiza los archivos públicos cuando se publica una versión nueva. |
| Una edición cambió en otro móvil | Actualiza y abre la versión más reciente antes de volver a guardar. |

### Costes y reactivación

El objetivo es **0 €** con GitHub Pages para un repositorio público y Supabase Free. El plan Free anuncia 500 MB de base de datos, 1 GB de archivos, 5 GB de transferencia y 5 GB de transferencia en caché, además de 50.000 usuarios activos mensuales. Consulta las cuotas vigentes en la [página de precios de Supabase](https://supabase.com/pricing). GitHub documenta los [límites de Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits).

Supabase puede pausar un proyecto Free tras una semana de poca actividad. Entra en su panel, abre el proyecto y usa la opción de restaurar o reanudar que aparezca. Si la restauración directa ya no está disponible, utiliza la copia descargable del proyecto o crea un proyecto Free nuevo, configúralo y restaura el ZIP de la aplicación. Consulta la [guía de pausa y restauración](https://supabase.com/docs/guides/platform/free-project-pausing).
