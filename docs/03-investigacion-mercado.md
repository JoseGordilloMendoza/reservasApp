# 03 - Investigación de mercado

> Resultado de una primera búsqueda general (octubre de 2026). Es una orientación, no un estudio. Varias fuentes son páginas de los propios proveedores, y no se encontraron precios ni cifras de uso en Perú. Todo lo marcado como "por verificar" debe confirmarse antes de decidir.

## Canchas deportivas

| Plataforma | Qué es | Notas |
|---|---|---|
| [GoCancha](https://www.descubre.vc/gocancha) | Startup peruana con app para buscar y reservar canchas (fútbol, tenis, básquet) | Enfoque marketplace |
| [AlquiláTuCancha](https://infonegocios.info/nota-principal/se-cansaron-de-llamar-a-cada-club-para-poder-alquilar-una-cancha-y-crearon-una-app-asi-es-alquilatucancha) | App nacida en Argentina; según prensa, presente en Perú y otros países | Presencia actual en Arequipa: por verificar |
| [Easycancha](https://www.descubre.vc/noticia/easycancha-se-expande-a-per-como-el-airbnb-del-f-tbol-2025-01-11) | Marketplace chileno que anunció expansión a Perú en 2025 | Estado actual y alcance: por verificar |
| [CanchaYa](https://gust.com/companies/canchaya) | Sistema de gestión para complejos de canchas con reserva online | Operación en Perú: por verificar |

También hay tesis universitarias peruanas sobre plataformas de reserva de canchas ([UPC](https://repositorioacademico.upc.edu.pe/handle/10757/622092), [ULIMA](https://repositorio.ulima.edu.pe/handle/20.500.12724/12082)), lo que indica que el problema está reconocido localmente.

## Psicólogos y servicios por cita

| Plataforma | Qué es | Notas |
|---|---|---|
| [AgendaPro](https://agendapro.com/pe/psicologos/software-para-psicologos) | Software de agenda para servicios por cita, con página para Perú | Fuerte en belleza y bienestar. Precios desde unos US$19 a US$29 al mes según agregadores (por verificar) |
| [Reservo](https://agendapro.com/blog/reservo-agendapro-cual-es-la-mejor/) | Plataforma chilena de agenda con recordatorios por SMS, email y WhatsApp | La comparación citada es de un competidor |
| [Anolla](https://anolla.com/es/software-para-psicologos) | Software de reservas para psicólogos | Cifras autoreportadas |
| [SimplyBook.me](https://simplybook.me/index.php/br/medical/online-scheduling-software-for-psychologists) | Agenda en línea personalizable | Sin datos específicos de Perú |

## Qué sugiere esto

1. **El espacio ya está ocupado.** Existen marketplaces de canchas y software de agenda por cita. Competir de frente con ellos en funciones no es el camino.
2. **Posible diferenciación:** simplicidad extrema, precio en soles, trato cercano en Arequipa y una configuración que se adapta al negocio, sin comisiones ni pasarela obligatoria.
3. **Marketplace vs link propio:** los marketplaces de canchas ya existen; un link propio por negocio evita competir por la demanda y apoya la decisión D2.
4. **Psicólogos:** las herramientas existentes suelen añadir fichas clínicas y facturación, que no entran en este proyecto.

## Cómo se modelan las reservas (diciembre de 2026)

Búsqueda sobre cómo organizan las reservas las plataformas conocidas, para decidir D135. Son páginas de ayuda de los propios proveedores.

**1. Alquiler de un espacio por tiempo.** El cliente elige espacio, inicio y duración.

- [Playtomic](https://helpmanager.playtomic.com/hc/en-gb/articles/20535323617425-Availability-Fixed-Flexible-reservations) (pádel y tenis): cada club ofrece una o varias duraciones, las más comunes de 60, 90 y 120 minutos ([duración flexible](https://helpmanager.playtomic.com/hc/en-gb/articles/20534683083793-Flexible-Booking-Duration)). El precio sale de reglas por franja horaria. Tiene tres reglas para los inicios: *fija* (una sola duración, inicios seguidos), *flexible evitando huecos* (recomendada en horas punta) y *flexible permitiendo huecos* (más inicios, para horas tranquilas).
- [AlquiláTuCancha](https://atcsports.io/software-administracion-gestion-deportiva/tutoriales-sistema-reservas-alquila-tu-cancha): cada club define sus duraciones y precios; un turno cargado a mano con otra duración se corrige el precio a mano.
- [Skedda](https://support.skedda.com/en/articles/105740) (salas y espacios): reglas de precio por espacio, duración, hora del día, día de la semana y tipo de usuario.

**2. Cita por servicio.** El cliente elige el servicio (duración y precio fijos), después el profesional y la hora.

- [Fresha](https://www.fresha.com/help-center/knowledge-base/online-profile/599-learn-how-clients-book-appointments-online) y [Booksy](https://biz.booksy.com/en-us/blog/how-to-use-processing-time-to-get-more-business): servicio, luego profesional; Booksy deja usar el tiempo de espera dentro de un servicio para otro cliente.
- [AgendaPro](https://dcx13p9dsx90t.cloudfront.net/assets/manual_agendapro-eaa1da8a917a92a699298471e509472b.pdf): las salas o box son un recurso asociado a los servicios, que limita cuántas citas caben a la vez.

**3. Un servicio por cada duración.** [SimplyBook.me](https://help.simplybook.me/wiki/Rentals) indica crear "Alquiler 1 hora", "Alquiler 2 horas", etc. Es lo que MiReserva hacía antes de D135; en foros se señala lo rígido que resulta para alquilar ([caso en Microsoft Bookings](https://techcommunity.microsoft.com/t5/Office-365/Microsoft-Bookings-How-to-make-adjustable-timeslots/m-p/168675)).

[SuperSaaS](https://d.supersaas.com/info/doc/getting_started/schedule_types) ofrece literalmente las dos agendas: por recurso (duración elegida por el cliente) y por servicio.

**Precios de día y de noche en canchas.** En Lima, [Fuchigol](https://fuchigol.com/precios) reúne tarifas publicadas por 117 canchas: mediana de S/ 85 la hora de día y S/ 135 de noche (59 % más). La [municipalidad de San Borja](https://www.gob.pe/42303-alquilar-canchas-deportivas-en-san-borja) cobra S/ 140 de día y S/ 160 de noche. Hay canchas que cobran por turnos de 1 h 30. **En Arequipa no se encontraron tarifas separadas** (solo un "desde S/ 30 la hora" en Sabandía, en [Fuchigol](https://fuchigol.com/canchas)): se pregunta a los negocios piloto.

## Pendiente de investigar

- Precios reales en soles de las alternativas (probar versiones gratuitas o de prueba).
- Qué usan hoy los negocios de canchas en Arequipa (WhatsApp, cuaderno, hojas de cálculo).
- Entrevistar a 3 a 5 dueños de canchas y a 2 a 3 psicólogos.
- Si [Playtomic](https://playtomic.io) u otras plataformas de pádel y tenis operan en Perú.
- Requisitos legales: protección de datos personales y datos de salud.
