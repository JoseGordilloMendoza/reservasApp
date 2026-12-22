# 06 - Reglas de negocio

> Borrador v0.1. Los valores numéricos son **valores por defecto propuestos** y todos se pueden cambiar por negocio.

## Disponibilidad

- **RN-01.** La disponibilidad se calcula a partir del horario semanal del recurso, menos los bloqueos y las reservas activas (pendientes y confirmadas).
- **RN-02.** Un horario se ofrece si cumple la anticipación mínima y el horizonte máximo configurados. *Por defecto: reservar con al menos 1 hora de anticipación y hasta 30 días adelante.*
- **RN-03.** Los inicios posibles siguen el intervalo configurado (cada 30 min o cada hora), contado desde el inicio de cada bloque de atención (si abre a las 18:30 con intervalo de 1 h, los inicios son 18:30, 19:30...). Una reserva debe terminar antes de que cierre el bloque. Se respeta el descanso entre reservas si existe; el descanso aplica alrededor de otras reservas, no alrededor de bloqueos.
- **RN-03b.** Un horario que termina a las 00:00 significa "hasta la medianoche", y 00:00 a 00:00 significa "abierto todo el día". Las horas después de medianoche se registran como un segundo horario del día siguiente; una reserva puede cruzar la medianoche si ambos horarios se tocan.
- **RN-03c.** El horizonte cuenta días calendario en la zona horaria del negocio: con 30 días, se ofrece hasta el día 30 contado desde hoy.
- **RN-04.** Un bloqueo creado sobre un horario con reservas existentes **no las cancela**; la aplicación avisa al negocio de los conflictos para que decida.

## Reserva

- **RN-05.** Dos reservas activas no pueden solaparse en el mismo recurso. Si dos clientes reservan el mismo horario a la vez, gana uno y el otro recibe un aviso para elegir otro horario.
- **RN-06.** Con confirmación **automática**, la reserva nace confirmada. Con confirmación **manual**, nace pendiente.
- **RN-07.** Una reserva pendiente bloquea el horario hasta su fecha de expiración. *Por defecto: 2 horas, o hasta 30 minutos antes del inicio si eso ocurre antes.*
- **RN-08.** Una reserva pendiente que vence pasa a **expirada** y libera el horario. Una reserva expirada no se puede confirmar; el negocio puede crear una nueva.
- **RN-09.** El negocio puede crear reservas manuales (las que le piden por teléfono o WhatsApp), que nacen confirmadas. Pueden quedar fuera del horario de atención y de los límites de anticipación, no respetan el descanso entre reservas, y se permiten para un cliente bloqueado o que llegó al tope: decide el dueño. Aun así no pueden solaparse con otra reserva ni con un bloqueo, ni estar enteramente en el pasado.
- **RN-09b.** El negocio puede confirmar, rechazar o cancelar una reserva en cualquier momento (sin el plazo de anticipación del cliente), y marcarla como atendida o como "no asistió" una vez que empezó. Una reserva pendiente vencida no se puede confirmar ni rechazar.
- **RN-10.** El precio mostrado es **referencial**: la plataforma no cobra. Cada reserva conserva el precio vigente al crearla (RS-05).

## Cancelación

- **RN-11.** El cliente puede cancelar con su link una reserva **confirmada** si falta al menos la anticipación configurada. *Por defecto: 24 horas (12 en canchas).* Una reserva **pendiente** puede cancelarse siempre mientras siga pendiente: todavía no es un compromiso del negocio y se libera sola al vencer su bloqueo.
- **RN-12.** Pasado ese plazo, el cliente no puede cancelar por su cuenta una reserva confirmada y debe contactar al negocio. Una reserva ya vencida, cancelada o atendida no se puede cancelar.
- **RN-13.** El negocio puede cancelar una reserva en cualquier momento.
- **RN-14.** Cancelar una reserva libera el horario inmediatamente.

## Cliente

- **RN-15.** El cliente se identifica por su **celular** dentro de cada negocio, normalizado al formato internacional (`+51...`). Un mismo celular en dos negocios son dos clientes distintos en cada uno.
- **RN-15b.** Los celulares peruanos se aceptan como `987654321`, `51987654321` o `+51 987 654 321` y se guardan como `+51987654321`. Los números de otros países deben empezar con `+` y llevar el código de país.
- **RN-16.** Un cliente bloqueado no puede crear reservas en ese negocio. El mensaje que ve es genérico ("no es posible completar la reserva, contacta al negocio") y no revela que fue bloqueado.
- **RN-16b.** Un cliente puede tener como máximo 3 reservas activas (pendientes o confirmadas, que aún no terminaron) por negocio. El límite es configurable por negocio (`max_active_bookings_per_customer`).
- **RN-17.** El link de gestión da acceso solo a esa reserva.

