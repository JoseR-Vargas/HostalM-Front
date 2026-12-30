# Hostal Mayelewoo — Frontend

Aplicación web del Hostal Mayelewoo (Córdoba, Argentina): sitio público para huéspedes (contacto, envío de vouchers y calculadora de medidor de luz) y panel de administración (vouchers, medidores, cálculo de pago y comprobantes en PDF).

La interfaz está en español. El código (identificadores y comentarios) está en inglés.

## Inicio rápido

```bash
npm install
npm run dev      # http://localhost:5173
```

En `localhost` la app apunta al backend local `http://localhost:3000`.

## Stack

| Área | Herramienta |
|---|---|
| Build / dev server | Vite |
| UI | React 19 |
| Estilos | Tailwind CSS v4 (`@tailwindcss/vite`) |
| Rutas | React Router |
| Plugins Preline | File Upload (+ Dropzone), Advanced Select y Advanced Datepicker (+ Floating UI): `import()` dinámico, solo en las rutas que los usan |
| PDF | html2pdf.js (carga diferida) |
| Tests unitarios | Vitest + Testing Library (jsdom) |
| Tests e2e | Playwright |

## Scripts

| Script | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo (Vite) |
| `npm run build` | Build de producción en `dist/` |
| `npm run preview` | Sirve `dist/` localmente |
| `npm test` | Tests unitarios y de componentes (Vitest, una sola corrida) |
| `npm run e2e` | Tests e2e con Playwright (usa `npm run dev` en el puerto 5173 y levanta dos servidores propios para Google en 5183 y 5184) |

## Estructura

| Carpeta | Contenido |
|---|---|
| `src/app` | `App` y la tabla de rutas (`routes.jsx`) |
| `src/pages` | Una página por ruta (`Home`, `Login`, `Vouchers`, `Dashboard`, ...) |
| `src/components` | Primitivos de UI (`ui.jsx`), headers público/admin, `Footer`, `Modal`, tablas, `FileUpload` (selector de fotos de `/app/vouchers`, plugin Preline + Dropzone cargado bajo demanda), `SelectField` y `DatePickerField` (período y fecha de los comprobantes y unidades de `/admin/sedes`, plugins Preline Advanced Select / Datepicker cargados bajo demanda, con el control nativo como fallback), plantilla de comprobantes |
| `src/lib` | Lógica sin UI: configuración de API, dinero, mediciones, validaciones, PDF |
| `src/hooks` | Hooks compartidos: `useVolver` (vuelta después del login) y `useAdminImage` (fotos del panel con token) |
| `src/auth` | Contexto de sesión, `ProtectedRoute`, login contra el backend y dónde se guarda el token (`tokenStorage.js`) |
| `src/pwa` | Las dos apps instalables: qué app corresponde a cada ruta, el `<head>` del manifest, el aviso de instalación y el registro del service worker |
| `src/index.css` | Único CSS: import de Tailwind, tokens (`@theme`) y variantes; ver [`STYLES_GUIDE.md`](STYLES_GUIDE.md) |
| `e2e` | Tests Playwright y mocks de la API (`e2e/support`) |
| `public/img` | Imágenes estáticas |
| `public/icons`, `public/manifest-*.webmanifest`, `public/sw.js`, `public/offline.html` | Íconos, manifests, service worker y página «Sin conexión» de la PWA |

## Rutas

Las páginas de inquilinos viven bajo `/app` y las del admin bajo `/admin`, para que las dos apps instalables no se pisen (ver «PWA»). Todas las rutas están en [`src/app/paths.js`](src/app/paths.js).

