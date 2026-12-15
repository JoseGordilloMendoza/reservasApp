# MiReserva — Cambios del frontend de P0 a P1

Este documento registra las diferencias implementadas respecto a la versión anterior al rediseño. Los cambios de producto se concentran en `frontend/` y utilizan los contratos y reglas de la API existente. La entrega se validó en local.

## P0 — Rediseño y flujo de reserva

| Área | Antes | Después |
| --- | --- | --- |
| Diseño | Tipografía Inter, paleta anterior y tema oscuro según la preferencia del sistema | Plus Jakarta Sans, azul principal `#2346D8`, fondo claro `#F4F7FD` y colores semánticos con texto para éxito, pendiente y error. El modo claro es el inicial y el selector guarda la preferencia en el navegador. |
| Inicio y navegación | Saludo móvil genérico, CTA «Reservar aquí» y acceso móvil a «Entrar» siempre visible | Bienvenida que explica que se puede reservar sin cuenta, CTA «Ver horarios», portadas y marcadores más compactos, y pestaña «Mis reservas». La pestaña de cuenta se muestra si Google está configurado o ya hay sesión. |
| Página del negocio | Portada con más altura en móvil | Portada panorámica compacta. La página se carga bajo demanda al entrar por su URL. |
| Calendario | Tira horizontal de fechas próximas | Calendario mensual con navegación entre los meses consultados, fecha seleccionada explícita y días sin horarios diferenciados de los que están fuera del periodo consultado. Las horas proceden de la disponibilidad real del servicio. |
| Revisión | Los datos de contacto acompañaban a la selección | Resumen antes de enviar con servicio, espacio, fecha, intervalo y precio de referencia cuando existe. Los datos introducidos se conservan al volver a elegir horario por un conflicto. |
| Envío en línea | El error de conexión aparecía como un fallo genérico | Se impide enviar sin conexión y repetir mientras hay una solicitud en curso. Si el servidor confirma un conflicto, se consulta la disponibilidad de nuevo. Ante un fallo ambiguo se indica que el resultado está por verificar y se desactiva el reenvío desde ese intento. |
| Boleto | Encabezados «Casi lista» y «Reserva lista», barras decorativas y mensaje compartido con servicio y hora | «Solicitud enviada» o «Reserva confirmada» según la API, con «Confirmación de cita» para psicología cuando se identifica el rubro. Código legible sin barras. Compartir por WhatsApp envía el nombre y la URL pública del negocio. El envío de un comprobante al negocio sigue siendo una acción aparte. |
| Mis reservas | El estado vacío enviaba al inicio | El estado vacío enlaza a Buscar y explica cómo recuperar el boleto de invitado desde el enlace privado o el correo facilitado durante la reserva. |
| Panel del negocio | Acciones generales antes de pendientes y filtros de reservas con desplazamiento horizontal | Solicitudes pendientes primero y filtros que pasan a la línea siguiente. «Marcar solicitud falsa» sustituye el texto «Era una broma» en la lista y el detalle. El alta manual también distingue los fallos ambiguos y pide verificar la lista antes de repetir. |
| Plataforma | Encabezado sin selector explícito de tema | Selector de tema integrado en el encabezado. En panel y plataforma se reservó espacio para evitar que «Salir» cubra el selector en móvil. |

**Recuperación de envíos.** Ante un fallo ambiguo, la interfaz indica cómo consultar Mis reservas, revisar el correo facilitado o contactar con el negocio. El alta manual remite al listado del panel. La recuperación garantizada de un envío de invitado cuando se pierde la respuesta depende de soporte adicional de la API.

## P1 — Agenda diaria del negocio

La agenda se abre desde **Reservas → Ver agenda** en `/panel/reservas/agenda`. Tiene un enlace de vuelta a la lista y mantiene Reservas como sección activa del panel.