## Suscripción

- **RN-18.** Un negocio suspendido, o con la suscripción vencida más allá de sus días de gracia, no ofrece horarios ni recibe reservas nuevas. Su página pública no desaparece: explica que no está recibiendo reservas por ahora y deja contactarlo. Sus reservas ya hechas se conservan, los boletos de sus clientes siguen funcionando y su dueño puede entrar al panel.
- **RN-19.** Suspender un negocio no borra ningún dato.
- **RN-40.** La suscripción tiene plan, precio mensual acordado y la fecha hasta la que vale (inclusive, en el calendario del propio negocio). Un negocio sin suscripción registrada no vence nunca.
- **RN-41.** Al vencer hay **5 días de gracia**: sigue recibiendo reservas y su panel avisa hasta cuándo. Pasados, se comporta como suspendido. Se calcula al consultar, sin tarea programada.
- **RN-42.** Cada pago recibido (Yape, Plin, transferencia, efectivo) se registra con los meses que cubre. Si el negocio sigue al día, los meses nuevos continúan desde el final actual; si ya había vencido, empiezan el día del pago. Un pago no se edita: un error se corrige moviendo la vigencia, con un motivo.
- **RN-43.** Suspender exige un motivo y no depende de la suscripción: un negocio suspendido a mano sigue suspendido aunque pague, hasta que se reactive. Reactivar no reabre a un negocio con la suscripción vencida.
- **RN-44.** Un negocio nunca se queda sin dueño: no se puede quitar ni bajar de rol al último.
- **RN-45.** El equipo de la plataforma solo entra al panel de un negocio con una sesión de soporte: tiene motivo, dura 2 horas, se puede terminar antes y es personal. Mientras dura, el panel lo dice con una barra fija. Quedan registrados su inicio, su fin y cada cambio hecho (método y dirección, nunca el contenido).
- **RN-46.** Todo lo que hace el equipo sobre un negocio (altas, cambios, suspensiones, pagos, ajustes de vigencia, personas y soporte) queda en un registro que no se edita y que sobrevive aunque se borre el negocio o la persona.

## Acceso

- **RN-20.** Los usuarios del panel son dados de alta por la plataforma junto con su negocio. Entran con correo y contraseña o con su cuenta de Google; Google nunca crea cuentas nuevas.
- **RN-21.** El correo no distingue mayúsculas. Un correo o una contraseña incorrectos dan la misma respuesta, para no revelar qué correos existen.
- **RN-22.** Los intentos de acceso están limitados por dirección y por correo. Superado el límite, ni la contraseña correcta entra hasta que pase el minuto.
- **RN-23.** La sesión dura mientras se renueve: el acceso vence a los 15 minutos y la renovación a los 7 días. Cada renovación invalida la anterior, y cerrar sesión la invalida del todo.
- **RN-24.** Un usuario actúa sobre un solo negocio por petición. Si pertenece a varios, indica cuál. Nunca ve ni modifica datos de otro negocio.
- **RN-25.** Quien pertenece a un negocio, sea dueño o personal, puede operar todo el panel: reservas, clientes y bloqueos (y, cuando exista, la configuración). Los negocios son pequeños y quien atiende lo hace todo. La diferencia entre dueño y personal se reserva para lo que afecte a la cuenta, como gestionar usuarios o la suscripción.
- **RN-26.** Un dueño de un negocio suspendido sigue pudiendo entrar a consultar sus datos.
- **RN-27.** El teléfono de un cliente identifica a la persona en ese negocio y no se puede cambiar; sí su nombre y correo, y se puede bloquear.
- **RN-39.** Quien olvidó su contraseña pide un enlace por correo. La respuesta es la misma y llega igual de rápido exista o no la cuenta, para no revelar quién está registrado. El enlace sirve una sola vez y vale una hora; al usarlo se cierran las sesiones abiertas. Una cuenta que solo entra con Google también puede fijar una contraseña así. Los pedidos están limitados por dirección y por correo.

## Clientes de confianza y reservas de broma

