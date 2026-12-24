/**
 * Tests de SALUD — invariantes estructurales del código, no de una feature.
 *
 * Leen el código fuente y verifican propiedades que se rompen de a poco y en
 * silencio: lógica duplicada, errores tragados, secretos que se escapan al
 * bundle. Un bug de estos no lo encuentra un test de comportamiento porque
 * cada endpoint "anda bien" por separado.
 *
 * Criterio (de las lecciones de alpha_bot):
 * - "Los tests protegen, no descubren": cada chequeo acá puede fallar por una
 *   razón real y concreta. Nada de assertions que se cumplen solas.
 * - "Una alerta que salta de más es peor que ninguna": preferimos pocos
 *   chequeos con señal fuerte antes que muchos con ruido. Por eso no hay
 *   chequeos de estilo ni de formato — para eso está el linter.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const SRC = join(process.cwd(), "src");

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === "__tests__" || name === "node_modules") continue;
      walk(p, out);
    } else if (/\.tsx?$/.test(name)) {
      out.push(p);
    }
  }
  return out;
}

const FILES = walk(SRC);
const read = (p: string) => readFileSync(p, "utf8");
const rel = (p: string) => relative(process.cwd(), p).replace(/\\/g, "/");

const API_ROUTES = FILES.filter((f) => /src[\\/]app[\\/]api[\\/].*route\.tsx?$/.test(f));

/**
 * "Cliente" = todo lo que corre en el browser. La directiva "use client" sólo
 * hace falta en el punto de entrada del árbol de componentes; los hijos y los
 * hooks que importa NO la repiten. Detectarlo sólo por la directiva clasifica
 * mal a la mayoría de los componentes (y hace que los chequeos de server
 * salten sobre ellos, que es ruido, no señal).
 */
