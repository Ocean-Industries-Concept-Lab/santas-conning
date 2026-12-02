<script lang="ts" module>
  export type AlertKind = 'warning' | 'caution' | 'notification';
  /** One line in the top bar: warnings and cautions are alerts, notifications only show in the alert line. */
  export interface BarAlert { t: AlertKind; m: string; d?: string }
</script>

<script lang="ts">
  import { game, type Theme } from './game.svelte';

  let { pageName, alerts }: { pageName: string; alerts: BarAlert[] } = $props();

  let brillianceOpen = $state(false);
  let alertMenuOpen = $state(false);

  // As in the OpenBridge vue demo, the menus are anchored with CSS anchor positioning: the alert menu
  // hangs under the alert line, as wide as it, and the brilliance menu under the dimming button.
  // Browsers without anchor positioning get the same placement worked out from the elements' boxes.
  const anchored = typeof CSS !== 'undefined' && CSS.supports('anchor-name: --a');
  let bar: HTMLElement;
  let topBar: HTMLElement;
  let line: HTMLElement | undefined = $state();
  let alertPos = $state(''), brilliancePos = $state('');
  const place = () => {
    if (anchored || !bar) return;
    const vw = document.documentElement.clientWidth;
    const l = line?.getBoundingClientRect();
    alertPos = l && l.width ? `top:${l.bottom + 4}px;left:${l.left}px;right:${vw - l.right}px` : '';
    const d = topBar?.shadowRoot?.querySelector('[part~="dimming-button"]')?.getBoundingClientRect();
    brilliancePos = d ? `top:${d.bottom + 4}px;right:${vw - d.right + 8}px` : `top:${bar.getBoundingClientRect().bottom + 4}px;right:8px`;
  };
  $effect(() => {
    if (!alertMenuOpen && !brillianceOpen) return;
    place();
    addEventListener('resize', place);
    return () => removeEventListener('resize', place);
  });

  // when each alert was raised and whether it has been acknowledged, keyed by its text;
  // an alert that clears and comes back is raised anew and must be acknowledged again
  let raised = $state<Record<string, { at: string; acked: boolean }>>({});
  const clock = () => new Date().toLocaleTimeString('en-GB', { hour12: false });
  $effect(() => {
    const next: Record<string, { at: string; acked: boolean }> = {};
    for (const a of alerts) if (a.t !== 'notification') next[a.m] = raised[a.m] ?? { at: clock(), acked: false };
    const keys = Object.keys(next);
    if (keys.length !== Object.keys(raised).length || keys.some(k => !(k in raised))) raised = next;
  });

  const rank = { warning: 0, caution: 1, notification: 2 } as const;
  const list = $derived(alerts.filter(a => a.t !== 'notification').sort((a, b) => rank[a.t] - rank[b.t]));
  // only warnings wait for acknowledgement; cautions are shown until they clear
  const isUnacked = (a: BarAlert) => a.t === 'warning' && !raised[a.m]?.acked;
  const unacked = $derived(list.filter(isUnacked));
  // the alert line shows the most important alert: an unacknowledged warning, then any alert, then a notification
  const top = $derived(unacked[0] ?? list[0] ?? alerts.find(a => a.t === 'notification'));
  const worst = $derived<'warning' | 'caution' | undefined>(list[0]?.t as 'warning' | 'caution' | undefined);

  function ack(m: string) {
    if (raised[m]) raised[m] = { ...raised[m], acked: true };
  }
  function ackAll() {
    for (const a of unacked) ack(a.m);
  }
  function toggleAlerts() {
    alertMenuOpen = !alertMenuOpen;
    if (alertMenuOpen) brillianceOpen = false;
  }
  function toggleBrilliance() {
    brillianceOpen = !brillianceOpen;
    if (brillianceOpen) alertMenuOpen = false;
  }
</script>