Antes lo único que impedía una reserva falsa era que el dueño no la confirmara (confirmación manual, el modo por defecto) y el tope de reservas por celular, que se evade escribiendo otro número. Estas reglas lo refuerzan sin pedirle cuenta a nadie (D97 a D103). **Implementadas:** RN-66 a RN-72 y RN-75 a RN-76. **Pendientes:** RN-73 (adelanto) y RN-74 (anti-robots).

- **RN-66.** Un cliente es **verificado** si reservó entrando con Google en el momento; si no, es no verificado. Ser verificado no lo vuelve cliente de otro negocio ni da acceso a ningún panel.
- **RN-67.** Un cliente es **de confianza** en un negocio si es verificado o tiene al menos una reserva atendida (completada) allí. Quien está bloqueado o tiene al menos una falta (un "no asistió") no lo es.
- **RN-68.** Con el modo **automática para clientes de confianza**, la reserva de un cliente de confianza nace confirmada; la de cualquier otro nace pendiente, como en el modo manual.
- **RN-69.** A un cliente que no es de confianza le valen 1 reserva activa a la vez y una espera de 30 minutos (en lugar de 3 y 2 horas), sea cual sea el modo de confirmación. La espera nunca es mayor que la del resto. Ambas cifras se configuran por negocio y el dueño puede igualarlas a las de los demás clientes.
- **RN-70.** En cada reserva pendiente el dueño ve una señal: verificado con Google, cliente conocido (con el número de reservas atendidas), primera vez, o con faltas (no se presentó o canceló sin avisar). Si el cliente no entró con Google ni es conocido, la señal le recuerda que la plataforma no sabe quién es y que lo confirme por su lado (WhatsApp, una llamada, un adelanto) antes de aceptar (D122).
- **RN-71.** El dueño puede descartar una reserva pendiente como broma: se rechaza, el horario se libera y el cliente queda bloqueado en ese negocio. Se puede deshacer desde la ficha del cliente.
- **RN-72.** Un cliente que acumula 2 "no asistió" en un negocio queda bloqueado allí automáticamente (la cifra se configura; 0 lo desactiva). El bloqueo muestra el mismo mensaje genérico de siempre (RN-16).
- ~~**RN-73.**~~ *(Descartada con D101: el adelanto lo acuerdan el dueño y el cliente, y la aplicación solo lo registra.)* Si el negocio pide adelanto a los clientes nuevos, su reserva queda pendiente hasta que el dueño registre el adelanto; si no llega antes de que venza la espera, se libera sola.
- **RN-75.** Una misma cuenta de Google cuenta como una sola persona en un negocio, aunque reserve con varios celulares: sus reservas activas se suman para el tope.
- **RN-76.** Un celular enlazado a una cuenta de Google solo es de confianza cuando quien reserva vuelve a entrar con esa misma cuenta. Quien escribe ese número sin Google, o con otra cuenta, queda como cliente nuevo y no hereda el buen nombre.
- **RN-74.** Al reservar sin verificar se pasa un chequeo anti-robots. Quien entró con Google no lo ve. Si el servicio del chequeo falla, la reserva sigue sin él, para no cerrar el negocio.

## Avisar que va

- **RN-77.** El cliente puede avisar que va a ir desde su boleto, solo si la reserva está **confirmada** y faltan **24 horas o menos** para que empiece. Antes, o una vez empezada, la respuesta explica por qué no.
- **RN-78.** Avisar es solo informar al negocio: no cambia el estado de la reserva, no la libera ni la asegura, no avisa por correo y no cambia lo que el cliente puede hacer (cancelar sigue sujeto a su plazo).
- **RN-79.** Avisarlo otra vez no cambia nada y conserva la hora del primer aviso.
- **RN-80.** El dueño ve en la reserva si el cliente avisó y a qué hora, y en la lista, para las reservas confirmadas de las próximas 24 horas, quién avisó y quién no. Esa marca desaparece cuando el cliente llega.
- **RN-81.** Los mensajes de WhatsApp ya escritos dependen de la reserva: una pendiente puede recibir "no pude confirmar"; una pendiente o confirmada sin pagar puede recibir "cómo pagar" si el negocio escribió su texto de cobro; una confirmada que aún no llegó puede recibir un recordatorio, que pide confirmar solo si el cliente no lo ha hecho. A una reserva terminada o rechazada no se le ofrece ninguno.