| Ruta | Página | Acceso |
|---|---|---|
| `/` | Inicio (landing y formulario de contacto). El menú muestra «Inicio» e «Inquilino»; «Inquilino» lleva a `/app`. Dentro de la app instalada redirige a `/app` | Público |
| `/app` | Inicio de la app de inquilinos. Sin sesión de inquilino, solo «Registrarme como inquilino» e «Iniciar sesión». Con sesión de un confirmado, las tarjetas «Medidores» y «Vouchers», sus últimas cargas y «Mi perfil»; pendiente o sin estadía, el aviso de la SPEC 08 y «Mi perfil» (ver «Acceso «Inquilino» e historial») | Público |
| `/app/registro` | Registro del inquilino: nombre, apellido, DNI, correo, contraseña (8 a 72 caracteres) y sede; botón «Continuar con Google» | Público |
| `/app/login` | Inicio de sesión del inquilino (correo y contraseña, o Google). Con `?volver=/app/...` vuelve a esa página después del login (ver «Medidores y Vouchers con sesión») | Público |
| `/app/registro/google` | «Completá tu perfil»: después del primer login con Google pide DNI y sede (nombre y apellido vienen precargados). Sin datos de Google redirige a `/app/registro` | Público |
| `/app/perfil` | Perfil del inquilino, solo lectura: datos, sede, unidad, fecha de registro, vencimiento del contrato y estado, y la sección «Contrato» (SPEC 17). Sin sesión de inquilino redirige a `/app/login` | Inquilino |
| `/app/vouchers` | Envío de vouchers de pago de un inquilino confirmado. Sin sesión redirige a `/app/login?volver=/app/vouchers` | Inquilino |
| `/app/medidores` | Calculadora de medidor de luz de un inquilino confirmado. Sin sesión redirige a `/app/login?volver=/app/medidores` | Inquilino |
| `/admin/login` | Acceso administrador | Público |
| `/admin/dashboard` | Vouchers recibidos | Admin |
| `/admin/dashboard-calculator` | Registros de medidores, con «Borrar» en cada fila (SPEC 18) | Admin |
| `/admin/calcular-pago` | Calculadora de pago de electricidad | Admin |
| `/admin/comprobante-pago` | Comprobante de alquiler (PDF, opcionalmente enviado por email) | Admin |
| `/admin/comprobante-servicios` | Comprobante de servicios (PDF, opcionalmente enviado por email) | Admin |
| `/admin/sedes` | Sedes, unidades e inquilinos. Cada sede tiene un select de habitaciones y otro de apartamentos; la unidad elegida muestra su menú ⋯: «Cargar inquilino» en las libres; «Editar inquilino», «Liberar» y «Borrar inquilino» en las ocupadas; «Editar» y «Desactivar» en todas (SPEC 23) | Admin |
| `/admin/inquilinos` | Inquilinos vigentes con filtro «Todos» / «Pendientes» / «Confirmados»: «Agregar inquilino», «Editar» (incluidas la fecha de registro y el vencimiento del contrato), «Contrato» en cada fila (SPEC 17), «Asignar unidad» y «Descartar» a los pendientes, «Cargar medición», «Cargar voucher» y «Corregir lectura anterior» a los confirmados, «Resetear contraseña» a los que tienen cuenta, y «Borrar» en cada fila | Admin |

