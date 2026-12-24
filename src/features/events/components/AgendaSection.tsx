"use client";
/**
 * "Agenda" — grilla de doble entrada: 24 horas en el eje vertical, los 7 días
 * de la semana (domingo → sábado) en el horizontal.
 *
 * Los eventos NO son celdas: cada bloque se posiciona en porcentaje sobre la
 * columna del día (`top = minutos/1440`), así que un evento de 13:17 a 16:49
 * empieza y termina exactamente donde corresponde. Las líneas de hora son
 * fondo, no contenedores. Los que se solapan se reparten el ancho de la
 * columna (ver utils/eventLayout.ts).
 *
 * La navegación de semanas no tiene tope: el desplazamiento es aritmética de
 * días sobre un Date, así que 1998 y 2031 funcionan igual.
 *
 * LAYOUT (2026-09-16): el calendario es el protagonista — ocupa todo el alto
 * disponible bajo la nav y todo el ancho de la pantalla. Lo que antes lo
 * empujaba hacia abajo (buscador de fecha, leyenda de tipos, contador) vive
 * ahora en un panel lateral colapsable, que en mobile es un drawer.
 *
 * LA AGENDA ES LA ÚNICA PUERTA (2026-09-21): la sección "Sumar Evento" ya no
 * existe. Un evento se crea tocando (o arrastrando) la franja donde va, que es
 * donde el usuario ya está mirando cuando decide cargarlo — la fecha y la hora
 * las pone el gesto, no un formulario aparte. Ver EventModal.tsx.
 */
import React, { useState, useMemo, useRef, useEffect, useLayoutEffect, useCallback } from "react";
import {
  FaChevronLeft, FaChevronRight, FaTrash, FaRegCalendarCheck, FaRedo,
  FaToggleOff, FaPen, FaHandPointer, FaSlidersH, FaTimes, FaAngleDoubleLeft,
  FaAngleDoubleRight, FaListUl, FaPlus,
} from "react-icons/fa";
import { useTaskContext } from "../../../app/context/TaskContext";
import { useMediaQuery, NARROW_QUERY } from "../../../shared/hooks/useMediaQuery";
import { useSwipe } from "../../../shared/hooks/useSwipe";
import { swipeOffset, SwipeDirection } from "../../../shared/lib/swipe";
import { AgendaEvent, EventOccurrence } from "../types";
import { occurrencesByDate, repeatSummary } from "../utils/eventRecurrence";
import { kindStyleIn } from "../utils/eventKinds";
import { layoutDayEvents } from "../utils/eventLayout";
import { scrollTargetMinutes } from "../utils/agendaScroll";
import { nowMark, msUntilNextMinute, NOW_TICK_MS } from "../utils/agendaNow";
import { placePopover } from "../utils/popoverPosition";
import { useAgendaDrag } from "../useAgendaDrag";
import EventModal, { EventDraft } from "./EventModal";
import EventsOverviewModal from "./EventsOverviewModal";
import MiniCalendar from "./MiniCalendar";
import KindEditor from "./KindEditor";
import PushSettings from "./PushSettings";
import { usePushNotifications } from "../../../shared/hooks/usePushNotifications";
import {
  toDateKey, fromDateKey, startOfWeek, weekDays, addDays, addWeeks,
  formatWeekRange, formatRangeOfDays, formatLongDate, formatRange, formatDuration,
  DAY_LABELS, DAY_LABELS_SHORT, MINUTES_IN_DAY,
} from "../utils/eventTime";

/**
 * Alto MÍNIMO de la columna del día, en px. 24h × 24px: por debajo de esto un
 * bloque de 30' mide 12px y el título deja de leerse, así que en una ventana
 * muy baja (o el navegador con la barra de pestañas y la de favoritos en una
 * laptop chica) vuelve a haber scroll en vez de aplastar la grilla hasta lo
 * ilegible. Es un piso, no el alto: el normal se MIDE (ver `dayHeight`).
 */
const MIN_DAY_HEIGHT = 576;
const HOURS = Array.from({ length: 24 }, (_, h) => h);

/** Días visibles en pantalla angosta. Con 7 las columnas quedan ilegibles. */
const MOBILE_DAYS = 3;

/**
 * Ancho del eje de horas, en px. Es un número que el CSS y el cálculo del drag
 * tienen que compartir: el drag lo resta para saber en qué columna cayó el
 * dedo. Dos copias se desincronizan (invariante 10octies), así que sale de acá.
 */
const AXIS_WIDTH = 56;
const AXIS_WIDTH_NARROW = 42;

const gridColumns = (count: number, narrow: boolean) =>
  `${narrow ? AXIS_WIDTH_NARROW : AXIS_WIDTH}px repeat(${count}, minmax(0, 1fr))`;

