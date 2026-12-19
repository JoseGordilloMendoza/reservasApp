# 07 - Arquitectura

> Borrador v0.2. Es una **propuesta** para discutir. Se apoya en la experiencia previa del equipo con Django, DRF y React (proyecto KAJA), lo que reduce el costo de aprendizaje.
>
> **Convención:** la documentación está en español; el código, los nombres de modelos, campos, rutas de la API y commits van en **inglés**. El [glosario](04-glosario.md) relaciona ambos.

## 1. Principios

1. **Monolito modular.** Una sola aplicación bien organizada en módulos. Para este tamaño, los microservicios solo añadirían complejidad.
2. **La base de datos protege la integridad.** Lo crítico (sin reservas solapadas) se garantiza con restricciones en PostgreSQL.
3. **Configuración antes que código.** Lo que varía por negocio vive en datos validados.
4. **Dependencias externas reemplazables.** Correo, almacenamiento y WhatsApp se usan detrás de una interfaz propia.
5. **Costo bajo.** Pocos componentes, todos con planes económicos o gratuitos.

## 2. Stack propuesto

| Capa | Elección | Motivo |
|---|---|---|
| Backend | Python, Django 5.2 y Django REST Framework | Ya lo conoces; el admin integrado queda como respaldo; el equipo usa su propio panel (M9) |
| Base de datos | PostgreSQL | Necesaria para la restricción de exclusión que evita solapamientos |
| Frontend | React con Vite y TypeScript, como PWA | Ya lo conoces; instalable y sin tiendas de apps |
| Tareas programadas | Comando de Django invocado por un cron externo, opcional | La corrección no depende de él (ver sección 4) |
| Correo | Proveedor transaccional con capa gratuita | Costo mínimo |
| Repositorio | Monorepo con `backend/`, `frontend/` y `docs/` | Documentación y código juntos |
| Contenedores | Docker y Docker Compose para desarrollo (PostgreSQL y backend) | Entorno reproducible. El despliegue sigue pendiente |

## 3. Multi-tenancy

**Una sola base de datos y un solo esquema, con una columna `business_id` en cada tabla del negocio.**

- Es lo más simple de operar y de migrar, y alcanza para cientos de negocios.
- El aislamiento se centraliza en una capa común: todas las consultas pasan por un gestor que filtra por negocio, y las pruebas automáticas verifican que no haya fugas (NF-02).
- La alternativa de un esquema por negocio queda descartada por complejidad de migraciones y operación.

El **negocio activo** se determina así: en la web pública, por el slug de la URL; en el panel, por el usuario autenticado.

## 4. Modelo de datos (borrador)

```
Business ──< Resource ──< Service
   │            │
   │            ├──< AvailabilityRule   (horario semanal)
   │            ├──< Block              (excepciones)
   │            └──< Booking >── Customer
   │
   ├──< User            (dueño; luego staff con roles)
   ├──< Customer        (por negocio, clave: celular)
   └─── Subscription    (plan, precio, vigencia)

Booking ──< BookingEvent   (historial de estados)
```

| Entidad | Campos clave |
|---|---|
| **Business** | `slug` único, `name`, perfil público, `timezone`, `business_type` (plantilla de rubro), `settings` (JSON validado), `status` |
| **Resource** | `business`, `name`, `is_active`, `position` |
| **Service** | `resource`, `name`, `duration_minutes`, `reference_price`, `settings` que sobrescribe la del negocio |
| **AvailabilityRule** | `resource`, `weekday`, `start_time`, `end_time` |
| **Block** | `resource` (o todo el negocio), `starts_at`, `ends_at`, `reason` |
| **Customer** | `business`, `name`, `phone` en formato `+51...`, `email` opcional, `is_blocked` |
| **Booking** | `business`, `resource`, `service`, `customer`, `starts_at`, `ends_at`, `status`, `expires_at`, `price_snapshot`, `duration_snapshot`, `source`, `series_id` (vacío en el MVP), `manage_token_hash`, `code` (6 caracteres, único por negocio), `payment_status`, `amount_paid`, `payment_method`, `arrived_at`, `internal_note` |
| **BookingEvent** | `booking`, `from_status`, `to_status`, `created_at`, `actor` |
| **Subscription** | `business`, `plan`, `price`, `starts_on`, `valid_until`, `status` |

Estados de `Booking.status` en código: `pending`, `confirmed`, `completed`, `cancelled`, `expired`, `no_show`.

### Integridad contra solapamientos

PostgreSQL permite una **restricción de exclusión** sobre rangos de tiempo. Django la soporta con `ExclusionConstraint` y la extensión `btree_gist`:

