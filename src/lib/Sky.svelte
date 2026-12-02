<script lang="ts">
  import { onMount } from 'svelte';
  import { game, type View } from './game.svelte';
  import { SkyScene } from './scene';
  import type { Input } from './sim';
  import { fmtTime } from './geo';
  import Finish from './Finish.svelte';

  let { view }: { view: View } = $props();
  let host: HTMLElement;
  let canvas: HTMLCanvasElement;
  let topCanvas: HTMLCanvasElement;
  let poiLayer: HTMLElement;
  let targetLayer: HTMLElement;
  let edgeLayer: HTMLElement;
  let webglError = $state(false);

  onMount(() => {
    let scene: SkyScene | null = null;
    try {
      scene = new SkyScene(canvas, topCanvas, host, [poiLayer, targetLayer, edgeLayer]);
      game.attachScene(scene);
    } catch {
      webglError = true;
    }
    return () => { game.attachScene(null); scene?.dispose(); };
  });

  const hasConningPeer = $derived(game.peers.some(p => p.view === 'conning' || p.view === 'combined'));

  function fullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen?.().catch(() => {});
  }
  function openConning() {
    window.open(location.href.split('#')[0] + '#conning', 'santas-conning-conning', 'popup=yes,width=1280,height=800');
  }
  const pad: { k: keyof Input; cls: string; icon: string; label: string }[] = [
    { k: 'thrUp', cls: 'u', icon: 'up', label: 'More thrust' },
    { k: 'left', cls: 'l', icon: 'left', label: 'Steer to port' },
    { k: 'thrDown', cls: 'd', icon: 'down', label: 'Less thrust' },
    { k: 'right', cls: 'r', icon: 'right', label: 'Steer to starboard' }
  ];
</script>

