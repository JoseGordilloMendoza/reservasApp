# 04 - Glosario

La documentación usa español y el código usa inglés. La columna **En el código** indica el nombre técnico.

| Término | En el código | Definición |
|---|---|---|
| **Plataforma** | - | El sistema completo que operamos nosotros |
| **Negocio / tenant** | `Business` | Cliente de la plataforma que recibe reservas (un complejo de canchas, un consultorio) |
| **Cliente final** | `Customer` | Persona que hace una reserva en un negocio |
| **Usuario** | `User` | Persona que entra al panel (dueño del negocio o, después, su personal) |
| **Superadmin** | superuser | Usuario del equipo de la plataforma que administra negocios y suscripciones |
| **Recurso** | `Resource` | Lo que se reserva: una cancha, un profesional |
| **Servicio** | `Service` | Lo que se reserva en un recurso, con sus reglas. Puede ser por cita o por tiempo (D135) |
| **Por cita** | `Service.Kind.FIXED` | Servicio de duración y precio fijos (por ejemplo "sesión 50 min") |
| **Por tiempo** | `Service.Kind.RENTAL` | Servicio de alquiler: el cliente elige el inicio y cuánto dura, en bloques, entre un mínimo y un máximo (por ejemplo "Alquiler" de una cancha) |
| **Bloque** | `Service.block_minutes` | Unidad de tiempo de un servicio por tiempo: 30 o 60 minutos |
| **Tarifa por franja** | `RentalRate` | Precio por hora de un servicio por tiempo en ciertos días y horas (por ejemplo, la noche) |
| **Hueco** | - | Tiempo libre entre dos reservas que es más corto que la duración mínima y que nadie puede reservar |
| **Disponibilidad** | `AvailabilityRule` | Horario semanal en el que un recurso puede reservarse |
| **Bloqueo** | `Block` | Horario que el negocio cierra manualmente (mantenimiento, feriado, uso propio) |
| **Reserva** | `Booking` | Registro de un cliente final en un recurso y horario, con un estado |
| **Pendiente** | `pending` | Reserva creada que aún no se confirma y que bloquea el horario por un tiempo limitado |
| **Confirmada** | `confirmed` | Reserva aprobada por el negocio o automáticamente |
| **Completada** | `completed` | Reserva ya atendida |
| **Cancelada** | `cancelled` | Reserva anulada por el cliente o el negocio |
| **Expirada** | `expired` | Reserva pendiente que venció sin confirmarse |
| **No asistió** | `no_show` | El cliente no se presentó |
| **Confirmación automática / manual** | `settings` | Si la reserva se confirma sola o el negocio la aprueba |
| **Política de cancelación** | `settings` | Anticipación mínima con la que el cliente puede cancelar |
| **Plantilla de rubro** | `business_type` | Conjunto de valores iniciales según el tipo de negocio (cancha, psicólogo) |
| **Cliente verificado** | `verified` | Cliente que entró con Google para reservar: su correo está confirmado por Google. No tiene contraseña |
| **Cliente de confianza** | `trusted` | Cliente verificado, o con al menos una reserva atendida en ese negocio. Con el modo "automática para clientes de confianza", sus reservas se confirman solas |
| **Cliente fijo** | `BookingSeries` | El trato con quien viene todas las semanas a la misma hora (por ejemplo, todos los martes a las 19:00); cada fecha es una reserva (`Booking.series`) |
| **Suscripción** | `Subscription` | Pago periódico del negocio por usar la plataforma |
| **Link del negocio** | `slug` | Dirección pública propia del negocio, donde sus clientes reservan |
| **Link de gestión** | `manage_token` | Dirección única que permite al cliente ver o cancelar su reserva sin cuenta |
