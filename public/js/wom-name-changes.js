/* WISE OLD MAN NAME CHANGES — lista ostatnich zmian nicków grupy.
 * DOM: #clanNameChangesPanel i #clanNameChangesList.
 * Dane pobierane z /api/wom/name-changes; niezależne od listy aktywności.
 */
(() => {
  // MENU ZMIAN NICKU — pięć najnowszych zmian grupy Wise Old Man #14406.
  const panel = document.getElementById("clanNameChangesPanel");
  if (!panel || panel.dataset.nameChangesInitialized === "true") return;
  const list = panel.querySelector("#clanNameChangesList");
  if (!list) return;
  panel.dataset.nameChangesInitialized = "true";
  panel.classList.remove("is-collapsed");
  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }
  function normalize(payload) {
    if (Array.isArray(payload)) return payload;
    if (Array.isArray(payload?.nameChanges)) return payload.nameChanges;
    if (Array.isArray(payload?.data)) return payload.data;
    if (Array.isArray(payload?.results)) return payload.results;
    throw new Error(payload?.error || "Nieprawidłowy format danych WOM.");
  }
  function render(items) {
    if (!items.length) {
      list.innerHTML = '<div class="clan-name-changes-state">Brak ostatnich zmian nicku.</div>';
      return;
    }
    list.innerHTML = items.slice(0, 5).map(item => {
      const oldName = item.oldName || item.oldUsername || "Nieznany nick";
      const newName = item.newName || item.newUsername || item.player?.displayName || item.player?.username || "Nieznany nick";
      return '<div class="clan-name-changes-row"><span class="clan-name-changes-mark" aria-hidden="true">↳</span><span><span class="clan-name-changes-old">' +
        window.OSRS_CLAN_RANKS.html(newName, oldName) + '</span><span class="clan-name-changes-arrow">→</span><span class="clan-name-changes-new">' +
        window.OSRS_CLAN_RANKS.html(newName) + '</span></span></div>';
    }).join("");
  }
  async function fetchChanges(url) {
    const response = await fetch(url, { headers: { "Accept": "application/json" }, cache: "no-store", signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return normalize(await response.json());
  }
  async function load() {
    const sources = ["/api/wom/name-changes", "https://api.wiseoldman.net/v2/groups/14406/name-changes?limit=5"];
    let lastError;
    for (const url of sources) {
      try { render(await fetchChanges(url)); return; }
      catch (error) { lastError = error; }
    }
    list.innerHTML = '<div class="clan-name-changes-state error">Nie udało się pobrać zmian nicku WOM. Spróbuję ponownie.</div>';
    console.warn("[Mennica] Name changes load failed:", lastError);
  }
  const refreshMs = 900000;
  let lastRefresh = -Infinity, refreshPending = false, refreshTimer;
  function schedule() {
    clearTimeout(refreshTimer);
    if (!document.hidden && !refreshPending) refreshTimer = setTimeout(refreshIfDue, Math.max(0, refreshMs - (Date.now() - lastRefresh)));
  }
  async function refreshIfDue() {
    if (document.hidden || refreshPending || Date.now() - lastRefresh < refreshMs) { schedule(); return; }
    refreshPending = true;
    lastRefresh = Date.now();
    try { await load(); } finally { refreshPending = false; schedule(); }
  }
  refreshIfDue();
  document.addEventListener("visibilitychange", refreshIfDue);
})();