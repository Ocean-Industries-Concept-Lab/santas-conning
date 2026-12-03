<script lang="ts">
  import { onMount } from 'svelte';
  import { game, type View } from './lib/game.svelte';
  import Sky from './lib/Sky.svelte';
  import Conning from './lib/Conning.svelte';
  import Ballast from './lib/Ballast.svelte';
  import Ecdis from './lib/Ecdis.svelte';

  // #view = 3D view only, #conning = instruments only, #ballast = the team's food and waste, #ecdis = the chart,
  // anything else = 3D view and conning in one window
  const viewFromHash = (): View => {
    const h = location.hash.slice(1);
    if (h === 'utsikt') return 'view'; // the old Norwegian name, so saved links keep working
    return h === 'view' || h === 'conning' || h === 'ballast' || h === 'ecdis' ? h : 'combined';
  };
  let view = $state<View>(viewFromHash());

  onMount(() => {
    game.init(view);
    const onHash = () => { view = viewFromHash(); game.init(view); };
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  });

  $effect(() => {
    document.title = view === 'combined' ? "Santa's conning" : `Santa's conning – ${view}`;
  });
</script>

<div class="app {view}">
  {#if view === 'ballast'}
    <Ballast />
  {:else if view === 'ecdis'}
    <Ecdis />
  {:else}
  {#if view !== 'conning'}
    <Sky {view} />
  {/if}
  {#if view !== 'view'}
    <Conning layout={view === 'conning' ? 'full' : 'half'} />
  {/if}
  {/if}
</div>

<style>
  .app { display: grid; height: 100vh; height: 100dvh; }
  .combined { grid-template-rows: minmax(220px, 1fr) minmax(0, 1fr); }
  .view, .conning, .ballast, .ecdis { grid-template-rows: minmax(0, 1fr); }
  @media (max-width: 600px) {
    .combined { grid-template-rows: minmax(0, 1fr) minmax(0, 1.1fr); }
  }
</style>
