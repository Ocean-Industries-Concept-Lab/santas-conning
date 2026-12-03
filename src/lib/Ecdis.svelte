<script lang="ts">
  import { onMount } from 'svelte';
  import { game, type Theme } from './game.svelte';
  import TopBar from './TopBar.svelte';
  import { navAlerts } from './alerts';
  import { CITIES, NORTH } from './cities';
  import { clamp, vec, wrap360 } from './geo';
  import { HIT_KM, MAXV, MAX_ALT, cityVector } from './sim';
  import { ahead, CHART, ChartRenderer, lonlat, predict, SLEIGH_CUT, type ChartScene, type OverlayColors } from './chart';

  /** Seconds ahead the course vector reaches, with a tick every TICK_S. */
  const VECTOR_S = 30, TICK_S = 10;
  /** Ranges the stepper steps through: half the chart's height, in km. Beyond 6400 km the whole globe shows. */
  const RANGES = [25, 50, 100, 200, 400, 800, 1600, 3200, 6400, 9000];
  const MIN_RANGE = RANGES[0], MAX_RANGE = RANGES[RANGES.length - 1];
  /** The sleigh is drawn this long on the chart (px), whatever the range. */
  const SLEIGH_PX = 96;

  const ui = $derived(game.ui);
  const alerts = $derived(navAlerts(ui));

  let chartEl: HTMLDivElement;
  let canvas: HTMLCanvasElement;
  let chart: ChartRenderer | null = null;

  /** N = north up, H = heading up, C = course up (the course to the next stop). */
  let orientation = $state<'N' | 'H' | 'C'>('N');
  let follow = $state(true);
  /** Half the chart's height in km: what the chart is heading for, and what it shows now. */
  let wantRange = 1600;
  let range = $state(1600);
  /** The chart centre when it does not follow the sleigh. */
  let center: [number, number] = [0, 90];

  // ---------- side panel ----------
  const pad3 = (x: number) => String(Math.round(wrap360(x)) % 360).padStart(3, '0');
  const dms = (v: number) => {
    const a = Math.abs(v), d = Math.floor(a);
    return `${d}° ${((a - d) * 60).toFixed(3).padStart(6, '0')}'`;
  };
  let lat = $state(0), lon = $state(0);
  const stops = $derived(ui.upcoming.map(i => (i < 0 ? NORTH : CITIES[i])));
  let altHist = $state<[number[], number[]]>([[], []]);
  const fmtEta = (s: number | null) => (s === null ? '–' : s >= 60 ? `${Math.floor(s / 60)} min ${String(Math.round(s % 60)).padStart(2, '0')} s` : `${Math.round(s)} s`);

  const hasConning = $derived(game.peers.some(p => p.view === 'conning' || p.view === 'combined'));
  function openConning() {
    window.open(location.href.split('#')[0] + '#conning', 'santas-conning-conning', 'popup=yes,width=1280,height=800');
  }
  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }

  // ---------- colours and the sleigh, following the OpenBridge palette ----------
  const cssVar = (name: string, fallback: string) =>
    getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  let overlay: OverlayColors = { own: '#c58d55', route: '#e35a5a', city: '#9e9e9e', next: '#e0e0e0', done: '#6a6a6a', track: '#7a7a7a' };
  const sleigh = typeof Image === 'undefined' ? null : new Image();

  /**
   * The sleigh's top view (the OpenBridge vessel image for the palette), cut so the image's centre
   * is the sleigh itself and the reindeer team pulls ahead of it.
   */
  async function loadSleigh(theme: Theme) {
    const svg = await (await fetch(`${import.meta.env.BASE_URL}vessels/santa-sleigh-top-${theme}.svg`)).text();
    const { cy, half, hw } = SLEIGH_CUT;
    const out = svg
      .replace(/viewBox="[^"]+"/, `viewBox="${-hw} ${cy - half} ${2 * hw} ${2 * half}"`)
      .replace(/width="\d+" height="\d+"/, `width="${4 * hw}" height="${4 * half}"`)
      .replace(/stroke-width="2"/, 'stroke-width="5"')
      .replace(/stroke-width="3"/, 'stroke-width="6"');
    if (sleigh) sleigh.src = 'data:image/svg+xml,' + encodeURIComponent(out);
  }

  $effect(() => {
    const theme = game.theme;
    // the palette's CSS has been applied by the time the effect runs
    overlay = {
      own: cssVar('--instrument-enhanced-secondary-color', '#c58d55'),
      route: cssVar('--navigation-chart-ecdis-toned-chred', '#e35a5a'),
      // the chart is dark in every palette, so the stops take light greys from the chart's own palette
      city: CHART[theme].city,
      next: CHART[theme].next,
      done: CHART[theme].done,
      track: cssVar('--instrument-regular-secondary-color', '#7a7a7a')
    };
    loadSleigh(theme).catch(() => { /* keep the last image */ });
  });

  // ---------- the track the sleigh has flown, kept for a few minutes ----------
  let track: [number, number][] = [];
  let trackAt = 0;
  function recordTrack(t: number) {
    if (t - trackAt < 0.5) return;
    trackAt = t;
    const p = game.sim.p;
    const last = track[track.length - 1];
    if (last) {
      const km = vec(last[1], last[0]).angleTo(p) * 6371;
      if (km > 400) track = []; // a jump (a new trip, or another window's state after a pause) starts the track again
      else if (km < 0.5) return;
    }
    track.push(lonlat(p));
    if (track.length > 900) track.shift();
  }

  /** Everything the chart shows, from the simulation as it is now. */
  function scene(): ChartScene {
    const s = game.sim, d = s.derived();
    const at: [number, number] = [d.lon, d.lat];
    const bearing = orientation === 'H' ? d.hdg : orientation === 'C' ? d.brg : 0;

    // heading line straight ahead; the course vector curved by the rate of turn, with ticks
    const reach = Math.max(s.v * VECTOR_S, 30);
    let vector: [number, number][] | null = null;
    const ticks: [number, number][] = [];
    if (s.v > 0.5) {
      const n = 48, pr = predict(s.p, s.f, s.v, s.rot, VECTOR_S, n);
      vector = pr.pts;
      for (let k = TICK_S; k < VECTOR_S; k += TICK_S) ticks.push(pr.pts[Math.round((k / VECTOR_S) * n)]);
    }

    // the route: from the sleigh to the next stop, then the stops after it
    const later = s.upcoming(3);
    const legs: [number, number][][] = [];
    let from = at;
    for (const i of [s.target, ...later]) {
      const to = lonlat(cityVector(i));
      legs.push([from, to]);
      from = to;
    }

    const places = [NORTH, ...CITIES].map((c, j) => {
      const i = j - 1, k = later.indexOf(i);
      const st = i === s.target ? 'next' : k >= 0 ? 'later' : i >= 0 && s.done[i] ? 'done' : 'open';
      return { n: c.n, at: [c.lon, c.lat] as [number, number], s: st as ChartScene['places'][number]['s'], k: k + 2 };
    });
    // the next stop and the ones after it last, so they are drawn on top
    places.sort((a, b) => rank[a.s] - rank[b.s]);

    return {
      center: follow ? at : center, bearing, range,
      own: { at, ahead: lonlat(ahead(s.p, s.f, 1)), heading: [at, lonlat(ahead(s.p, s.f, reach))], vector, ticks },
      track: track.length ? [...track, at] : [],
      legs,
      zone: d.home ? null : { at: [d.target.lon, d.target.lat], km: HIT_KM },
      places
    };
  }
  const rank = { open: 0, done: 1, later: 2, next: 3 } as const;

  // ---------- zoom and pan ----------
  function setFollow(on: boolean) {
    if (!on && follow) {
      const d = game.sim.derived();
      center = [d.lon, d.lat];
    }
    follow = on;
  }
  /** One step in or out on the range scale. */
  function step(dir: 1 | -1) {
    const i = RANGES.findIndex(r => r >= wantRange * 0.99);
    const at = i < 0 ? RANGES.length - 1 : i;
    const here = Math.abs(RANGES[at] - wantRange) < wantRange * 0.02;
    wantRange = RANGES[clamp(dir > 0 ? (here ? at + 1 : at) : at - 1, 0, RANGES.length - 1)];
  }
  function onWheel(e: WheelEvent) {
    e.preventDefault();
    wantRange = clamp(wantRange * Math.exp(e.deltaY * (e.deltaMode ? 0.05 : 0.0015)), MIN_RANGE, MAX_RANGE);
  }
  // drag the chart to look elsewhere; that stops it following the sleigh
  let drag: { x: number; y: number; c: [number, number] } | null = null;
  function onDown(e: PointerEvent) {
    if (e.button !== 0) return;
    if (follow) setFollow(false);
    drag = { x: e.clientX, y: e.clientY, c: center };
    canvas.setPointerCapture(e.pointerId);
  }
  function onMove(e: PointerEvent) {
    if (!drag || !chart) return;
    const r = canvas.getBoundingClientRect();
    // the point that was in the centre follows the pointer
    chart.aim(drag.c, scene().bearing, range);
    const c = chart.invert(r.width / 2 - (e.clientX - drag.x), r.height / 2 - (e.clientY - drag.y));
    if (c) center = [c[0], clamp(c[1], -90, 90)];
  }
  function onUp() { drag = null; }

  onMount(() => {
    chart = new ChartRenderer(canvas);
    chart.sleigh = sleigh;
    chart.sleighPx = SLEIGH_PX;
    const fit = () => chart?.resize(chartEl.clientWidth, chartEl.clientHeight);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(chartEl);

    let raf = 0, last = performance.now(), uiAcc = 1, altAcc = 1;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      // ease towards the range asked for, on a log scale
      range = Math.abs(Math.log(wantRange / range)) < 0.002 ? wantRange : range * Math.pow(wantRange / range, Math.min(1, dt * 10));
      recordTrack(now / 1000);
      chart!.draw(scene(), CHART[game.theme], overlay);
      if ((uiAcc += dt) > 0.2) {
        uiAcc = 0;
        const d = game.sim.derived();
        lat = d.lat; lon = d.lon;
      }
      if ((altAcc += dt) > 1) {
        altAcc = 0;
        const [xs, ys] = altHist;
        altHist = [[...xs, game.sim.t].slice(-30), [...ys, game.sim.alt].slice(-30)];
      }
    };
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); chart = null; };
  });

  const rangeText = $derived(range >= 1000 ? Math.round(range / 100) * 100 : range >= 100 ? Math.round(range / 10) * 10 : Math.round(range));