```
no puede haber dos filas con el mismo recurso y rangos de tiempo
que se solapen, salvo que el estado sea cancelled o expired
```

Solo `cancelled` y `expired` liberan el horario; `pending`, `confirmed`, `completed` y `no_show` lo ocupan. Así el historial tampoco tiene reservas solapadas. Los rangos son semiabiertos: una reserva que termina a las 19:00 no choca con otra que empieza a las 19:00.

Así, aunque dos solicitudes lleguen al mismo milisegundo, la base de datos rechaza la segunda. **Implementado y probado en el hito M1** (`backend/apps/bookings`).

> **Requisito del hosting:** el proveedor de PostgreSQL debe permitir la extensión `btree_gist`. Hay que confirmarlo antes de elegirlo.

### Expiración sin depender de un cron

La restricción no puede depender de la hora actual, y los hostings gratuitos a veces no ofrecen tareas programadas fiables. Por eso la corrección se logra así:

1. **Al consultar disponibilidad**, una reserva `pending` con `expires_at` vencido se trata como libre.
2. **Al crear una reserva**, dentro de la misma transacción se marcan como `expired` las pendientes vencidas que se solapan con el nuevo horario.
3. Un **cron opcional** pasa el resto a `expired` para mantener los datos ordenados y enviar avisos.

Si el cron falla, el sistema sigue siendo correcto.

### Configuración flexible

- `settings` del negocio y del servicio es un JSON cuya forma se valida con un esquema versionado.
- Al leer un valor se busca en este orden: **servicio → negocio → valor por defecto de la plataforma**.
- Al crear un negocio se elige una **plantilla de rubro** (cancha, psicólogo) que precarga sus valores. Después el negocio los ajusta como quiera.
- Agregar una opción nueva implica definirla en el esquema con su valor por defecto; los negocios existentes no necesitan migración.
- Al crear un negocio se guarda una **copia completa** de los valores de su plantilla. Así, un cambio posterior en los valores por defecto de la plataforma no altera el comportamiento de negocios ya creados.
- Al guardar se rechazan claves desconocidas y valores fuera de rango. Al leer se ignoran las claves obsoletas.

**Opciones implementadas** (`backend/apps/businesses/settings_schema.py`). Todos los tiempos van en minutos para evitar confusiones de unidades; la interfaz los mostrará en horas o días cuando convenga.

| Clave | Valor por defecto | Rango o valores |
|---|---|---|
| `confirmation_mode` | `manual` | `manual`, `automatic` |
| `pending_hold_minutes` | 120 | 5 a 10 080 |
| `cancellation_notice_minutes` | 1 440 | 0 a 43 200 |
| `min_booking_notice_minutes` | 60 | 0 a 43 200 |
| `booking_horizon_days` | 30 | 1 a 365 |
| `slot_interval_minutes` | 0 (automático, RN-112) | 0, o 5 a 240 |
| `buffer_minutes` | 0 | 0 a 240 |
| `max_active_bookings_per_customer` | 3 | 1 a 50 |

### Disponibilidad

Los horarios libres **no se almacenan**: se calculan al consultar, a partir de reglas, bloqueos y reservas. Evita datos desactualizados y facilita las reservas recurrentes más adelante.

**Implementado** en `backend/apps/availability/slots.py`:

- `get_available_slots(resource, service, from_date, to_date)` devuelve los horarios libres entre dos fechas locales, en UTC. Admite hasta 62 días por consulta.
- La lógica de cálculo (`build_slots`) es una función pura, sin acceso a la base de datos, lo que facilita probarla.
- Los horarios de atención se convierten de hora local a UTC con la zona horaria del negocio, así que un cambio de hora (por ejemplo en `America/New_York`) se calcula con tiempo real transcurrido. Perú no tiene cambio de hora, pero el código no lo asume.
- Una reserva pendiente cuya expiración ya pasó no ocupa el horario, aunque ningún proceso la haya marcado todavía como `expired`.
- El descanso entre reservas (`buffer_minutes`) lo aplica este cálculo y **no** la base de datos, que solo impide el solapamiento exacto. Por eso, cuando M4 cree reservas, debe volver a validar contra este cálculo dentro de la misma transacción.
- Los bloqueos (`Block`) sin recurso cierran todo el negocio.

**Reservar por tiempo (D135)**, en `backend/apps/availability/rental.py`:

- Un `Service` con `kind = "rental"` es un alquiler. `duration_minutes` es la reserva más corta, `max_duration_minutes` la más larga, `block_minutes` (30 o 60) el bloque, y `reference_price` el precio por hora. Sus tarifas por franja son filas de `RentalRate` (días como lista 0 a 6, hora de inicio, hora de fin con 00:00 como medianoche, precio por hora).
- `build_rental_options` es la función pura: devuelve cada inicio posible con sus fines y precios, sobre la grilla de bloques de cada horario. Aplica la regla de huecos (`rental_gaps`, una opción del negocio o del servicio: `avoid` o `allow`).
- `RentalPricing` cobra minuto a minuto con la tarifa de su franja, y redondea el total a céntimos.
- `rental_day` arma el día que ve el cliente: los bloques (`free`, `taken`, `unavailable`) y los inicios con sus fines.
- `get_available_slots` también responde para un alquiler, con la reserva más corta de cada inicio, para que la lista de días con horarios funcione igual.
- `get_available_slots` y `rental_day` comparten `booking_context` (límites, horarios, reservas y bloqueos), así que las reglas de anticipación, horizonte y descanso son las mismas para las dos formas.
- Al crear una reserva de alquiler, el servidor vuelve a calcular las opciones dentro de la transacción y guarda el precio calculado y la duración real en la reserva.

## 5. API

API REST en `/api/v1/`, dividida por audiencia:

| Zona | Ejemplo | Autenticación |
|---|---|---|
| Pública | Ver la tabla siguiente | Ninguna, con límite de solicitudes |
| Gestión del cliente | `GET /api/v1/public/bookings/{token}/` y `POST .../cancel/` | Token del link |
| Autenticación | `/api/v1/auth/login/`, `google/`, `refresh/`, `logout/`, `me/` | Ninguna (salvo `me/`), con límite de intentos |
| Panel del negocio | `/api/v1/panel/...` (ver más abajo) | Token JWT del usuario |
| Equipo de la plataforma | `/api/v1/platform/` y el área `/plataforma` (M9); `/admin/` de Django como respaldo | Superusuario activo |

### API pública implementada (M4)

| Método y ruta | Qué hace | Errores propios |
|---|---|---|
| `GET /api/v1/public/businesses/{slug}/` | Página del negocio: recursos y servicios activos, `accepting_bookings`, `opening_hours` (los 7 días, lunes primero, con las franjas de todos sus recursos activos unidas; `24:00` es medianoche; no considera bloqueos) y `open_override` ("open" o "closed" si el dueño lo marcó hoy, si no null) | 404 si no existe. Un negocio suspendido o vencido responde 200 con `accepting_bookings: false` y sin recursos |
| `GET /api/v1/public/businesses/{slug}/availability/?resource=&service=&date=[&to_date=]` | Horarios libres en UTC y zona horaria del negocio | 400 parámetros inválidos o rango mayor a 62 días |
| `GET /api/v1/public/businesses/{slug}/availability/day/?resource=&service=&date=` | Un día de un servicio por tiempo (D135): los bloques libres u ocupados (nunca por quién) y cada inicio con sus fines y precios. `POST .../bookings/` acepta `ends_at` para elegir uno de esos fines | 400 si el servicio no es por tiempo |
| `POST /api/v1/public/businesses/{slug}/bookings/` | Crea una reserva sin cuenta; devuelve `manage_token` una sola vez | 400 datos inválidos, 403 `booking_not_allowed`, 409 `slot_unavailable` o `too_many_active_bookings`, 429 demasiadas solicitudes |
| `GET /api/v1/public/bookings/{token}/` | Estado de la reserva, `can_cancel` y `cancel_deadline` | 404 |
| `POST /api/v1/public/bookings/{token}/cancel/` | Cancela la reserva | 403 `cancellation_window_closed`, 409 `not_cancellable` |
| `PUT` y `DELETE /api/v1/public/bookings/{token}/review/` | Escribe, cambia (`{google_credential, rating, comment}`) o borra (`{google_credential}`) la reseña de la reserva (D123). Responde con la reserva, que trae `can_review` y `review` | 400 token de Google inválido, 403 `review_not_allowed` (no completada, sin Google o pasados 30 días) o `review_wrong_account` |
| `GET /api/v1/public/businesses/{slug}/reviews/` | Las últimas 30 reseñas visibles, `count` y `average` (null con menos de 3). La página del negocio trae el mismo resumen en `reviews` | 404 si no existe |
| `POST /api/v1/public/me/session/` | Entra con `{google_credential}`: devuelve `{token, account}`. El token va después en el encabezado `X-Customer-Session` (30 días). Crea la cuenta la primera vez (D130) | 400 token de Google inválido |
| `GET` y `PATCH /api/v1/public/me/` | La cuenta: `name`, `email`, `phone` recordado y `favorites` con los datos de cada negocio. `PATCH` cambia `name` y `phone` | 401 `not_signed_in` |
| `PUT /api/v1/public/me/favorites/` | Reemplaza los favoritos: `{slugs}` del más nuevo al más viejo, hasta 30; los links que no existen se descartan | 401 |
| `GET /api/v1/public/me/bookings/` | Las reservas hechas con la cuenta de Google en cualquier negocio (solo las verificadas), hasta 100 | 401 |
| `GET`, y `POST .../cancel/`, `.../attendance/`, `PUT`/`DELETE .../review/` en `/api/v1/public/me/bookings/{id}/` | Lo mismo que por el link del boleto, por número y con la sesión. La reseña no pide Google | 404 si no es de la cuenta |
| `GET /api/v1/public/search/?q=` | Busca negocios por nombre o por un servicio activo que ofrecen (D131; ese servicio viene en `matched_service`), entre los que aceptaron aparecer y están recibiendo reservas (RN-47 a RN-50) | Vacío con menos de 2 letras; 429 demasiadas solicitudes |

