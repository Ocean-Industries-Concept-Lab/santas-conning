<script lang="ts">
  import { game } from './game.svelte';
  import TopBar, { type BarAlert } from './TopBar.svelte';
  import { burnRate, DEER, FLUSH_V, STOMACH_KG, WASTE_L, wasteEffect, wasteRate } from './sim';

  const ui = $derived(game.ui);
  const LOW_FOOD = 0.2, FULL_WASTE = 0.85;

  /** Seconds until x reaches its limit at rate r per second, or null when it never does. */
  const until = (x: number, r: number) => (r > 1e-6 ? x / r : null);
  const fmtMin = (s: number | null) => (s === null ? '–' : s >= 5940 ? '99+ min' : s >= 60 ? `${Math.floor(s / 60)} min ${String(Math.floor(s % 60)).padStart(2, '0')} s` : `${Math.floor(s)} s`);
  const fmt1 = (x: number) => x.toFixed(1);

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
  const deg = (x: number) => `${Math.abs(x).toFixed(1)}°`;

  const alerts = $derived.by(() => {
    const a: BarAlert[] = [];
    const empty = deer.filter(d => d.food <= 0.01);
    const hungry = deer.filter(d => d.hungry && d.food > 0.01);
    const full = deer.filter(d => d.full);
    if (empty.length) a.push({ t: 'warning', m: `Empty stomach: ${empty.map(d => d.n).join(', ')}`, d: 'An empty stomach pulls only a fifth – feed the team at the North Pole' });
    if (hungry.length) a.push({ t: 'caution', m: `Low on food: ${hungry.map(d => d.n).join(', ')}`, d: 'Hungry reindeer pull less' });
    if (full.length) a.push({ t: 'caution', m: `Waste full: ${full.map(d => d.n).join(', ')}`, d: `Slow below ${FLUSH_V} km/s and press P to flush` });
    if (ui.flushing) a.push({ t: 'notification', m: 'Flushing waste' });
    return a;
  });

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
    <div class="name"><b>{d.n}</b><span class:weak={d.power < 0.995}>{d.power < 0.995 ? `Pulling ${Math.round(d.power * 100)} %` : side}</span></div>
    <div class="tanks">
      <div class="tank">
        <obc-automation-tank
          tag="Stomach"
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

<section class="ballast" aria-label="Ballast and energy">
  <TopBar pageName="Ballast and energy" {alerts} />

  <div class="toast" class:on={game.toastOn} role="status" aria-live="polite">{game.toastText}</div>

  <obc-scrollbar class="scroll obc-thin-scrollbar">
    <div class="panels">
      <div class="card team">
        <h2>The reindeer team <span>Food in the stomach (kg) · waste in the bladder (l)<i class="bow">{' · bow to the right'}</i></span></h2>
        <div class="plan">
          <div class="sleigh" aria-hidden="true"><span>Sleigh</span></div>
          {#each pairs as [p, s], k}
            <div class="slot" style="grid-column: {k + 2}; grid-row: 1; order: {4 - k}">{@render deerCard(p, 'Port')}</div>
            <div class="slot" style="grid-column: {k + 2}; grid-row: 2; order: {4 - k}">{@render deerCard(s, 'Starboard')}</div>
          {/each}
          <div class="slot rud" style="grid-column: 6; grid-row: 1 / span 2">{@render deerCard(rudolf, 'Leader')}</div>
        </div>
      </div>

      <div class="card energy">
        <h2>Energy <span>{Math.round((foodTotal / foodMax) * 100)} %</span></h2>
        <div class="big"><b>{fmt1(foodTotal)}</b> <span>of {foodMax} kg lichen</span></div>
        <div class="meter"><i style="width: {(foodTotal / foodMax) * 100}%"></i></div>
        <dl>
          <dt>Consumption now</dt><dd>{fmt1(burnTotal * 60)} kg/min</dd>
          <dt>Thrust</dt><dd>{Math.round(ui.thrust)} %</dd>
          <dt>Pulling power</dt><dd class:weak={ui.teamPower < 0.995}>{Math.round(ui.teamPower * 100)} %</dd>
          <dt>First empty stomach</dt><dd>{firstHungry ? `${firstHungry.d.n} in ${fmtMin(firstHungry.s)}` : '–'}</dd>
        </dl>
        <p class="hint">A reindeer low on food pulls less, and with an empty stomach only a fifth. They eat lichen and fill their stomachs at the North Pole when they are home for more gifts.</p>
      </div>

      <div class="card waste">
        <h2>Ballast <span>{Math.round((wasteTotal / wasteMax) * 100)} %</span></h2>
        <div class="big"><b>{fmt1(wasteTotal)}</b> <span>of {wasteMax} l waste</span></div>
        <div class="meter water"><i style="width: {(wasteTotal / wasteMax) * 100}%"></i></div>
        <dl>
          <dt>First full bladder</dt><dd>{firstFull ? `${firstFull.d.n} in ${fmtMin(firstFull.s)}` : '–'}</dd>
          <dt>Speed loss</dt><dd class:weak={ui.speedLoss >= 0.005}>{Math.round(ui.speedLoss * 100)} %</dd>
          <dt>List</dt><dd>{Math.abs(list) < 0.05 ? 'None' : `${list > 0 ? 'Port' : 'Starboard'} ${deg(ui.heel)} (+${fmt1(Math.abs(list))} l)`}</dd>
          <dt>Trim</dt><dd>{Math.abs(trim) < 0.05 ? 'None' : `${trim > 0 ? 'By the bow' : 'By the stern'} ${deg(ui.trimDeg)} (+${fmt1(Math.abs(trim))} l)`}</dd>
        </dl>
        <div class="btns">
          <obc-button variant={ui.flushing ? 'raised' : 'normal'} onclick={() => game.action('flush')}>
            {ui.flushing ? 'Stop flushing' : 'Flush waste'}
          </obc-button>
        </div>
        <p class="hint">
          Waste makes the sleigh heavier: lower top speed and slower climb, and uneven waste gives list and trim.
          {#if ui.v > FLUSH_V}Slow below {FLUSH_V} km/s to flush waste (now {Math.round(ui.v)} km/s).{:else}Slow enough to flush waste. Press <kbd>P</kbd>.{/if}
        </p>
      </div>

      <div class="tools">
        {#if !hasConning}<obc-button variant="normal" onclick={openConning}>Open conning</obc-button>{/if}
        <obc-button variant="normal" onclick={fullscreen}>Full screen</obc-button>
      </div>
    </div>
  </obc-scrollbar>
</section>

<style>
  .ballast { display: grid; grid-template-rows: auto minmax(0, 1fr); min-height: 0; position: relative; background: var(--container-background-color); }
  .toast {
    position: absolute; left: 50%; top: 56px; transform: translateX(-50%); z-index: 5;
    background: var(--container-global-color); border: 1px solid var(--border-outline-color); border-radius: 8px;
    padding: 8px 16px; font-size: 16px; font-weight: 570; white-space: nowrap;
    opacity: 0; transition: opacity 0.3s; pointer-events: none;
  }
  .toast.on { opacity: 1; }

  .panels {
    display: grid; gap: 8px; padding: 8px; min-height: 100%;
    grid-template-columns: minmax(0, 1fr) minmax(240px, 300px);
    grid-template-rows: auto auto minmax(0, 1fr) auto;
    grid-template-areas: 'team energy' 'team waste' 'team .' 'team tools';
  }
  .scroll { min-height: 0; }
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
