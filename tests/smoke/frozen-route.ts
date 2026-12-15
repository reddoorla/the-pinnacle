// The path the frozen-page smoke specs load. `/` renders the frozen page only
// once Prismic holds a published `frozen_page` "home"; until then (and on a
// branch whose prismic.config.json still holds the starter's sentinel) it
// answers 404. /dev/frozen/home renders the same committed template and
// stylesheet through the same <FrozenPage>, filled from the freeze's own slot
// values (src/routes/dev/frozen/), so every layout repair is checked whatever
// Prismic holds. It answers on the dev server and on the gate's fixtures
// build, which is what the smoke run serves; /dev's guard 404s it on a deploy.
export const FROZEN_PATH = "/dev/frozen/home";