Las rutas usan `businesses/{slug}` y `bookings/{token}` para que un negocio nunca pueda chocar con la ruta de reservas por su nombre. Los errores de reglas devuelven `{"code": "...", "detail": "..."}`; `code` es estable para el frontend y `detail` está en español.

**Cómo se crea una reserva** (`backend/apps/bookings/services.py`), todo dentro de una transacción:

1. Se bloquea la fila del recurso, de modo que las reservas de un mismo recurso se crean de una en una. Esto hace seguro el descanso entre reservas, que la base de datos no puede verificar por sí sola.
2. Se busca o crea al cliente por celular y se bloquea su fila; se rechaza si está bloqueado o ya llegó al máximo de reservas activas.
3. Se expiran las reservas pendientes vencidas que estorban en ese horario.
4. Se verifica que el horario sea exactamente uno de los que ofrece la disponibilidad.
5. Se inserta la reserva; la restricción de exclusión de PostgreSQL queda como respaldo final.
6. Se guarda un `BookingEvent` y se devuelve el token. En la base de datos solo queda su hash SHA-256.

Hay pruebas con hilos y conexiones reales: 8 solicitudes simultáneas al mismo horario producen una sola reserva, y el tope por cliente y el descanso entre reservas se respetan aunque las solicitudes lleguen a la vez.

**Límite de solicitudes** (por dirección del cliente): lectura 120 por minuto, creación de reservas 30 por hora, gestión por link 60 por minuto. En Perú varias personas comparten la misma dirección en redes móviles, por eso el límite de creación es holgado y el control real es el tope de reservas activas por celular.

**Borrado:** un recurso, servicio o cliente con reservas no se puede borrar (`RESTRICT`); un negocio completo sí, y arrastra todo lo suyo. Lo normal es suspender, no borrar.

### Autenticación (M5)

**Usuario:** modelo propio (`accounts.User`) donde el email es el identificador, guardado en minúsculas y único. Un `Membership` une a un usuario con un negocio y su rol (`owner` o `staff`); los superusuarios son el equipo de la plataforma y no tienen negocio.

**Sesión:** tokens JWT, porque el frontend se servirá desde otro dominio que la API.

| Ruta | Qué hace |
|---|---|
| `POST /api/v1/auth/login/` | Email y contraseña → `access` (15 min), `refresh` (7 días) y el usuario con sus negocios |
| `POST /api/v1/auth/google/` | Token de identidad de Google → la misma sesión |
| `POST /api/v1/auth/refresh/` | Renueva el acceso y **rota** el refresh: el anterior queda invalidado |
| `POST /api/v1/auth/logout/` | Invalida el refresh |
| `GET /api/v1/auth/me/` | Usuario actual y sus negocios |
| `POST /api/v1/auth/password-reset/` | Pide el enlace para cambiar la contraseña; responde igual exista o no el correo |
| `POST /api/v1/auth/password-reset/confirm/` | Con `uid`, `token` y la contraseña nueva: la cambia y cierra las sesiones |

- Correo o contraseña incorrectos dan siempre la misma respuesta (`invalid_credentials`), exista o no el correo.
- **Google** verifica firma, vencimiento, emisor y que el token se emitió para nuestro `GOOGLE_CLIENT_ID`. **Nunca crea cuentas**: los negocios los da de alta la plataforma, así que el dueño ya existe. Exige correo verificado por Google; la primera vez enlaza el id de Google al usuario y desde entonces se identifica por ese id. Otra cuenta de Google no puede apropiarse de un usuario ya enlazado.
- Límites de intentos: login 20/min por dirección y 5/min por correo (así no se reparten las pruebas de contraseña de una cuenta entre muchas direcciones), Google 20/min, refresh 60/min.
- El correo se compara sin distinguir mayúsculas, incluido el login del admin.

