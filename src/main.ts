import '@oicl/openbridge-webcomponents/dist/openbridge.css';
import './app.css';
import notoSans from '@oicl/openbridge-webcomponents/dist/NotoSans.ttf?url';

// Noto Sans ships with OpenBridge; load it before the instruments draw their numbers.
const font = new FontFace('Noto Sans', `url(${notoSans})`, { weight: '100 900' });
document.fonts.add(font);
font.load().catch(() => { /* fall back to the system sans-serif */ });

// OpenBridge components used by the app (each import registers its custom element)
import '@oicl/openbridge-webcomponents/dist/components/top-bar/top-bar.js';
import '@oicl/openbridge-webcomponents/dist/components/brilliance-menu/brilliance-menu.js';
import '@oicl/openbridge-webcomponents/dist/components/button/button.js';
import '@oicl/openbridge-webcomponents/dist/components/icon-button/icon-button.js';
import '@oicl/openbridge-webcomponents/dist/components/alert-icon/alert-icon.js';
import '@oicl/openbridge-webcomponents/dist/components/alert-button/alert-button.js';
import '@oicl/openbridge-webcomponents/dist/components/alert-menu/alert-menu.js';
import '@oicl/openbridge-webcomponents/dist/components/alert-menu-item/alert-menu-item.js';
import '@oicl/openbridge-webcomponents/dist/components/topbar-message-item/topbar-message-item.js';
import '@oicl/openbridge-webcomponents/dist/components/scrollbar/scrollbar.js';
import '@oicl/openbridge-webcomponents/dist/navigation-instruments/compass/compass.js';
import '@oicl/openbridge-webcomponents/dist/navigation-instruments/speed-gauge/speed-gauge.js';
import '@oicl/openbridge-webcomponents/dist/navigation-instruments/attitude/attitude.js';
import '@oicl/openbridge-webcomponents/dist/navigation-instruments/azimuth-thruster/azimuth-thruster.js';
import '@oicl/openbridge-webcomponents/dist/navigation-instruments/azimuth-thruster-labeled/azimuth-thruster-labeled.js';
import '@oicl/openbridge-webcomponents/dist/navigation-instruments/instrument-field/instrument-field.js';
import '@oicl/openbridge-webcomponents/dist/automation/automation-tank/automation-tank.js';
import '@oicl/openbridge-webcomponents/dist/components/card/card.js';
import '@oicl/openbridge-webcomponents/dist/components/stepper-box/stepper-box.js';
import '@oicl/openbridge-webcomponents/dist/components/toggle-button-group/toggle-button-group.js';
import '@oicl/openbridge-webcomponents/dist/components/toggle-button-option/toggle-button-option.js';
import '@oicl/openbridge-webcomponents/dist/navigation-instruments/readout/readout.js';
import '@oicl/openbridge-webcomponents/dist/navigation-instruments/compass-indicator/compass-indicator.js';
import '@oicl/openbridge-webcomponents/dist/navigation-instruments/rot-indicator/rot-indicator.js';
import '@oicl/openbridge-webcomponents/dist/navigation-instruments/speed-indicator/speed-indicator.js';
import '@oicl/openbridge-webcomponents/dist/navigation-instruments/graph-mini/graph-mini.js';
import '@oicl/openbridge-webcomponents/dist/icons/icon-heading-h-up-proposal.js';
import '@oicl/openbridge-webcomponents/dist/icons/icon-heading-n-up-proposal.js';
import '@oicl/openbridge-webcomponents/dist/icons/icon-heading-c-up-proposal.js';
import '@oicl/openbridge-webcomponents/dist/icons/icon-center-iec.js';
import '@oicl/openbridge-webcomponents/dist/icons/icon-center-off-iec.js';
import '@oicl/openbridge-webcomponents/dist/icons/icon-arrow-up-google.js';
import '@oicl/openbridge-webcomponents/dist/icons/icon-arrow-down-google.js';
import '@oicl/openbridge-webcomponents/dist/icons/icon-arrow-left-google.js';
import '@oicl/openbridge-webcomponents/dist/icons/icon-arrow-right-google.js';

import { mount } from 'svelte';
import App from './App.svelte';

mount(App, { target: document.getElementById('app')! });
