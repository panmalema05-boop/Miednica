import { defineConfig } from '@playwright/test';
import base from './playwright.config.mjs';
// Separate Firefox profile: existing Chromium desktop/mobile projects unchanged.
// Firefox does not support Chromium's isMobile emulation.
export default defineConfig({
  ...base,
  projects: [{ name: 'firefox-desktop', use: { browserName: 'firefox', viewport: { width: 1440, height: 900 } } }]
});
