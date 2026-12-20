/* WISE OLD MAN ACTIVITY — lista ostatnich zdarzeń grupy klanowej.
 * DOM root: #clanActivityList. Dane pobierane z własnego endpointu /api/wom/activity.
 * Style: /css/wom-activity.css (wspólne style panelu WOM).
 */
(() => {
  // MENU AKTYWNOŚCI KLANU — dane z grupy Wise Old Man #14406.
  const list = document.getElementById("clanActivityList");
  if (!list || list.dataset.activityInitialized === 'true') return;
  list.dataset.activityInitialized = 'true';

  const roleLabels = {
    owner: "Owner", "deputy owner": "Deputy Owner", administrator: "Administrator",
    kitten: "Kitten", imp: "Imp", lieutenant: "Lieutenant", proselyte: "Proselyte",
    captain: "Captain", major: "Major", general: "General", master: "Master", defiler: "Defiler"
  };
  const roleMarks = {
    owner: "♛", "deputy owner": "♜", administrator: "♜", kitten: "✦",
    imp: "✧", lieutenant: "★", proselyte: "✦", captain: "★", major: "★",
    general: "★", master: "★", defiler: "★"
  };

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, char => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function render(items) {
    if (!Array.isArray(items) || !items.length) {
      list.innerHTML = '<div class="clan-activity-state">Brak ostatniej aktywności.</div>';
      return;
    }
    list.innerHTML = items.slice(0, 5).map(item => {
      const player = item.player?.displayName || item.player?.username || "Nieznany gracz";
      const type = String(item.type || "").toLowerCase();
      let mark = "•", action = "activity", role = "", iconClass = "";
      if (type === "joined") { mark = "+"; action = "joined"; iconClass = "joined"; }
      else if (type === "left") { mark = "−"; action = "left"; iconClass = "left"; }
      else if (type === "changed_role") {
        const rawRole = String(item.role || "").trim();
        const key = rawRole.toLowerCase().replace(/[_-]/g, " ");
        mark = roleMarks[key] || "✦";
        action = "changed to";
        role = roleLabels[key] || rawRole.replace(/[_-]/g, " ");
      }
      return '<div class="clan-activity-row"><span class="clan-activity-icon ' + iconClass + '" aria-hidden="true">' + escapeHtml(mark) +
        '</span><div class="clan-activity-copy"><span class="clan-activity-player">' + window.OSRS_CLAN_RANKS.html(player) +
        '</span> <span class="clan-activity-action">' + escapeHtml(action) + '</span>' +
        (role ? ' <span class="clan-activity-role">' + (window.OSRS_CLAN_RANKS.iconUrl(role) ? '<img class="clan-activity-rank-icon" src="' + window.OSRS_CLAN_RANKS.iconUrl(role) + '" alt="" title="' + escapeHtml(role) + '" loading="lazy">' : '') + escapeHtml(role) + '</span>' : '') +
        '</div></div>';
    }).join("");
  }

  async function getActivity() {
    // Główne źródło: oficjalne API WOM. Proxy Workera pozostaje awaryjnym fallbackiem.
    const urls = [
      "https://api.wiseoldman.net/v2/groups/14406/activity?limit=5",
      "/api/wom/activity"
    ];
    let lastError;
    for (const url of urls) {
      try {
        const response = await fetch(url, {
          method: "GET",
          headers: { "Accept": "application/json" },
          cache: "no-store", signal: AbortSignal.timeout(10000)
        });
        if (!response.ok) throw new Error("HTTP " + response.status);
        const data = await response.json();
        if (!Array.isArray(data)) throw new Error("Nieprawidłowy format danych");
        return data.slice(0, 5);
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError || new Error("Wise Old Man niedostępny");
  }

  let loading = false;
  async function load() {
    if (loading) return;
    loading = true;
    try {
      render(await getActivity());
    } catch (_) {
      list.innerHTML = '<div class="clan-activity-state error">Nie udało się pobrać aktywności WOM.</div>';
    } finally {
      loading = false;
    }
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
