import type { Ui } from './game.svelte';
import type { BarAlert } from './TopBar.svelte';
import { STOMACH_KG, WASTE_L } from './sim';

/** The navigation alerts shared by the conning and the ECDIS. */
export function navAlerts(ui: Ui): BarAlert[] {
  const a: BarAlert[] = [];
  if (ui.alt < 15) a.push({ t: 'warning', m: 'Low altitude', d: `${Math.round(ui.alt)} km above the ground – climb with W` });
  if (ui.sack === 0) a.push({ t: 'caution', m: 'Gift sack is empty', d: 'Fly home to the North Pole for more gifts' });
  if (ui.food.some(f => f < STOMACH_KG * 0.2)) a.push({ t: 'caution', m: 'Reindeer are hungry', d: 'Hungry reindeer pull less – they eat at the North Pole' });
  if (ui.waste.some(w => w > WASTE_L * 0.85)) a.push({ t: 'caution', m: 'Waste full', d: `Slow below the flush speed and press P to empty it` });
  if (ui.inZone && ui.started) a.push({ t: 'notification', m: 'In the drop zone – drop a gift' });
  if (ui.auto) a.push({ t: 'notification', m: 'Rudolf autopilot' });
  return a;
}
