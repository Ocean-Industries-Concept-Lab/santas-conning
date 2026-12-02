<script lang="ts">
  import { game } from './game.svelte';
  import { fmtTime } from './geo';

  const ui = $derived(game.ui);
  const shots = $derived(ui.delivered + ui.missed);
  // closed by hand in this window; opens again on the next finish
  let closed = $state(false);
  $effect(() => { if (!ui.finished) closed = false; });
</script>

{#if ui.finished && !closed}
  <div class="finish" role="dialog" aria-modal="true" aria-labelledby="finish-title">
    <obc-scrollbar class="box obc-thin-scrollbar">
      <div class="inner">
        <h1 id="finish-title">All the gifts are delivered!</h1>
        <div class="time">
          <span>Total time</span>
          <b>{fmtTime(ui.time, true)}</b>
        </div>
        <div class="stats">
          <div><b>{ui.delivered}</b><span>Delivered</span></div>
          <div><b>{ui.missed}</b><span>Missed</span></div>
          <div><b>{shots ? Math.round((ui.delivered / shots) * 100) : 100} %</b><span>Hit rate</span></div>
        </div>
        <p>Merry Christmas! You can keep flying, or start a new trip from the North Pole with the clock at zero.</p>
        <div class="btns">
          <obc-button variant="raised" onclick={() => game.action('restart')}>Fly again</obc-button>
          <obc-button variant="normal" onclick={() => (closed = true)}>Close</obc-button>
        </div>
      </div>
    </obc-scrollbar>
  </div>
{/if}

<style>
  .finish {
    position: absolute; inset: 0; z-index: 20; display: grid; place-items: center;
    background: color-mix(in srgb, var(--container-backdrop-color) 70%, transparent);
  }
  .box {
    background: var(--container-global-color); border: 1px solid var(--border-outline-color); border-radius: 12px;
    width: min(420px, 92%); max-height: 96%;
    /* a grid gives the scrollbar's inner wrapper a definite height, so it scrolls instead of growing */
    display: grid; grid-template-rows: minmax(0, 1fr); overflow: hidden;
  }
  .inner { padding: 20px 24px; display: grid; gap: 14px; }
  h1 { margin: 0; font-size: 24px; font-weight: 570; line-height: 1.2; }
  .time { display: grid; gap: 2px; }
  .time span, .stats span { font-size: 12px; color: var(--element-neutral-color); }
  .time b { font-size: 40px; font-weight: 570; line-height: 1.1; font-variant-numeric: tabular-nums; }
  .stats { display: flex; gap: 24px; font-variant-numeric: tabular-nums; }
  .stats div { display: grid; }
  .stats b { font-size: 22px; font-weight: 570; line-height: 1.1; }
  p { margin: 0; color: var(--element-neutral-color); font-size: 15px; line-height: 1.45; }
  .btns { display: flex; gap: 8px; }
</style>