### API del panel del negocio (M5)

Cada petición actúa sobre **un** negocio del usuario: automático si tiene uno, o el indicado en la cabecera `X-Business` (su slug) si tiene varios. Todas las consultas filtran por ese negocio; un negocio ajeno responde igual que uno inexistente. Un negocio suspendido sigue accesible para su dueño.

| Ruta | Qué hace | Quién |
|---|---|---|
| `GET` y `PATCH /panel/business/` | Ver y editar el negocio: rubro (`category`, D129), formas de pago (`payment_methods`, D132: `yape` y `plin` con `phone` y `holder`, `transfer` con `bank`, `account`, `cci` y `holder`, y `cash: true`; las que quedan sin datos se descartan), nombre, descripción, dirección, teléfono, WhatsApp y opciones (se fusionan: solo cambian las enviadas) | Miembros |
| `PUT` y `DELETE /panel/business/logo/` y `/cover/` | Subir o reemplazar (multipart, campo `file`) y quitar el logo o la portada. Responde con el negocio. Errores: 400 `invalid_image`, 503 `images_unavailable`, 429 al pasar de 30 por hora | Miembros |
| `GET /panel/reviews/` y `PUT /panel/reviews/{id}/reply/` | Las reseñas del negocio (también las ocultas, marcadas) con la reserva a la que corresponden, y la respuesta pública del dueño (`{"reply": ""}` la quita). No se pueden borrar ni ocultar desde el panel | Miembros |
| `PUT /panel/business/open-now/` | `{"mode": "auto" | "open" | "closed"}`: lo que la página dice hoy sobre estar abierto (D127). "open" y "closed" valen hasta el fin del día del negocio. Responde con el negocio, con `open_override` | Miembros |
| `GET` y `POST /panel/resources/`, `GET`, `PATCH` y `DELETE /panel/resources/{id}/` | Los espacios: canchas, consultorios o profesionales. Se desactivan con `is_active`; solo se borran sin reservas. Cada uno trae `has_hours` (si tiene horario semanal) | Miembros |
| `GET` y `PUT /panel/resources/{id}/schedule/` | Horario semanal completo del recurso, reemplazado de una vez | Miembros |
| `GET` y `POST /panel/services/`, `GET`, `PATCH` y `DELETE /panel/services/{id}/` | Qué reserva el cliente, su duración, precio de referencia, opciones propias, la forma (`kind`: por cita o por tiempo, con `max_duration_minutes`, `block_minutes` y `rates`, D135), `description` (hasta 300) e `includes` (una cosa por línea, hasta 8 de 80; la página pública lo da como lista) | Miembros |
| `GET /panel/bookings/` | Reservas con filtros (estado, recurso, fechas locales, texto) y paginación | Miembros |
| `POST /panel/bookings/` | Registra una reserva tomada por teléfono o WhatsApp | Miembros |
| `GET /panel/bookings/{id}/` | Detalle con historial de estados | Miembros |
| `POST /panel/bookings/{id}/confirm/ reject/ cancel/ complete/ no-show/` | Cambios de estado | Miembros |
| `GET /panel/customers/`, `GET` y `PATCH /panel/customers/{id}/` | Fichas de clientes, nombre, correo y bloqueo | Miembros |
| `GET` y `POST /panel/blocks/`, `DELETE /panel/blocks/{id}/` | Ver, crear y quitar bloqueos de horario | Miembros |

"Miembros" son todos los usuarios del negocio, dueño o personal: hoy tienen los mismos permisos. La clase `IsOwner` existe para lo que afecte a la cuenta (usuarios, suscripción) cuando se agregue.

Los errores de reglas siguen el formato `{"code", "detail"}`: `invalid_transition`, `booking_expired`, `not_started_yet`, `slot_unavailable`, `slot_blocked`, `slot_in_past`.

Detalles de la configuración:

- **Horario semanal:** varias ventanas por día, sin solaparse (pueden tocarse). Un fin de `00:00` significa medianoche y `00:00`-`00:00` abierto todo el día; las horas pasada la medianoche van en una segunda ventana del día siguiente. El reemplazo es atómico: un horario inválido deja el actual intacto.
- **Borrar:** un recurso o servicio con reservas devuelve 409 `has_bookings` y hay que desactivarlo. Sin reservas se borra, y con un recurso se van sus servicios y su horario.
- **Un servicio no cambia de recurso**, y editar su precio o duración no altera las reservas ya hechas, que conservan los suyos.
- **Duración por defecto** de un servicio nuevo: la que sugiere el tipo de negocio (60 min canchas, 50 min psicólogos), también visible en `GET /panel/business/`.
- Un recurso o servicio de otro negocio se rechaza igual que uno que no existe.