- **URLs antiguas:** las rutas anteriores a la SPEC 04 (`/vouchers`, `/calculator-medidor`, `/login`, `/dashboard`, `/sedes`...), sus variantes `.html` y `/index.html` redirigen a la ruta nueva conservando `?query` y `#hash`. Los links que ya se mandaron a los inquilinos siguen funcionando: sin sesión pasan por `/app/login` y vuelven al formulario.
- **Páginas eliminadas:** `/contadores-luz` y `/dashboard-luz` (con o sin `.html`) eran páginas huérfanas; redirigen a `/`.
- Cualquier ruta desconocida redirige a `/`.
- Las rutas Admin requieren sesión; sin token redirigen a `/admin/login`.
- **Borrar inquilinos (SPEC 06):** «Borrar» abre el modal «Borrar inquilino» con nombre, apellido y DNI, y la advertencia «Se borran sus estadías y su cuenta. No se puede deshacer.». «Borrar definitivamente» llama a `DELETE /api/inquilinos/:id` con el token del admin (`borrarInquilino` en `src/lib/inquilinos.js`), cierra el modal, muestra «Inquilino borrado» y recarga la lista: el inquilino sale de `/admin/inquilinos` y su unidad queda «Disponible» en `/admin/sedes`. Si la API responde un error, su `message` se muestra dentro del modal. El botón queda deshabilitado mientras espera la respuesta. «Liberar» y «Descartar» no cambian: guardan la estadía como historial. El modal es `src/components/BorrarInquilinoModal.jsx`, el mismo en las dos páginas.
- **Borrar mediciones (SPEC 18):** `/admin/dashboard-calculator` tiene una columna «Acciones» con «Borrar» en cada fila (aria-label `Borrar la medición de {Nombre} {Apellido}`). Abre el modal «Borrar medición»: «¿Borrar la medición de {Nombre} {Apellido} del {dd/mm/aaaa}? Se borran también sus fotos. No se puede deshacer.», con «Cancelar» y «Borrar». «Borrar» llama a `DELETE /api/calculos-medidor/:id` con el token del admin (`deleteCalculo` en `src/lib/meterRecords.js`) y dice «Borrando…» deshabilitado mientras espera. Al borrar, el modal se cierra y la fila sale de la lista sin recargar; las métricas del mes se recalculan. Si la API responde un error (por ejemplo `Medición no encontrada`), su `message` se muestra dentro del modal, que queda abierto, y la fila se mantiene. El borrado es definitivo e incluye las fotos; las mediciones siguientes no se recalculan. El modal es `src/components/BorrarMedicionModal.jsx`, con la misma forma que `BorrarInquilinoModal`.
- **Comprobantes por email:** los dos formularios de comprobante tienen «Correo destinatario» y «Correo destinatario 2 (opcional)». El PDF siempre se descarga; si hay al menos un correo, ese mismo PDF se envía a `POST /api/comprobantes/enviar` con el token del admin (ver la spec `specs/01-envio-comprobantes-por-email.md` del backend). Si el envío falla, la descarga ya ocurrió y se muestra un aviso.
- **Comprobante guardado para la app (SPEC 19):** si el admin eligió el cliente, o una propiedad ocupada, del buscador (SPEC 03), el envío también manda el campo `inquilinoId` (la estadía) y el backend guarda el PDF para la app del inquilino. Si después de elegirlo se edita a mano «Cliente», «Propiedad» o alguno de los dos correos, o se elige una propiedad libre, `inquilinoId` se borra y el comprobante solo se envía por correo: así un recibo editado no queda en la app de otro inquilino. Las opciones del buscador con `inquilinoId` salen de `buildReceiptOptionsWithStay` (`src/lib/useReceiptOptions.js`); el borrado al editar a mano, de `ReceiptIdentityFields` y `ReceiptEmailFields` (`src/components/ReceiptFields.jsx`).

## Configuración de la API

Hay **un solo backend** (Vercel) para todas las peticiones: login (`/api/auth/login`), `/health`, `/api/calculos-medidor*`, `/api/vouchers*` (con token desde la SPEC 08) y las imágenes viejas `/uploads/vouchers/*` (también con token del admin). Todo se resuelve en un solo módulo: [`src/lib/apiConfig.js`](src/lib/apiConfig.js).

Host de producción: `https://hostal-mayelewoo-backend.vercel.app`

Orden de prioridad (de mayor a menor):

1. Query `?backend=local` (usa `http://localhost:3000`) o `?backend=<url http(s)>`; aplica a todas las peticiones.
2. Variable de entorno opcional `VITE_API_URL`.
3. Si la página corre en `localhost` o `127.0.0.1`: `http://localhost:3000`.
4. Host de producción (Vercel).

> **Producción (Netlify/Vercel):** `VITE_API_URL` debe estar **sin definir**. Vite la incrusta en el bundle al momento del build, así que un `.env` local con `VITE_API_URL=http://localhost:3000` es solo para desarrollo: si se usa para generar un build de producción, ese bundle apuntaría a localhost. Ver [`.env.example`](.env.example).

> **CORS:** el backend (`src/main.ts`) permite `https://hostalmayelewoo.netlify.app`, localhost y los deploy previews / branch deploys de ese sitio (`https://<deploy>--hostalmayelewoo.netlify.app`). Otro dominio de frontend debe agregarse allí.

## Autenticación