const AgendaSection: React.FC = () => {
  const {
    events, addEvent, updateEvent, removeEvent, toggleEventActive,
    setAgendaDate, agendaDate, eventKinds,
  } = useTaskContext();

  const todayKey = toDateKey(new Date());

  // La semana visible se deriva de `agendaDate`.
  const anchor = useMemo(() => fromDateKey(agendaDate) ?? new Date(), [agendaDate]);
  const weekStart = useMemo(() => startOfWeek(anchor), [anchor]);
  const weekAll = useMemo(() => weekDays(weekStart), [weekStart]);

  // En mobile 7 columnas dan ~38px cada una: el título del evento queda en
  // "To..." y el horario ilegible. Mostramos una ventana de 3 días de la misma
  // semana, corrida para que el día enfocado siempre esté adentro.
  const isNarrow = useMediaQuery(NARROW_QUERY);
  const visibleCount = isNarrow ? MOBILE_DAYS : 7;

  /**
   * Los avisos push de este aparato, UNA sola vez para toda la agenda.
   *
   * Vive aca y baja por prop porque hay tres vistas que lo muestran (el panel,
   * "Mis eventos" y el modal de evento) y en escritorio dos pueden estar
   * montadas a la vez. Con un hook por componente, desactivar en una dejaba a
   * la otra afirmando que seguia activado: el mismo dato en dos lugares, el
   * bug de siempre de este proyecto.
   */
  const push = usePushNotifications();
  const axisWidth = isNarrow ? AXIS_WIDTH_NARROW : AXIS_WIDTH;

  const days = useMemo(() => {
    if (visibleCount >= 7) return weekAll;
    const focusIdx = weekAll.findIndex((d) => toDateKey(d) === agendaDate);
    const start = Math.max(0, Math.min(7 - visibleCount, (focusIdx < 0 ? 0 : focusIdx) - 1));
    return weekAll.slice(start, start + visibleCount);
  }, [weekAll, visibleCount, agendaDate]);

  // El detalle guarda la APARICIÓN clickeada: el evento más la fecha de esa
  // columna, que en un evento semanal no es `event.date`.
  const [selected, setSelected] = useState<EventOccurrence | null>(null);

  /**
   * Dónde se para el globito del detalle: AL LADO del bloque que se tocó, no
   * centrado en la pantalla. Centrarlo obliga a buscar con la vista a dónde
   * saltó el contenido y rompe la conexión entre el bloque y lo que se abre.
   *
   * Arranca en `null` = todavía no se midió. Mientras tanto el globito se
   * dibuja invisible: necesita estar en el DOM para poder medir su propio alto
   * (depende del contenido — notas, repetición), y mostrarlo antes de ubicarlo
   * lo haría aparecer arriba a la izquierda y saltar al lugar bueno.
   */
  const [popover, setPopover] = useState<{ top: number; left: number } | null>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  // Qué está abierto en el modal de evento: un borrador (nuevo) o un evento.
  const [draft, setDraft] = useState<EventDraft | null>(null);
  const [editing, setEditing] = useState<AgendaEvent | null>(null);
  const [overviewOpen, setOverviewOpen] = useState(false);

  /**
   * Panel de controles. Por defecto ABIERTO en desktop (hay ancho de sobra y
   * así se descubre) y CERRADO en mobile, donde es un drawer sobre la grilla.
   *
   * `null` = nadie lo tocó todavía, así que vale el default por ancho; una vez
   * que el usuario decide, su decisión manda y cambiar de orientación no se la
   * pisa. Derivado y no sincronizado con un efecto: un efecto para esto es
   * estado duplicado que hay que mantener al día, y el valor ya sale de
   * `isNarrow`.
   */
  const [panelOverride, setPanelOverride] = useState<boolean | null>(null);
  const panelOpen = panelOverride ?? !isNarrow;
  const togglePanel = setPanelOverride;

  const gridRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const scrolledRef = useRef(false);

  // Apariciones dentro del rango visible: acá es donde un evento semanal se
  // convierte en una por columna. Se expande SOLO la ventana en pantalla.
  const byDate = useMemo(() => {
    if (days.length === 0) return new Map<string, EventOccurrence[]>();
    return occurrencesByDate(events, toDateKey(days[0]), toDateKey(days[days.length - 1]));
  }, [events, days]);

  const positioned = useMemo(
    () => days.map((d) => layoutDayEvents(byDate.get(toDateKey(d)) ?? [])),
    [days, byDate]
  );

  /**
   * Qué días del MES visible tienen algo, para el puntito del mini-calendario.
   *
   * Se expande un mes y medio alrededor del día enfocado, no sólo la semana en
   * pantalla: el mini-calendario muestra el mes entero, y marcar sólo los siete
   * días visibles haría que el resto del mes pareciera vacío siempre.
   */
  const daysWithEvents = useMemo(() => {
    const desde = toDateKey(addDays(anchor, -45));
    const hasta = toDateKey(addDays(anchor, 45));
    return new Set(occurrencesByDate(events, desde, hasta).keys());
  }, [events, anchor]);

  /** Cuántos eventos usa cada tipo: lo necesita el editor antes de borrar uno. */
  const usageByKind = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of events) m.set(e.kind, (m.get(e.kind) ?? 0) + 1);
    return m;
  }, [events]);

  /**
   * Corre el rango visible: una semana en desktop, `visibleCount` días en
   * mobile. En mobile NO puede saltar 7 días — la ventana se centra en el día
   * enfocado, así que un salto de semana lo dejaría fuera de la vista.
   */
  const goWeek = useCallback(
    (offset: number) => {
      const next = visibleCount >= 7
        ? addWeeks(weekStart, offset)
        : addDays(anchor, offset * visibleCount);
      setAgendaDate(toDateKey(next));
    },
    [weekStart, anchor, visibleCount, setAgendaDate]
  );

  /**
   * Deslizar con el dedo corre el tramo visible. Solo en mobile: en desktop no
   * hay gesto táctil que interpretar y el teclado/las flechas ya lo cubren.
   */
  const onSwipe = useCallback(
    (direction: SwipeDirection) => goWeek(swipeOffset(direction)),
    [goWeek]
  );
  const swipe = useSwipe(onSwipe, isNarrow);

  const goToday = useCallback(() => setAgendaDate(todayKey), [todayKey, setAgendaDate]);

  // ── La línea del momento presente ──────────────────────────────────────────
  /**
   * El instante actual, refrescado cada minuto.
   *
   * El primer tick se alinea al cambio de minuto (`msUntilNextMinute`) y recién
   * después pasa a cada 60s. Sin eso, abriendo a las 18:40:59 la línea se
   * quedaría en 18:40 hasta las 18:41:59 — casi un minuto de atraso permanente
   * en lo único que esta línea tiene que hacer bien.
   */
  const [now, setNow] = useState(() => nowMark(new Date()));
  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    const timeout = setTimeout(() => {
      setNow(nowMark(new Date()));
      interval = setInterval(() => setNow(nowMark(new Date())), NOW_TICK_MS);
    }, msUntilNextMinute(new Date()));
    return () => {
      clearTimeout(timeout);
      if (interval) clearInterval(interval);
    };
  }, []);

  /**
   * Mide el bloque tocado y para el globito al lado.
   *
   * useLayoutEffect y no useEffect: corre antes del pintado, así el detalle
   * aparece YA en su lugar. Con useEffect se vería un frame arriba a la
   * izquierda y después el salto.
   *
   * Se mide el globito además del bloque porque su alto depende del contenido
   * (un evento con notas y repetición es bastante más alto que uno pelado), y
   * de ese alto depende si hay que subirlo para que entre en la ventana.
   *
   * Mientras el detalle está abierto, un resize o un scroll de la grilla mueven
   * el bloque de lugar: ahí el globito se recalcula en vez de quedar flotando
   * lejos de su evento.
   */
  useLayoutEffect(() => {
    if (!selected) { setPopover(null); return; }

    const medir = () => {
      const bloque = document.querySelector<HTMLElement>(
        `[data-occ="${CSS.escape(`${selected.event.id}@${selected.date}`)}"]`
      );
      const globo = popoverRef.current;
      if (!bloque || !globo) return;
      const r = bloque.getBoundingClientRect();
      const g = globo.getBoundingClientRect();
      const pos = placePopover(
        { top: r.top, left: r.left, width: r.width, height: r.height },
        { width: g.width, height: g.height },
        { width: window.innerWidth, height: window.innerHeight }
      );
      setPopover((prev) =>
        prev && prev.top === pos.top && prev.left === pos.left ? prev : { top: pos.top, left: pos.left }
      );
    };

    medir();
    window.addEventListener("resize", medir);
    // El scroll de la grilla es el que mueve el bloque; se escucha en captura
    // para enterarse aunque venga de un contenedor interno.
    window.addEventListener("scroll", medir, true);
    return () => {
      window.removeEventListener("resize", medir);
      window.removeEventListener("scroll", medir, true);
    };
  }, [selected]);


  /** En qué columna visible cae hoy, o -1 si hoy no está en pantalla. */
  const todayColumn = useMemo(
    () => days.findIndex((d) => toDateKey(d) === now.dateKey),
    [days, now.dateKey]
  );

  // ── Abrir el modal ─────────────────────────────────────────────────────────
  const openDraft = useCallback((dayIndex: number, startMinutes: number, duration: number) => {
    const d = days[dayIndex];
    if (!d) return;
    setEditing(null);
    setSelected(null);
    setDraft({ date: toDateKey(d), startMinutes, duration });
  }, [days]);

  const openEditing = useCallback((event: AgendaEvent) => {
    setDraft(null);
    setSelected(null);
    setEditing(event);
  }, []);

  const closeModal = useCallback(() => { setDraft(null); setEditing(null); }, []);

  /** Un evento soltado en otra columna/hora: cambia fecha y horario, nada más. */
  const handleMove = useCallback(
    (event: AgendaEvent, dayIndex: number, startMinutes: number) => {
      const d = days[dayIndex];
      if (!d) return;
      const date = toDateKey(d);
      if (date === event.date && startMinutes === event.startMinutes) return;
      // Mover una aparición de un evento semanal corre la regla entera — es la
      // misma contracara de editar (invariante 10ter). El aviso está en el
      // modal y en el detalle; acá lo que cambia es la fecha de arranque.
      updateEvent(event.id, { date, startMinutes });
    },
    [days, updateEvent]
  );

  /** Un click limpio sobre vacío: modal de crear, con una hora por defecto. */
  const handleClickEmpty = useCallback(
    (dayIndex: number, startMinutes: number) => {
      // Una hora es la duración con la que la gente piensa un evento cuando no
      // dijo nada. Si lo quería más corto, arrastra.
      openDraft(dayIndex, Math.min(startMinutes, MINUTES_IN_DAY - 60), 60);
    },
    [openDraft]
  );

  /**
   * Alto del cuerpo de la grilla: todo lo que queda de ventana desde donde
   * arranca el scroll de las 24hs.
   *
   * Se MIDE (getBoundingClientRect) en vez de restarle constantes a 100vh.
   * Restar números adivinados es exactamente lo que tenía tapado al buscador
   * de Tareas: en cuanto algo de arriba cambia de alto la cuenta deja de cerrar
   * y el calendario se pasa de la ventana o deja un hueco.
   *
   * Se usa un ResizeObserver sobre el BODY y no una lista de dependencias:
   * enumerar a mano QUÉ puede cambiar el alto de arriba es el mismo error de la
   * lista hardcodeada de rutas en los tests de caché.
   */
  const [bodyHeight, setBodyHeight] = useState(0);
  useLayoutEffect(() => {
    let raf = 0;
    const measure = () => {
      // Coalescido en un frame: arrastrar el borde de la ventana dispara
      // `resize` por frame, y cada pasada lee el layout y re-renderiza la
      // grilla entera.
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const el = gridRef.current;
        if (!el) return;
        const next = Math.max(320, window.innerHeight - el.getBoundingClientRect().top - 16);
        // Sin el guard, cada callback re-renderiza aunque el número no cambie
        // — y el observer mira un nodo que está DENTRO de lo que re-renderiza.
        setBodyHeight((prev) => (prev === next ? prev : next));
      });
    };
    measure();
    window.addEventListener("resize", measure);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    ro?.observe(document.body);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", measure);
      ro?.disconnect();
    };
  }, []);

  /**
   * Alto de las 24hs de la columna, en px. ES el alto medido del cuerpo: el día
   * completo (00:00 → 23:59) entra en pantalla sin scrollear.
   *
   * El piso de `MIN_DAY_HEIGHT` es lo único que puede devolver el scroll, y a
   * propósito: en una ventana muy baja, meter 24hs a la fuerza dejaría bloques
   * de 4px.
   */
  const dayHeight = Math.max(MIN_DAY_HEIGHT, bodyHeight > 0 ? bodyHeight : MIN_DAY_HEIGHT);

  const drag = useAgendaDrag({
    gridRef: innerRef,
    axisWidth,
    dayCount: days.length,
    // El MISMO número que dibuja la grilla: el drag convierte píxeles a minutos
    // dividiendo por esto, así que una segunda copia daría un evento a una hora
    // distinta de donde se soltó el dedo.
    dayHeight,
    onCreate: openDraft,
    onMove: handleMove,
    onClickEmpty: handleClickEmpty,
    onClickEvent: (event, date) => setSelected({ event, date }),
    // En mobile el dedo sobre la grilla navega entre días (swipe): un arrastre
    // no puede significar las dos cosas. Ahí se crea tocando, que abre el modal
    // con una hora puesta.
    enabled: !isNarrow,
  });

  // Navegar con las flechas del teclado cuando no se está escribiendo.
  //
  // Con algo abierto ENCIMA las flechas NO navegan: la grilla se movía por
  // detrás y el modal quedaba mostrando un evento de otra semana.
  const panelIsModal = isNarrow && panelOpen;
  const somethingOpen = selected !== null || draft !== null || editing !== null || overviewOpen;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (somethingOpen) {
        // El modal de evento maneja su propio Escape (en captura). Acá sólo se
        // cierra lo que no tiene handler propio.
        if (e.key === "Escape") { setSelected(null); setOverviewOpen(false); }
        return;
      }
      if (panelIsModal) {
        if (e.key === "Escape") togglePanel(false);
        return;
      }
      const el = e.target as HTMLElement | null;
      if (el && /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)) return;
      if (e.key === "ArrowLeft") goWeek(-1);
      if (e.key === "ArrowRight") goWeek(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [goWeek, somethingOpen, panelIsModal, togglePanel]);

  const weekCount = positioned.reduce((acc, list) => acc + list.length, 0);

  // El encabezado describe lo que se ESTÁ viendo: la semana en desktop, el
  // tramo de días en mobile. Decir "13 sep – 19 sep" mostrando 3 días mentiría.
  const rangeLabel = visibleCount >= 7 ? formatWeekRange(weekStart) : formatRangeOfDays(days);
  const periodLabel = visibleCount >= 7 ? "semana" : "tramo";
  // "semana" es femenino y "tramo" masculino: sin esto salía "en este semana".
  const periodEste = visibleCount >= 7 ? "esta semana" : "este tramo";


  /**
   * A qué altura queda parada la grilla.
   *
   * Sólo hace algo cuando el día NO entra entero (ventana baja). Sigue al TRAMO
   * VISIBLE, no sólo al montaje: un tramo con todo a las 18:00 se veía vacío.
   * La regla vive aparte y con tests (utils/agendaScroll.ts).
   */
  const visibleStarts = useMemo(
    () => positioned.flatMap((list) => list.map((p) => p.event.startMinutes)),
    [positioned]
  );

  useLayoutEffect(() => {
    const el = gridRef.current;
    if (!el) return;
    if (visibleStarts.length === 0 && scrolledRef.current) return;

    const aplicar = () => {
      const grid = gridRef.current;
      if (!grid) return;
      const viewportMinutes = (grid.clientHeight / dayHeight) * MINUTES_IN_DAY;
      const target = scrollTargetMinutes({ startMinutes: visibleStarts, viewportMinutes });
      grid.scrollTop = (target / MINUTES_IN_DAY) * dayHeight;
      scrolledRef.current = true;
    };

    if (el.scrollHeight <= el.clientHeight) {
      const id = requestAnimationFrame(aplicar);
      return () => cancelAnimationFrame(id);
    }
    aplicar();
  }, [visibleStarts, dayHeight]);

  /**
   * Contenido del panel lateral, encabezado incluido. Es el mismo en desktop
   * (columna fija) y en mobile (drawer): un solo lugar donde vive el markup,
   * para que no se desincronicen dos copias.
   *
   * Es una FUNCIÓN y no una constante: el panel casi siempre está cerrado en
   * mobile, y como constante este árbol se construía en cada render para
   * descartarse sin montarse.
   */
  const renderPanel = () => (
    <div className="space-y-5">
      <div className="flex items-center justify-between">
        <p className="q-label-bold">Opciones</p>
        <button onClick={() => togglePanel(false)} className="q-icon-btn"
          title={isNarrow ? "Cerrar" : "Ocultar panel"}
          aria-label={isNarrow ? "Cerrar opciones" : "Ocultar panel"}>
          {isNarrow ? <FaTimes size={15} /> : <FaAngleDoubleLeft size={13} />}
        </button>
      </div>

      {/* El calendario del mes, SIEMPRE dibujado. Antes era un `<input
          type="date">` con un botón "Buscar": tres gestos (abrir el picker del
          navegador, elegir, confirmar) para ir a un día. Ahora es uno. */}
      <MiniCalendar
        value={agendaDate}
        todayKey={todayKey}
        daysWithEvents={daysWithEvents}
        onPick={(key) => { setAgendaDate(key); if (isNarrow) togglePanel(false); }}
      />

      <button
        type="button"
        onClick={() => { goToday(); if (isNarrow) togglePanel(false); }}
        className="w-full px-3 py-2 rounded-xl text-sm font-semibold flex items-center justify-center gap-2"
        style={{ background: "var(--surface-muted)", color: "var(--text-secondary)" }}
      >
        <FaRegCalendarCheck size={12} /> Ir a hoy
      </button>


      {/* Qué se está viendo */}
      <div>
        <p className="q-eyebrow mb-1.5">En pantalla</p>
        <p className="q-label-bold">{rangeLabel}</p>
        <p className="q-meta mt-1">
          {weekCount === 0
            ? `sin eventos en ${periodEste}`
            : `${weekCount} evento${weekCount === 1 ? "" : "s"} en ${periodEste}`}
        </p>
      </div>

      {/* La leyenda, ahora editable en el lugar. */}
      <KindEditor
        kinds={eventKinds.kinds}
        error={eventKinds.error}
        clearError={eventKinds.clearError}
        addKind={eventKinds.addKind}
        renameKind={eventKinds.renameKind}
        recolorKind={eventKinds.recolorKind}
        removeKind={eventKinds.removeKind}
        usageByKind={usageByKind}
      />

      {/* Cómo se carga un evento ahora que no hay formulario aparte. Sin esto
          el gesto es invisible: nadie prueba arrastrar sobre un calendario si
          nadie se lo dijo. */}
      <p className="q-meta flex items-start gap-1.5" style={{ opacity: 0.8 }}>
        <FaHandPointer size={10} style={{ marginTop: 3, flex: "none" }} />
        {isNarrow
          ? "Tocá una franja vacía para sumar un evento. Deslizá sobre la grilla para cambiar de días."
          : "Tocá una franja vacía para sumar un evento, o arrastrá para marcar cuánto dura. Los eventos se mueven arrastrándolos."}
      </p>

      {/* Los avisos van ULTIMOS: el panel se ordena por con que frecuencia se
          usa cada cosa. El calendario y "en pantalla" son consulta cotidiana,
          los tipos se editan seguido pero no todos los dias, y los avisos se
          prenden UNA vez y quedan — no merecen el mejor lugar de la pantalla.
          Estuvieron arriba un rato porque la lista de tipos, que no tiene
          tope, los empujaba fuera de la vista; ahora que esa lista se pliega,
          el problema se arregla donde estaba y esto vuelve a su lugar. */}
      <PushSettings push={push} compact />
    </div>
  );

  return (
    <>
      {/* Layout a TODO el viewport: el panel es una columna pegada al borde
          izquierdo y el calendario se queda con absolutamente el resto. */}
      <div className="flex items-stretch">

        {/* ── Panel lateral (desktop) ─────────────────────────────────────── */}
        {!isNarrow && panelOpen && (
          <aside
            className="flex-none w-[280px] p-5 overflow-y-auto"
            style={{
              background: "var(--surface-card)",
              borderRight: "1px solid var(--border-default)",
              height: "calc(100vh - var(--nav-h))",
            }}
            aria-label="Opciones de la agenda"
          >
            {renderPanel()}
          </aside>
        )}

        {/* ── Calendario ─────────────────────────────────────────────────── */}
        <div className="flex-1 min-w-0 px-3 sm:px-4">
          <div className="flex items-center gap-2 mb-3 mt-1">
            {/* El botón que reabre el panel va DEL LADO EN QUE ESTÁ EL PANEL:
                en desktop la columna se despliega a la izquierda. En mobile el
                drawer entra por la derecha, así que ahí el botón está del otro
                lado (más abajo, en el grupo `ml-auto`). */}
            {!isNarrow && !panelOpen && (
              <button onClick={() => togglePanel(true)} className="q-icon-btn flex-none"
                title="Mostrar panel" aria-label="Mostrar opciones" aria-expanded={false}>
                <FaAngleDoubleRight size={13} />
              </button>
            )}
            <button onClick={() => goWeek(-1)} className="q-icon-btn flex-none"
              title={`${periodLabel === "semana" ? "Semana" : "Días"} anterior (←)`}
              aria-label={`${periodLabel === "semana" ? "Semana" : "Días"} anterior`}>
              <FaChevronLeft size={13} />
            </button>
            <button onClick={() => goWeek(1)} className="q-icon-btn flex-none"
              title={`${periodLabel === "semana" ? "Semana" : "Días"} siguiente (→)`}
              aria-label={`${periodLabel === "semana" ? "Semana" : "Días"} siguiente`}>
              <FaChevronRight size={13} />
            </button>
            <h1 className="q-h2 ml-1 truncate" style={{ fontSize: isNarrow ? 20 : undefined }}>
              {rangeLabel}
            </h1>

            <div className="ml-auto flex items-center gap-1 flex-none">
              {/* Sumar sin tener que apuntar a una franja: abre el modal en la
                  fecha enfocada. Es la puerta obvia para el que todavía no sabe
                  que puede tocar la grilla. */}
              <button
                onClick={() => setDraft({ date: agendaDate, startMinutes: 9 * 60, duration: 60 })}
                className="q-icon-btn" title="Sumar un evento" aria-label="Sumar un evento"
              >
                <FaPlus size={13} />
              </button>
              <button onClick={() => setOverviewOpen(true)} className="q-icon-btn"
                title="Mis eventos y avisos" aria-label="Mis eventos y avisos">
                <FaListUl size={13} />
              </button>
              <button onClick={goToday} className="q-icon-btn" title="Ir a hoy" aria-label="Ir a hoy">
                <FaRegCalendarCheck size={13} />
              </button>
              {isNarrow && !panelOpen && (
                <button onClick={() => togglePanel(true)} className="q-icon-btn"
                  title="Abrir opciones" aria-label="Abrir opciones" aria-expanded={false}>
                  <FaSlidersH size={13} />
                </button>
              )}
            </div>
          </div>

          <div className="q-card overflow-hidden">
            {/* Encabezado de días: fuera del scroll para que no se pierda al bajar. */}
            <div
              className="grid border-b"
              style={{ gridTemplateColumns: gridColumns(days.length, isNarrow), borderColor: "var(--border-default)" }}
            >
              <div />
              {days.map((d) => {
                const key = toDateKey(d);
                const isToday = key === todayKey;
                const isFocused = key === agendaDate;
                return (
                  <div
                    key={key}
                    className="px-1 py-2.5 text-center border-l"
                    style={{
                      borderColor: "var(--border-default)",
                      background: isFocused ? "color-mix(in srgb, var(--accent) 8%, transparent)" : "transparent",
                    }}
                  >
                    {/* `d.getDay()` y no el índice del map: en mobile la ventana
                        arranca en cualquier día, así que la posición dentro del
                        array ya no coincide con el día de la semana. */}
                    <div className="q-eyebrow" style={{ color: isToday ? "var(--accent)" : undefined }}>
                      <span className="hidden sm:inline">{DAY_LABELS[d.getDay()]}</span>
                      <span className="sm:hidden">{DAY_LABELS_SHORT[d.getDay()]}</span>
                    </div>
                    <div className="q-num mt-0.5"
                      style={{ color: isToday ? "var(--accent)" : "var(--text-primary)" }}>
                      {d.getDate()}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Cuerpo: 00:00 → 23:59 de cada día, ENTERO y sin scrollear.
                El alto sale de `bodyHeight`, que se MIDE contra la ventana.

                Reparte los ejes: el scroll vertical lo maneja el browser, el
                horizontal lo tomamos nosotros para el swipe. Sin esto, en iOS
                el swipe de costado dispara el "volver atrás" del navegador.

                `pinch-zoom` va explícito y NO se puede sacar: `pan-y` solo deja
                al usuario sin poder agrandar la agenda con dos dedos — la
                grilla tiene texto de 10-11px, el zoom no es un lujo. */}
            <div
              ref={gridRef}
              className="overflow-y-auto"
              style={{
                height: bodyHeight > 0 ? bodyHeight : "60vh",
                touchAction: isNarrow ? "pan-y pinch-zoom" : undefined,
              }}
              {...swipe}
            >
              <div
                ref={innerRef}
                className="grid relative"
                style={{
                  gridTemplateColumns: gridColumns(days.length, isNarrow),
                  height: dayHeight,
                  // Mientras se arrastra, el texto no se selecciona: sin esto
                  // estirar un evento hacia arriba pinta de azul media agenda.
                  userSelect: drag.dragging ? "none" : undefined,
                }}
              >
                {/* Eje de horas */}
                <div className="relative">
                  {HOURS.map((h) => (
                    <div
                      key={h}
                      className="absolute right-2 q-meta"
                      // Porcentaje y no px: la etiqueta se acomoda sola cuando
                      // cambia el alto del día, sin repetir la cuenta acá.
                      style={{ top: `calc(${(h / 24) * 100}% - 6px)`, fontSize: 11 }}
                    >
                      {h === 0 ? "" : `${String(h).padStart(2, "0")}:00`}
                    </div>
                  ))}
                  {/* La hora actual en el eje, sobre el mismo fondo que tapa la
                      etiqueta de la hora en punto cuando se le acercan. */}
                  {todayColumn >= 0 && (
                    <span
                      className="absolute right-2 rounded"
                      style={{
                        top: `calc(${now.fraction * 100}% - 7px)`,
                        fontFamily: "var(--font-mono)",
                        fontSize: 10,
                        fontWeight: 700,
                        color: "#fff",
                        background: "var(--state-overdue)",
                        padding: "1px 4px",
                        zIndex: 3,
                      }}
                    >
                      {String(Math.floor(now.minutes / 60)).padStart(2, "0")}:
                      {String(now.minutes % 60).padStart(2, "0")}
                    </span>
                  )}
                </div>

                {/* Columnas de día */}
                {days.map((d, i) => {
                  const key = toDateKey(d);
                  const isFocused = key === agendaDate;
                  const isToday = key === now.dateKey;
                  return (
                    <div
                      key={key}
                      className="relative border-l"
                      style={{
                        borderColor: "var(--border-default)",
                        background: isFocused ? "color-mix(in srgb, var(--accent) 4%, transparent)" : "transparent",
                        cursor: isNarrow ? "pointer" : "cell",
                      }}
                      onPointerDown={(e) => drag.onPointerDownEmpty(e, i)}
                      // En mobile el arrastre navega, así que crear es un tap.
                      onClick={isNarrow ? (e) => {
                        const rect = e.currentTarget.getBoundingClientRect();
                        const fraction = (e.clientY - rect.top) / Math.max(1, rect.height);
                        handleClickEmpty(i, Math.round((fraction * MINUTES_IN_DAY) / 15) * 15);
                      } : undefined}
                    >
                      {/* Líneas de hora: solo referencia visual, no contienen nada. */}
                      {HOURS.map((h) => (
                        <div
                          key={h}
                          className="absolute left-0 right-0"
                          style={{
                            top: `${(h / 24) * 100}%`,
                            borderTop: `1px solid var(--border-default)`,
                            opacity: h % 6 === 0 ? 1 : 0.45,
                            pointerEvents: "none",
                          }}
                        />
                      ))}

                      {/* ── La línea de AHORA ───────────────────────────────
                          Sólo en la columna de hoy: es una marca de "estás
                          acá", no una referencia horaria para toda la semana.
                          Cruzando las 7 columnas competiría con las líneas de
                          hora, que ya dicen lo mismo.

                          `pointerEvents: none` porque está por encima de la
                          columna: sin eso, tocar justo sobre la línea no
                          abriría el modal de crear. */}
                      {isToday && (
                        <div
                          className="absolute left-0 right-0 flex items-center"
                          style={{ top: `${now.fraction * 100}%`, zIndex: 2, pointerEvents: "none" }}
                          aria-hidden="true"
                        >
                          <span className="rounded-full flex-none"
                            style={{ width: 7, height: 7, background: "var(--state-overdue)", marginLeft: -3 }} />
                          <span className="flex-1"
                            style={{ height: 2, background: "var(--state-overdue)" }} />
                        </div>
                      )}

                      {/* Bloques de evento, posicionados por minutos. */}
                      {positioned[i].map((p) => {
                        const style = kindStyleIn(eventKinds.kinds, p.event.kind);
                        const compact = p.height < (45 / MINUTES_IN_DAY) * 100;
                        // El que se está arrastrando se dibuja translúcido en su
                        // lugar viejo: el fantasma muestra dónde va a caer, y sin
                        // esta pista el original parece no haberse movido.
                        const beingDragged = drag.preview?.mode === "move"
                          && drag.preview.event?.id === p.event.id;
                        return (
                          <div
                            key={`${p.event.id}@${p.date}`}
                            // La aparición se identifica por id+fecha (un evento
                            // semanal cae en varias columnas). El popover lo usa
                            // para medir EL bloque que se tocó, sin tener que
                            // arrastrar un ref por el hook del drag.
                            data-occ={`${p.event.id}@${p.date}`}
                            role="button"
                            tabIndex={0}
                            onPointerDown={(e) => drag.onPointerDownEvent(e, p.event, p.date, i)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault();
                                setSelected({ event: p.event, date: p.date });
                              }
                            }}
                            // En mobile no hay drag: el tap abre el detalle.
                            onClick={isNarrow ? (e) => {
                              e.stopPropagation();
                              setSelected({ event: p.event, date: p.date });
                            } : undefined}
                            title={`${p.event.title} · ${formatRange(p.event.startMinutes, p.event.duration)}${
                              p.event.repeat === "weekly" ? ` · ${repeatSummary(p.event, DAY_LABELS)}` : ""
                            }`}
                            className="absolute text-left overflow-hidden"
                            style={{
                              top: `${p.top}%`,
                              height: `${p.height}%`,
                              left: `calc(${p.left}% + 2px)`,
                              width: `calc(${p.width}% - 4px)`,
                              background: style.soft,
                              borderLeft: `3px solid ${style.color}`,
                              borderRadius: 6,
                              padding: compact ? "1px 5px" : "3px 6px",
                              cursor: isNarrow ? "pointer" : "grab",
                              zIndex: 1 + p.column,
                              minHeight: 12,
                              opacity: beingDragged ? 0.35 : 1,
                            }}
                          >
                            <span
                              className="flex items-center gap-1"
                              style={{
                                fontFamily: "var(--font-sans)", fontSize: 11, fontWeight: 600,
                                lineHeight: 1.25, color: "var(--text-primary)",
                              }}
                            >
                              {p.event.repeat === "weekly" && (
                                <FaRedo size={7} style={{ flex: "none", opacity: 0.65 }} />
                              )}
                              <span className="truncate">{p.event.title}</span>
                            </span>
                            {!compact && (
                              <span className="block truncate"
                                style={{ fontFamily: "var(--font-mono)", fontSize: 10, color: "var(--text-tertiary)" }}>
                                {formatRange(p.event.startMinutes, p.event.duration)}
                              </span>
                            )}
                          </div>
                        );
                      })}

                      {/* ── Fantasma del arrastre ──────────────────────────
                          Lo que se va a crear (o a dónde va a caer lo que se
                          mueve), dibujado en vivo. Sin esto el gesto es a
                          ciegas: se suelta y recién ahí se ve si quedó de
                          16:00 a 17:30 o de 16:15 a 17:45. */}
                      {drag.preview && drag.preview.dayIndex === i && (
                        <div
                          className="absolute pointer-events-none flex flex-col justify-start overflow-hidden"
                          style={{
                            top: `${(drag.preview.startMinutes / MINUTES_IN_DAY) * 100}%`,
                            height: `${(drag.preview.duration / MINUTES_IN_DAY) * 100}%`,
                            left: 2, right: 2,
                            background: drag.preview.mode === "create"
                              ? "color-mix(in srgb, var(--accent) 22%, transparent)"
                              : kindStyleIn(eventKinds.kinds, drag.preview.event?.kind).soft,
                            border: `2px solid ${drag.preview.mode === "create"
                              ? "var(--accent)"
                              : kindStyleIn(eventKinds.kinds, drag.preview.event?.kind).color}`,
                            borderRadius: 6,
                            padding: "2px 6px",
                            zIndex: 4,
                          }}
                        >
                          <span style={{
                            fontFamily: "var(--font-mono)", fontSize: 10, fontWeight: 700,
                            color: "var(--text-primary)",
                          }}>
                            {formatRange(drag.preview.startMinutes, drag.preview.duration)}
                          </span>
                          <span className="truncate" style={{
                            fontFamily: "var(--font-sans)", fontSize: 10, color: "var(--text-secondary)",
                          }}>
                            {drag.preview.mode === "create"
                              ? formatDuration(drag.preview.duration)
                              : drag.preview.event?.title}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ── Panel lateral (mobile) ──────────────────────────────────────────
          Mismo contenido, como drawer: en un teléfono no hay ancho para una
          columna al costado. */}
      {isNarrow && panelOpen && (
        <div className="fixed inset-0 z-50" role="presentation">
          <div className="absolute inset-0" style={{ background: "rgba(0,0,0,0.45)" }}
            onClick={() => togglePanel(false)} />
          <div
            className="absolute inset-y-0 right-0 w-[86%] max-w-[340px] overflow-y-auto p-5"
            style={{ background: "var(--surface-card)", borderLeft: "1px solid var(--border-default)" }}
            role="dialog" aria-modal="true" aria-label="Opciones de la agenda"
          >
            {renderPanel()}
          </div>
        </div>
      )}

      {/* ── Detalle del evento ──────────────────────────────────────────────
          El panel que sale al tocar un evento: qué es, cuándo, y los botones
          para editarlo o borrarlo. Sin el autor — la cuenta es de una sola
          persona, así que decir quién lo creó es ocupar una línea para repetir
          algo que ya se sabe. */}
      {selected && (
        <>
          {/* Capa para cerrar tocando afuera. TRANSPARENTE y no un velo oscuro:
              el sentido de que el detalle salga al lado del evento es que se
              siga viendo el calendario. Oscurecerlo sería centrarlo de nuevo,
              con otro disfraz. */}
          <div
            className="fixed inset-0 z-[60]"
            onClick={() => setSelected(null)}
            role="presentation"
          />
          <div
            ref={popoverRef}
            className="q-card p-5 fixed z-[61]"
            style={{
              top: popover?.top ?? 0,
              left: popover?.left ?? 0,
              width: "min(22rem, calc(100vw - 16px))",
              // Antes de medir está en el DOM pero no se ve: el alto depende del
              // contenido y hay que conocerlo para ubicarlo. Mostrarlo antes lo
              // haría aparecer arriba a la izquierda y saltar.
              visibility: popover ? "visible" : "hidden",
              boxShadow: "0 8px 28px rgba(0,0,0,0.18)",
            }}
            role="dialog" aria-label={selected.event.title}
          >
            {/* Los botones arriba, como en un calendario de escritorio: la
                acción que se viene a hacer está a la vista sin leer la ficha. */}
            <div className="flex items-center justify-end gap-0.5 mb-3">
              <button type="button" className="q-icon-btn"
                onClick={() => openEditing(selected.event)} title="Editar">
                <FaPen size={12} />
              </button>
              <button
                type="button" className="q-icon-btn"
                onClick={() => { removeEvent(selected.event.id); setSelected(null); }}
                title={selected.event.repeat === "weekly"
                  ? "Elimina el evento y todas sus repeticiones"
                  : "Eliminar"}
              >
                <FaTrash size={12} />
              </button>
              {/* El on/off vive acá además del modal: apagar la cursada es algo
                  que se hace mirando la agenda. */}
              {selected.event.repeat === "weekly" && (
                <button
                  type="button" className="q-icon-btn"
                  onClick={() => { toggleEventActive(selected.event.id); setSelected(null); }}
                  title="Apagar la repetición (no se borra)"
                >
                  <FaToggleOff size={13} />
                </button>
              )}
              <button type="button" className="q-icon-btn"
                onClick={() => setSelected(null)} title="Cerrar" aria-label="Cerrar">
                <FaTimes size={13} />
              </button>
            </div>

            <div className="flex items-start gap-2.5 mb-3">
              <span className="rounded-full flex-none mt-1.5"
                style={{ width: 10, height: 10, background: kindStyleIn(eventKinds.kinds, selected.event.kind).color }} />
              <div className="min-w-0">
                <h3 className="q-title break-words">{selected.event.title}</h3>
                <p className="q-meta mt-0.5">
                  {fromDateKey(selected.date) ? formatLongDate(fromDateKey(selected.date)!) : selected.date}
                  {" · "}
                  {formatRange(selected.event.startMinutes, selected.event.duration)}
                </p>
              </div>
            </div>

            <dl className="space-y-1.5 text-sm">
              <div className="flex items-center gap-2">
                <dt className="q-meta">Tipo</dt>
                <dd className="q-label">{kindStyleIn(eventKinds.kinds, selected.event.kind).label}</dd>
              </div>
              <div className="flex items-center gap-2">
                <dt className="q-meta">Dura</dt>
                <dd className="q-label">{formatDuration(selected.event.duration)}</dd>
              </div>
              {selected.event.repeat === "weekly" && (
                <div className="flex items-start gap-2">
                  <dt className="q-meta flex-none">Repite</dt>
                  <dd className="q-label">
                    {repeatSummary(selected.event, DAY_LABELS)}
                    {selected.event.repeatUntil && fromDateKey(selected.event.repeatUntil)
                      ? `, hasta el ${formatLongDate(fromDateKey(selected.event.repeatUntil)!)}`
                      : ""}
                  </dd>
                </div>
              )}
            </dl>

            {selected.event.notes && (
              <p className="q-body mt-3 whitespace-pre-wrap break-words">{selected.event.notes}</p>
            )}

            {selected.event.repeat === "weekly" && (
              <p className="q-meta mt-3">Editar o eliminar afecta a todas las semanas.</p>
            )}
          </div>
        </>
      )}

      {/* ── Crear / editar ──────────────────────────────────────────────── */}
      {(draft || editing) && (
        <EventModal
          editing={editing}
          draft={draft}
          kinds={eventKinds.kinds}
          onClose={closeModal}
          onCreate={addEvent}
          onUpdate={updateEvent}
          onRemove={removeEvent}
          onToggleActive={toggleEventActive}
          push={push}
        />
      )}

      {/* ── Mis eventos y avisos ────────────────────────────────────────── */}
      {overviewOpen && (
        <EventsOverviewModal
          events={events}
          kinds={eventKinds.kinds}
          onClose={() => setOverviewOpen(false)}
          onEdit={(ev) => { setOverviewOpen(false); openEditing(ev); }}
          onRemove={removeEvent}
          onToggleActive={toggleEventActive}
          onGoToDate={(key) => { setAgendaDate(key); setOverviewOpen(false); }}
          push={push}
        />
      )}
    </>
  );
};

export default AgendaSection;