<section class="sky" bind:this={host} aria-label="View from behind the sleigh">
  <canvas bind:this={canvas} tabindex="0"></canvas>
  <!-- layers from the bottom: the globe, the OpenBridge POIs as HTML, the sleigh -->
  <div class="pois" aria-hidden="true">
    <obc-poi-layer bind:this={poiLayer} overlapMode="grouping"></obc-poi-layer>
  </div>
  <!-- the next stop gets a layer of its own above the others, so it is never grouped or covered -->
  <div class="pois" aria-hidden="true">
    <obc-poi-layer bind:this={targetLayer}></obc-poi-layer>
  </div>
  <div class="pois" aria-hidden="true">
    <obc-poi-layer bind:this={edgeLayer}></obc-poi-layer>
  </div>
  <canvas class="sleigh" bind:this={topCanvas} aria-hidden="true"></canvas>

  {#if webglError}
    <p class="nogl">Your browser could not start WebGL, so the 3D view is not shown. The conning still works.</p>
  {/if}

  <div class="toast ov" class:on={game.toastOn} role="status" aria-live="polite">{game.toastText}</div>

  {#if game.ui.started}
    <div class="clock ov" class:stopped={game.ui.finished} aria-label="Time used">
      <span>{game.ui.finished ? 'Total time' : 'Time'}</span><b>{fmtTime(game.ui.time)}</b>
    </div>
  {/if}

  <div class="tools ov">
    {#if view === 'combined'}
      <obc-button variant="normal" onclick={() => game.openSplit('conning')}>Split into two windows</obc-button>
    {:else if !hasConningPeer}
      <obc-button variant="normal" onclick={openConning}>Open conning</obc-button>
    {/if}
    <obc-button variant="normal" onclick={fullscreen}>Full screen</obc-button>
  </div>

  <div class="keyhint ov">
    <kbd>←</kbd><kbd>→</kbd> steer &nbsp;<kbd>↑</kbd><kbd>↓</kbd> thrust &nbsp;<kbd>W</kbd><kbd>S</kbd> altitude
    &nbsp;<kbd>Space</kbd> drop gift &nbsp;<kbd>A</kbd> autopilot &nbsp;<kbd>T</kbd> next target
    {#if game.pad}<br />Controller: stick/D-pad steers &nbsp;R/L altitude &nbsp;<kbd>A</kbd> gift &nbsp;<kbd>X</kbd> autopilot &nbsp;<kbd>Y</kbd> next target{/if}
  </div>

  <div class="pad ov">
    {#each pad as b}
      <obc-icon-button
        class={b.cls}
        aria-label={b.label}
        onpointerdown={(e: PointerEvent) => { e.preventDefault(); game.press(b.k, true); }}
        onpointerup={() => game.press(b.k, false)}
        onpointerleave={() => game.press(b.k, false)}
        onpointercancel={() => game.press(b.k, false)}
      >
        {#if b.icon === 'up'}<obi-arrow-up-google></obi-arrow-up-google>
        {:else if b.icon === 'down'}<obi-arrow-down-google></obi-arrow-down-google>
        {:else if b.icon === 'left'}<obi-arrow-left-google></obi-arrow-left-google>
        {:else}<obi-arrow-right-google></obi-arrow-right-google>{/if}
      </obc-icon-button>
    {/each}
  </div>

  <Finish />

  {#if !game.ui.started}
    <div class="start ov">
      <obc-scrollbar class="box obc-thin-scrollbar">
        <div class="inner">
          <h1>Ready for take-off from the North Pole</h1>
          <p>Fly the sleigh out to the cities, get inside the golden ring and drop a gift. When the sack is empty, fly home to the North Pole for more.</p>
          <div class="keys">
            <span><kbd>←</kbd> <kbd>→</kbd></span><span>Steer the reindeer (port / starboard)</span>
            <span><kbd>↑</kbd> <kbd>↓</kbd></span><span>Thrust from the reindeer</span>
            <span><kbd>W</kbd> <kbd>S</kbd></span><span>Climb and descend</span>
            <span><kbd>Space</kbd></span><span>Drop gift</span>
            <span><kbd>A</kbd> / <kbd>T</kbd></span><span>Rudolf autopilot / change target</span>
          </div>
          <p class="padinfo">
            {#if game.pad}<b>{game.pad === 'nintendo' ? 'Nintendo' : game.pad === 'xbox' ? 'Xbox' : 'Game'} controller connected.</b>{:else}Got an Xbox or Nintendo controller? Connect it and press a button.{/if}
            Left stick or D-pad: steering and thrust. RB/RT (R/ZR) climbs, LB/LT (L/ZL) descends.
            <kbd>A</kbd> drop gift, <kbd>X</kbd> autopilot, <kbd>Y</kbd> next target.
          </p>
          <p class="split">Got two screens? Choose <b>Split into two windows</b> and the conning gets a window of its own that you can drag to the other screen. You can steer from both.</p>
          <obc-button variant="raised" onclick={() => { game.action('start'); canvas.focus(); }}>Start the trip</obc-button>
      </div>
      </obc-scrollbar>
    </div>
  {/if}
</section>

<style>
  .sky { position: relative; overflow: hidden; background: #02050d; min-height: 0; }
  canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; outline: none; }
  canvas.sleigh { z-index: 2; pointer-events: none; }
  .ov { position: absolute; z-index: 3; }
  /* OpenBridge AR POIs: the layer's bottom edge is the anchor line, connectors run down to the cities */
  .pois { position: absolute; left: 0; right: 0; top: 0; height: 30%; z-index: 1; pointer-events: none; }
  .pois obc-poi-layer { position: absolute; left: 0; right: 0; bottom: 0; display: block; overflow: visible; }
  .nogl { position: absolute; inset: auto 16px 50% 16px; text-align: center; color: #c9d3e6; }
  .toast {
    left: 50%; top: 14px; transform: translateX(-50%);
    background: var(--container-global-color); color: var(--element-active-color);
    border: 1px solid var(--border-outline-color); border-radius: 8px; padding: 8px 16px;
    font-size: 16px; font-weight: 570; opacity: 0; transition: opacity 0.3s; pointer-events: none;
    white-space: nowrap; max-width: 92%; overflow: hidden; text-overflow: ellipsis;
  }
  .toast.on { opacity: 1; }
  .tools { right: 10px; top: 10px; display: flex; gap: 8px; }
  .clock {
    left: 10px; top: 10px; display: flex; align-items: baseline; gap: 8px; padding: 4px 12px; border-radius: 8px;
    background: var(--container-global-color); border: 1px solid var(--border-outline-color); color: var(--element-active-color);
  }
  .clock span { font-size: 12px; color: var(--element-neutral-color); }
  .clock b { font-size: 20px; font-weight: 570; font-variant-numeric: tabular-nums; line-height: 28px; }
  .clock.stopped b { color: var(--element-neutral-color); }
  .keyhint { left: 12px; bottom: 10px; font-size: 12px; color: #c9d3e6; opacity: 0.85; line-height: 22px; text-shadow: 0 1px 2px #000; }
  .keyhint kbd { background: rgba(0, 0, 0, 0.35); border-color: rgba(255, 255, 255, 0.25); color: #fff; font-size: 11px; min-width: 22px; line-height: 16px; }
  .pad { right: 10px; bottom: 10px; display: none; grid-template-columns: repeat(3, 48px); grid-template-rows: repeat(2, 48px); gap: 4px; }
  .pad obc-icon-button { width: 48px; height: 48px; }
  .pad :global(.u) { grid-column: 2; }
  .pad :global(.l) { grid-column: 1; grid-row: 2; }
  .pad :global(.d) { grid-column: 2; grid-row: 2; }
  .pad :global(.r) { grid-column: 3; grid-row: 2; }
  @media (pointer: coarse) { .pad { display: grid; } .keyhint { display: none; } }
  @media (max-width: 600px) { .keyhint { display: none; } }
  .start { inset: 0; display: grid; place-items: center; background: color-mix(in srgb, var(--container-backdrop-color) 70%, transparent); }
  .box {
    background: var(--container-global-color); border-radius: 12px; border: 1px solid var(--border-outline-color);
    width: min(480px, 92%); max-height: 96%;
    /* a grid gives the scrollbar's inner wrapper a definite height, so it scrolls instead of growing */
    display: grid; grid-template-rows: minmax(0, 1fr); overflow: hidden;
  }
  .inner { padding: 20px 24px; display: grid; gap: 12px; }
  h1 { margin: 0; font-size: 24px; font-weight: 570; line-height: 1.2; }
  p { margin: 0; color: var(--element-neutral-color); font-size: 15px; line-height: 1.45; }
  p b { color: var(--element-active-color); font-weight: 570; }
  .keys { display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; font-size: 14px; align-items: center; }
  @media (prefers-reduced-motion: reduce) { .toast { transition: none; } }
</style>