- Login: `POST {backend principal}/api/auth/login`.
- El token se guarda bajo la clave `mayelewoo_admin_token`: en el navegador, en `sessionStorage` (se pierde al cerrar la pestaña); dentro de la app instalada, en `localStorage`, así la sesión dura hasta que vence el JWT (24 h) o hasta cerrar sesión.
- Al abrir, un JWT cuyo `exp` ya pasó se descarta y se pide el login de nuevo.
- `ProtectedRoute` solo comprueba que exista el token; el logout lo elimina. Al entrar a una ruta Admin además llama a `GET /health` una vez (precalienta el backend; sin UI, los errores se ignoran).

### Sesión del inquilino (SPEC 05)

- Registro, login y perfil usan `POST /api/auth/inquilinos/registro`, `POST /api/auth/inquilinos/login`, `POST /api/auth/google`, `POST /api/auth/inquilinos/registro/google` y `GET /api/auth/inquilinos/me`. El select «Sede» se carga de `GET /api/sedes/opciones` (público); si falla, se muestra «No se pudieron cargar las sedes. Intentá de nuevo.» con «Reintentar».
- El token del inquilino se guarda en `localStorage` bajo `mayelewoo_inquilino_token`, separado del token del admin (`src/auth/inquilinoSession.js`). Vence a los 7 días del login, con contraseña o con Google, aunque se use la app (SPEC 16; el del admin sigue en 24 h). Un JWT vencido se descarta. Si `/me` responde 401, se borra la sesión y se vuelve a `/app/login`.
- Los datos del primer login con Google (`registroToken`, nombre, apellido, correo) viajan en el estado del router y en `sessionStorage` (`mayelewoo_registro_google`), así una recarga de «Completá tu perfil» no los pierde.

### Medidores y Vouchers con sesión (SPEC 08)

- **Login obligatorio:** `/app/medidores` y `/app/vouchers` exigen la sesión del inquilino (`src/components/TenantCargaGate.jsx`). Sin sesión, o si `GET /api/auth/inquilinos/me` responde 401, llevan a `/app/login?volver=<la página>`. Con sesión leen el perfil y muestran el formulario solo si el estado es `confirmado`. Si está pendiente se ve «Tu registro está pendiente de confirmación por el hostal. Vas a poder cargar cuando te asignen una unidad.»; sin estadía, «No tenés una estadía vigente.».
- **`?volver=`:** `/app/login`, `/app/registro` y «Completá tu perfil» (`/app/registro/google`) vuelven a `volver` después de iniciar sesión o registrarse, con contraseña o con Google. Los links entre login y registro, y el paso por Google, lo conservan. Solo se aceptan rutas que empiezan con `/app/`; cualquier otro valor (por ejemplo `https://otro.sitio`) termina en `/app/perfil` (`src/lib/returnPath.js`).
- **Formularios:** `src/components/MedicionForm.jsx` y `src/components/VoucherForm.jsx`, compartidos por la app del inquilino y el admin. «Nombre», «Apellido», «DNI», «Correo electrónico» y «Habitación» se muestran como texto, no como campos: salen de la estadía (en «Habitación», el identificador de la unidad). El inquilino solo completa las lecturas y las fotos, o el monto y las fotos (SPEC 26: ya no se piden los últimos 4 dígitos del comprobante). El consumo y el monto de la medición los calcula el backend (SPEC 17). `POST /api/calculos-medidor` y `POST /api/vouchers` se envían con el token del inquilino; el backend toma la identidad de la estadía e ignora la del body. Si el backend rechaza el voucher (4xx), se muestra su mensaje.
- **Cargas del admin:** en `/admin/inquilinos`, cada confirmado tiene «Cargar medición» y «Cargar voucher». Abren el mismo formulario en un modal, con el nombre y la unidad del inquilino, y lo envían con el token del admin y el `inquilinoId` de la estadía.
- **Lectura solo para el admin:** el panel y la campana piden `GET /api/vouchers` con el token del admin. Las fotos servidas por la API (`/api/vouchers/:id/image/:filename`, `/api/calculos-medidor/:id/foto-anterior|foto-actual`) se piden con `fetch` y el token, y se muestran con una URL de objeto que se libera al cerrar el modal o cambiar de registro (`src/hooks/useAdminImage.js`). Si una foto no carga se ve «No se pudo cargar la foto.». Los archivos viejos con URL de `/uploads/vouchers/*` o `/uploads/contadores/*` también son solo para el admin: se piden igual, con `fetch` y el token, y ningún `<img>` ni enlace apunta a `/uploads/`; si el navegador no puede dibujar el archivo (por ejemplo un PDF), queda un enlace a la copia descargada.

