<script lang="ts">
  import { game, type Theme } from './game.svelte';
  import { burnRate, DEER, FLUSH_V, STOMACH_KG, WASTE_L, wasteEffect, wasteRate } from './sim';

  const ui = $derived(game.ui);
  const LOW_FOOD = 0.2, FULL_WASTE = 0.85;

  /** Seconds until x reaches its limit at rate r per second, or null when it never does. */
  const until = (x: number, r: number) => (r > 1e-6 ? x / r : null);
  const fmtMin = (s: number | null) => (s === null ? '–' : s >= 5940 ? '99+ min' : s >= 60 ? `${Math.floor(s / 60)} min ${String(Math.floor(s % 60)).padStart(2, '0')} s` : `${Math.floor(s)} s`);
  const fmt1 = (x: number) => x.toFixed(1).replace('.', ',');

  // trend arrows: food falls while the team flies, waste rises; the North Pole and emptying turn them around
  const flying = $derived(ui.started);
  const deer = $derived(DEER.map((n, i) => {
    const food = ui.food[i] ?? 0, waste = ui.waste[i] ?? 0;
    const burn = flying && food > 0.01 ? burnRate(i, ui.thrust) : 0; // an empty stomach has nothing left to burn
    const fill = burn > 0 ? wasteRate(i, ui.thrust) : 0;
    const fedHome = ui.home && ui.v < FLUSH_V * 2;
    const draining = ui.flushing || fedHome;
    return {
      n, i, food, waste, burn, fill, power: ui.power[i] ?? 1,
      foodTrend: fedHome && food < STOMACH_KG ? 'rising' : burn > 0.03 ? 'fast-falling' : burn > 0 && food > 0 ? 'falling' : 'stable',
      wasteTrend: draining ? (waste > 0 ? 'fast-falling' : 'stable') : fill > 0.009 ? 'fast-rising' : fill > 0 ? 'rising' : 'stable',
      hungry: food / STOMACH_KG < LOW_FOOD, full: waste / WASTE_L > FULL_WASTE
    };
  }));
  const rudolf = $derived(deer[0]);
  // pairs from the sleigh forwards, so the team reads left to right with Rudolf at the bow
  const pairs = $derived([[7, 8], [5, 6], [3, 4], [1, 2]].map(([p, s]) => [deer[p], deer[s]]));

  const foodTotal = $derived(deer.reduce((a, d) => a + d.food, 0));
  const foodMax = STOMACH_KG * DEER.length;
  const wasteTotal = $derived(deer.reduce((a, d) => a + d.waste, 0));
  const wasteMax = WASTE_L * DEER.length;
  const burnTotal = $derived(deer.reduce((a, d) => a + d.burn, 0));
  const firstHungry = $derived(deer.map(d => ({ d, s: until(d.food, d.burn) })).filter(x => x.s !== null).sort((a, b) => a.s! - b.s!)[0]);
  const firstFull = $derived(deer.map(d => ({ d, s: until(WASTE_L - d.waste, d.fill) })).filter(x => x.s !== null).sort((a, b) => a.s! - b.s!)[0]);
  // balance of the waste in the team: port minus starboard (list) and the front pairs minus the rear pairs (trim)
  const we = $derived(wasteEffect(ui.waste));
  const list = $derived(we.list), trim = $derived(we.trim);
  const deg = (x: number) => `${Math.abs(x).toFixed(1).replace('.', ',')}°`;

  const alerts = $derived.by(() => {
    const a: { t: 'warning' | 'caution' | 'notification'; m: string }[] = [];
    const empty = deer.filter(d => d.food <= 0.01);
    const hungry = deer.filter(d => d.hungry && d.food > 0.01);
    const full = deer.filter(d => d.full);
    if (empty.length) a.push({ t: 'warning', m: `Tom mage: ${empty.map(d => d.n).join(', ')}` });
    if (hungry.length) a.push({ t: 'caution', m: `Lite mat: ${hungry.map(d => d.n).join(', ')}` });
    if (full.length) a.push({ t: 'caution', m: `Full waste: ${full.map(d => d.n).join(', ')}` });
    if (ui.flushing) a.push({ t: 'notification', m: 'Tømmer waste' });
    return a;
  });

  let brillianceOpen = $state(false);
  const hasConning = $derived(game.peers.some(p => p.view === 'conning' || p.view === 'combined'));
  function openConning() {
    window.open(location.href.split('#')[0] + '#conning', 'santas-conning-conning', 'popup=yes,width=1280,height=800');
  }
  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }
</script>

{#snippet deerCard(d: (typeof deer)[number], side: string)}
  <div class="deer" class:lead={d.i === 0} class:alarm={d.hungry || d.full}>
    <div class="name"><b>{d.n}</b><span class:weak={d.power < 0.995}>{d.power < 0.995 ? `Trekker ${Math.round(d.power * 100)} %` : side}</span></div>
    <div class="tanks">
      <div class="tank">
        <obc-automation-tank
          tag="Mage"
          value={d.food}
          max={STOMACH_KG}
          trend={d.foodTrend}
          clickable={false}
          alert={d.hungry}
          alertFrameStatus={d.food <= 0.01 ? 'warning' : 'caution'}
        ><span slot="current-value">{fmt1(d.food)}</span><span slot="max-value">{STOMACH_KG}</span><span slot="unit">kg</span></obc-automation-tank>
      </div>
      <div class="tank">
        <obc-automation-tank
          tag="Waste"
          value={d.waste}
          max={WASTE_L}
          trend={d.wasteTrend}
          clickable={false}
          medium="water"
          alert={d.full}
          alertFrameStatus="caution"
        ><span slot="current-value">{fmt1(d.waste)}</span><span slot="max-value">{WASTE_L}</span><span slot="unit">l</span></obc-automation-tank>
      </div>
    </div>
  </div>
{/snippet}

<section class="ballast" aria-label="Ballast og energi">
  <div class="bar">
    <obc-top-bar
      appTitle="Julenisse"
      pageName="Ballast og energi"
      showClock={true}
      showDimmingButton={true}
      showAppsButton={false}
      showUserButton={false}
      dimmingButtonActivated={brillianceOpen}
      ondimming-button-clicked={() => (brillianceOpen = !brillianceOpen)}
    >
      <div slot="alerts" class="alerts">
        {#each alerts as a (a.m)}
          <div class="al {a.t}">
            {#if a.t !== 'notification'}<obc-alert-icon alertType={a.t} active={true}></obc-alert-icon>{/if}
            <span>{a.m}</span>
          </div>
        {/each}
      </div>
    </obc-top-bar>
    <obc-brilliance-menu
      class="brilliance"
      softDismiss={true}
      open={brillianceOpen}
      palette={game.theme}
      showBrightness={false}
      onclose={() => (brillianceOpen = false)}
      onpalette-changed={(e: CustomEvent<{ value: Theme }>) => game.setTheme(e.detail.value)}
    ></obc-brilliance-menu>
  </div>

  <div class="toast" class:on={game.toastOn} role="status" aria-live="polite">{game.toastText}</div>

  <div class="panels">
    <div class="card team">
      <h2>Reinsdyrspannet <span>Mat i magen (kg) · waste i blæra (l)<i class="bow">{' · baug mot høyre'}</i></span></h2>
      <div class="plan">
        <div class="sleigh" aria-hidden="true"><span>Slede</span></div>
        {#each pairs as [p, s], k}
          <div class="slot" style="grid-column: {k + 2}; grid-row: 1; order: {4 - k}">{@render deerCard(p, 'Babord')}</div>
          <div class="slot" style="grid-column: {k + 2}; grid-row: 2; order: {4 - k}">{@render deerCard(s, 'Styrbord')}</div>
        {/each}
        <div class="slot rud" style="grid-column: 6; grid-row: 1 / span 2">{@render deerCard(rudolf, 'Leder')}</div>
      </div>
    </div>

    <div class="card energy">
      <h2>Energi <span>{Math.round((foodTotal / foodMax) * 100)} %</span></h2>
      <div class="big"><b>{fmt1(foodTotal)}</b> <span>av {foodMax} kg lav</span></div>
      <div class="meter"><i style="width: {(foodTotal / foodMax) * 100}%"></i></div>
      <dl>
        <dt>Forbruk nå</dt><dd>{fmt1(burnTotal * 60)} kg/min</dd>
        <dt>Pådrag</dt><dd>{Math.round(ui.thrust)} %</dd>
        <dt>Trekkraft</dt><dd class:weak={ui.teamPower < 0.995}>{Math.round(ui.teamPower * 100)} %</dd>
        <dt>Første tomme mage</dt><dd>{firstHungry ? `${firstHungry.d.n} om ${fmtMin(firstHungry.s)}` : '–'}</dd>
      </dl>
      <p class="hint">Et reinsdyr med lite mat trekker svakere, og med tom mage bare en femtedel. De spiser lav og fyller magen på Nordpolen når de er hjemme for påfyll av gaver.</p>
    </div>

    <div class="card waste">
      <h2>Ballast <span>{Math.round((wasteTotal / wasteMax) * 100)} %</span></h2>
      <div class="big"><b>{fmt1(wasteTotal)}</b> <span>av {wasteMax} l waste</span></div>
      <div class="meter water"><i style="width: {(wasteTotal / wasteMax) * 100}%"></i></div>
      <dl>
        <dt>Første fulle blære</dt><dd>{firstFull ? `${firstFull.d.n} om ${fmtMin(firstFull.s)}` : '–'}</dd>
        <dt>Fartstap</dt><dd class:weak={ui.speedLoss >= 0.005}>{Math.round(ui.speedLoss * 100)} %</dd>
        <dt>Slagside</dt><dd>{Math.abs(list) < 0.05 ? 'Ingen' : `${list > 0 ? 'Babord' : 'Styrbord'} ${deg(ui.heel)} (+${fmt1(Math.abs(list))} l)`}</dd>
        <dt>Trim</dt><dd>{Math.abs(trim) < 0.05 ? 'Ingen' : `${trim > 0 ? 'Forover' : 'Akterover'} ${deg(ui.trimDeg)} (+${fmt1(Math.abs(trim))} l)`}</dd>
      </dl>
      <div class="btns">
        <obc-button variant={ui.flushing ? 'raised' : 'normal'} onclick={() => game.action('flush')}>
          {ui.flushing ? 'Stopp tømming' : 'Tøm waste'}
        </obc-button>
      </div>
      <p class="hint">
        Waste gjør sleden tyngre: lavere toppfart og saktere stigning, og skjev waste gir slagside og trim.
        {#if ui.v > FLUSH_V}Senk farten under {FLUSH_V} km/s for å tømme waste (nå {Math.round(ui.v)} km/s).{:else}Farten er lav nok til å tømme waste. Tast <kbd>P</kbd>.{/if}
      </p>
    </div>

    <div class="tools">
      {#if !hasConning}<obc-button variant="normal" onclick={openConning}>Åpne conning</obc-button>{/if}
      <obc-button variant="normal" onclick={fullscreen}>Fullskjerm</obc-button>
    </div>
  </div>
</section>

<style>
  .ballast { display: grid; grid-template-rows: auto minmax(0, 1fr); min-height: 0; position: relative; background: var(--container-background-color); }
  .bar { position: relative; }
  obc-top-bar { display: block; }
  .brilliance { position: absolute; right: 8px; top: calc(100% + 4px); z-index: 10; }
  .alerts { display: flex; gap: 8px; align-items: center; padding: 0 8px; height: 100%; overflow: hidden; }
  .al { display: flex; align-items: center; gap: 6px; padding: 2px 10px 2px 4px; border-radius: 6px; font-size: 14px; white-space: nowrap; line-height: 28px; }
  .al.caution { background: var(--alert-caution-container-background-color); border: 1px solid var(--alert-caution-container-border-color); }
  .al.warning { background: var(--alert-warning-container-background-color); border: 1px solid var(--alert-warning-container-border-color); }
  .al.notification { background: var(--alert-notification-container-background-color); border: 1px solid var(--alert-notification-container-border-color); padding-left: 10px; }
  .al obc-alert-icon { width: 24px; height: 24px; display: block; }
  .toast {
    position: absolute; left: 50%; top: 56px; transform: translateX(-50%); z-index: 5;
    background: var(--container-global-color); border: 1px solid var(--border-outline-color); border-radius: 8px;
    padding: 8px 16px; font-size: 16px; font-weight: 570; white-space: nowrap;
    opacity: 0; transition: opacity 0.3s; pointer-events: none;
  }
  .toast.on { opacity: 1; }

  .panels {
    display: grid; gap: 8px; padding: 8px; min-height: 0; overflow: auto;
    grid-template-columns: minmax(0, 1fr) minmax(240px, 300px);
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    grid-template-areas: 'team energy' 'team waste' 'team .' 'team tools';
  }
  .team { grid-area: team; } .energy { grid-area: energy; } .waste { grid-area: waste; }
  .tools { grid-area: tools; display: flex; gap: 8px; justify-content: flex-end; }

  .card {
    background: var(--container-global-color); border: 1px solid var(--border-silhouette-color); border-radius: 8px;
    display: flex; flex-direction: column; min-height: 0; padding: 8px 12px 12px; gap: 6px;
  }
  h2 { margin: 0 0 4px; font-size: 14px; font-weight: 570; color: var(--element-neutral-color); line-height: 24px; display: flex; justify-content: space-between; gap: 8px; }
  h2 i { font-style: normal; }
  h2 span { font-weight: 400; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

  .plan {
    flex: 1; display: grid; gap: 10px; min-height: 0;
    grid-template-columns: 64px repeat(5, minmax(0, 1fr));
    grid-template-rows: repeat(2, minmax(220px, 1fr));
  }
  .slot { min-height: 0; display: flex; }
  .slot.rud { align-items: center; }
  .slot.rud .deer { height: 60%; min-height: 220px; }
  .sleigh {
    grid-column: 1; grid-row: 1 / span 2; display: grid; place-items: center; border-radius: 8px;
    border: 1px dashed var(--border-outline-color); color: var(--element-neutral-color); font-size: 12px;
  }
  .sleigh span { writing-mode: vertical-rl; transform: rotate(180deg); letter-spacing: 0.1em; text-transform: uppercase; }

  .deer {
    flex: 1; display: grid; grid-template-rows: auto minmax(0, 1fr); gap: 4px; padding: 6px 8px 8px;
    border-radius: 8px; background: var(--container-section-color); border: 1px solid var(--border-divider-color);
  }
  .name { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; }
  .name b { font-weight: 570; font-size: 15px; }
  .name span { font-size: 11px; color: var(--element-neutral-color); text-transform: uppercase; letter-spacing: 0.04em; }
  .tanks { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; min-height: 0; }
  .tank { position: relative; min-height: 120px; }
  .tank obc-automation-tank { position: absolute; inset: 0; display: block; }

  .big { display: flex; align-items: baseline; gap: 6px; }
  .big b { font-size: 28px; font-weight: 570; line-height: 1.1; font-variant-numeric: tabular-nums; }
  .big span { font-size: 13px; color: var(--element-neutral-color); }
  .meter { height: 8px; border-radius: 4px; background: var(--container-section-color); border: 1px solid var(--border-divider-color); overflow: hidden; }
  .meter i { display: block; height: 100%; background: var(--element-active-color); }
  .meter.water i { background: var(--automation-water-primary-color, #2f8fd8); }
  dl { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 4px 0 0; font-size: 13px; }
  dt { color: var(--element-neutral-color); }
  dd { margin: 0; text-align: right; font-variant-numeric: tabular-nums; }
  .btns { display: flex; gap: 8px; margin-top: 4px; }
  .btns obc-button { flex: 1; }
  /* weakened pull and lost speed: a caution chip, readable in every palette */
  .weak {
    color: var(--element-active-color) !important; font-weight: 570; border-radius: 4px; padding: 0 6px;
    background: var(--alert-caution-container-background-color); border: 1px solid var(--alert-caution-container-border-color);
  }
  dd.weak { justify-self: end; }
  .hint { margin: 0; font-size: 12px; line-height: 16px; color: var(--element-neutral-color); }

  @media (max-width: 1100px) {
    .panels { grid-template-columns: 1fr 1fr; grid-template-rows: none; grid-auto-rows: auto; align-content: start; grid-template-areas: 'team team' 'energy waste' 'tools tools'; }
    .card { min-height: auto; }
    /* front to back when stacked: Rudolf first, then the pairs from the front */
    .plan { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: none; grid-auto-rows: 230px; }
    .plan .slot { grid-column: auto !important; grid-row: auto !important; }
    .slot.rud { grid-column: 1 / -1 !important; order: -1; }
    .slot.rud .deer { height: 100%; }
    .sleigh, .bow { display: none; }
  }
  @media (max-width: 600px) {
    .panels { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'team' 'energy' 'waste' 'tools'; }
  }
</style>
