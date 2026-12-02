<script lang="ts">
  import { game } from './game.svelte';
  import { CITIES, NORTH } from './cities';
  import { clamp, fmtTime } from './geo';
  import Finish from './Finish.svelte';
  import TopBar, { type BarAlert } from './TopBar.svelte';
  import { BANK_WARN, MAXV, STOMACH_KG, WASTE_L } from './sim';

  let { layout }: { layout: 'half' | 'full' } = $props();

  const base = import.meta.env.BASE_URL;
  const vessel = (view: string) => ({
    bright: `${base}vessels/santa-sleigh-${view}-bright.svg`,
    day: `${base}vessels/santa-sleigh-${view}-day.svg`,
    dusk: `${base}vessels/santa-sleigh-${view}-dusk.svg`,
    night: `${base}vessels/santa-sleigh-${view}-night.svg`
  });
  const topImg = vessel('top'), sideImg = vessel('side'), aftImg = vessel('aft');

  const ui = $derived(game.ui);
  const deerNames = ['Dasher · Dancer', 'Prancer · Vixen', 'Comet · Cupid', 'Donner · Blitzen'];
  // front pairs swing the most; each pair pulls a little differently
  const pairs = $derived(deerNames.map((n, i) => {
    const k = 1 - i * 0.15;
    const angle = ui.rud * k;
    // a hungry pair pulls less of what is asked of it
    const power = ((ui.power[2 * i + 1] ?? 1) + (ui.power[2 * i + 2] ?? 1)) / 2;
    return { n, angle, angleSetpoint: ui.rudCmd * k, thrust: clamp(ui.thrust * power * (0.97 + 0.03 * Math.sin(ui.t * 0.7 + i + 1)), 0, 100) };
  }));
  const alerts = $derived.by(() => {
    const a: BarAlert[] = [];
    if (ui.alt < 15) a.push({ t: 'warning', m: 'Low altitude', d: `${Math.round(ui.alt)} km above the ground – climb with W` });
    if (ui.sack === 0) a.push({ t: 'caution', m: 'Gift sack is empty', d: 'Fly home to the North Pole for more gifts' });
    if (ui.food.some(f => f < STOMACH_KG * 0.2)) a.push({ t: 'caution', m: 'Reindeer are hungry', d: 'Hungry reindeer pull less – they eat at the North Pole' });
    if (ui.waste.some(w => w > WASTE_L * 0.85)) a.push({ t: 'caution', m: 'Waste full', d: `Slow below the flush speed and press P to empty it` });
    if (ui.inZone && ui.started) a.push({ t: 'notification', m: 'In the drop zone – drop a gift' });
    if (ui.auto) a.push({ t: 'notification', m: 'Rudolf autopilot' });
    return a;
  });
  const hasSkyPeer = $derived(game.peers.some(p => p.view === 'view' || p.view === 'combined'));
  const sign = (x: number) => (x < -0.5 ? '−' : '');
  const pad3 = (x: number) => String(Math.round(x) % 360).padStart(3, '0');

  // keep the next stop and the ones after it in sight in the delivery list
  // only when the target changes, so the list can still be scrolled by hand
  // the list scrolls inside the OpenBridge scrollbar's own wrapper, in its shadow DOM
  let routeScroll: HTMLElement | undefined = $state();
  const targetName = $derived(ui.target);
  $effect(() => {
    targetName;
    const box = routeScroll?.shadowRoot?.querySelector<HTMLElement>('.wrapper');
    const li = routeScroll?.querySelector<HTMLElement>('li.next');
    if (!box || !li) return;
    const top = li.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop;
    if (top < box.scrollTop || top + li.offsetHeight * 4 > box.scrollTop + box.clientHeight)
      box.scrollTop = Math.max(0, top - li.offsetHeight);
  });
  let showConnected = $derived(layout === 'full' || game.peers.length > 0);

  function openSky() {
    window.open(location.href.split('#')[0] + '#view', 'santas-conning-view', 'popup=yes,width=1280,height=800');
  }
  function openBallast() {
    window.open(location.href.split('#')[0] + '#ballast', 'santas-conning-ballast', 'popup=yes,width=1280,height=800');
  }
  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }
</script>