### Medición anterior encadenada (SPEC 17)

- **La anterior sale de la estadía:** `MedicionForm` pide `GET /api/calculos-medidor/anterior` con el mismo token (y el `inquilinoId` del admin) con el que envía (`fetchAnterior` en `src/lib/meterCalculations.js`).
- **Primera medición de la estadía:** campo «Medición inicial *» con la ayuda «Es la lectura del medidor al empezar tu estadía. Se carga una sola vez.», su foto «Foto de la medición inicial *», y la del mes actual con su foto. Se envían las dos lecturas y las dos fotos.
- **Siguientes:** la anterior es texto fijo, sin campo: «Medición anterior: 2.45 (del 20/12/2026)», o «(corregida por el hostal el 20/12/2026)» después de una corrección. El valor se muestra tal como está guardado y la fecha es el día en Córdoba. Se envían solo la actual y su foto.
- **Una por mes:** si la estadía ya tiene la medición del mes, el inquilino ve «Ya cargaste la medición de este mes.» y el admin «Este inquilino ya tiene la medición de este mes.» en lugar del formulario. Lo mismo pasa justo después de guardar. Si la anterior no se puede leer, «No se pudo cargar la medición anterior.».
- **Validación:** la actual no puede ser menor que la anterior («La medición actual no puede ser menor que la anterior (2.45)»); igual vale, con consumo 0.
- **Cálculo en el servidor:** el formulario ya no envía consumo, monto, precio ni fecha. La app no calcula ni muestra un monto por kWh: el monto se le manda al inquilino por privado (SPEC 22). El resultado después de guardar y el historial local usan los valores que devuelve el backend. Si el backend rechaza la carga (4xx), su mensaje aparece en el aviso.
- **Corrección del admin:** en `/admin/inquilinos`, cada confirmado tiene «Corregir lectura anterior». El modal muestra «Nombre · Unidad», pide «Lectura anterior *» (número ≥ 0) y «Motivo *» (de 3 a 200 caracteres) y envía `PATCH /api/inquilinos/:id/lectura-anterior`. Al guardar se ve «La próxima medición va a usar 2.45 como anterior.». Las mediciones ya guardadas no cambian.

### Acceso «Inquilino» e historial (SPEC 16)

- **Menú público:** `HOME_LINKS` (`src/components/navLinks.js`) es «Inicio · Inquilino». «Inquilino» lleva a `/app`; Medidores y Vouchers ya no están en el menú porque piden la sesión del inquilino.
- **`/app` sin sesión:** «Iniciá sesión para cargar tus mediciones y vouchers.», con «Registrarme como inquilino» e «Iniciar sesión». No muestra las tarjetas.
- **`/app` con sesión:** «Elegí qué querés cargar.». Pide el perfil (`GET /api/auth/inquilinos/me`). Si es confirmado (con unidad), pide también `GET /api/auth/inquilinos/me/cargas` y muestra las tarjetas, «Mis mediciones» y «Mis vouchers» (las 10 más recientes de cada una, sin fotos) y «Mi perfil». Pendiente o sin estadía, el aviso de la SPEC 08 en lugar de las tarjetas y el historial.
- **Filas:** medición solo `dd/mm/aaaa`, sin lecturas, consumo ni monto (SPEC 18: `me/cargas` manda cada medición solo con `_id` y `fechaRegistro`); voucher `dd/mm/aaaa · $ 15.000,50 · •••• 1234 · Pendiente`. La fecha es el día en Córdoba y los montos usan `formatMoney` sin `,00` (`src/lib/inquilinoCargas.js`).
- **Vacío y error:** «Todavía no cargaste mediciones.» / «Todavía no cargaste vouchers.»; si falla la lectura, «No se pudo cargar tu historial.». Solo aparecen las cargas de la estadía vigente; las viejas sin `inquilino` se suman cuando se vinculen (SPEC 09).
- **Sesión vencida:** un `401` del perfil o del historial borra el token y `/app` vuelve a la vista sin sesión.

