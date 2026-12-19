# 14 - Prueba con clientes reales (pilotos)

Lo que debe estar listo antes de entregar la aplicación a un negocio, y cómo configurarlo con el dueño.

## Antes de empezar

1. **Correos.** Hasta verificar un dominio propio en Resend, los avisos **no llegan a los dueños ni a los clientes**: solo a la dirección con la que se creó la cuenta. Pasos en [10-despliegue.md](10-despliegue.md). Mientras no haya dominio:
   - El dueño debe mirar el panel (Inicio, "Por confirmar") varias veces al día.
   - Pedir al cliente que toque **Avisar por WhatsApp** en su boleto.
   - En **Reglas de reserva**, subir "Tiempo para confirmar a un cliente nuevo" (30 minutos por defecto), porque al vencer el horario se libera solo, o elegir la confirmación automática.
   - "Olvidé mi contraseña" tampoco funciona: la contraseña la cambia el equipo.
2. **Servidor.** El plan gratuito se duerme. El despertador cubre de 7:00 a 22:59 (D119); fuera de esas horas la primera visita puede tardar cerca de un minuto. Para cobrar, pasar al plan pagado (D82).
3. **Google.** Entrar una vez con Google en el sitio publicado, como cliente y como dueño.

## Configurar una cancha con el dueño

1. **Espacios:** uno por cancha ("Cancha 1", "Cancha 2"). No uno por duración.
2. **Horario:** llenarlo en la primera y marcar **Usar este horario también en** las demás.
3. **Servicios:** uno por cancha, **Por tiempo**. Mínimo, máximo, precio por hora y, si la noche cuesta más, **Agregar otro precio**.
4. Si ya tenía "Alquiler 1 hora" y "Alquiler 2 horas": editar uno, pasarlo a **Por tiempo** (pide el precio otra vez, ahora por hora) y desactivar el otro.
5. **Reglas de reserva:** cómo se confirman, anticipación y cancelación.
6. Reservar desde otro celular y comprobar el total de día, de noche y cruzando las dos tarifas.

## Recorrido de prueba

- [ ] Un cliente reserva, el dueño la ve y la confirma, y el boleto cambia a "Confirmada".
- [ ] El mismo horario ya sale "Ocupado" desde otro celular.
- [ ] El cliente cancela y el horario vuelve a estar libre.
- [ ] El dueño anota una reserva que le pidieron por teléfono, con hora de fin.
- [ ] El dueño bloquea un espacio y deja de ofrecerse.

## Qué preguntar a los pilotos

- ¿Su mínimo es 1 hora? ¿Aceptan medias horas sueltas? (RN-108)
- ¿Desde qué hora empieza la tarifa de noche? ¿Cambia el fin de semana o en feriados? (los feriados aún no tienen tarifa propia)
- ¿En cuánto tiempo alcanzan a confirmar?
- ¿Algún cliente pidió dos horarios separados en un mismo pedido? (hoy se hacen dos reservas, D136)