## Contraseña temporal

- **RN-60.** Al abrir un negocio o agregar a alguien, el equipo elige entre enviar un correo o entregar una contraseña temporal. Una persona que ya tenía cuenta conserva su contraseña con cualquiera de las dos, y con la temporal no se envía ningún correo.
- **RN-61.** La contraseña temporal tiene 12 caracteres en tres grupos (por ejemplo `k7mq-4xpd-9tzw`) sin caracteres que se confundan, se muestra una sola vez y no se guarda ni se escribe en el registro de actividad.
- **RN-62.** Mientras tenga una temporal, la cuenta solo puede ver quién es, cambiar su contraseña o salir; el panel y el área del equipo responden `password_change_required`.
- **RN-63.** Cambiar la contraseña pide la actual, exige que sea distinta y que pase las reglas de contraseñas, y cierra todas las demás sesiones. Elegirla desde el enlace del correo también deja de pedir el cambio.
- **RN-64.** El equipo puede dar una contraseña temporal nueva a cualquier persona de un negocio: se cierran sus sesiones y debe elegir otra al entrar. Queda en el registro de actividad quién la dio y a quién.
- **RN-65.** Entrar con Google a una cuenta con temporal la deja sin contraseña y sin cambio pendiente.

## Avisos por correo

- **RN-34.** Cuando un cliente reserva en línea, todos los usuarios activos del negocio reciben un correo con los datos de la reserva y, si está pendiente, hasta cuándo se mantiene el horario. Cuando el cliente cancela, también se les avisa.
- **RN-35.** Si el cliente dejó su correo, recibe un correo al reservar (pendiente o confirmada), cuando el negocio confirma, rechaza o cancela, y cuando el horario vence sin respuesta. Sin correo no se le escribe; el botón de WhatsApp sigue disponible.
- **RN-36.** Solo el primer correo al cliente trae el enlace a su boleto, porque ese enlace se genera una vez y no se puede reconstruir. Los siguientes traen los datos de la reserva y cómo contactar al negocio.
- **RN-37.** Un correo que falla no impide, no deshace ni retrasa la reserva ni su cambio de estado. El fallo se registra. Los avisos salen una vez que el cambio quedó guardado, nunca antes.
- **RN-38.** Las reservas que anota el propio negocio solo avisan al cliente (si dejó su correo); el negocio ya lo sabe.

## Buscador

- **RN-47.** Un negocio solo aparece en el buscador del inicio si su dueño no lo apagó en sus ajustes. Un negocio nuevo empieza visible (D85).
- **RN-48.** El buscador no muestra negocios suspendidos ni con la suscripción vencida más allá de sus días de gracia, y no gasta un lugar en ellos.
- **RN-49.** Se busca por nombre sin importar mayúsculas ni tildes ("lucia" encuentra "Lucía"), con al menos 2 letras. Los nombres que empiezan con lo escrito van primero. Nunca devuelve más de 8 resultados y no hay manera de listar todos los negocios.
- **RN-50.** De cada resultado solo se muestra lo que ya es público: nombre, link, tipo, color y dirección.

## Código, llegada y pago de una reserva

- **RN-51.** Toda reserva tiene un código de 6 caracteres, único dentro de su negocio, que no cambia. Se muestra como ABC-DEF y se busca sin importar mayúsculas, espacios ni el guion.
- **RN-52.** Quien busca por código solo ve reservas de su propio negocio. Un texto que parece código no se toma como parte de un teléfono, salvo que sean solo dígitos.
- **RN-53.** El dueño o su equipo pueden marcar la llegada del cliente (y deshacerla) mientras la reserva esté pendiente, confirmada o atendida. Una cancelada o vencida no se puede marcar.
- **RN-54.** El pago de una reserva es un registro: sin pagar, adelanto o pagada, con monto y método (Yape, Plin, transferencia, efectivo u otro). Un adelanto necesita monto mayor que cero y menor que el precio; pagada sin monto toma el precio; sin pagar borra monto y método.
- **RN-55.** Lo que falta por cobrar es el precio de la reserva menos lo registrado, nunca negativo, y no existe si el servicio no tiene precio. La lista "Con saldo" muestra las reservas vigentes o atendidas que no están pagadas.
- **RN-56.** La nota privada (hasta 500 caracteres) la ven solo el negocio y su equipo, nunca el cliente.
- **RN-57.** Registrar pago, llegada o nota no cambia el estado de la reserva ni libera o toma horarios.
- **RN-58.** El correo y el boleto del cliente llevan el código y, si el negocio lo escribió, cómo pagar (hasta 300 caracteres). Una reserva cancelada, rechazada o vencida no pide pago.
- **RN-59.** Un negocio nuevo aparece en el inicio salvo que su dueño lo desmarque (D85), y la lista del inicio muestra hasta 12, los más nuevos primero (D86).