### Recibos en la app del inquilino (SPEC 19)

- **Tarjetas:** debajo de «Mis vouchers», el confirmado ve «Mis recibos de alquiler» (`data.recibosAlquiler`) y «Mis recibos de servicios» (`data.recibosServicios`), de la misma llamada a `GET /api/auth/inquilinos/me/cargas`: los 10 más recientes de la estadía vigente, en el orden en que llegan. Vacías: «Todavía no tenés recibos de alquiler.» / «Todavía no tenés recibos de servicios.». Una lista que el backend no manda se muestra vacía.
- **Filas:** `período · dd/mm/aaaa`, por ejemplo `Diciembre 2026 · 24/12/2026`: el período tal como se envió y el día de envío (`enviadoEn`) en Córdoba (`reciboRow` en `src/lib/inquilinoCargas.js`). Cada fila es un botón.
- **Visor** (`src/components/PdfViewer.jsx`): tocar una fila pide `GET /api/auth/inquilinos/me/recibos/:id/archivo` con el token del inquilino (`fetchReciboPdf`, devuelve un `ArrayBuffer`) y lo abre en un modal propio con el período y la fecha como título. pdf.js (`pdfjs-dist`, build `legacy` para iOS Safari y Chrome de Android más viejos) dibuja todas las páginas en `canvas`. Mientras carga, «Cargando recibo…»; si el PDF no llega o no se puede leer, «No se pudo abrir el recibo.». Se cierra con «Cerrar», la X o Escape.
- **Sin descarga:** el visor no tiene botón ni link de descarga, ni `iframe`, ni URL de objeto, ni pestaña nueva: el archivo nunca queda como URL en la página y no se abre el visor nativo del celular. No impide capturas ni que alguien extraiga el PDF de la red (fuera de alcance).
- **Carga diferida:** pdf.js y su worker se cargan con `import()` recién al abrir un recibo, así no pesan en el bundle inicial de la PWA.
- **Sesión vencida:** un `401` al abrir un recibo borra el token y `/app` vuelve a la vista sin sesión.

### Contrato digital del inquilino (SPEC 17)

- **Vencimiento:** «Editar inquilino» en `/admin/inquilinos` tiene «Vencimiento del contrato (opcional)» debajo de «Fecha de registro» (que no cambia de nombre). Vacío manda `fechaVencimientoContrato: null` y lo borra. Si el backend responde `El vencimiento del contrato debe ser posterior a la fecha de registro`, el mensaje aparece debajo del campo y el modal queda abierto. «Agregar inquilino» no tiene el campo.
- **Columna «Vencimiento del contrato»:** `dd/mm/aaaa` y la etiqueta, o «—» sin fecha. Las etiquetas salen de `vencimientoLabel(fecha, hoy)` (`src/lib/inquilinos.js`): «Vencido» si la fecha ya pasó, «Vence hoy», «Vence en 1 día» o «Vence en N días» hasta 30 días, y nada desde los 31. «Hoy» es el día local del navegador.
- **Modal «Contrato»** (`src/components/ContratoModal.jsx`), desde el botón «Contrato» de cada fila: título «Contrato de <nombre> <apellido>». Sin contrato, «Todavía no cargaste el contrato.» y «Subir PDF». Con contrato, «Subido el dd/mm/aaaa · N,N MB» y «Ver», «Descargar», «Reemplazar» y «Borrar». «Borrar» pide confirmación («¿Borrar el contrato? El inquilino ya no lo va a poder ver.»). El input acepta `application/pdf`; un archivo de más de 10 MB muestra «El contrato no puede superar los 10 MB.» sin enviarse. Los errores del backend (por ejemplo `El contrato debe ser un PDF`) se ven en el modal. Después de subir, reemplazar o borrar se recarga la lista.
- **API:** `uploadContrato` (`PUT /api/inquilinos/:id/contrato`, campo `contrato` en `multipart/form-data`), `fetchContratoAdmin` (`GET`, devuelve un `Blob`) y `deleteContrato` (`DELETE`) en `src/lib/inquilinos.js`; `fetchMiContrato` (`GET /api/auth/inquilinos/me/contrato`) en `src/lib/inquilinoAuth.js`. El PDF se pide con `fetch` y el token, como las fotos del panel: un link común no manda el header `Authorization`.
- **«Mi perfil»:** fila «Vencimiento del contrato» (fecha y etiqueta, o «—») y sección «Contrato» con «Ver contrato» y «Descargar», o «El hostal todavía no cargó tu contrato.».
- **Ver y descargar:** «Ver» / «Ver contrato» abre la pestaña dentro del click (si no, el navegador del celular la bloquea) y le asigna la URL del `Blob` cuando llega (`abrirContrato`). «Descargar» usa un `<a download="contrato-<dniNormalizado>.pdf">` con la URL del `Blob` (`descargarContrato`; el DNI sin espacios, puntos ni guiones, en mayúsculas). Si la pestaña no se pudo abrir o el PDF no llega, se ve «No se pudo abrir el contrato.».