Aún no hay: foto por espacio ni galería (D120) ni cambio de contraseña estando dentro del panel (solo recuperarla por correo).

### Imágenes del negocio (D120)

- **Camino de una imagen.** El dueño la sube a la API (`apps/api/panel`); `apps/images/processing.py` la comprueba, la endereza, le quita los datos de la cámara, la reduce y la pasa a WebP; `apps/images/storage.py` la guarda. El negocio solo guarda la **clave** (`b12/logo-3fa9c1d2e4b56789.webp`, con 16 dígitos al azar para que cada imagen nueva tenga otra dirección y el navegador pueda guardarla por un año).
- **Dónde se guarda** va detrás de una interfaz propia (`put`, `delete`): R2 en producción, disco en desarrollo (Django la sirve en `/media/`) y memoria en las pruebas. Sin R2 configurado en producción, subir responde 503 y las páginas no muestran imágenes.
- **Cómo se ve.** Las respuestas públicas traen `logo_url` (negocio, inicio) y `cover_url` (negocio), armadas con `IMAGES_BASE_URL` y la clave. Un **Worker** (`tools/images-worker/`) lee el bucket privado y entrega solo nombres con el formato que escribe la API; lo demás es 404.
- **Variables de la API:** `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET` e `IMAGES_BASE_URL`. Pasos en [el despliegue](10-despliegue.md).

### Correos y recuperación de contraseña (M8)

- **Envío:** el sistema estándar de correo de Django, configurado por variables de entorno (`EMAIL_HOST`, `EMAIL_PORT`, `EMAIL_HOST_USER`, `EMAIL_HOST_PASSWORD`, `DEFAULT_FROM_EMAIL`). Sin `EMAIL_HOST` los correos se imprimen en la consola del backend. `FRONTEND_URL` da la base de los enlaces dentro de los correos.
- **`notifications/mail.py`:** un correo por destinatario, sin repetidos, que nunca lanza excepciones: un fallo se registra (sin guardar la dirección) y el resto sigue.
- **`notifications/messages.py`:** el texto de cada correo, sin enviar nada. **`events.py`:** quién recibe qué en cada cambio. Las reglas están en RN-34 a RN-38.
- **Después de guardar:** los servicios de reservas programan el aviso con `transaction.on_commit(..., robust=True)`. Si la operación se deshace no sale nada, y un error dentro del aviso se registra sin afectar la reserva. Debe ser una función normal y no un `functools.partial`, porque Django usa el nombre de la función al registrar el fallo.
- **Avisos al celular (D139):** `push.py` cifra y firma cada aviso (RFC 8291 y 8292) y lo entrega al servicio del navegador; `subscriptions.py` guarda y olvida dispositivos; `frontend/public/push-sw.js` lo muestra y abre la página. Un dispositivo que ya no existe (404 o 410) se borra solo. Si cambia `SECRET_KEY`, el panel vuelve a suscribir el dispositivo al abrirse; los avisos de clientes pendientes se pierden.
- **Correos de reservas:** apagados mientras el remitente sea `resend.dev` (`EMAIL_NOTICES`).
- **Envío en segundo plano** (`background.py`, hasta tres hilos) en las reservas, para que nadie espere al servidor de correo, y en recuperar contraseña, para que el tiempo de respuesta no delate si el correo existe. Con `EMAIL_IN_BACKGROUND=0` todo corre en el momento, que es lo que usan las pruebas.
- **Enlace de recuperación:** el generador de tokens de Django (`default_token_generator`), atado a la contraseña y al último ingreso, de ahí que sirva una sola vez. Dura una hora (`PASSWORD_RESET_TIMEOUT`). Cambiar la contraseña pone en la lista negra los refresh tokens del usuario.
- **Límites:** pedir enlace 10/hora por dirección y 3/hora por correo; confirmar 20/hora por dirección.

### API de la plataforma y suscripciones (M9)

Solo para el equipo (superusuarios activos); un dueño recibe 403. Rutas bajo `/api/v1/platform/`:

| Ruta | Qué hace |
|---|---|
| `GET dashboard/` | Negocios por estado, suscripciones por situación, cobrado del mes y esperado al mes, reservas de 30 días, los más activos y los que requieren atención |
| `GET`/`POST businesses/` | Lista (búsqueda `q`, filtro `filter`: active, suspended, past_due, expiring, no_subscription) y alta con dueño y suscripción |
| `GET`/`PATCH businesses/{slug}/` | Ficha; edita nombre, tipo y zona horaria (el link no se cambia, D79) |
| `POST businesses/{slug}/suspend/`, `reactivate/` | Suspender (con motivo) y reactivar |
| `GET`/`PUT businesses/{slug}/subscription/` | Ver, crear o ajustar; mover la vigencia pide `reason` |
| `GET`/`POST businesses/{slug}/payments/` | Historial y registro de pagos |
| `GET`/`POST businesses/{slug}/users/`, `PATCH`/`DELETE .../{id}/`, `POST .../{id}/send-link/` | Personas del negocio, su rol y el reenvío del correo de acceso |
| `POST businesses/{slug}/support-session/`, `POST support-sessions/{id}/end/` | Abrir y terminar una sesión de soporte |
| `GET activity/` | Registro de actividad (filtros `business` y `kind`) |

- **Apps nuevas:** `billing` (`Subscription`, `SubscriptionPayment`, el estado con gracia y los pagos) y `platformadmin` (`ActivityLog`, `SupportSession`, alta guiada y auditoría).
- **Una sola pregunta, "¿está operativo?"** (`billing.is_operational`) decide en los cuatro lugares donde nace una reserva: la página pública, el cálculo de horarios, la reserva del cliente y la que anota el dueño. La página pública responde con `accepting_bookings: false` y sin recursos en lugar de un 404; disponibilidad y reserva sí responden 404.
- **Fechas:** cada negocio se juzga en su calendario; los conteos de toda la plataforma usan el día de Lima.
- **Soporte:** el panel acepta la cabecera `X-Business` de un superusuario solo si tiene una `SupportSession` abierta de ese negocio (suya, sin terminar, sin vencer); entonces actúa con el rol de dueño. Un middleware registra cada cambio exitoso (`POST`, `PATCH`, `PUT`, `DELETE`) sin guardar el cuerpo.
- **Avisos al dueño:** `GET /panel/business/` incluye `subscription` (estado, vigencia, gracia y días restantes, sin precio ni plan) y `support` (solo durante una sesión de soporte).
- **Alta:** el dueño nuevo se crea sin contraseña y recibe el correo para elegirla (mismo mecanismo que recuperar contraseña); uno existente conserva su cuenta y se le avisa. Todo ocurre en una transacción: si algo falla, no queda nada a medias.

### Documentación interactiva y salud

La API se documenta sola con drf-spectacular (OpenAPI 3): cada endpoint nuevo aparece en la lista sin escribir nada aparte.

| Ruta | Contenido |
|---|---|
| `/api/docs/` | Lista de endpoints interactiva (Swagger UI) |
| `/api/redoc/` | La misma documentación en formato de lectura |
| `/api/schema/` | Esquema OpenAPI en bruto |
| `/api/health/` | Estado de la API y de la base de datos; devuelve 503 si la base no responde |

La documentación está **activa en desarrollo y desactivada en producción** por defecto (se activa con `API_DOCS_ENABLED=1`). Todo endpoint exige autenticación salvo que declare lo contrario.

## 6. Estructura del repositorio

```
reservasApp/
  docs/
  backend/
    config/            ajustes del proyecto
    apps/
      businesses/      negocio, suscripción, configuración y plantillas
      catalog/         recursos, servicios
      core/            endpoint de salud y utilidades compartidas
      api/public/      API pública de reservas (serializadores, vistas, rutas)
      availability/    reglas, bloqueos, cálculo de horarios libres
      bookings/        reserva, estados, expiración
      customers/       clientes y bloqueos
      notifications/   correo y enlaces de WhatsApp (interfaz reemplazable)
      accounts/        usuarios y acceso
  frontend/
    src/
      public/          flujo de reserva del cliente
      panel/           panel del negocio
```

## 7. Hosting con herramientas gratuitas

El objetivo es gastar lo mínimo. Los planes gratuitos cambian con frecuencia y las fuentes consultadas (blogs de terceros, octubre de 2026) se contradicen en detalles, así que **todo esto debe confirmarse en las páginas oficiales antes de elegir**.