## Datos de la página del negocio

- **RN-82.** El negocio marca lo que tiene su lugar entre una lista fija de 14 características (estacionamiento, luz para la noche, techado, vestidores, baños, casilleros, wifi, aire acondicionado, entrada sin escalones, cafetería o snacks, aceptan mascotas, apto para niños, ambiente privado, sala de espera). No se repiten, se muestran en el orden en que las marcó y una que no existe se rechaza.
- **RN-83.** Las redes (Instagram, Facebook, TikTok) se escriben como usuario o como link; la página web, como dirección. Se guardan siempre como link https, sin lo que viene después de "?", y **solo se aceptan si apuntan a la red que dicen ser**: un link de Instagram que lleva a otro sitio se rechaza con un mensaje que dice qué escribir. Se pueden dejar vacías o quitar.
- **RN-84.** "Cómo llegar" usa el link de Google Maps (o Waze) que el negocio pegó. Si no pegó ninguno pero escribió su dirección, el botón busca esa dirección en Google Maps. Sin ninguno de los dos, el botón no aparece.
- **RN-85.** Las reglas de la casa son hasta 8, de una línea cada una, con 600 caracteres en total. Las líneas vacías se descartan y los espacios sobrantes se limpian.
- **RN-86.** La sección "Sobre este lugar" solo aparece si el negocio llenó algo. En el celular va después de la reserva, para que reservar siga cerca del inicio; en pantalla ancha, bajo el cartel del negocio.
- **RN-87.** El boleto lleva la dirección, "Cómo llegar" y las reglas ("Antes de venir") de una reserva que todavía sirve; una cancelada o vencida no los muestra.

## Lo que el cliente guarda en su celular

- **RN-88.** Los favoritos y los datos recordados viven solo en el navegador del cliente: no se envían ni se guardan en el servidor, y no existen en otro celular. Si el navegador bloquea el almacenamiento, todo sigue funcionando y solo se pierde al cerrar.
- **RN-89.** Un cliente guarda hasta 30 favoritos, sin repetir; al llegar al límite se descarta el más antiguo. Un favorito se actualiza (nombre, color, dirección) cada vez que el cliente abre la página de ese negocio.
- **RN-90.** Lo que se recuerda de una persona es su nombre, celular y correo. **Aceptar los términos no se recuerda nunca.**
- **RN-91.** Si al terminar una reserva la casilla "Recordar mis datos" está desmarcada, lo que había guardado se borra. El cliente también puede borrarlo cuando quiera desde su reserva o desde Mis reservas.
- **RN-92.** Recordar datos no cambia nada en el servidor: el negocio recibe los mismos datos de siempre, y la confianza del cliente (RN-75 y RN-76) no depende de ellos.

## Imágenes del negocio

- **RN-93.** Un negocio tiene como máximo **un logo y una portada**. Son opcionales: sin ellos la página se ve como siempre, y una imagen que no carga desaparece sin dejar un ícono roto.
- **RN-94.** Se aceptan **JPG, PNG y WebP de hasta 8 MB** (y hasta 40 millones de pixeles). Lo que no sea una imagen de verdad se rechaza aunque lleve extensión de imagen, y un GIF también.
- **RN-95.** Se guardan siempre como **WebP**, reducidas (logo hasta 512 px, portada hasta 1600 px, sin ampliar), derechas y **sin los datos de la cámara**, como el lugar donde se tomó la foto.
- **RN-96.** Cambiar o quitar una imagen **borra la anterior**. Si ese borrado falla, el cambio sigue valiendo: sobra un archivo, no se pierde nada. Quitar lo que no existe no cambia nada.
- **RN-97.** Solo quien está dentro del panel del negocio sube o quita imágenes, con un máximo de **30 subidas por hora** por persona. Si no hay dónde guardarlas, la respuesta es "no disponible" y nada cambia.
- **RN-98.** **La portada nunca lleva texto encima.** El nombre y los textos van siempre sobre el color del negocio.