### Login con Google

- Variable opcional `VITE_GOOGLE_CLIENT_ID` (el mismo OAuth Client ID que `GOOGLE_CLIENT_ID` del backend; ver los pasos para crearlo en el `README.md` del backend). Vite la incrusta en el build, así que hay que definirla en Netlify para producción y en `.env.local` para desarrollo.
- Sin la variable, el botón «Continuar con Google» no aparece y no se carga nada de Google; el registro con contraseña funciona igual.
- Con la variable, `src/components/GoogleSignInButton.jsx` carga `https://accounts.google.com/gsi/client` solo en `/app/registro` y `/app/login`. El Client ID debe tener autorizados los orígenes de JavaScript del sitio (por ejemplo `https://hostalmayelewoo.netlify.app` y `http://localhost:5173`).

## PWA (apps instalables)

El sitio se instala como dos apps (spec `specs/04-pwa-inquilinos-y-admin.md` del backend):

| App | Abre en | Alcance (`scope`) | Manifest | Ícono |
|---|---|---|---|---|
| «Hostal Mayelewoo» (inquilinos) | `/app` | `/app` | `public/manifest-inquilinos.webmanifest` | `public/icons/inquilinos-*.png` |
| «Mayelewoo Admin» | `/admin/dashboard` (sin sesión, `/admin/login`) | `/admin` | `public/manifest-admin.webmanifest` | `public/icons/admin-*.png` |

- **Los alcances no se pisan:** Chrome en Android no ofrece instalar una página que ya pertenece a una app instalada. Si las dos apps tuvieran alcance `/`, con la de inquilinos instalada no se podría instalar la del admin (y al revés). Por eso cada app tiene su prefijo, y un test (`src/pwa/pwaApps.test.js`) comprueba que no se superpongan.
- **Qué manifest usa cada página:** las rutas bajo `/admin` enlazan el del admin; todas las demás, el de inquilinos (`src/pwa/pwaApps.js`). Se elige antes del primer render y en cada cambio de ruta, junto con el `apple-touch-icon` y el `apple-mobile-web-app-title` que usa iOS.
- **Instalar en Android:** abrir el sitio en Chrome. En `/`, `/app`, `/app/vouchers` y `/app/medidores` aparece abajo el aviso de la app de inquilinos; en `/admin/login` y en las páginas del admin, el de la app del admin. «Instalar» abre el diálogo de Chrome (también sirve el menú ⋮ → «Instalar app»).
- **Instalar en iPhone:** abrir la página en Safari, tocar Compartir y después «Agregar a inicio». Para la app de inquilinos, hacerlo desde `/app`; para la del admin, desde `/admin/login`. El aviso explica estos pasos, porque iOS no permite instalar desde un botón.
- **Cuándo sale el aviso:** nunca dentro de la app instalada. «Ahora no» (o cancelar el diálogo de Chrome) lo oculta 7 días para esa app (clave `mayelewoo_pwa_dismissed_inquilinos` / `mayelewoo_pwa_dismissed_admin` en `localStorage`). En Android, si se desinstala la app, Chrome la vuelve a ofrecer y el aviso vuelve a salir. En computadoras de escritorio (aunque Chrome ofrezca instalar) y en navegadores que no pueden instalar (Firefox en Android) no sale.
- **Sin conexión:** `public/sw.js` guarda solo `/offline.html` y los íconos. Las páginas se piden siempre a la red; si falla, se muestra «Sin conexión» con «Reintentar». El código y la API nunca se guardan en caché, así un deploy nuevo se ve enseguida. `netlify.toml` y `vercel.json` sirven `/sw.js` con `Cache-Control: no-cache`.
- **Reemplazar los íconos:** son placeholders generados desde `public/icons/icon-inquilinos.svg` y `public/icons/icon-admin.svg`. Para usar el logo real, reemplazar los PNG con los mismos nombres y tamaños (192×192, 512×512, `maskable` 512×512 con el contenido dentro del 80 % central, y `apple-180` de 180×180). No hace falta tocar código.
- **Probar en local:** el service worker solo se registra en el build de producción. `npm run build && npm run preview`, abrir Chrome DevTools → Application → Manifest (en `/app` y en `/admin/login`) y → Service workers; con «Offline» activado, recargar muestra «Sin conexión». Para ver el aviso de iPhone en escritorio, usar la emulación de dispositivo de DevTools con un iPhone.

