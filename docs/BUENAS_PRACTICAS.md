# Malas prácticas a evitar

## Estructura y diseño

- Repetir código en vez de crear funciones
- Duplicar lógica similar en múltiples lugares
- Crear funciones demasiado grandes (god functions)
- Hacer que una función tenga múltiples responsabilidades
- Mezclar lógica de cálculo con I/O
- Usar flags booleanos para cambiar el comportamiento de una función
- Acoplar funciones por estado interno compartido
- Devolver tipos inconsistentes desde una función
- Hardcodear valores que deberían ser parámetros
- Dejar magic numbers sin nombre
- Abusar de variables globales

## Bucles e iteración

- Usar bucles infinitos
- Cometer off-by-one errors en índices y rangos
- Modificar listas o diccionarios mientras se itera
- Usar range(len()) cuando alcanza con enumerate o iteración directa
- No usar enumerate cuando se necesita índice y valor
- No usar zip para iterar en paralelo
- Crear bucles anidados innecesarios
- No romper el bucle al encontrar el resultado
- Recorrer colecciones completas cuando se puede detener antes
- Acumular datos de forma ineficiente dentro de loops
- Concatenar strings dentro de un loop
- Hacer append en loop cuando alcanza una list comprehension
- Usar bucles donde hay list comprehension o built-ins
- Iterar un dict con .keys() e indexar de nuevo

## Control de flujo y condicionales

- Usar condiciones redundantes
- No usar early returns
- Usar == True o == False en condiciones
- Comparar con None usando == en vez de is
- Confundir is con ==
- Encadenar comparaciones manualmente en vez de usar a < x < b
- Usar len(x) == 0 en vez de if not x
- No usar any() o all() cuando aplica

## Manejo de errores

- Usar try/except demasiado amplio o vacío
- No manejar excepciones específicas
- Silenciar excepciones con pass sin justificación
- Usar print para reportar errores en vez de loggear
- Repetir mensajes de error o logs
- Asumir que los datos siempre son correctos
- Ignorar validación de entradas y edge cases
- Escribir código que solo funciona con inputs perfectos
- Repetir validaciones en varias funciones

## Mutabilidad y estado

- Usar argumentos por defecto mutables
- Modificar el input recibido sin avisar
- Mal manejo de objetos mutables por defecto
- Crear código no idempotente

## Estructuras de datos y librerías

- Reinventar funciones que ya existen
- Usar list cuando corresponde set o dict
- No aprovechar collections (Counter, defaultdict, deque)
- No aprovechar el unpacking

## Recursos y archivos

- Abrir archivos sin context manager (with)
- No cerrar recursos correctamente
- No usar with para locks, conexiones o transacciones
- Concatenar paths con + en vez de usar pathlib

## Imports y estilo

- Repetir imports
- Importar módulos completos en vez de lo específico
- Escribir Python con estilo de Java/C
- Usar nombres de variables genéricos o confusos
- Reasignar variables múltiples veces sin necesidad
- Dejar variables temporales innecesarias
- Dejar código muerto (variables y bloques sin usar)

## Recursión

- Usar recursión sin límite o innecesaria

## Comentarios

- Escribir comentarios que describen el qué en vez del por qué
- Dejar comentarios desactualizados

---

## Específicas de ESTE proyecto (de la auditoría 2026-06-08)

Estas son trampas concretas que ya nos mordieron acá. Ver `AUDITORIA.md` para
el detalle de cada una.

### Backend / API

> Actualizado 2026-09-11: el backend es Appwrite. Las trampas de abajo se
> escribieron con Supabase pero aplican igual — el `$id` de Appwrite tiene el
> mismo problema de PK global que tenía el `id` de Postgres.

- **Confiar en el filtro por `user_id` durante una escritura.** El filtro solo
  aplica a lecturas y borrados. Al escribir por id (upsert de Postgres ayer,
  `updateDocument` de Appwrite hoy), un `id` ajeno pisa la fila de otro usuario
  (IDOR, §S1). Validar ownership con una lectura previa antes de escribir.
- **Escribir un lote sin chequear de quién son los IDs.** Todo lote que venga
  del cliente con IDs es sospechoso hasta verificar que son del usuario o nuevos.
- **Suponer que una escritura múltiple es atómica.** Postgres commiteaba todo o
  nada; Appwrite escribe documento por documento y la base queda a medias
  durante segundos. Si un lector puede ver ese estado, necesitás una marca que
  se lo diga (ver `lib/syncVersion.ts` y `DEBUGGING_SYNC.md` ep. 4).
- **Mockear un servicio externo sin verificar el protocolo real.** 74 tests en
  verde no detectaron que el formato de queries de Appwrite era otro. Un mock
  prueba tu código contra tus suposiciones, no contra el servicio.
- **Endpoints sin `getSession()` propio confiando en el middleware.** El
  middleware puede tener la lista `PROTECTED` incompleta o con rutas que no
  existen (§S3). La autorización REAL va siempre dentro de cada route.
- **Endpoints sensibles sin rate-limit.** `register` quedó sin límite y permitía
  enumerar emails (§S2). Si un endpoint revela existencia de datos por su
  respuesta (409, 404 distinto de 200), ponele rate-limit.

### Estado / sync

- **Importar entidades con IDs ajenos/propios sin regenerarlos.** Importar un
  backup propio colisiona IDs y el upsert los pisa en vez de copiar (§C2).
  Regenerar IDs al importar/pegar.
- **No memoizar el value de un Context grande** si la app escala (§C3). Hoy es
  aceptable; tenerlo presente.

### Analizador / fórmulas

- **Asumir que toda dimensión existe siempre.** El score castigaba días sin
  tiempo estimado como si fueran días con tiempo no cumplido (bug #16). Cuando
  una métrica no aplica, no la metas en el promedio con valor 0 — reponderá.
- **Doble umbral para el mismo concepto** en consumidores distintos (§F2):
  `computeWeekdayStats` usa gap≥5 y `generateRecommendations` gap≥15. Confunde.

### UX

- **Representar el mismo estado de dos formas** (`""` vs `"Sin categoría"`)
  según el componente (§U2). Una representación interna, una etiqueta de UI.