## Reseñas (D123)

- **RN-99.** Puede reseñar quien tiene una reserva **completada** en el negocio y la hizo **entrando con Google**. Una reserva da derecho a **una sola reseña**, que se puede escribir hasta 30 días después de la hora reservada. Para publicarla, cambiarla o borrarla hay que entrar con la **misma cuenta de Google** con la que se hizo la reserva; tener el link del boleto no alcanza.
- **RN-100.** Una reseña tiene de **1 a 5 estrellas** y un comentario opcional de hasta 500 caracteres. Quien la escribió puede editarla o borrarla.
- **RN-101.** Junto a la reseña se muestra el **nombre y la inicial del apellido** de quien la escribió, y el mes en que fue. Nunca su correo ni su celular.
- **RN-102.** El dueño puede **responder una vez** cada reseña, en público. No puede borrarla, pero sí **ocultarla de su página** y volver a mostrarla cuando quiera (D149). Oculta, no se ve en la página ni cuenta para el promedio.
- **RN-103.** La plataforma puede **ocultar** una reseña ofensiva o que no trata de la visita. Una reseña oculta no cuenta para el promedio. Lo que oculta la plataforma, el dueño no puede volver a mostrarlo.
- **RN-104.** El **promedio** aparece **solo con 3 reseñas visibles o más**, en la cabecera de la página y en la sección de reseñas. Con 1 o 2 se muestran las reseñas y un aviso de que el promedio llega desde 3; sin ninguna, la sección dice "Aún sin reseñas" y quién puede dejarlas. El número de reseñas es siempre el real.



## Configuración del negocio

- **RN-28.** El negocio edita su nombre, descripción, dirección, teléfono, WhatsApp, color, cómo le pagan, los datos de su página (RN-82 a RN-86) y opciones. Su link, tipo, zona horaria y estado los fija la plataforma.
- **RN-29.** Las opciones se cambian de una en una: solo se modifican las que se envían, y si una es inválida no se cambia ninguna.
- **RN-30.** Un recurso o servicio que ya tiene reservas no se borra: se desactiva, y deja de ofrecerse sin afectar las reservas hechas. Sin reservas sí se puede borrar.
- **RN-31.** Cambiar el precio o la duración de un servicio, o el horario de un recurso, no altera las reservas ya hechas.
- **RN-32.** El nombre de un recurso es único dentro del negocio. Un servicio pertenece a un solo recurso y no se mueve a otro.
- **RN-33.** El horario semanal tiene varias ventanas por día que no se solapan; un horario sin ventanas deja el recurso cerrado.

## Plantillas de rubro

Cada rubro tiene necesidades distintas, así que al crear un negocio se elige una plantilla que precarga los valores. Después el negocio los ajusta libremente (CF-09). Los valores de las columnas son **iniciales y deben validarse con negocios reales**.

| Valor | Valores generales | Cancha | Psicólogo |
|---|---|---|---|
| Duración del servicio | 60 min | 60 min | 50 min |
| Intervalo entre inicios (RN-112) | Automático | Automático | Automático |
| Descanso entre reservas | 0 min | 0 min | 10 min |
| Confirmación | manual | manual | manual |
| Bloqueo de una reserva pendiente | 2 h | 2 h | 12 h |
| Anticipación para cancelar | 24 h | 12 h | 24 h |
| Anticipación mínima para reservar | 1 h | 1 h | 12 h |
| Horizonte de reserva | 30 días | 30 días | 30 días |

Los valores de la columna **Valores generales** son los de las reglas RN-02, RN-07 y RN-11.

**Implementado** en `backend/apps/businesses/presets.py`. Al crear un negocio se copian todos los valores de su plantilla; el negocio queda con su propia copia. La duración del servicio no es una opción del negocio: es el valor sugerido al crear un servicio nuevo. En el código los tiempos se guardan en minutos (por ejemplo, 24 h = `1440`); ver [07-arquitectura.md](07-arquitectura.md).

## Reservar por tiempo (D135)

Por validar con los negocios piloto: los valores por defecto y la regla de huecos.