## Deploy (Netlify)

| Ajuste | Valor |
|---|---|
| Build command | `npm run build` |
| Publish directory | `dist` |
| Rewrites | `netlify.toml` envía todas las rutas a `/index.html` (SPA); los archivos que existen, como `/sw.js` y los manifests, se sirven antes |
| Variable `VITE_API_URL` | Sin definir (ver arriba) |
| Variable `VITE_GOOGLE_CLIENT_ID` | El OAuth Client ID de Google (opcional; sin ella no hay botón de Google) |

`vercel.json` (mismo rewrite SPA) se conserva por si se despliega el frontend en Vercel.

## Tests e2e

- Los backends siempre están **mockeados** (`page.route`, ver `e2e/support/mock-api.js`); los tests nunca llegan a servidores reales ni de producción.
- `signIn()` simula la sesión del admin y `tenantSignIn(perfil?)` la del inquilino (un confirmado por defecto, `PERFIL_CONFIRMADO` en `e2e/support/fixtures.js`), que necesitan `/app/medidores` y `/app/vouchers`. `GET /api/auth/inquilinos/me/cargas` responde por defecto sin cargas; un test lo cambia con `mock.on`.
- Cualquier request a un host no mockeado se aborta y hace fallar el test.
- El contrato (SPEC 17, `e2e/contrato-inquilino.spec.js`) usa `installAdminApi` (`e2e/support/admin-api.js`), que guarda el PDF subido y lo devuelve en `GET .../contrato`. Chromium headless no tiene visor de PDF: la pestaña de «Ver» entrega la URL del `Blob` como descarga, y el test comprueba ese archivo.
- Los recibos (SPEC 19, `e2e/recibos-inquilino.spec.js`) usan un backend que guarda lo que se envía con `inquilinoId` y devuelve ese mismo PDF en `GET .../recibos/:id/archivo`; el visor lo dibuja con el pdf.js real. `realPdf(páginas)` (`e2e/support/files.js`) arma un PDF válido de varias páginas y `filePayload` (`e2e/support/multipart.js`) saca los bytes de un archivo del `multipart`.
- `playwright.config.js` reutiliza un servidor que ya esté en el puerto 5173 (`reuseExistingServer`). Si hay otro `npm run dev` de otro checkout abierto ahí, los tests corren contra ese código.
- Los datos de prueba son ficticios (prefijo `[TEST]`).
- Para depurar: `npx playwright test --ui` o `npx playwright test e2e/login.spec.js`.
- `accounts.google.com` responde con un script vacío. Vite incrusta `VITE_GOOGLE_CLIENT_ID` en el bundle, y el servidor del puerto 5173 puede ser uno ya abierto con tu `.env`; por eso los tests de Google corren contra dos servidores que Playwright levanta siempre él mismo (`e2e/support/servers.js`, nunca reutilizados): el 5183 con un Client ID falso y el 5184 sin ninguno. Las variables del entorno del proceso le ganan al `.env`, así que el resultado no depende de tu `.env`. Esos dos puertos tienen que estar libres.