const CLIENT_FILES = FILES.filter((f) => {
  const src = read(f);
  if (src.startsWith('"use client"')) return true;
  if (/src[\\/]app[\\/]api[\\/]/.test(f)) return false;
  if (/src[\\/]middleware\.ts$/.test(f)) return false;
  // Hooks y componentes React: corren en el browser aunque no declaren nada.
  return /\bfrom\s+["']react["']/.test(src) || /\.tsx$/.test(f);
});

describe("el set de archivos a analizar es el esperado", () => {
  // Si este test falla, los demás de este archivo están mirando al vacío y
  // pasarían por vacuidad. Es el guard contra "tests que se aprueban solos".
  it("encuentra las rutas conocidas de la API", () => {
    // Nombrarlas (en vez de contarlas) hace que agregar un endpoint falle acá
    // a propósito: obliga a decidir si los chequeos de abajo deben cubrirlo.
    const encontradas = API_ROUTES.map((f) =>
      rel(f).replace("src/app/api/", "").replace("/route.ts", "")
    ).sort();
    expect(encontradas).toEqual([
      "analyzer",
      "auth/login",
      "auth/logout",
      "auth/me",
      "auth/register",
      "categories",
      "checklists",
      // Los tipos de evento, editables por el usuario desde la leyenda de la
      // agenda. CRUD directo como categories, no diff sync.
      "event-kinds",
      "events",
      "list-names",
      // dispatch es el único sin sesión de usuario: lo llama el disparador del
      // VPS con un secreto compartido. Sus excepciones están declaradas (y
      // acotadas) en los chequeos de autorización.
      "push/dispatch",
      "push/subscribe",
      "push/test",
      "settings",
      "tasks",
    ]);
  });

  it("encuentra archivos de cliente", () => {
    expect(CLIENT_FILES.length).toBeGreaterThan(0);
  });
});

// ─── Secretos ─────────────────────────────────────────────────────────────────

describe("secretos — la API key no puede llegar al browser", () => {
  // Next.js sólo inyecta en el bundle del cliente las env vars con prefijo
  // NEXT_PUBLIC_. Si alguien renombra APPWRITE_API_KEY a NEXT_PUBLIC_*, la key
  // con permisos de escritura sobre toda la base queda pública. Es el bug #5
  // (anon key en el bundle) esperando a repetirse.
  it("ninguna env var de Appwrite usa el prefijo NEXT_PUBLIC_", () => {
    const ofensores = FILES.filter((f) => /NEXT_PUBLIC_APPWRITE/.test(read(f))).map(rel);
    expect(ofensores).toEqual([]);
  });

  it("ningún archivo de cliente lee process.env de Appwrite", () => {
    const ofensores = CLIENT_FILES.filter((f) =>
      /process\.env\.APPWRITE/.test(read(f))
    ).map(rel);
    expect(ofensores).toEqual([]);
  });

  it("ningún archivo de cliente importa la capa de acceso a la base", () => {
    // El cliente habla con /api/*, nunca con Appwrite directo. Esta frontera
    // es la que hace que el backend sea reemplazable (y la que acabamos de
    // usar para migrar sin tocar useTaskSync).
    const ofensores = CLIENT_FILES.filter((f) =>
      /from\s+["'].*\/(appwriteServer|syncVersion)["']/.test(read(f))
    ).map(rel);
    expect(ofensores).toEqual([]);
  });
});

// ─── Autorización ─────────────────────────────────────────────────────────────

describe("autorización — ningún endpoint sin sesión", () => {
  // Un handler nuevo sin getSession es un agujero de datos abierto. Este
  // chequeo es barato y el fallo es inequívoco.
  const HANDLERS = ["GET", "POST", "PATCH", "PUT", "DELETE"];

  it("todo handler exportado valida la sesión antes de responder", () => {
    const ofensores: string[] = [];
    for (const f of API_ROUTES) {
      const src = read(f);
      // login/register/logout son públicos por definición: crean o destruyen
      // la sesión, no la consumen.
      if (/api[\\/]auth[\\/](login|register|logout)[\\/]/.test(f)) continue;
      // push/dispatch no tiene sesión de usuario A PROPÓSITO: lo llama una
      // máquina (el disparador del VPS), no una persona. Tiene su propia
      // autenticación —secreto compartido— verificada en su chequeo de abajo.
      if (/api[\\/]push[\\/]dispatch[\\/]/.test(f)) continue;
      for (const h of HANDLERS) {
        const re = new RegExp(`export async function ${h}\\s*\\(([\\s\\S]*?)\\n}`, "m");
        const m = src.match(re);
        if (!m) continue;
        // getSession es el camino normal; /api/auth/me usa verifyToken directo
        // porque ES el endpoint que reporta la sesión. Ambos terminan en 401.
        const valida = /getSession\(|verifyToken\(/.test(m[1]);
        const rechaza = /401/.test(m[1]);
        if (!valida || !rechaza) ofensores.push(`${rel(f)} → ${h}`);
      }
    }
    expect(ofensores).toEqual([]);
  });

  it("todo endpoint que lee datos filtra por user_id", () => {
    // Sin el filtro, un usuario ve los datos de todos. La API key bypasea
    // permisos, así que el aislamiento lo hace ESTE código y nadie más.
    const ofensores: string[] = [];
    for (const f of API_ROUTES) {
      if (/api[\\/]auth[\\/]/.test(f)) continue;
      // dispatch lee los eventos de TODOS los usuarios a propósito: su trabajo
      // es recorrerlos para ver a quién avisarle. No los devuelve nunca —
      // agrupa por user_id y cada aviso sale sólo a su dueño (test de abajo).
      if (/api[\\/]push[\\/]dispatch[\\/]/.test(f)) continue;
      const src = read(f);
      if (/appwrite\.listAll\(/.test(src) && !/Query\.equal\("user_id"/.test(src)) {
        ofensores.push(rel(f));
      }
    }
    expect(ofensores).toEqual([]);
  });

  it("el dispatch exige su secreto y queda cerrado si no está configurado", () => {
    // Es el único endpoint capaz de disparar notificaciones a todos los
    // usuarios. Sin secreto tiene que quedar CERRADO (503), no abierto — el
    // criterio opuesto al del rate limit, que prefiere dejar pasar antes que
    // romper el login.
    const src = read(join(SRC, "app", "api", "push", "dispatch", "route.ts"));
    expect(src).toMatch(/PUSH_DISPATCH_SECRET/);
    expect(src).toMatch(/503/);
    expect(src).toMatch(/401/);
    // Comparar con === filtra el secreto por el tiempo que tarda en fallar.
    expect(src).not.toMatch(/recibido\s*===\s*esperado/);
  });

  it("el middleware deja pasar el dispatch, y NADA más fuera de auth", () => {
    // Bug real: el middleware protege todo /api/* por defecto (que está bien),
    // así que el disparador —que no tiene cookie— recibía 401 y los avisos no
    // salían. La excepción es necesaria, pero tiene que ser UNA y acotada:
    // este test falla si alguien agrega otra ruta pública sin pensarlo.
    const src = read(join(SRC, "middleware.ts"));
    const m = src.match(/const PUBLIC_API_PREFIXES = \[([^\]]*)\]/);
    expect(m).toBeTruthy();
    const rutas = m![1].split(",").map((x) => x.trim().replace(/['"]/g, "")).filter(Boolean);
    expect(rutas.sort()).toEqual(["/api/auth/", "/api/push/dispatch"]);
  });

  it("el dispatch agrupa por usuario: un aviso no sale al dueño equivocado", () => {
    const src = read(join(SRC, "app", "api", "push", "dispatch", "route.ts"));
    expect(src).toMatch(/sendToUser\(userId/);
  });
});

// ─── Errores en silencio ──────────────────────────────────────────────────────

describe("ningún error se traga en silencio", () => {
  // Principio 6 de alpha_bot. Un catch vacío es un bug que nunca vas a ver:
  // el request devuelve 200, el usuario pierde datos, y no queda rastro.
  // Es exactamente cómo el bug #2 pasó desapercibido meses.
  it("no hay catch con cuerpo vacío en el código de server", () => {
    const ofensores: string[] = [];
    for (const f of FILES) {
      if (CLIENT_FILES.includes(f)) continue;
      const src = read(f);
      const matches = src.matchAll(/catch\s*(?:\([^)]*\))?\s*\{\s*\}/g);
      for (const m of matches) {
        const line = src.slice(0, m.index).split("\n").length;
        ofensores.push(`${rel(f)}:${line}`);
      }
    }
    expect(ofensores).toEqual([]);
  });

  it("los endpoints devuelven el error, no un ok mentiroso", () => {
    // Si un handler tiene catch, algo tiene que salir de ahí con status != 200.
    const ofensores: string[] = [];
    for (const f of API_ROUTES) {
      const src = read(f);
      for (const m of src.matchAll(/catch\s*\(([^)]*)\)\s*\{([\s\S]{0,400}?)\n  \}/g)) {
        const cuerpo = m[2];
        const reporta =
          /status:\s*(?!200)/.test(cuerpo) ||
          /console\.(error|warn)/.test(cuerpo) ||
          /err\.status/.test(cuerpo) ||
          /throw/.test(cuerpo);
        if (!reporta) {
          const line = src.slice(0, m.index).split("\n").length;
          ofensores.push(`${rel(f)}:${line}`);
        }
      }
    }
    expect(ofensores).toEqual([]);
  });
});

// ─── Un dato en un solo lugar ─────────────────────────────────────────────────

describe("un dato vive en un solo lugar", () => {
  // Principio 1. La serialización JSON duplicada fue justo el tipo de cosa que
  // derivó en el bug #2: dos lugares saneando fechas, uno se olvidó.
  it("los endpoints no reimplementan JSON.parse/stringify sobre campos de la DB", () => {
    const ofensores: string[] = [];
    for (const f of API_ROUTES) {
      const src = read(f);
      // Deben usar jsonField.ts, no parsear a mano.
      if (/JSON\.(parse|stringify)\s*\(\s*(d|doc|row|t|c)\./.test(src)) {
        ofensores.push(rel(f));
      }
    }
    expect(ofensores).toEqual([]);
  });

  it("la lista de colecciones se declara una sola vez", () => {
    // Si un endpoint hardcodea "tasks" en vez de COLLECTIONS.tasks, un rename
    // de colección lo deja roto en silencio.
    const ofensores: string[] = [];
    for (const f of API_ROUTES) {
      const src = read(f);
      if (/appwrite\.\w+\(\s*["'](tasks|checklists|categories|users|user_settings|user_lists|analyzer_history)["']/.test(src)) {
        ofensores.push(rel(f));
      }
    }
    expect(ofensores).toEqual([]);
  });

  it("el regex de UUID no está duplicado en el server", () => {
    const server = FILES.filter((f) => !CLIENT_FILES.includes(f));
    const conRegex = server.filter((f) => /\[0-9a-f\]\{8\}-/.test(read(f))).map(rel);
    // Sólo lib/ids.ts debe tenerlo. El cliente tiene el suyo (otra frontera).
    expect(conRegex).toEqual(["src/lib/ids.ts"]);
  });
});

// ─── Cálculo separado de I/O ──────────────────────────────────────────────────

describe("el cálculo va separado del I/O", () => {
  // Principio 2. Si las funciones puras tocan la red, no se pueden testear
  // sin levantar un backend — y entonces no se testean.
  it("jsonField no hace I/O", () => {
    const src = read(join(SRC, "lib", "jsonField.ts"));
    expect(src).not.toMatch(/fetch\(|appwrite\./);
  });

  it("ids no hace I/O", () => {
    const src = read(join(SRC, "lib", "ids.ts"));
    expect(src).not.toMatch(/fetch\(|appwrite\./);
  });

  it("appwriteServer es la ÚNICA puerta de salida a la red del server", () => {
    // Si un endpoint hace fetch() directo, se saltea el fail-fast de env vars
    // y el manejo de AppwriteError.
    const ofensores: string[] = [];
    for (const f of FILES) {
      if (CLIENT_FILES.includes(f)) continue;
      if (/lib[\\/]appwriteServer\.ts$/.test(f)) continue;
      if (/features[\\/]auth[\\/]utils[\\/]rateLimit\.ts$/.test(f)) continue; // Upstash, otro servicio
      if (/\bfetch\(/.test(read(f))) ofensores.push(rel(f));
    }
    expect(ofensores).toEqual([]);
  });
});

// ─── Timestamps (bug #2) ──────────────────────────────────────────────────────

describe("timestamps — toLocaleString no puede entrar a la base", () => {
  it("ningún path de escritura usa toLocaleString/toLocaleDateString", () => {
    // En UI está bien mostrar fechas locales; en datos persistidos, jamás.
    const ofensores: string[] = [];
    for (const f of [...API_ROUTES, join(SRC, "lib", "syncVersion.ts")]) {
      const src = read(f);
      if (/toLocale(String|DateString|TimeString)\(/.test(src)) ofensores.push(rel(f));
    }
    expect(ofensores).toEqual([]);
  });
});

// ─── Caché ────────────────────────────────────────────────────────────────────

describe("las respuestas con datos del usuario no se cachean", () => {
  // Bug real y caro de diagnosticar: el cliente hacía `fetch(url)` a secas y
  // los endpoints no declaraban `no-store`. El navegador servía la respuesta
  // cacheada sin preguntarle al server, y la app mostraba estado viejo PARA
  // SIEMPRE — ni un F5 lo arreglaba. Se editaba un evento en el celu, llegaba
  // a la base, y la PC seguía mostrando la hora anterior.
  //
  // Hacen falta LAS DOS puntas: la cabecera no sirve si el cliente ni
  // siquiera pregunta, y el `no-store` del cliente no cubre a un proxy.
  /**
   * Las rutas se DESCUBREN, no se listan.
   *
   * La primera versión de este test llevaba una lista escrita a mano de seis
   * endpoints. `/api/analyzer` nunca entró en esa lista, así que se quedó sin
   * el fix y el test siguió en verde igual — el bug del caché podía repetirse
   * con la suite saludando. Un test que hay que acordarse de actualizar no
   * protege: descubre.
   *
   * Se exceptúa `/api/auth/` — esas respuestas son la sesión, no datos del
   * dominio, y tienen su propio test más abajo.
   */
  const routeFiles = FILES.filter(
    (f) => /[\\/]app[\\/]api[\\/].*route\.ts$/.test(f) && !/[\\/]api[\\/]auth[\\/]/.test(f)
  );

  /**
   * Cuerpo de una función exportada, contando llaves.
   *
   * El regex que había antes (`[\s\S]*?\n\}`) cortaba en la PRIMERA llave en
   * columna cero, así que un objeto literal formateado en varias líneas
   * truncaba la captura y escondía todo lo que venía después — incluido el
   * `return NextResponse.json(...)` que el test busca. Verificado: con un
   * `const x = {\n};` en el medio, el ofensor pasaba y la suite quedaba verde.
   */
  function cuerpoDe(src: string, nombre: string): string | null {
    const inicio = src.search(new RegExp(`export async function ${nombre}\\s*\\(`));
    if (inicio < 0) return null;
    const abre = src.indexOf("{", inicio);
    if (abre < 0) return null;
    let nivel = 0;
    for (let i = abre; i < src.length; i++) {
      if (src[i] === "{") nivel++;
      else if (src[i] === "}") {
        nivel--;
        if (nivel === 0) return src.slice(abre, i + 1);
      }
    }
    return null;
  }

  it("todo GET que devuelve datos del usuario manda no-store", () => {
    const ofensores: string[] = [];
    let revisados = 0;
    for (const f of routeFiles) {
      const src = read(f);
      const get = cuerpoDe(src, "GET");
      if (!get) continue; // la ruta no tiene GET: nada que cachear
      revisados++;
      // Dentro del GET no puede quedar un NextResponse.json crudo: ése no
      // lleva la cabecera. Los 401/500 también salen por el helper, así es
      // una sola regla sin excepciones que recordar.
      if (/NextResponse\.json\(/.test(get)) ofensores.push(`${rel(f)} → GET`);
    }
    expect(ofensores).toEqual([]);
    // Si un refactor mueve los endpoints y el glob deja de encontrarlos, el
    // test pasaría revisando CERO archivos. Eso es lo que hay que evitar.
    expect(revisados).toBeGreaterThanOrEqual(7);
  });

  it("el helper declara no-store de verdad", () => {
    const src = read(join(SRC, "app", "api", "_helpers", "noStore.ts"));
    expect(src).toMatch(/Cache-Control/);
    expect(src).toMatch(/no-store/);
  });

  it("el cliente pide sin caché al releer del server", () => {
    // Todo GET del cliente a /api/ tiene que pedir sin caché, no sólo el de
    // useTaskSync: el de useAnalyzer fue justamente el que se quedó afuera.
    // Un `fetch("/api/...")` sin segundo argumento es siempre un GET.
    const ofensores: string[] = [];
    for (const f of FILES) {
      if (/[\\/]app[\\/]api[\\/]/.test(f) || /__tests__/.test(f)) continue;
      const src = read(f);
      for (const m of src.matchAll(/fetch\(\s*(["'`])\/api\/[^"'`]*\1\s*(\)|,)/g)) {
        // Sin opciones (cierra con `)`) es un GET crudo: cacheable.
        if (m[2] === ")") {
          const n = src.slice(0, m.index).split("\n").length;
          ofensores.push(`${rel(f)}:${n}`);
        }
      }
    }
    expect(ofensores).toEqual([]);
    expect(read(join(SRC, "shared", "hooks", "useTaskSync.ts"))).toMatch(/cache:\s*["']no-store["']/);
  });
});

// ─── Accesibilidad táctil ─────────────────────────────────────────────────────

describe("el zoom del usuario no se puede bloquear", () => {
  // Bug real: el swipe de la agenda entró con `touch-action: pan-y`, que
  // permite SOLO el paneo vertical y dejó al usuario sin poder agrandar la
  // grilla con dos dedos. La agenda tiene texto de 10-11px: el pinch-zoom no
  // es un lujo, y quitárselo a alguien es un problema de accesibilidad.
  it("ningún touch-action deja afuera el pinch-zoom", () => {
    const ofensores: string[] = [];
    for (const f of FILES) {
      const src = read(f);
      // Solo los valores que APLICA el código (no los de los comentarios).
      for (const m of src.matchAll(/touchAction\s*:\s*(?:[^,\n]*\?\s*)?["'`]([^"'`]+)["'`]/g)) {
        const valor = m[1];
        // `auto`/`manipulation` no restringen el zoom; el resto tiene que
        // nombrarlo explícitamente.
        if (/^(auto|manipulation)$/.test(valor.trim())) continue;
        if (!/pinch-zoom/.test(valor)) {
          const n = src.slice(0, m.index).split("\n").length;
          ofensores.push(`${rel(f)}:${n} → touch-action: ${valor}`);
        }
      }
    }
    expect(ofensores).toEqual([]);
  });

  it("el viewport no lleva user-scalable=no ni maximum-scale", () => {
    const ofensores: string[] = [];
    for (const f of FILES) {
      const src = read(f);
      if (/user-scalable\s*=\s*no|userScalable\s*:\s*false|maximumScale\s*:|maximum-scale\s*=/.test(src)) {
        ofensores.push(rel(f));
      }
    }
    expect(ofensores).toEqual([]);
  });
});

// ─── Comentarios que mienten ──────────────────────────────────────────────────

describe("los comentarios no mienten sobre el stack", () => {
  // Principio 3 y 9. Un comentario que dice "Supabase" en código que habla con
  // Appwrite manda al próximo lector (o al próximo Claude) en la dirección
  // equivocada. Se permite la mención histórica explícita.
  it("no queda código describiéndose como Supabase en tiempo presente", () => {
    const ofensores: string[] = [];
    for (const f of FILES) {
      const src = read(f);
      for (const m of src.matchAll(/^.*\bSupabase\b.*$/gm)) {
        const linea = m[0];
        // Historia legítima: menciona que ANTES era así.
        if (/\b(Con|con|Antes|antes|desde|Reemplaza|migra|migración|eliminado|version|versión)\b/.test(linea)) continue;
        const n = src.slice(0, m.index).split("\n").length;
        ofensores.push(`${rel(f)}:${n} → ${linea.trim().slice(0, 70)}`);
      }
    }
    expect(ofensores).toEqual([]);
  });
});

// ─── El enum de tipos de evento está muerto ───────────────────────────────────

describe("el enum viejo de event.kind no revive", () => {
  /**
   * Hasta el 2026-09-21 `events.kind` era un enum con estos cinco valores.
   * Hoy es el $id de un documento de `event_kinds`, que el usuario edita.
   *
   * Este chequeo existe por un bug real: el restore de un backup viejo metía
   * `kind: "fijo"` crudo en la base. Nada fallaba — todos los requests 200 —
   * porque `kindStyleIn` degrada al primer tipo al DIBUJAR. Pero el evento
   * perdía su tipo: los exámenes "Puntual" de Augusto salían azules como
   * clases y se dieron por borrados.
   *
   * La red de seguridad al dibujar tapó que el dato se escribía mal. Por eso
   * el chequeo mira quién ESCRIBE o defaultea uno de esos valores, no quién
   * los menciona: traducirlos (migrateLegacyKind) es correcto y necesario.
   */
  it("ningún archivo de producción usa un valor del enum como default de kind", () => {
    const ofensores: string[] = [];
    for (const f of FILES) {
      // El diccionario de traducción es el ÚNICO lugar donde estos valores son
      // legítimos: ahí son la clave de entrada, no un valor que se escribe.
      if (/eventKinds\.tsx?$/.test(f)) continue;
      const src = read(f);
      for (const m of src.matchAll(/^.*\bkind\b.*$/gm)) {
        const linea = m[0];
        if (linea.trim().startsWith("*") || linea.trim().startsWith("//")) continue;
        // Los cinco valores del enum muerto, solo cuando se ASIGNAN o
        // defaultean: `kind: "fijo"`, `kind ?? "puntual"`, `kind = "rutina"`.
        // Una comparación no escribe nada, y traducirlos es correcto.
        const escribe = /kind[^=!<>]*(\?\?|:|=)\s*["'](fijo|rutina|puntual|social|personal)["']/;
        if (!escribe.test(linea)) continue;
        const n = src.slice(0, m.index).split("\n").length;
        ofensores.push(`${rel(f)}:${n} → ${linea.trim().slice(0, 70)}`);
      }
    }
    expect(ofensores).toEqual([]);
  });

  it("el restore traduce el kind en vez de pasarlo crudo", () => {
    // El borde por donde entró el bug. Si alguien saca la traducción, un
    // backup viejo vuelve a escribir el string muerto en la base.
    const ctx = read(FILES.find((f) => rel(f).endsWith("app/context/TaskContext.tsx"))!);
    const restore = ctx.slice(ctx.indexOf("const importAllData"), ctx.indexOf("const exportAllData"));
    expect(restore).toContain("migrateLegacyKind");
  });
});

describe("un $id compuesto no se arma concatenando el user_id", () => {
  // El user_id ya ocupa los 36 caracteres que acepta Appwrite. Concatenarle
  // algo dio dos bugs a la vez: cortado a 36, todos los días del Analizador
  // caían en el mismo documento (cada carga pisaba la anterior); sin cortar,
  // renombrar una lista rebotaba con 400. Va por lib/derivedDocId.ts.
  it("ningún endpoint arma un $id con `${userId}_...`", () => {
    const culpables = API_ROUTES.filter((f) => /`\$\{[^}]*[uU]ser[iI]d\}_/.test(read(f))).map(rel);
    expect(culpables).toEqual([]);
  });
});

describe("la unidad de tiempo vive en un solo lugar", () => {
  // TIME_UNIT_MINUTES es el mínimo y el paso de todos los campos de minutos.
  // Si un input vuelve a escribir el número a mano, los campos se pueden
  // desincronizar entre sí sin que nadie se entere.
  it("ningún campo de minutos escribe el paso o el mínimo a mano", () => {
    const culpables = FILES
      .filter((f) => f.endsWith(".tsx"))
      .filter((f) => /<input[^>]*max="480"[^>]*(step|min)="[1-9]\d*"/.test(read(f)))
      .map(rel);
    expect(culpables).toEqual([]);
  });
});
