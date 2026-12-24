#!/usr/bin/env python3
"""
Disparador de avisos de la agenda. Corre en el VPS, cada pocos minutos.

Lo unico que hace es preguntarle a la app "¿hay algun aviso para mandar
ahora?" y pasarle la hora LOCAL. Toda la decision (que evento, a quien, sin
repetir) vive en la app, que es donde vive el resto de la logica de la agenda.

Por que asi y no leyendo la base directamente:
  - El VPS no necesita credenciales de Appwrite. Si se compromete la maquina,
    no hay llaves de la base ahi.
  - Un solo lugar decide cuando avisar. Si el calculo estuviera aca, la
    pantalla podria decir "te aviso 15 min antes" y el aviso salir a otra hora,
    y nadie se enteraria hasta que sonara mal.
  - Este script no cambia cuando cambia la agenda.

Consumo: arranca, hace UN request, se muere. ~20-25 MB por 1-2 segundos. No
queda residente. Pensado para convivir con un bot que ya toco 385 MB de pico
en una maquina de 961 MB con historial de OOM killer.

Sin dependencias fuera de la stdlib: no hace falta venv, ni pip, ni root.

Uso:
    python3 dispatch_reminders.py [--dry-run] [--verbose]

Config: por variables de entorno, o por un .env al lado del script.
    LISTA_APP_URL        https://listatareasv3.vercel.app
    LISTA_PUSH_SECRET    el PUSH_DISPATCH_SECRET de Vercel
    LISTA_TZ_OFFSET      offset horario en horas (Argentina = -3)
    LISTA_WINDOW         minutos de ventana; debe cubrir el intervalo del cron
"""

import json
import os
import sys
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from pathlib import Path

TIMEOUT = 30  # segundos; si la app no responde, mejor cortar que colgar el cron

# La salida va en ASCII puro a proposito: este script escribe al log del cron,
# que puede correr con cualquier locale. Un caracter no-ASCII hace que `print`
# tire UnicodeEncodeError y el script muera DESPUES de haber mandado los
# avisos — el cron lo reporta como fallo y es imposible saber que paso.


def cargar_env() -> None:
    """Lee un .env al lado del script. Lo que ya este en el ambiente gana."""
    env_file = Path(__file__).resolve().parent / ".env"
    if not env_file.exists():
        return
    for linea in env_file.read_text(encoding="utf-8").splitlines():
        linea = linea.strip()
        if not linea or linea.startswith("#") or "=" not in linea:
            continue
        clave, _, valor = linea.partition("=")
        os.environ.setdefault(clave.strip(), valor.strip())


def hora_local(offset_horas: float) -> tuple[str, int]:
    """
    Fecha y minutos LOCALES del usuario.

    Este es el punto delicado de todo el script. El VPS corre en UTC; la agenda
    guarda hora local. Mandar la hora del server correria todos los avisos 3
    horas en Argentina — el mismo bug de fecha corrida que la app ya sufrio dos
    veces. Por eso el offset es explicito y no se adivina de la maquina.

    Se calcula desde UTC y no desde `datetime.now()`: la hora local del VPS
    depende de como este configurada la maquina, y eso puede cambiar sin que
    nadie lo note.
    """
    ahora = datetime.now(timezone.utc) + timedelta(hours=offset_horas)
    return ahora.strftime("%Y-%m-%d"), ahora.hour * 60 + ahora.minute


def main() -> int:
    cargar_env()

    url = os.environ.get("LISTA_APP_URL", "").rstrip("/")
    secret = os.environ.get("LISTA_PUSH_SECRET", "")
    if not url or not secret:
        print("ERROR: faltan LISTA_APP_URL o LISTA_PUSH_SECRET", file=sys.stderr)
        return 2

    try:
        offset = float(os.environ.get("LISTA_TZ_OFFSET", "-3"))
        # Default 2: cubre el cron de cada minuto con un minuto de margen.
        window = int(os.environ.get("LISTA_WINDOW", "2"))
    except ValueError:
        print("ERROR: LISTA_TZ_OFFSET o LISTA_WINDOW no son numeros", file=sys.stderr)
        return 2

    dry_run = "--dry-run" in sys.argv
    verbose = "--verbose" in sys.argv or dry_run

    fecha, minutos = hora_local(offset)

    payload = json.dumps(
        {
            "nowDateKey": fecha,
            "nowMinutes": minutos,
            "windowMinutes": window,
            "dryRun": dry_run,
        }
    ).encode("utf-8")

    req = urllib.request.Request(
        f"{url}/api/push/dispatch",
        data=payload,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {secret}",
        },
        method="POST",
    )

    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as res:
            data = json.loads(res.read().decode("utf-8"))
    except urllib.error.HTTPError as e:
        # El cuerpo del error trae el motivo real (401, 400, 503...). Sin esto
        # el cron falla en silencio y nadie sabe por que no llegan los avisos.
        detalle = e.read().decode("utf-8", errors="replace")[:300]
        print(f"ERROR HTTP {e.code}: {detalle}", file=sys.stderr)
        return 1
    except urllib.error.URLError as e:
        print(f"ERROR de red: {e.reason}", file=sys.stderr)
        return 1
    except (TimeoutError, json.JSONDecodeError) as e:
        print(f"ERROR: {e}", file=sys.stderr)
        return 1

    enviados = data.get("sent", 0)
    salteados = data.get("skipped", 0)

    # Silencio cuando no hay nada que hacer: este script corre cada pocos
    # minutos y el 99% de las veces no hay ningun aviso. Un log por corrida
    # llenaria el disco y escondería lo que importa. Solo habla cuando actua.
    if enviados or salteados or verbose:
        prefijo = "[dry-run] " if dry_run else ""
        print(
            f"{prefijo}{fecha} {minutos // 60:02d}:{minutos % 60:02d} local - "
            f"enviados={enviados} salteados={salteados} revisados={data.get('checked', 0)}"
        )
        if verbose and data.get("detalle"):
            for d in data["detalle"]:
                print(f"    - {d.get('event')} ({d.get('date')})")

    return 0


if __name__ == "__main__":
    sys.exit(main())
