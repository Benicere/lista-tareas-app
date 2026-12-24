/**
 * Versionado de escritura — reemplaza la atomicidad que perdimos al salir de
 * Postgres.
 *
 * EL PROBLEMA
 * Con Supabase, POST /api/tasks era `upsert(rows)`: una transacción. Entraban
 * las 200 filas o ninguna, y ningún GET concurrente veía estado intermedio.
 * Appwrite no tiene bulk upsert ni transacciones: son N escrituras sueltas, y
 * durante esos segundos la base está genuinamente a medias.
 *
 * Un GET que caiga en esa ventana trae datos REALES pero INCOMPLETOS — peor
 * que datos viejos, porque el cliente los aplica como verdad y el siguiente
 * flush borra del server lo que "faltaba". Es el episodio 3 de
 * DEBUGGING_SYNC.md otra vez, pero por diseño en vez de por carrera.
 *
 * Los guards de useTaskSync (dirty, postCounter, postsInFlight) NO alcanzan:
 * viven en el cliente que escribe. En una segunda pestaña esos contadores
 * están en cero, así que lee la base partida al medio sin enterarse. Augusto
 * usa dos monitores comparando pestañas: el caso no es hipotético.
 *
 * LA SOLUCIÓN
 * Un marcador por usuario en user_settings:
 *   - sync_writing: true mientras una escritura multi-documento está en curso.
 *   - sync_version: se incrementa al terminar cada escritura.
 *
 * El GET lee el marcador ANTES y DESPUÉS de leer los datos. Si al empezar
 * había una escritura en curso, o si la versión cambió en el medio, la lectura
 * es sucia y se marca `partial: true`. El cliente descarta esa respuesta en
 * vez de aplicarla.
 *
 * Es detección, no prevención: no evita que la base esté a medias, evita que
 * alguien CREA una lectura a medias. Combinado con el diff sync (que escribe
 * sólo lo que cambió, no las 200 tareas), la ventana casi nunca se abre.
 */
import { appwrite, AppwriteError, COLLECTIONS } from "./appwriteServer";

export interface SyncMarker {
  version: number;
  writing: boolean;
}

const DEFAULTS: SyncMarker = { version: 0, writing: false };

/**
 * Lee el marcador. Si el usuario no tiene settings todavía (caso raro: user
 * creado antes de este cambio), devolvemos defaults en vez de tirar — una
 * lectura sin marcador se trata como limpia, que es el comportamiento previo.
 */
export async function readMarker(userId: string): Promise<SyncMarker> {
  const doc = await appwrite.find(COLLECTIONS.userSettings, userId);
  if (!doc) return DEFAULTS;
  return {
    version: typeof doc.sync_version === "number" ? doc.sync_version : 0,
    writing: doc.sync_writing === true,
  };
}

/**
 * Marca "empieza una escritura multi-documento" y devuelve la versión previa.
 * Si el doc de settings no existe, no falla: el marcador es best-effort y no
 * debe bloquear la escritura real de tareas.
 */
export async function beginWrite(userId: string): Promise<void> {
  try {
    await appwrite.update(COLLECTIONS.userSettings, userId, { sync_writing: true });
  } catch (e) {
    if (e instanceof AppwriteError && e.isNotFound) return;
    throw e;
  }
}

/**
 * Marca "la escritura terminó" e incrementa la versión. Se llama SIEMPRE
 * (incluso si la escritura falló a mitad), porque dejar sync_writing en true
 * para siempre haría que todos los GETs futuros se descarten — la app se
 * quedaría congelada mostrando estado viejo. Un `finally` que no corre es
 * peor que una ventana abierta.
 */
export async function endWrite(userId: string, prev: SyncMarker): Promise<void> {
  try {
    await appwrite.update(COLLECTIONS.userSettings, userId, {
      sync_writing: false,
      sync_version: prev.version + 1,
    });
  } catch (e) {
    if (e instanceof AppwriteError && e.isNotFound) return;
    throw e;
  }
}

/**
 * Envuelve una escritura multi-documento con el marcador.
 * El endWrite va en `finally`: si la escritura explota a mitad, igual
 * liberamos el marcador (y bumpeamos la versión, porque la base efectivamente
 * cambió — los documentos que sí se escribieron quedaron).
 */
export async function withWriteMarker<T>(userId: string, fn: () => Promise<T>): Promise<T> {
  const prev = await readMarker(userId);
  await beginWrite(userId);
  try {
    return await fn();
  } finally {
    await endWrite(userId, prev).catch((e) => {
      // No enmascarar el error original de la escritura.
      console.error("[syncVersion] no se pudo liberar el marcador:", e?.message);
    });
  }
}

/**
 * Envuelve una lectura. Devuelve los datos + si la lectura fue sucia.
 *
 * `partial: true` significa "esto se leyó mientras alguien escribía, no te lo
 * creas". El cliente debe descartar y reintentar, no aplicarlo.
 */
export async function withReadMarker<T>(
  userId: string,
  fn: () => Promise<T>
): Promise<{ data: T; version: number; partial: boolean }> {
  const before = await readMarker(userId);
  const data = await fn();
  const after = await readMarker(userId);

  const partial = before.writing || after.writing || before.version !== after.version;

  return { data, version: after.version, partial };
}