<section class="conning {layout}" aria-label="Conning">
  <TopBar pageName="Conning" {alerts} />

  {#if layout === 'full'}
    <!-- in the split view the 3D view shows the result; on its own the conning shows it -->
    <Finish />
    <div class="toast" class:on={game.toastOn} role="status" aria-live="polite">{game.toastText}</div>
  {/if}

  <obc-scrollbar class="scroll obc-thin-scrollbar">
    <div class="panels">
      <div class="card nav">
        <obc-scrollbar class="navscroll obc-thin-scrollbar">
          <div class="navin">
            <h2>Next stop <span>{ui.home ? 'Home' : `Leg ${ui.leg}`}</span></h2>
            <div>
              <div class="stop">{ui.target}</div>
              <div class="sub">{ui.targetSub}</div>
              <!-- in the split view the 3D view above shows the coming stops; here there is room to list them -->
              {#if layout === 'full' && ui.upcoming.length}
                <div class="then"><span>Then</span> {ui.upcoming.map(i => (i < 0 ? NORTH.n : CITIES[i].n)).join(' → ')}</div>
              {/if}
            </div>
            <div class="grid2">
              <obc-instrument-field tag="Distance" unit="km" value={Math.round(ui.dist)} maxDigits={5} fractionDigits={0}></obc-instrument-field>
              <obc-instrument-field tag="Bearing" unit="°" value={Math.round(ui.brg) % 360} maxDigits={3} fractionDigits={0} showZeroPadding={true}></obc-instrument-field>
              <obc-instrument-field tag="Altitude" unit="km" value={Math.round(ui.alt)} maxDigits={3} fractionDigits={0}></obc-instrument-field>
              <obc-instrument-field tag="ETA" unit="s" value={ui.eta === null ? 0 : Math.round(ui.eta)} maxDigits={4} fractionDigits={0}></obc-instrument-field>
            </div>
            <div>
              <div class="sub">Position</div>
              <div class="pos">{ui.pos}</div>
            </div>
            <div class="tally">
              <div><b>{ui.delivered}</b><span>Delivered</span></div>
              <div><b>{ui.sack}</b><span>In the sack</span></div>
              <div><b>{ui.missed}</b><span>Missed</span></div>
              <!-- in the split view the clock sits in the 3D view above -->
              {#if layout === 'full'}
                <div class="clock"><b>{fmtTime(ui.time)}</b><span>{ui.finished ? 'Total time' : 'Time'}</span></div>
              {/if}
            </div>

            {#if layout === 'full'}
              <div class="route">
                <div class="sub">Delivery list</div>
                <obc-scrollbar class="list obc-normal-scrollbar" bind:this={routeScroll}>
                  <ul>
                  {#each CITIES as c, i}
                    {@const later = ui.upcoming.indexOf(i)}
                    <li class:done={ui.done[i]} class:next={ui.target === c.n} class:later={later >= 0}>
                      <span>{c.n}</span><span>{ui.done[i] ? 'Delivered' : ui.target === c.n ? 'Next' : later >= 0 ? `Stop ${later + 2}` : c.c}</span>
                    </li>
                  {/each}
                </ul>
                </obc-scrollbar>
              </div>
            {/if}

            <div class="btnrow">
              <obc-button class="drop" variant={ui.auto ? 'normal' : 'raised'} onclick={() => game.action('drop')}>Drop gift</obc-button>
              <obc-button variant={ui.auto ? 'raised' : 'normal'} onclick={() => game.action('auto')}>{ui.auto ? 'Autopilot on' : 'Autopilot'}</obc-button>
              <obc-button variant="normal" onclick={() => game.action('next')}>Next target</obc-button>
              {#if !game.peers.some(p => p.view === 'ballast')}
                <obc-button class="wide" variant="normal" onclick={openBallast}>Ballast and energy</obc-button>
              {/if}
              {#if showConnected}
                {#if !hasSkyPeer}
                  <obc-button variant="normal" onclick={openSky}>3D view</obc-button>
                {:else}
                  <span class="peer">3D view connected</span>
                {/if}
                {#if layout === 'full'}
                  <obc-button variant="normal" onclick={fullscreen}>Full screen</obc-button>
                {/if}
              {/if}
            </div>
          </div>
        </obc-scrollbar>
      </div>

      <div class="card compass">
        <h2>Heading <span>{pad3(ui.hdg)}°</span></h2>
        <div class="inst">
          <obc-compass
            heading={ui.hdg}
            courseOverGround={ui.hdg}
            headingSetpoint={ui.brg}
            windFromDirection={20}
            currentWindSpeedKnots={18}
            rotMaxValue={1800}
            rateOfTurnDegreesPerMinute={ui.rot * 60}
            vesselImageSrc={topImg}
          ></obc-compass>
        </div>
      </div>

      <div class="card speed">
        <h2>Speed <span>km/s</span></h2>
        <div class="inst">
          <obc-speed-gauge speed={ui.v} maxSpeed={MAXV} minSpeed={0} tickmarkInterval={50} hasReadout={true} label="SOG" unit="km/s" fractionDigits={0}></obc-speed-gauge>
        </div>
      </div>

      <div class="card pitch">
        <h2>Pitch <span>{ui.pitch >= 0 ? 'Up' : 'Down'} {Math.abs(ui.pitch).toFixed(0)}°</span></h2>
        <div class="inst">
          <!-- OpenBridge draws positive pitch clockwise (bow down for a bow-right side view), so nose-up is negative -->
          <obc-pitch pitch={-ui.pitch} vesselImageSideSrc={sideImg} label="Pitch" unit="DEG" fractionDigits={0} maxPitchAdvice={15}></obc-pitch>
        </div>
      </div>

      <div class="card roll">
        <h2>Roll <span>{Math.abs(ui.roll) < 0.5 ? '' : ui.roll > 0 ? 'Starboard ' : 'Port '}{Math.abs(ui.roll).toFixed(0)}°</span></h2>
        <div class="inst">
          <obc-roll roll={ui.roll} vesselImageForeSrc={aftImg} label="Roll" unit="DEG" fractionDigits={0} maxRollAdvice={BANK_WARN} triggerRollAdvice={Math.abs(ui.roll) > BANK_WARN}></obc-roll>
        </div>
      </div>

      <div class="card team">
        <h2>Reindeer team <span>Thrust {Math.round(ui.thrust)} %</span></h2>
        <div class="deers">
          <div class="deer lead">
            <obc-azimuth-thruster-labeled
              label="Rudolf"
              size="large"
              angle={ui.rud}
              angleSetpoint={ui.rudCmd}
              thrust={ui.thrust * (ui.power[0] ?? 1)}
              thrustSetpoint={ui.thrustCmd}
              singleDirection={true}
            ></obc-azimuth-thruster-labeled>
          </div>
          {#each pairs as p}
            <div class="deer">
              <div class="dial">
                <obc-azimuth-thruster angle={p.angle} angleSetpoint={p.angleSetpoint} thrust={p.thrust} thrustSetpoint={ui.thrustCmd} singleDirection={true} showLabels={false}></obc-azimuth-thruster>
              </div>
              <div class="cap"><b>{p.n}</b><span>{sign(p.angle)}{Math.abs(Math.round(p.angle))}° · {Math.round(p.thrust)} %</span></div>
            </div>
          {/each}
        </div>
      </div>
    </div>
  </obc-scrollbar>
</section>

<style>
  .conning { display: grid; grid-template-rows: auto minmax(0, 1fr); border-top: 1px solid var(--border-divider-color); min-height: 0; position: relative; background: var(--container-background-color); }
  .toast {
    position: absolute; left: 50%; top: 56px; transform: translateX(-50%); z-index: 5;
    background: var(--container-global-color); border: 1px solid var(--border-outline-color); border-radius: 8px;
    padding: 8px 16px; font-size: 16px; font-weight: 570; white-space: nowrap;
    opacity: 0; transition: opacity 0.3s; pointer-events: none;
  }
  .toast.on { opacity: 1; }

  .panels {
    display: grid; gap: 8px; padding: 8px; height: 100%;
    grid-template-columns: minmax(230px, 0.95fr) minmax(220px, 1.1fr) minmax(160px, 0.75fr) minmax(150px, 0.65fr) minmax(320px, 1.8fr);
    grid-template-rows: minmax(0, 1fr) minmax(0, 1fr);
    grid-template-areas:
      'nav compass speed pitch team'
      'nav compass speed roll  team';
  }
  .scroll { min-height: 0; }
  .nav { grid-area: nav; } .compass { grid-area: compass; } .speed { grid-area: speed; }
  .pitch { grid-area: pitch; } .roll { grid-area: roll; } .team { grid-area: team; }

  /* A window of its own: big instruments, a delivery list and room for the whole team */
  .full .panels {
    grid-template-columns: minmax(280px, 0.9fr) repeat(4, minmax(0, 1fr));
    grid-template-areas:
      'nav compass compass speed pitch'
      'nav team    team    team  roll';
  }

  .card {
    background: var(--container-global-color); border: 1px solid var(--border-silhouette-color); border-radius: 8px;
    display: flex; flex-direction: column; min-height: 0; padding: 8px 12px 12px;
  }
  h2 { margin: 0 0 4px; font-size: 14px; font-weight: 570; color: var(--element-neutral-color); line-height: 24px; display: flex; justify-content: space-between; gap: 8px; }
  h2 span { font-weight: 400; white-space: nowrap; }
  .inst { flex: 1; min-height: 110px; position: relative; }
  .inst > * { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }

  .nav { padding: 0; }
  .navscroll { flex: 1; min-height: 0; }
  .navin { display: flex; flex-direction: column; gap: 6px; height: 100%; padding: 8px 12px 12px; }
  .navin > :global(*) { flex-shrink: 0; }
  .navin > .route { flex-shrink: 1; }
  .stop { font-size: 20px; font-weight: 570; line-height: 1.2; }
  .sub { font-size: 12px; color: var(--element-neutral-color); line-height: 16px; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 12px; }
  .grid2 obc-instrument-field { display: block; }
  .then { font-size: 12px; line-height: 16px; margin-top: 2px; color: var(--element-active-color); }
  .then span { color: var(--element-neutral-color); }
  .pos { font-variant-numeric: tabular-nums; font-size: 15px; white-space: nowrap; }
  .tally { display: flex; gap: 16px; font-variant-numeric: tabular-nums; }
  .tally b { display: block; font-size: 22px; font-weight: 570; line-height: 1.1; }
  .tally span { font-size: 12px; color: var(--element-neutral-color); white-space: nowrap; }
  .tally .clock { margin-left: auto; text-align: right; }
  .route { min-height: 0; flex: 1; display: flex; flex-direction: column; gap: 4px; }
  .route .list { flex: 1; min-height: 80px; border-top: 1px solid var(--border-divider-color); }
  .route ul { list-style: none; margin: 0; padding: 0; }
  .route li { display: flex; justify-content: space-between; gap: 8px; padding: 4px 0; border-bottom: 1px solid var(--border-divider-color); font-size: 14px; color: var(--element-neutral-color); }
  .route li span:first-child { color: var(--element-active-color); }
  .route li.done span:first-child { color: var(--element-neutral-color); }
  .route li.next { font-weight: 570; }
  .route li.next span:first-child::before { content: '▶ '; }
  .route li.later span:last-child { color: var(--element-active-color); }
  .btnrow { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: auto; padding-top: 6px; }
  .btnrow obc-button { white-space: nowrap; }
  .btnrow .drop, .btnrow .wide { grid-column: 1 / -1; }
  .peer { align-self: center; font-size: 12px; color: var(--element-neutral-color); }

  .deers { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr) minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) minmax(0, 1fr); gap: 6px 10px; flex: 1; min-height: 250px; }
  .full .deers { grid-template-columns: minmax(0, 1.6fr) repeat(4, minmax(0, 1fr)); grid-template-rows: minmax(0, 1fr); }
  .full .deer.lead { grid-row: auto; }
  .deer { position: relative; display: grid; grid-template-rows: minmax(0, 1fr) auto; min-height: 110px; }
  .deer .dial { position: relative; min-height: 0; }
  .deer .dial > * { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .deer.lead { grid-row: 1 / span 2; display: block; }
  .deer.lead > * { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
  .cap { display: grid; justify-items: center; font-size: 12px; line-height: 16px; color: var(--element-neutral-color); white-space: nowrap; text-align: center; }
  .cap b { font-weight: 570; color: var(--element-active-color); overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
  .cap span { font-variant-numeric: tabular-nums; }

  @media (max-width: 1100px) {
    .panels, .full .panels {
      grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: none; grid-auto-rows: auto; align-content: start;
      grid-template-areas: 'nav compass' 'speed speed' 'pitch roll' 'team team';
    }
    .panels { height: auto; }
    .card { min-height: auto; }
    .navscroll { flex: none; }
    .navin { height: auto; }
    .route .list { height: 240px; flex: none; }
    .inst { min-height: 240px; }
    .deers, .full .deers { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: 230px 150px 150px; }
    .deer.lead, .full .deer.lead { grid-row: auto; grid-column: 1 / -1; }
  }
  @media (max-width: 600px) {
    .panels, .full .panels { grid-template-columns: minmax(0, 1fr); grid-template-areas: 'nav' 'compass' 'speed' 'pitch' 'roll' 'team'; }
  }
</style>
