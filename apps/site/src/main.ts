import "@fontsource-variable/bricolage-grotesque";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource-variable/vazirmatn";

import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/site.css";

import { initI18n } from "./i18n";
import { initCopyButtons } from "./lib/copy";
import { initReveals } from "./lib/motion";
import { initTheme } from "./lib/theme";
import { initArchitecture } from "./sections/architecture";
import { initFit } from "./sections/fit";
import { initHeader } from "./sections/header";
import { initHero } from "./sections/hero";
import { initInstall } from "./sections/install";
import { initPersian } from "./sections/persian";
import { initPresets } from "./sections/presets";
import { initTour } from "./sections/tour";

initTheme();
initI18n();
initReveals();
initCopyButtons();

initHeader();
initHero();
initPersian();
initTour();
initPresets();
initFit();
initInstall();
initArchitecture();
