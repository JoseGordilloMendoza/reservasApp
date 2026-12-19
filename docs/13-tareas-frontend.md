# 13 - Tareas de frontend (diciembre de 2026)

La lógica de reservar por tiempo (D135, RN-105 a RN-111) ya está en el servidor y en los tipos del frontend (`lib/types.ts`, `lib/panelTypes.ts`, `api.rentalDay`). Falta la parte visible. Cada tarea dice qué pantalla tocar y qué datos usar. Los textos van en español, sin raya larga, y se prueban en celular de 390 px y en escritorio, en claro y en oscuro.

> **Estado (2026-12-19):** hechas 1, 2, 3 y de la 5 a la 11, en la rama `front-2` (D136). La 12 funciona con los inicios posibles; mostrar la grilla completa en la agenda queda como mejora. **Pendiente:** la 4 (íconos y aspecto de los demás rubros).

## Datos para probar en local

`python manage.py seed_demo` crea **Canchas Los Andes** con dos canchas **por tiempo**: de 1 a 3 horas, en bloques de 30 minutos, S/ 60 y S/ 70 la hora, y de lunes a viernes desde las 19:00, S/ 80 y S/ 90. El panel entra con `canchas@demo.pe` / `demo12345`. Si la base ya tenía la demo, borra ese negocio o conviértelo a mano para ver los datos nuevos.

## A. Estéticas (se pueden empezar ya)

1. **Volver al saludo "Hola, {nombre}"** en el inicio del panel (`pages/panel/PanelHome.tsx`) y en el inicio del celular cuando hay cuenta (`components/MobileHome.tsx`). Revierte esa parte de D134: anotarlo en `02-decisiones.md`.
2. **Página del negocio** (`pages/BusinessPage.tsx`): el logo centrado sobre la línea entre la portada y el contenido, con el nombre al lado.
3. **"Guardar" arriba, junto a "Compartir"** en la página del negocio (`components/FavoriteButton.tsx`).
4. **Íconos y aspecto de los demás rubros** (`lib/categories.ts`, `components/CategoryGrid.tsx`). El rubro `canchas` ya se llama "Deportes". El inicio ya muestra solo los rubros que tienen negocios.

## B. Reservar por tiempo, del lado del cliente

Un servicio es por tiempo cuando `service.kind === "rental"`. Si `kind` no llega, es `"fixed"` (por cita) y todo sigue como hoy.

5. **"¿Qué reservas?"** (`components/ServicePicker.tsx`, `components/ServiceDetails.tsx`): un servicio por tiempo se muestra por su **espacio** ("Cancha 1"), con "S/ {reference_price} la hora" y, si tiene `rates`, cada franja ("Lun a vie desde 19:00: S/ 80 la hora"). Duración: "de {duration_minutes} a {max_duration_minutes} min".
6. **Paso "¿Cuándo?" con bloques** (`components/BookingFlow.tsx`, `components/SlotGrid.tsx`):
   - El calendario del mes no cambia: `api.availability` también responde para alquileres (un día tiene horarios si hay algún inicio posible).
   - Al elegir un día, pedir `api.rentalDay(slug, { resource, service, date })`.
   - Mostrar `blocks` como botones "09:00 – 09:30": `free` normal, `taken` en gris con "Ocupado", `unavailable` apagado. Nunca se dice quién ocupa.
   - Primero se toca el **inicio** (solo los que están en `starts`), después **hasta dónde** (solo los `ends` de ese inicio). Lo que queda fuera no se puede tocar.
   - Abajo: **"Total: 1 h 30 · S/ 75"** con el `price` del fin elegido. Si `price` es `null`, se muestra la duración sin precio.
   - Los horarios vienen en UTC: mostrarlos en la zona del negocio (`timezone`), como hoy.
7. **Enviar** `ends_at` en `api.createBooking` (`NewBooking.ends_at`). Si alguien ganó el horario entretanto, la respuesta es 409 como hoy: volver a pedir el día.
8. **"Revisa tu reserva" y boleto**: inicio y fin, duración y total. La reserva ya trae `duration_minutes` y `price` reales.

## C. Panel

9. **Formulario de servicio** (`pages/panel/ServicesPage.tsx`):
   - Selector **"Por cita" / "Por tiempo"**, que empieza en `business.suggested_service_kind` (el servidor sugiere "Por tiempo" para Deportes y Salas).
   - Por tiempo: duración mínima y máxima, bloque de 30 o 60 minutos, precio por hora y una lista de **franjas** (días, desde, hasta, precio por hora). Una franja que pasa la medianoche se escribe como dos.
   - Se envía `kind`, `duration_minutes`, `max_duration_minutes`, `block_minutes`, `reference_price` y `rates`. Enviar `rates` reemplaza todas las franjas.
   - El servidor responde los errores en español por campo (por ejemplo "Dos franjas se pisan el viernes").
   - Una ayuda corta: "Por cita: duración y precio fijos, como una sesión. Por tiempo: el cliente elige cuánto, como una cancha."
10. **Horario de un espacio** (`pages/panel/SchedulePage.tsx`): casillas **"Aplicar también a"** con los demás espacios; se envían como `also_to: [ids]` en el mismo `PUT`.
11. **Anotar reserva** (`pages/panel/NewBookingPage.tsx`): si el servicio es por tiempo, pedir también la hora de fin y enviarla como `ends_at`. El dueño puede poner cualquier fin; el precio lo calcula el servidor con las franjas.
12. **Agenda** (`pages/panel/AgendaPage.tsx`): para un alquiler, la consulta de horarios puede usar `api.rentalDay` y mostrar la grilla del día.

## Fuera de esta lista

- Un servicio pertenece a un solo espacio (D135): no hay "cualquier profesional".
- El adelanto no es una regla de la aplicación: lo acuerdan el dueño y el cliente, y el panel ya lo registra (D89, D101 descartada).
