# Notificaciones — resumen diario

> Estado: **implementado en la Fase 7** ([ADR-0017](../architecture/decisions/ADR-0017-pwa-y-web-push.md)). Política pura en `backend/src/modules/notifications/reminder-policy.ts` (con tests); envío en `push.service.ts`.

## Qué se envía

Un solo aviso por día: **"Tenés N palabras para repasar."** Al tocarlo se abre la práctica. Nunca incluye las palabras ni otros datos personales, porque se ve en la pantalla bloqueada.

## Cuándo

Una tarea del backend revisa cada 5 minutos a las personas con notificaciones activadas y al menos una suscripción activa. Se manda el aviso si se cumple todo:

1. Hoy (fecha local, en la zona horaria del perfil) todavía no se mandó (`user_preferences.last_reminder_on`).
2. La hora local es igual o posterior a la elegida (`reminder_local_time`; si no hay, 19:00) y no pasaron más de **3 horas**. Si el servidor estuvo caído o el horario silencioso tapó la hora, se manda dentro de ese margen; si no, ese día no hay aviso.
3. No es horario silencioso (`quiet_hours_start`–`quiet_hours_end`, que puede cruzar la medianoche).
4. Hay **al menos una palabra vencida** (sin archivadas ni suspendidas). Si no hay nada que repasar, no se molesta.

Antes de enviar se marca el día con una actualización condicional: si dos ejecuciones se cruzan, solo una envía.

## Consentimiento y control

- El permiso del navegador se pide **solo** al tocar "Activar notificaciones", después de explicar qué se manda y cuándo.
- La persona elige la hora y el horario silencioso; puede mandar una notificación de prueba y desactivarlas.
- Desactivar apaga el resumen para la cuenta y quita la suscripción de ese navegador.
- Cerrar sesión quita la suscripción de ese navegador; cerrar sesión en todos los dispositivos o eliminar la cuenta las borra todas.
- En iPhone/iPad, Web Push solo funciona con TIPI instalada en la pantalla de inicio; la interfaz lo explica.

## Fallas

- 404/410 del servicio de push (el navegador anuló la suscripción) → se borra.
- Cualquier otra falla suma `failure_count`; a las 5 seguidas, `disabled_at`. Un envío exitoso reinicia el contador.