<div class="bar" bind:this={bar}>
  <obc-top-bar
    bind:this={topBar}
    appTitle="Santa"
    {pageName}
    showClock={true}
    showDimmingButton={true}
    showAppsButton={false}
    showUserButton={false}
    dimmingButtonActivated={brillianceOpen}
    ondimming-button-clicked={toggleBrilliance}
  >
    <!-- the alert line: the most important active alert, or the latest notification; each item goes
         straight into the bar's alerts slot so the bar lays it out -->
    {#if top}
      <obc-topbar-message-item
        slot="alerts"
        bind:this={line}
        class="line {top.t}"
        type={top.t === 'warning' && isUnacked(top) ? 'with-button' : 'simple'}
        showDescription={!!top.d}
        showTimestamp={top.t !== 'notification'}
        onmessage-click={toggleAlerts}
        onaction-click={() => ack(top.m)}
      >
        {#if top.t !== 'notification'}
          <obc-alert-icon slot="primary-icon" alertType={top.t} active={true} acknowledged={!isUnacked(top)}></obc-alert-icon>
        {/if}
        <span slot="title">{top.m}</span>
        {#if top.d}<span slot="description">{top.d}</span>{/if}
        {#if top.t !== 'notification'}<span slot="time">{raised[top.m]?.at ?? ''}</span>{/if}
        <span slot="action-text">ACK</span>
      </obc-topbar-message-item>
    {:else}
      <obc-topbar-message-item slot="alerts" bind:this={line} class="line" type="inactive"><span slot="empty">No active alerts</span></obc-topbar-message-item>
    {/if}
    <obc-alert-button
      slot="alerts"
      class="alert-button"
      nAlerts={list.length}
      alertType={worst}
      counter={true}
      blinking={unacked.length > 0}
      onclick-alert={toggleAlerts}
    ></obc-alert-button>
  </obc-top-bar>

  <obc-alert-menu
    class="menu alert-menu"
    style={alertPos}
    softDismiss={true}
    open={alertMenuOpen}
    canAckAll={unacked.length > 0}
    showSilenceButton={false}
    showAlertListButton={false}
    onclose={() => (alertMenuOpen = false)}
    onack-all-visible-click={ackAll}
  >
    {#each list as a (a.m)}
      <obc-alert-menu-item
        status={a.t === 'caution' ? 'caution' : isUnacked(a) ? 'unacknowledged' : 'acknowledged'}
        title={a.m}
        description={a.d ?? ''}
        time={raised[a.m]?.at ?? ''}
        onack-click={() => ack(a.m)}
      >
        <obc-alert-icon slot="alert-icon" alertType={a.t} active={true} acknowledged={!isUnacked(a)}></obc-alert-icon>
      </obc-alert-menu-item>
    {/each}
  </obc-alert-menu>

  <obc-brilliance-menu
    class="menu brilliance"
    style={brilliancePos}
    softDismiss={true}
    open={brillianceOpen}
    palette={game.theme}
    showBrightness={false}
    onclose={() => (brillianceOpen = false)}
    onpalette-changed={(e: CustomEvent<{ value: Theme }>) => game.setTheme(e.detail.value)}
  ></obc-brilliance-menu>
</div>

<style>
  .bar { position: relative; }
  obc-top-bar { display: block; }
  .menu { position: fixed; inset: auto; margin: 0; z-index: 10; }
  .line { min-width: 0; anchor-name: --alert-line; }
  .alert-button { anchor-name: --alert-button; }
  obc-top-bar::part(dimming-button) { anchor-name: --dimming-button; }

  /* under the alert line and as wide as it; at the bell's right edge when the line is too narrow for the menu */
  .alert-menu {
    position-anchor: --alert-line;
    top: calc(anchor(bottom) + 4px);
    left: anchor(left);
    right: anchor(right);
    max-width: calc(100% - 8px);
    position-try-fallbacks: --alert-menu-at-button, --alert-menu-full-width;
  }
  @position-try --alert-menu-at-button {
    position-anchor: --alert-button;
    top: calc(anchor(bottom) + 4px);
    left: unset;
    right: calc(anchor(right) + 4px);
  }
  @position-try --alert-menu-full-width {
    position-anchor: --alert-button;
    top: calc(anchor(bottom) + 4px);
    left: 4px;
    right: 4px;
  }
  /* as in the vue demo: on a narrow screen the line gives way and the menu hangs from the bell */
  @media (max-width: 800px) {
    .line { display: none; }
    .alert-menu {
      position-anchor: --alert-button;
      left: unset;
      right: calc(anchor(right) + 4px);
      position-try-fallbacks: --alert-menu-full-width;
    }
  }
  .brilliance {
    position-anchor: --dimming-button;
    top: calc(anchor(bottom) + 4px);
    right: calc(anchor(right) + 8px);
  }
  .line obc-alert-icon { width: 24px; height: 24px; display: block; }
</style>
