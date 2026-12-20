/* OSRS TAB REGISTRY — shared registration point for isolated tab modules.
 * Load after site.js (OSRS_CORE) and before every tabs-*.js module.
 * Modules register only their own key; tabs-finalize.js freezes the registry.
 */
'use strict';
const OSRS_TABS_REGISTRY = {};