- Empieza en el día actual de la zona horaria del negocio. Permite elegir fecha, ir al día anterior o siguiente, volver a hoy y filtrar por espacio.
- Agrupa cronológicamente reservas y bloqueos por espacio. Usa columnas en escritorio y lista en móvil. Las reservas muestran intervalo, servicio, cliente y estado, y enlazan a su detalle.
- Incluye reservas que empiezan el día anterior y siguen ocupando el espacio en la fecha elegida. Recorta el intervalo visible al día consultado. Las canceladas y vencidas se consultan en la lista de reservas.
- Muestra bloqueos por espacio y aplica los bloqueos generales a todos los espacios visibles. Carga páginas adicionales de reservas y bloqueos y ofrece reintentar si falla la carga.
- Al seleccionar un servicio, distingue consulta en curso, error y ausencia de horarios disponibles. Los horarios que devuelve la API enlazan a **Anotar** con servicio, fecha y hora precargados y editables. El alta manual sigue accesible cuando la disponibilidad pública falla.
- Los filtros se reinician al cambiar de negocio. La precarga solo se aplica cuando corresponde al negocio abierto y a un servicio activo. Las acciones de reserva y bloqueo actualizan las consultas afectadas.

## Archivos principales

| Cambio | Implementación |
| --- | --- |
| Tipografía, tema y colores de estado | [Estilos](../frontend/src/styles/index.css), [selector de tema](../frontend/src/components/ThemeButton.tsx) y [arranque](../frontend/src/main.tsx) |
| Inicio y navegación | [Inicio móvil](../frontend/src/components/MobileHome.tsx), [directorio](../frontend/src/components/BusinessDirectory.tsx), [barra pública](../frontend/src/components/CustomerTabBar.tsx) y [layout](../frontend/src/components/Layout.tsx) |
| Reserva pública | [Flujo de reserva](../frontend/src/components/BookingFlow.tsx), [calendario](../frontend/src/components/DateStrip.tsx) y [página del negocio](../frontend/src/pages/BusinessPage.tsx) |
| Boleto y recuperación | [Boleto](../frontend/src/components/Ticket.tsx), [pantalla del boleto](../frontend/src/pages/TicketPage.tsx), [mensajes de WhatsApp](../frontend/src/lib/ticketMessages.ts) y [Mis reservas](../frontend/src/pages/MyBookingsPage.tsx) |
| Operación del negocio | [Inicio del panel](../frontend/src/pages/panel/PanelHome.tsx), [lista de reservas](../frontend/src/pages/panel/BookingsPage.tsx), [detalle](../frontend/src/pages/panel/BookingDetailPage.tsx) y [alta manual](../frontend/src/pages/panel/NewBookingPage.tsx) |
| Agenda y datos | [Rutas](../frontend/src/App.tsx), [agenda](../frontend/src/pages/panel/AgendaPage.tsx), [cliente de API del panel](../frontend/src/lib/panelApi.ts) y [consultas](../frontend/src/lib/panelQueries.ts) |

## Validación registrada

| Fase | Resultado |
| --- | --- |
| P0 | 798 pruebas de frontend, 1.304 de backend como regresión del contrato y build de producción correctos. |
| P1 | 799 pruebas de frontend y build correctos. La prueba nueva cubre reservas que cruzan medianoche, bloqueos generales, filtro por espacio y precarga del alta manual. |
| Navegador | En Chromium se comprobó el cambio de fecha con teclado y la ausencia de desbordamiento horizontal en la agenda a 320 y 1440 px, en claro y oscuro. |

Las mediciones de rendimiento se excluyeron por decisión del proyecto. La auditoría completa de accesibilidad, la validación en iOS Safari y PWA, el piloto y las verificaciones del entorno publicado quedan pendientes para el lanzamiento.

## Dónde ver la entrega

- [Inicio](http://localhost:5173/)
- [Reserva de prueba en Canchas Los Andes](http://localhost:5173/canchas-los-andes)
- [Página de Consultorio Lucía](http://localhost:5173/consultorio-lucia)
- [Agenda del panel](http://localhost:5173/panel/reservas/agenda), con `canchas@demo.pe` y `demo12345`
- [Administración de plataforma](http://localhost:5173/plataforma), con `equipo@demo.pe` y `demo12345`
