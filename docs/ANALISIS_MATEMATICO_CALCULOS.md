# Análisis matemático — Analizador de rendimiento

Documento técnico que describe las fórmulas, los tipos de matemática y la justificación de cada métrica del Analizador.

**Última actualización**: 2026-10-03. El Analizador pasó a puntuar con el mismo criterio de tope/objetivo que la lista de tareas (ver bugs #17 a #24 al final).

**Regla de fondo:** el Analizador recalcula todo desde `tareasDetalladas`, con las MISMAS funciones que la lista ([taskTimeGoal.ts](../src/features/tasks/utils/taskTimeGoal.ts)). Los números del `resumen` del archivo son para leer, no se usan en ningún cálculo. Si se usaran, un archivo viejo puntuaría con la fórmula de cuando se exportó.

---

## 1. Score diario (por día, individual)

**Archivo**: [src/features/analytics/utils/computeScore.ts](../src/features/analytics/utils/computeScore.ts) — función `computeDailyScore`

### Fórmula

```
score_día = round( promedio de las partes que existan ese día )

parte TIEMPO (tareas CON tiempo):
  Σ (estimado × parte_hecha) / Σ estimado × 100

parte RUTINA (tareas SIN tiempo):
  tildadas / total × 100

parte_hecha (doneFractionOf):
  OBJETIVO, tildado o no   → minutos reales / propuestos, tope 1   (60 de 300 = 0.2)
  TOPE tildado, no se pasó → 1      (terminar antes NO resta ni suma)
  TOPE tildado, se pasó    → tope / real   (60 de 30 = 0.5)
  TOPE sin tildar          → 0
```

Si el día no tiene una de las dos partes, el score es la otra. Las tareas sin tiempo son la **rutina**: lo diario que no se mide en minutos pero importa, como desayunar o el ejercicio. El 50/50 es una elección, no un dato: es la que no pone una parte por encima de la otra.

Un archivo sin `tareasDetalladas` (muy viejo) cae a `resumen.tasaFinalizacion`, que es lo único que trae. Una tarea sin `modoTiempo` se lee como tope, igual que en la lista.

### Por qué se fue el "60% tiempo + 40% tareas"

La fórmula anterior era `timeScore × 0.6 + taskScore × 0.4`, con `timeScore = 100 − desvío respecto del 100%` sobre la SUMA de minutos. Tenía cuatro problemas que aparecieron cuando las tareas empezaron a distinguir tope de objetivo:

| Problema | Ejemplo |
|---|---|
| Castigaba terminar antes un tope | Tope de 90 hecho en 20: el día bajaba, aunque la UI lo pinta verde. |
| Un objetivo a medias restaba dos veces | 20 de 90 de estudio ya vale 0.25 en la tasa, y volvía a restar en el tiempo: daba 23, no 25. |
| Estimar una tarea cambiaba toda la fórmula | 10 tareas hechas daban 100. Ponerle 30 minutos a UNA (hecha en 10) bajaba el día a 60. |
| Desvíos opuestos se anulaban | Un tope pasado y un objetivo corto sumaban 180/180 = perfecto. |

### Cómo se llegó acá (2026-10-03, el mismo día)

1. **Promedio simple por tarea.** Arreglaba lo de arriba pero era permisivo: el desayuno pesaba lo mismo que cinco horas de facultad. El 1/10 de Augusto tuvo 0 de 420 minutos de estudio y daba 67. Lo marcó él: lo que define si aprovechó el día es el bloque largo.
2. **Pesado por minutos, con 5 minutos implícitos para las tareas sin tiempo.** Más honesto, pero les daba a esas tareas una duración que no existe como dato.
3. **Solo tiempo, rutina aparte.** Las tareas sin tiempo salían del score. Augusto lo marcó como grave: desayunar y hacer ejercicio no tienen tiempo pero son de suma importancia, y tildarlos es haber hecho bien las cosas.
4. **Tiempo y rutina, mitad y mitad (actual).** Cada cosa se mide en lo suyo, sin duraciones inventadas.

En el mismo paso, dos detalles de los objetivos:
- **Minutos reales, no cuartos.** Con cuartos, 60 de 300 contaba como 75. Los cuartos siguen en la lista para contar tareas y pintar colores; el score mide minutos.
- **Sin tildar no se pierde.** Antes un objetivo sin tildar valía 0 aunque tuviera una hora hecha. El tilde en un objetivo solo dice "terminé".

| Día | Promedio simple | 5 min implícitos | Solo tiempo | Mitad y mitad (actual) |
|---|---|---|---|---|
| 1/10: 0 de 420 min, rutina 6 de 7 | 67 | 7 | 0 | 43 |
| 2/10: 90 de 540 min, rutina 5 de 6 | 64 | 20 | 17 | 50 |

Ponerle tiempo a una tarea que hiciste sigue sin bajar el día. Si un día solo tenía rutina y se le agrega una tarea con tiempo sin hacer, el score baja: es un compromiso nuevo sin cumplir, y eso sí corresponde.

### Tipo de matemática usada

| Concepto | Por qué |
|---|---|
| **Promedio ponderado por minutos planeados** | El día se mide por qué parte del tiempo planeado se aprovechó. Una tarea pesa en proporción a cuánto de tu día le asignaste. |
| **Cociente tope / real** | Pasarse del tope resta en proporción, sin cortes: pasarse un 10% cuesta poco, el doble cuesta media tarea. Es la lectura del semáforo, que pinta rojo al pasarse. |
| **Minutos reales para el objetivo** | Es la misma fracción que el Cumplimiento (`timeAdherenceOf`), así los dos números del tiempo cuentan igual. |

---

## 2. Score agregado (global, sobre todos los días)

**Archivo**: [src/features/analytics/utils/computeScore.ts](../src/features/analytics/utils/computeScore.ts) — función `computeAggregateScore`

### Fórmula

```
score_global = round(media + peso × (bonus_consistencia + bonus_tendencia))

donde:
  media               = promedio aritmético de los score_día
  peso                = clamp((días − 2) / 5, [0, 1])   ← 0 con 2 días, 1 desde el 7mo
  bonus_consistencia  = clamp((consistencia − 50) / 10, [−5, +5]) × media / 100
  bonus_tendencia     = +4 si "mejorando", −4 si "empeorando", 0 si "estable"
```

Resultado clampeado a `[0, 100]`.

Cambios del 2026-10-03:
- **Los ajustes entran de a poco.** Antes se prendían de golpe al tercer día y el score podía saltar hasta 12 puntos sin que cambiara nada.
- **La consistencia pesa en proporción a la media.** Antes diez días con score 10 se llevaban el bonus máximo: ser parejamente malo no es un mérito.
- **Se fue el bonus de balance** (±3 según días buenos contra malos). Lo dice ya la media, y con empate restaba.

### Tipo de matemática usada

| Concepto | Por qué |
|---|---|
| **Media aritmética** | Es el agregador natural cuando todos los días pesan igual y no hay sesgo temporal. |
| **Ajustes lineales clampeados** | Los bonus suman/restan pero siempre dentro de un rango chico. Antes (bug #1) los bonus eran ilimitados y un score de 85 + bonus podía llegar a 105 antes del clamp final, perdiendo distinción con el 100 puro. Ahora cada bonus tiene techo y piso explícitos. |
| **Centrado en 50** | El `(consistencia − 50) / 10` significa que una consistencia de 50% no aporta ni quita (bonus 0). Por debajo penaliza, por arriba premia, simétrico. |

### Justificación de los pesos de bonus

- **Consistencia ±5**: la consistencia es una métrica derivada, no un input directo del usuario. No debería mover el score más que en un nivel.
- **Tendencia ±4**: refleja dirección reciente, importante para señalar mejora/declive sin sobrescribir el promedio.

---

## 3. Consistencia

**Archivo**: [src/features/analytics/utils/computeConsistency.ts](../src/features/analytics/utils/computeConsistency.ts)

### Fórmula

```
consistencia = round(max(0, 100 − CV × 100))

donde:
  CV = desvío_estándar / media     (Coeficiente de Variación)
  desvío_estándar = sqrt(varianza)
  varianza = Σ(score_día − media)² / N
```

Si hay menos de 2 días → devuelve `null`. Si la media es 0 → devuelve 0.

### Tipo de matemática usada

| Concepto | Por qué |
|---|---|
| **Desvío estándar (σ)** | Mide qué tan dispersos están los valores respecto a la media. |
| **Coeficiente de variación (CV)** | Normaliza la dispersión por la media: un desvío de 10 sobre media 90 es muy distinto a un desvío de 10 sobre media 30. CV es el estándar estadístico para comparar variabilidad entre series con escalas distintas. |
| **Inversión a escala 0–100** | CV alto = inconsistente, así que invertimos: `100 − CV × 100`. CV=0 → consistencia=100, CV≥1 → consistencia=0. |

Antes (bug #3) usaba `100 − desvío × 2` con el `× 2` como número mágico sin base estadística. CV es la métrica correcta y reproducible.

---

## 4. Tendencia

**Archivo**: [src/features/analytics/utils/computeTrend.ts](../src/features/analytics/utils/computeTrend.ts)

### Fórmula

```
pendiente = (n × Σxy − Σx × Σy) / (n × Σx² − (Σx)²)

donde:
  x = días del calendario desde la primera carga (no el número de carga)
  y = score_día

resultado:
  "mejorando"   si pendiente > +0.5
  "empeorando"  si pendiente < −0.5
  "estable"     en otro caso
```

Necesita al menos 3 días para calcularse.

### Tipo de matemática usada

| Concepto | Por qué |
|---|---|
| **Regresión lineal por mínimos cuadrados** | Encuentra la línea recta que mejor se ajusta a la nube de puntos `(día, score)`. La pendiente de esa recta indica la dirección del cambio. |
| **Threshold ±0.5 puntos/día** | Una pendiente cercana a cero no es tendencia, es ruido. ±0.5 puntos/día significa que en una semana habría una diferencia esperada de ~3.5 puntos — suficiente para considerar dirección real. |

Antes (bug #4) comparaba primera mitad vs segunda mitad de los días. Con 3 días la "primera mitad" era 1 sólo día, así que cualquier outlier daba "mejorando" o "empeorando" falsamente. La regresión lineal es robusta a outliers porque promedia todos los puntos.

---

## 5. Racha (actual y máxima)

**Archivo**: [src/features/analytics/utils/computeStreak.ts](../src/features/analytics/utils/computeStreak.ts)

### Fórmula

```
para cada día cargado, en orden de fecha:
  si hay días sin cargar entre este y el anterior:  rachaTemp = 0
  si score >= 50:  rachaTemp++
  si no:           rachaTemp = 0
  rachaMaxima = max(rachaMaxima, rachaTemp)

rachaActual = rachaTemp final, SOLO si la última carga es de hoy o de ayer; si no, 0
```

Antes contaba cargas seguidas, no días: una semana sin cargar no cortaba la racha. "Ayer" cuenta porque el día de hoy todavía no terminó. La fecha de hoy entra como dato, así se testea cualquier día.

### Tipo de matemática usada

| Concepto | Por qué |
|---|---|
| **Recorrido secuencial con contador** | Es el algoritmo clásico para detectar "secuencias consecutivas" en una serie ordenada. |
| **Threshold binario en 50** | Un día con score ≥ 50 cuenta como productivo. El número 50 es arbitrario pero es el punto medio del rango — coincide con la frontera entre tier B (Regular) y tier A (Bueno). |

---

## 6. Estadísticas por categoría

**Archivo**: [src/features/analytics/utils/computeCategoryStats.ts](../src/features/analytics/utils/computeCategoryStats.ts)

### Fórmula

Para cada categoría:
```
tareasTotal       = total de tareas con esa categoría (todas las fechas)
tareasCompletadas = suma ponderada (una meta a medias suma su fracción)
tasaCompletion    = round(tareasCompletadas / tareasTotal × 100)
```

Tres derivados:
```
categoriaMasUsada    = la de mayor tareasTotal
categoriaMejorTasa   = la de mayor tasaCompletion (solo si tareasTotal >= 3)
categoriaPeorTasa    = la de menor tasaCompletion (solo si tareasTotal >= 3)
```

### Tipo de matemática usada

| Concepto | Por qué |
|---|---|
| **Acumulación por buckets** | Patrón clásico de agrupación: recorrer todas las tareas y sumar a un diccionario indexado por categoría. |
| **Filtro de tamaño mínimo (n ≥ 3)** | Sin filtro, una categoría con 1 tarea completada al 100% sería siempre "la mejor", lo cual es estadísticamente irrelevante (n=1 no representa nada). El umbral 3 es el mínimo razonable para que una proporción tenga sentido. |

Antes (bug #5) "categoría más productiva" mezclaba volumen con productividad. Ahora son tres métricas independientes con nombres claros.

---

## 6b. Rutina por tarea

**Archivo**: [src/features/analytics/utils/computeRoutineStats.ts](../src/features/analytics/utils/computeRoutineStats.ts)

Lo que un score diario no puede mostrar: un día sin ejercicio pasa, varios seguidos deterioran.

```
para cada tarea SIN tiempo, agrupada por nombre sin horarios:
  días      = días en que estuvo en la lista
  hechas    = días en que se tildó
  faltasSeguidas = últimas apariciones seguidas sin tildar

aviso si faltasSeguidas >= 3
```

- **Nombre sin horarios**: "Almuerzo 1100 a 1300" y "Almuerzo 1200 a 1400" son la misma tarea. Un conector ("a", "-") solo se saca si está pegado a un horario: "Ir a la facu" no se toca.
- **Solo cuenta días cargados**: un día sin cargar no se sabe, y no se inventa como falta.
- **Umbral de 3**: una falta suelta pasa; tres seguidas ya es un patrón.

---

## 7. Patrones por día de la semana

**Archivo**: [src/features/analytics/utils/computeWeekdayStats.ts](../src/features/analytics/utils/computeWeekdayStats.ts)

### Fórmula

Agrupar `dailyScores` por día de la semana (lunes, martes, …) y promediar.

La fecha se arma como medianoche LOCAL ([dayKey.ts](../src/features/analytics/utils/dayKey.ts)). Antes `new Date("2026-10-02")` se leía como medianoche UTC, que en Argentina es el día anterior a las 21hs: todos los días salían corridos uno para atrás.

### Tipo de matemática usada

| Concepto | Por qué |
|---|---|
| **Agrupación por categoría + media** | Cada día de la semana es un bucket; sumamos los scores y dividimos por la cantidad de ocurrencias. |
| **Mínimo de datos por día** | El mejor/peor día solo se reporta si hay datos suficientes en la semana (controlado en `generateRecommendations`). |

---

## 8. Score → Tier

**Archivo**: [src/features/analytics/utils/computeScore.ts](../src/features/analytics/utils/computeScore.ts) — función `scoreToNivel`

### Fórmula

```
score >= 80  →  S  (Excelente)
score >= 60  →  A  (Bueno)
score >= 40  →  B  (Regular)
score >= 20  →  C  (Bajo)
score <  20  →  D  (Muy bajo)
```

### Tipo de matemática usada

**Función escalonada (step function)**. Cada tier ocupa 20 puntos del rango 0–100. La uniformidad de los intervalos garantiza que el tier sea predecible: cada 20 puntos subís un nivel, sin sorpresas.

Antes había 9 niveles (S+, A+, A, B+, B, C, D, F, F-) con intervalos de 10 puntos, que era ruido visual sin información extra. 5 tiers de 20 puntos es más legible.

---

## 9. Recomendaciones (insights)

**Archivo**: [src/features/analytics/utils/generateRecommendations.ts](../src/features/analytics/utils/generateRecommendations.ts)

No hay una "fórmula matemática" — son 12 reglas condicionales que cruzan variables. Ejemplos:

| Regla | Condición |
|---|---|
| Topes excedidos | `≥ 5 topes terminados AND ≥ 40% se pasaron` |
| Objetivos cortos | `≥ 5 objetivos AND cumplimiento promedio < 60%` |
| Categoría peor vs mejor | `peor.tasa < 50 AND mejor.tasa > 70` |
| Consistencia baja con promedio bueno | `consistencia < 55 AND media de scores ≥ 55` |
| Mejor día de la semana | `diferencia avgScore mejor vs peor ≥ 15 AND totalDías ≥ 7` |
| Categoría dominante | `categoría con >= 50% del volumen total AND total ≥ 10` |

### Tipo de matemática usada

**Lógica booleana sobre métricas ya calculadas**. Cada regla es un `if` con thresholds derivados de:
- **Diferencias relativas** (`gap ≥ 20`): cuando dos métricas relacionadas divergen significativamente.
- **Proporciones** (`peor.tasa < 50`): cuando una categoría está por debajo del punto medio.
- **Tamaños mínimos de muestra** (`totalDías ≥ 7`, `tareasTotal ≥ 3`): para evitar insights sobre datos insuficientes.

Antes (bug #14) las recomendaciones eran plantillas que repetían el dato visible ("tu eficiencia es X%, es baja"). Ahora cada insight combina al menos 2 variables para decir algo que el usuario no puede ver leyendo los números por separado.

---

## 10. Diferencia entre score del día y score global

Antes (bug #8) el gráfico recalculaba scores inline con una fórmula distinta a la del análisis principal. Ahora ambos usan la misma función canónica `computeDailyScore`.

| | Score del día | Score global |
|---|---|---|
| **Función** | `computeDailyScore(day)` | `computeAggregateScore(dailyScores, …)` |
| **Input** | Un solo `DayStats` | Array de score_día + métricas derivadas |
| **Bonus** | Ninguno | Consistencia y tendencia, de a poco hasta el 7mo día |
| **Uso** | Gráfico de evolución | Tarjeta principal del Analizador |
| **Rango** | 0–100 | 0–100 (clamp final) |

El score global puede ser **más alto que el promedio de los daily scores** si tenés buena consistencia y tendencia positiva.

### Cumplimiento del tiempo

Es el promedio por tarea de `timeAdherenceOf`: un objetivo vale lo hecho sobre lo propuesto (tope 1), un tope terminado vale 1 si no se pasó y tope/real si se pasó, y un tope sin terminar no se juzga. Sin tareas con tiempo es `null` y se muestra "N/A". Es el MISMO número en la tarjeta de Estadísticas y en el Analizador: antes eran dos fórmulas con el mismo nombre. Esto es intencional: premia al usuario que mejora con el tiempo, no solo a quien tiene buen promedio.

---

## 11. Cómo se exportan los cálculos

El botón **"Exportar análisis"** del Analizador baja un JSON con todos los resultados de los cálculos descritos arriba:

```json
{
  "score": 44,
  "nivel": "Regular",
  "tier": "B",
  "metricas": { ... },
  "patrones": { ... },
  "insights": [ ... ],
  "dailyScores": [ ... ]
}
```

Esto permite snapshots históricos: si dentro de 3 meses el algoritmo cambia, todavía podés ver "así me evaluaba el sistema en mayo 2026".

---

## 12. Bugs estadísticos arreglados

| # | Bug original | Fix |
|---|---|---|
| 1 | Score podía pasar de 100 antes del clamp final | Cada bonus se clampea individualmente |
| 2 | `cumplimientoPromedio` premiaba trabajar de más | Desviación absoluta respecto al 100% |
| 3 | Consistencia usaba `desvío × 2` (mágico) | Coeficiente de variación |
| 4 | Tendencia comparaba mitades (ruidoso) | Regresión lineal con threshold |
| 5 | "Categoría más productiva" medía volumen | Separación en "más usada" / "mejor tasa" |
| 8 | Gráfico recalculaba scores con otra fórmula | Reusa `computeDailyScore` |
| 9 | `JSON.parse` sin validación | Validación con Zod en `parseStatsFile` |
| 10 | `setTimeout(1500)` simulando análisis | Cálculo síncrono, sin delay falso |
| 13 | 9 tiers con frases estigmatizantes | 5 tiers neutros (S/A/B/C/D) |
| 14 | Recomendaciones eran plantillas | 12 reglas que cruzan variables |
| 15 | No se podía exportar el análisis | Botón "Exportar análisis" en el Analizador |
| 16 | Día sin tiempo estimado daba `timeScore=0` (techo de 40pts) | Tiempo opcional por tarea: solo cuentan las tareas con `tiempoEstimado>0`; día sin tiempo = 100% tasa de tareas |
| 17 | El tiempo ignoraba tope/objetivo y castigaba terminar antes un tope | Score = promedio del valor de cada tarea, con el criterio de la lista |
| 18 | Un objetivo a medias restaba dos veces | Cuenta una sola vez, por su fracción |
| 19 | Estimar una tarea cambiaba la fórmula del día | Cada tarea pesa lo mismo, con o sin tiempo |
| 20 | Día de la semana corrido uno para atrás (UTC) | Fechas como medianoche local |
| 21 | La recomendación de tiempo daba el consejo al revés | Topes y objetivos por separado, cada consejo sabe para qué lado va |
| 22 | Racha y tendencia contaban cargas, no días | Días del calendario |
| 23 | Consistencia premiaba ser parejamente malo; bonus de golpe al 3er día | Bonus proporcional a la media y gradual hasta el 7mo día |
| 24 | Subir el archivo borraba `modoTiempo`; lo cargado por botón no se validaba | Las dos vías pasan por el mismo schema, que conserva el modo |
| 25 | El promedio simple por tarea dejaba invisible el bloque largo (0 de 420 min daba 67) | El score pesa por minutos planeados y solo mide tareas con tiempo; las sin tiempo son la rutina, aparte |
| 26 | Un objetivo contaba en cuartos (60 de 300 como 75) y sin tildar valía 0 | Minutos reales, tildado o no |
| 27 | Solo tiempo en el score: el desayuno y el ejercicio no contaban | Score = promedio de tiempo y rutina; seguimiento de cada tarea de rutina con aviso a las 3 faltas seguidas |