| Pieza | Candidatos | Observaciones |
|---|---|---|
| Frontend | [Cloudflare Pages](https://dev.to/build996/vercel-vs-netlify-vs-cloudflare-pages-free-frontend-hosting-compared-3h9g) o Netlify | Permiten uso comercial en el plan gratuito. **Evitar Vercel Hobby**: su plan gratuito es solo no comercial |
| Base de datos | [Neon o Supabase](https://flaviocopes.com/database-hosting-options/) | Ambos tienen plan gratuito con límites de almacenamiento y de inactividad (Supabase pausa proyectos inactivos). **No pude confirmar que ofrezcan `btree_gist`**, y es obligatorio |
| Backend | [Render, PythonAnywhere u otros](https://appliku.com/post/free-django-hosting/) | Render gratuito se duerme tras un tiempo sin uso y tarda de 30 a 60 segundos en despertar. Railway y Fly.io no tienen plan gratuito permanente |

**Elegido (D82): Cloudflare Pages, Render de pago y Neon.**

Lo que se verificó en las páginas oficiales (octubre de 2026):

- **Neon** lista `btree_gist` entre sus extensiones (versión 1.7 en PostgreSQL 15 a 17) y no indica restricciones por plan. Su almacenamiento gratuito es de 0.5 o 1 GB según la fuente.
- **Render gratuito:** el servicio web se duerme tras 15 minutos sin visitas y tarda cerca de un minuto en despertar; la base de datos gratuita **expira a los 30 días**, así que no sirve. Mantenerlo despierto con pings está desaconsejado por el personal de Render en sus foros.
- **Supabase** pausa los proyectos gratuitos tras una semana sin uso y no pude confirmar `btree_gist`; por eso se descartó.
- **Railway y Fly.io** ya no tienen un plan gratuito real, según blogs.

**Hallazgos de la documentación oficial del 31 de octubre de 2026** (detalle y fuentes en [10 - Despliegue de prueba](10-despliegue.md)):

- **Render gratis bloquea el correo saliente** por los puertos 25, 465 y 587. Se usa el 2587 de Resend (D83); si no sale, plan B: la API HTTPS de Resend.
- **Render gratis no tiene pre-despliegue ni disco persistente**, por eso las migraciones corren al arrancar (`start.sh`). Puede reiniciar el servicio en cualquier momento.
- **Neon** ofrece São Paulo (`aws-sa-east-1`), que no se puede cambiar después; suspende el cómputo a los 5 minutos sin uso y despierta en unos cientos de milisegundos. Por eso `CONN_HEALTH_CHECKS` está activo (D84).
- **Cloudflare** ahora recomienda Workers para proyectos nuevos; Pages sigue vigente y entrega `index.html` en cualquier ruta si no hay un `404.html`.

**Pendiente de confirmar antes de contratar:** el precio actual del servicio de pago de Render (los blogs hablan de unos 7 dólares al mes), la región más cercana a Perú de Render y de Neon (para no sumar latencia), que Cloudflare Pages resuelva cualquier ruta con `index.html`, y que la restricción de exclusión funcione de verdad creándola en una base de prueba de Neon.

**Riesgo principal:** un sistema de reservas que tarda un minuto en abrir pierde clientes del negocio. Por eso el backend va en un plan que no se duerme.

### Buscador del inicio

- **Campos del negocio:** `listed` (el dueño lo activa; apagado por defecto) y `search_name` (el nombre en minúsculas y sin tildes, que `save()` mantiene al día; una migración de datos llenó el de los negocios que ya existían).
- **Sin extensiones:** la normalización se hace en Python (`businesses/search.py`) y no con `unaccent`, porque algunos proveedores de base de datos no la ofrecen.
- **Consultas:** se leen hasta 40 candidatos con su suscripción en una sola consulta, se ordenan (los que empiezan con lo escrito primero) y se quedan los 8 primeros que estén operativos.
- **Límites:** `public_search` 60 por minuto por dirección.

## 8. Decisiones de arquitectura propuestas

| # | Decisión |
|---|---|
| A1 | Monolito modular con Django y DRF |
| A2 | PostgreSQL con restricción de exclusión para impedir solapamientos |
| A3 | Multi-tenancy por columna `business_id` en un solo esquema |
| A4 | Configuración en JSON validado con herencia servicio → negocio → plataforma, y plantillas por rubro |
| A5 | Disponibilidad calculada, no almacenada |
| A6 | Frontend React con Vite y TypeScript como PWA |
| A7 | Expiración correcta sin cron (al consultar y al crear), con cron opcional |
| A8 | Panel de la plataforma propio en `/plataforma`; el admin de Django solo como respaldo (D72) |
| A9 | Monorepo; documentación en español, código en inglés |

## 9. Preguntas abiertas

1. **Proveedor de hosting concreto.** Falta decidir y probar `btree_gist` (ver sección 7).
2. **Dominio.** ¿Subdominio por negocio o ruta (`app.pe/negocio`)? La ruta es más simple y no requiere configuración de DNS por negocio.
3. **Nombre del producto**, que define el dominio.