</script>

<section class="ecdis" aria-label="ECDIS">
  <TopBar pageName="ECDIS" {alerts} />

  <div class="body">
    <aside class="side-panel">
      <obc-card class="own-card">
        <div slot="title">Own sleigh data</div>
        <div class="data">
          <obc-compass-indicator class="indicator" angle={ui.hdg} direction="heading"></obc-compass-indicator>
          <obc-readout class="field" value={wrap360(ui.hdg)} maxDigits={3} src="GYR1" size="large" priority="enhanced" unit="DEG" label="HDG" direction="horizontal"></obc-readout>
          <obc-compass-indicator class="indicator" angle={ui.brg} direction="course"></obc-compass-indicator>
          <obc-readout class="field" value={wrap360(ui.brg)} maxDigits={3} src="ROUTE" size="large" priority="enhanced" unit="DEG" label="CTS" direction="horizontal"></obc-readout>
          <obc-rot-indicator class="indicator" rateOfTurnDegreesPerMinute={ui.rot * 60}></obc-rot-indicator>
          <obc-readout class="field" value={Math.round(ui.rot * 60)} maxDigits={4} src="GYR1" size="large" priority="enhanced" unit="DEG/min" label="ROT" direction="horizontal"></obc-readout>
          <div class="divider"></div>
          <obc-speed-indicator class="indicator" speed={ui.v} maxSpeed={MAXV}></obc-speed-indicator>
          <obc-readout class="field" value={Math.round(ui.v)} maxDigits={3} src="GPS1" size="large" priority="enhanced" unit="km/s" label="SOG" direction="horizontal"></obc-readout>
          <obc-graph-mini class="indicator" data={altHist} minY={0} maxY={MAX_ALT}></obc-graph-mini>
          <obc-readout class="field" value={Math.round(ui.alt)} maxDigits={3} src="BARO" size="large" priority="enhanced" unit="km" label="ALT" direction="horizontal"></obc-readout>
          <div class="divider"></div>
          <svg class="indicator globe" width="48" height="48" viewBox="0 0 48 48" fill="none" aria-hidden="true">
            <circle cx="24" cy="24" r="18" fill="var(--instrument-frame-primary-color)" stroke="var(--instrument-frame-tertiary-color)" />
            <path d="M6 24h36M24 6c-6 5-6 31 0 36M24 6c6 5 6 31 0 36M9 15h30M9 33h30" stroke="var(--instrument-frame-tertiary-color)" />
            <circle cx="24" cy="24" r="3" fill="var(--instrument-frame-primary-color)" stroke="var(--element-neutral-color)" stroke-width="2" />
          </svg>
          <div class="position field">
            <div class="row"><span class="value">{dms(lat)}</span><span class="unit">{lat >= 0 ? 'N' : 'S'}</span></div>
            <div class="row"><span class="value">{dms(lon)}</span><span class="unit">{lon >= 0 ? 'E' : 'W'}</span></div>
            <div class="divider-position"></div>
            <div class="src">GPS1</div>
          </div>
        </div>
      </obc-card>

      <obc-card class="route-card">
        <div slot="title">Route</div>
        <div class="route">
          <div class="leg">
            <span class="lbl">{ui.home ? 'Home' : `Leg ${ui.leg}`}</span>
            <span class="stop">{ui.target}</span>
          </div>
          <dl>
            <dt>DTG</dt><dd>{Math.round(ui.dist).toLocaleString('en-GB')} <i>km</i></dd>
            <dt>BRG</dt><dd>{pad3(ui.brg)} <i>°</i></dd>
            <dt>ETA</dt><dd>{fmtEta(ui.eta)}</dd>
            <dt>XTD</dt><dd class:zone={ui.inZone}>{ui.inZone ? 'In drop zone' : `Zone ${HIT_KM} km`}</dd>
          </dl>
          {#if stops.length}
            <ol start="2">
              {#each stops as p}<li>{p.n}</li>{/each}
            </ol>
          {/if}
          <div class="tally"><span><b>{ui.delivered}</b> delivered</span><span><b>{ui.sack}</b> in the sack</span></div>
        </div>
      </obc-card>
    </aside>

    <div class="chart" bind:this={chartEl}>
      <canvas
        bind:this={canvas}
        class:free={!follow}
        aria-label="Chart"
        onwheel={onWheel}
        onpointerdown={onDown}
        onpointermove={onMove}
        onpointerup={onUp}
        onpointercancel={onUp}
      ></canvas>
      <div class="toast" class:on={game.toastOn} role="status" aria-live="polite">{game.toastText}</div>
      <div class="attrib">Natural Earth</div>
    </div>

    <div class="toolbar">
      <obc-stepper-box class="range" value={rangeText} unit="km" readonly={true} onup={() => step(1)} ondown={() => step(-1)}></obc-stepper-box>
      <obc-toggle-button-group class="direction" value={orientation} onvalue={(e: CustomEvent<{ value: string }>) => (orientation = e.detail.value as 'N' | 'H' | 'C')}>
        <obc-toggle-button-option value="H" type="icon"><obi-heading-h-up-proposal></obi-heading-h-up-proposal></obc-toggle-button-option>
        <obc-toggle-button-option value="N" type="icon"><obi-heading-n-up-proposal></obi-heading-n-up-proposal></obc-toggle-button-option>
        <obc-toggle-button-option value="C" type="icon"><obi-heading-c-up-proposal></obi-heading-c-up-proposal></obc-toggle-button-option>
      </obc-toggle-button-group>
      <obc-toggle-button-group class="follow" value={follow ? 'follow' : 'free'} onvalue={(e: CustomEvent<{ value: string }>) => setFollow(e.detail.value === 'follow')}>
        <obc-toggle-button-option value="follow" type="icon"><obi-center-iec usecsscolors></obi-center-iec></obc-toggle-button-option>
        <obc-toggle-button-option value="free" type="icon"><obi-center-off-iec usecsscolors></obi-center-off-iec></obc-toggle-button-option>
      </obc-toggle-button-group>
      <span class="spacer"></span>
      {#if !hasConning}<obc-button variant="normal" onclick={openConning}>Open conning</obc-button>{/if}
      <obc-button variant="normal" onclick={fullscreen}>Full screen</obc-button>
    </div>
  </div>
</section>

<style>
  .ecdis { display: grid; grid-template-rows: auto minmax(0, 1fr); min-height: 0; background: var(--container-background-color); }
  .body {
    display: grid; min-height: 0; isolation: isolate;
    grid-template-columns: 320px minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) min-content;
    grid-template-areas: 'side-panel chart' 'side-panel toolbar';
  }

  .chart { grid-area: chart; position: relative; min-height: 0; overflow: hidden; z-index: 1; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; touch-action: none; cursor: default; }
  canvas.free { cursor: grab; }
  .attrib { position: absolute; right: 6px; bottom: 4px; font-size: 11px; color: #6a6a6a; pointer-events: none; }

  .toast {
    position: absolute; left: 50%; top: 12px; transform: translateX(-50%); z-index: 5;
    background: var(--container-global-color); border: 1px solid var(--border-outline-color); border-radius: 8px;
    padding: 8px 16px; font-size: 16px; font-weight: 570; white-space: nowrap;
    opacity: 0; transition: opacity 0.3s; pointer-events: none;
  }
  .toast.on { opacity: 1; }

  .side-panel {
    grid-area: side-panel; z-index: 2; min-height: 0; overflow-y: auto;
    display: flex; flex-direction: column; gap: 8px; padding: 4px;
    background: var(--container-backdrop-color); border-right: 1px solid var(--border-outline-color);
  }
  .own-card, .route-card { flex: none; }

  .data {
    width: 100%; padding: 16px; box-sizing: border-box;
    display: grid; grid-template-columns: min-content 1fr; align-items: center; gap: 4px;
  }
  .indicator { grid-column: 1 / 2; width: 48px; height: 48px; display: block; }
  .field { grid-column: 2 / 3; justify-self: end; }
  .divider { height: 1px; width: 100%; margin: 8px 0; background: var(--border-outline-color); grid-column: 1 / 3; }

  .position {
    display: grid; width: fit-content; grid-column: 2 / -1; justify-self: end;
    grid-template-columns: 1fr min-content min-content; grid-template-rows: 1fr 1fr;
  }
  .position .row { display: flex; align-items: baseline; justify-content: end; gap: 4px; grid-column: 1 / 2; }
  .position .value {
    white-space: nowrap; color: var(--element-neutral-color); font-variant-numeric: tabular-nums;
    font-family: var(--font-family-main); font-size: var(--global-typography-instrument-value-regular-font-size, 20px);
    font-weight: var(--global-typography-instrument-value-regular-font-weight, 400);
  }
  .position .unit { color: var(--instrument-regular-secondary-color); width: 16px; font-size: 12px; }
  .position .divider-position {
    height: var(--instrument-components-readout-divider-height-regular, 32px); width: 1px; background: var(--border-outline-color);
    border-radius: 1px; margin-right: calc(var(--instrument-components-readout-padding-horizontal, 4px) * 2 - 1px);
    grid-column: 2 / 3; grid-row: 1 / -1; align-self: center;
  }
  .position .src {
    grid-column: 3 / 4; grid-row: 1 / -1; align-self: center; width: 70px; color: var(--element-neutral-color);
    font-family: var(--font-family-main); font-size: var(--global-typography-ui-body-font-size); line-height: var(--global-typography-ui-body-line-height);
  }

  .route { width: 100%; box-sizing: border-box; padding: 8px 16px 16px; display: flex; flex-direction: column; gap: 8px; }
  .leg { display: flex; flex-direction: column; }
  .leg .lbl { font-size: 12px; color: var(--element-neutral-color); text-transform: uppercase; letter-spacing: 0.04em; }
  .leg .stop { font-size: 20px; font-weight: 570; line-height: 1.2; }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 0; font-size: 14px; }
  dt { color: var(--element-neutral-color); }
  dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
  dd i { font-style: normal; color: var(--instrument-regular-secondary-color); font-size: 12px; }
  dd.zone { color: var(--element-active-color); font-weight: 570; }
  ol { margin: 0; padding-left: 22px; font-size: 13px; color: var(--element-neutral-color); }
  ol li { line-height: 20px; }
  .tally { display: flex; justify-content: space-between; font-size: 13px; color: var(--element-neutral-color); }
  .tally b { color: var(--element-active-color); font-weight: 570; }

  .toolbar {
    grid-area: toolbar; display: flex; align-items: center; gap: 12px;
    height: var(--app-components-tool-bar-touch-target-size, 56px);
    padding: 0 var(--app-components-tool-bar-margin-global, 8px);
    border-top: 1px solid var(--border-divider-color); background: var(--container-section-color);
    box-shadow: var(--shadow-flat-x) var(--shadow-flat-y) var(--shadow-flat-blur) var(--shadow-flat-spread) var(--shadow-flat-color);
    z-index: 2;
  }
  .toolbar .range { width: 168px; }
  .toolbar .direction { min-width: 144px; }
  .toolbar .follow { min-width: 96px; }
  .toolbar .spacer { flex: 1; }

  /* as in the vue demo: on a narrow screen the chart goes on top and the side panel below */
  @media (max-width: 768px) {
    .body {
      grid-template-columns: 1fr;
      grid-template-rows: minmax(0, 1fr) min-content minmax(0, 45%);
      grid-template-areas: 'chart' 'toolbar' 'side-panel';
    }
    .side-panel { border-right: none; border-top: 1px solid var(--border-outline-color); }
    .toolbar { height: auto; flex-wrap: wrap; padding-top: 4px; padding-bottom: 4px; }
  }
</style>
