# Disparador de avisos en el VPS

Lo que hace que los avisos de la agenda salgan **solos**, a horario, sin que la
app esté abierta.

## Qué es y qué NO es

`dispatch_reminders.py` es un despertador. Cada pocos minutos le pregunta a la
app *"¿hay algún aviso para mandar ahora?"* y le pasa la hora local. Nada más.

- **No toca ninguna base del VPS.** Los datos viven en Appwrite (la nube), y ni
  siquiera habla con Appwrite: llama a `/api/push/dispatch` en Vercel, y ese
  endpoint es el que lee. El VPS no necesita credenciales de la base.
- **No abre puertos.** Solo hace salidas HTTPS. No hace falta nginx, ni
  dominio, ni certificado.
- **No necesita root ni venv.** Usa solo la librería estándar de Python 3.
- **No queda corriendo.** Arranca, hace un request, se muere: ~20-25 MB durante
  1-2 segundos.

Ese consumo importa: este VPS tiene 961 MB y un bot que ya tocó 385 MB de pico,
con historial de muertes por OOM killer. Por eso el script es lo más chico
posible y corre cada 5 minutos en vez de cada minuto — menos chances de
coincidir con el pico del bot.

## Instalación

Todo como `botuser` (o el usuario que uses). **No hace falta root.**

### 1. Copiar el script

Fuera de la carpeta del bot, para que ningún deploy suyo lo pise ni lo meta en
sus backups:

```bash
mkdir -p ~/lista-tareas-push
# copiar dispatch_reminders.py ahí (scp, o pegarlo con nano)
chmod +x ~/lista-tareas-push/dispatch_reminders.py
```

### 2. Configurarlo

```bash
nano ~/lista-tareas-push/.env
```

```
LISTA_APP_URL=https://listatareasv3.vercel.app
LISTA_PUSH_SECRET=<el PUSH_DISPATCH_SECRET que está en Vercel>
LISTA_TZ_OFFSET=-3
LISTA_WINDOW=2
```

```bash
chmod 600 ~/lista-tareas-push/.env   # el secreto no es de lectura pública
```

**`LISTA_TZ_OFFSET` es el punto delicado.** El VPS corre en UTC y la agenda
guarda hora local: con el offset mal, todos los avisos salen corridas 3 horas.
Argentina es `-3`. Si algún día vuelve el horario de verano, se cambia acá.

**`LISTA_WINDOW` tiene que ser mayor que el intervalo del cron.** Con cron cada
minuto, una ventana de 2 da margen. Si la ventana fuera menor, un aviso que
cae entre dos corridas no se mandaría nunca. Ventana de más tampoco conviene:
agranda el margen de error del aviso sin ganar nada.

### 3. Probarlo sin mandar nada

```bash
cd ~/lista-tareas-push && python3 dispatch_reminders.py --dry-run
```

Muestra qué avisos saldrían, sin enviarlos. Debería imprimir la hora local
correcta — verificá que coincida con tu reloj, no con el del VPS.

### 4. Agendarlo

```bash
crontab -e
```

```cron
* * * * * cd ~/lista-tareas-push && /usr/bin/python3 dispatch_reminders.py >> ~/lista-tareas-push/dispatch.log 2>&1
```

**El intervalo del cron ES el retraso máximo del aviso.** El aviso sale en la
primera corrida *después* del momento exacto: si el momento cae justo pasada
una corrida, espera a la siguiente. Con `*/5` un aviso de "10 minutos antes"
podía llegar cuando faltaban 5 — bastante menos útil.

Está en **cada minuto** desde el 2026-09-16: con `*/2`, un evento que empieza
en minuto impar (09:15) recibía su aviso de 10 minutos cuando faltaban 9, y se
notaba. Ahora el error máximo es 1 minuto.

Medido en el droplet antes de bajarlo: 961 MB totales con ~474 MB disponibles,
y el script pica 22 MB por 0,7 s sin quedar residente. Duplicar la frecuencia
duplica las corridas (720 → 1440 por día, ~1,2 % de CPU diaria), no el pico de
memoria: nunca hay dos corridas a la vez (0,7 s de trabajo contra 60 s de
intervalo). Lo que sí se duplica son los requests a Vercel — ~43k al mes contra
el límite de 100k del plan gratuito, así que entra pero conviene tenerlo
presente si algún día se suman más disparadores.

El script solo escribe al log cuando efectivamente manda un aviso: corriendo
cada 5 minutos, un log por corrida llenaría el disco y escondería lo que
importa.

## Verificar que anda

```bash
tail -f ~/lista-tareas-push/dispatch.log
```

Cargá un evento con aviso a 10 minutos y esperá. Cuando salga, vas a ver algo
como:

```
2026-09-16 08:45 local - enviados=1 salteados=0 revisados=1
```

- `enviados` — avisos mandados.
- `salteados` — ya se habían mandado antes (la marca anti-duplicado hizo su
  trabajo; es lo normal si dos corridas caen en la misma ventana).
- `revisados` — cuántos estaban en ventana.

## Si algo no anda

| Síntoma | Causa probable |
|---|---|
| `ERROR HTTP 401` | El `LISTA_PUSH_SECRET` no coincide con el de Vercel. |
| `ERROR HTTP 503` | Falta `PUSH_DISPATCH_SECRET` o las claves VAPID en Vercel. |
| `ERROR HTTP 400` | El offset horario está mal configurado. |
| `ERROR de red` | El VPS no llega a internet, o la URL está mal. |
| Anda pero no llega nada al celu | El dispositivo no está suscrito: activar los avisos desde la app en ESE aparato (es por dispositivo). |
| Los avisos llegan a otra hora | `LISTA_TZ_OFFSET`. |
| El aviso llega unos minutos tarde | Normal hasta el intervalo del cron. Si molesta, bajarlo (ver arriba). |

## Instalado

Corriendo desde el **2026-09-16** en el droplet (`$VPS_HOST`, usuario
`botuser`), en `~/lista-tareas-push/`. Cron cada minuto (era cada 2 hasta el
2026-09-16).

Medido ahí: **22 MB de pico durante 0,7 segundos**. El presupuesto que había
era de 250-300 MB, así que sobra. Las dos tareas del bot en el crontab quedaron
intactas.

## Ojo al probar: el sync puede pisar lo que toques en la base

Editar un evento **directo en Appwrite mientras la app está abierta no sirve**:
el POST del cliente manda su set completo y borra lo que no esté en él. Un
evento creado por detrás desaparece en el siguiente sync, y un cambio de hora
vuelve al valor que tiene la pantalla.

Para probar un aviso: cargalo **desde la app**, o cerrá la app en TODOS los
dispositivos antes de tocar la base. Costó dos intentos fallidos descubrirlo.

## Mantenimiento

Cero. No tiene dependencias que actualizar ni proceso que reiniciar.

Si alguna vez rotás el `PUSH_DISPATCH_SECRET` en Vercel, hay que cambiarlo
también en el `.env` de acá.
