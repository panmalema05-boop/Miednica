/* OSRS TAB REGISTRY FINALIZER — load after every tabs-*.js module.
 * Exposes the immutable OSRS_TABS contract used by site.js and chat.js.
 */
'use strict';
const OSRS_TABS = Object.freeze(OSRS_TABS_REGISTRY);