- **RN-105.** Cada servicio se reserva de una de dos formas. **Por cita**: duración y precio fijos (una sesión de 50 min, un corte). **Por tiempo**: es un alquiler, y el cliente elige cuándo empieza y cuánto dura (una cancha, una sala). Un negocio puede tener servicios de las dos formas. Al crear un servicio, la forma sugerida sale del rubro: deportes y salas y estudios, por tiempo; los demás, por cita.
- **RN-106.** En un servicio por tiempo, el día se divide en **bloques** de 30 o 60 minutos (30 por defecto), contados desde que abre cada horario. Una reserva empieza al inicio de un bloque, dura bloques enteros, y dura al menos la **duración mínima** y como mucho la **máxima** del servicio (por defecto, de 1 a 3 horas).
- **RN-107.** El servicio por tiempo tiene un **precio por hora** y puede tener **tarifas por franja**: días de la semana, una hora de inicio y una de fin, y su precio por hora (por ejemplo, lunes a viernes de 18:00 a 23:00, S/ 135 la hora). Cada minuto se cobra con la tarifa de su franja, o con el precio por hora si ninguna aplica: una reserva que cruza del día a la noche paga cada parte con su tarifa. El total queda guardado en la reserva (RN-10). Si alguna parte no tiene precio, la reserva no muestra precio. Las franjas de un mismo servicio no pueden pisarse.
- **RN-108.** **Huecos.** El negocio elige entre **evitar huecos** (por defecto) y **permitirlos**. Si los evita, solo se ofrece una reserva si el tiempo libre que deja antes y después, en ese espacio, es cero o alcanza la duración mínima. Ejemplo: con mínimo de 1 hora, si alguien reservó de 8:00 a 10:30, la siguiente puede empezar a las 10:30 o desde las 11:30, pero no a las 11:00, porque dejaría media hora que nadie puede reservar. El tiempo que ya pasó o que queda antes de la anticipación mínima no cuenta como hueco.
- **RN-109.** Para elegir, el cliente ve el **día completo** del espacio en bloques: cuáles están libres y cuáles ocupados (sin decir por quién), y para cada inicio posible, hasta dónde puede extenderse y cuánto costaría.
- **RN-110.** Una reserva por tiempo cumple todas las demás reglas: anticipación, horizonte, descanso entre reservas, tope por cliente, confirmación y espera de las pendientes.
- **RN-111.** Una reserva manual del negocio en un servicio por tiempo elige su inicio y su fin, y como las demás manuales (RN-09) no respeta mínimo, máximo, bloques ni huecos. El precio se calcula igual que en RN-107.
- **RN-112.** **Cada cuánto empieza un horario** en un servicio por cita. Por defecto es **automático**: lo que dura el servicio más el descanso, hasta un máximo de una hora. Así un corte de 30 min sale a las 8:00, 8:30 y 9:00, sin huecos; una sesión de 50 min con 10 de descanso, cada hora; y uno de 90 min, también cada hora. El negocio puede fijar otro valor, por ejemplo 60 para empezar siempre a la hora en punto.
- **RN-113.** **Recordatorio.** Una reserva pendiente que nadie respondió se recuerda al negocio **una sola vez**, cuando queda la mitad de su plazo o 30 minutos, lo que sea menos. Con un plazo de menos de 10 minutos no hay recordatorio.
- **RN-114.** Un **cliente fijo** tiene los mismos días de la semana y la misma hora entre dos fechas. Lo crea el negocio; todas sus fechas nacen confirmadas. Una fecha ocupada o bloqueada se salta solo si el dueño la vio; si se ocupó mientras tanto, no se guarda nada.
- **RN-115.** Si paga **por fecha**, debe lo de las fechas que ya pasaron y no están pagadas; las futuras no aparecen en "Con saldo". Si paga **por mes**, debe los meses ya empezados con al menos una fecha, hasta que se paguen o el dueño los cierre por menos.
- **RN-117.** El negocio puede **mover** una reserva pendiente o confirmada que no haya terminado. Puede quedar fuera del horario de atención, pero no sobre otra reserva ni un bloqueo. Si sigue pendiente, su plazo no pasa de la nueva hora de inicio. Lo que el cliente pagó se conserva y se vuelve a calcular lo que falta.
- **RN-116.** Terminar un horario fijo cancela sus fechas desde el día elegido y conserva lo anterior. Renovarlo sigue con los mismos días, hora y precio.

## Pendiente de decidir

- ¿Qué pasa con las reservas ya confirmadas cuando un negocio se suspende por impago?
- ~~¿Se permite que el cliente reserve varios bloques seguidos en una sola operación?~~ Sí, en los servicios por tiempo (D135, RN-105 a RN-111).
