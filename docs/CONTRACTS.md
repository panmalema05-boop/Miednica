# Source contract inventory

Static literal-reference scan; dynamic references, HTTP methods, payloads and runtime behavior require separate verification. Baseline source unchanged from 5d42b90.

## worker.js

- API literals: `/api/admin/clan/achievements`, `/api/admin/clan/weekly-reset`, `/api/admin/dj-password`, `/api/admin/login`, `/api/admin/logout`, `/api/admin/news`, `/api/admin/status`, `/api/admin/trees`, `/api/chat`, `/api/clan-coffer`, `/api/clan/achievements`, `/api/clan/achievements/events`, `/api/clan/drops/image`, `/api/clan/drops/share`, `/api/clue/balance`, `/api/clue/draw`, `/api/clue/use`, `/api/discord/events`, `/api/discord/events/webhook`, `/api/dj/login`, `/api/dj/logout`, `/api/ge-prices`, `/api/header-announcements`, `/api/news`, `/api/radio`, `/api/radio/admin`, `/api/radio/advance`, `/api/radio/bans`, `/api/radio/listeners`, `/api/radio/plugin/current-track`, `/api/radio/plugin/discord-events`, `/api/radio/plugin/discord-webhook`, `/api/radio/plugin/events`, `/api/radio/plugin/listener-events`, `/api/radio/plugin/pair/confirm`, `/api/radio/plugin/pair/start`, `/api/radio/plugin/pair/status`, `/api/radio/plugin/skip`, `/api/radio/plugin/skip-status`, `/api/radio/plugin/status`, `/api/radio/plugin/track-progress`, `/api/radio/queue-skip`, `/api/radio/skip`, `/api/trees`, `/api/vote`, `/api/wom/activity`, `/api/wom/name-changes`
- Global identifiers: none matched
- Literal DOM IDs: none matched
- SQL table candidates: admin_credentials, admin_sessions, clan_achievements, clan_coffer_settings, clan_drop_photo_chunks, clan_drop_photos, clan_monthly_player_entries, clan_weekly_aggregate_record, clan_weekly_player_entries, clan_weekly_record_reset_state, clan_weekly_reset_state, clue_skip_balances, discord_event_posts, dj_credentials, dj_sessions, header_announcements, messages, news_posts, radio_ban_history, radio_banned_tracks, radio_listener_status, radio_listeners, radio_plugin_discord_events, radio_plugin_events, radio_plugin_listener_events, radio_plugin_pair_requests, radio_plugin_pairings, radio_plugin_status, radio_plugin_track_progress, radio_queue, radio_queue_skip_votes, radio_skip_votes, radio_state, trees, votes

## public/js/radio.js

- API literals: `/api/admin/dj-password`, `/api/admin/status`, `/api/clue/balance`, `/api/clue/draw`, `/api/clue/use`, `/api/radio`, `/api/radio/admin`, `/api/radio/advance`, `/api/radio/listeners`, `/api/radio/plugin/pair/confirm`, `/api/radio/plugin/track-progress`, `/api/radio/queue-skip`, `/api/radio/skip`
- Global identifiers: `OSRS_AUTH_CHAT`, `onYouTubeIframeAPIReady`
- Literal DOM IDs: `mennicaRadioAddForm`, `mennicaRadioDock`, `mennicaRadioNick`, `mennicaRadioOnlineStatus`, `mennicaRadioToggle`, `mennicaRadioUrl`, `radioAddBtn`, `radioArtPositionReset`, `radioArtResizeHandle`, `radioArtWrap`, `radioBansLink`, `radioChestHardAnchor`, `radioChestHardOpen`, `radioChestHardPanel`, `radioChestHardSkipBalance`, `radioChestHardToggle`, `radioChestOpen`, `radioChestSkipBalance`, `radioCurrentBy`, `radioCurrentTitle`, `radioDancers`, `radioDjNewPassword`, `radioDjPasswordAdmin`, `radioDjSavePasswordBtn`, `radioDjSkipBtn`, `radioEarnedSkipBtn`, `radioFeedback`, `radioListenerCount`, `radioPowerBtn`, `radioPowerIndicator`, `radioProgress`, `radioQueueList`, `radioResizeHandle`, `radioSkipBtn`, `radioSkipVotes`, `radioTime`, `radioVolume`, `radioVolumeValue`, `radioYoutubePlayer`

## public/js/chat.js

- API literals: `/api/chat`, `/api/dj/login`, `/api/dj/logout`
- Global identifiers: `OSRS_AUTH_CHAT`, `OSRS_CHAT_COMMANDS`, `OSRS_CORE`, `OSRS_RADIO_AUTH_REFRESH`, `OSRS_TABS`
- Literal DOM IDs: `chatClearBtn`, `chatClock`, `chatCommandSuggestions`, `chatInput`, `chatLogoutBtn`, `chatMessages`, `chatResizeHandle`, `chatRoleLoginBtn`, `chatSendBtn`, `chatToggleButton`, `chatToggleText`, `chatUserLabel`, `osrsChat`

## public/js/clan-achievements.js

- API literals: `/api/admin/clan/achievements`, `/api/admin/status`, `/api/clan/achievements`
- Global identifiers: none matched
- Literal DOM IDs: `clanAchievements`

## public/js/clan-coffer.js

- API literals: `/api/clan-coffer`
- Global identifiers: none matched
- Literal DOM IDs: `clanCoffer`

## public/js/discord-event-board.js

- API literals: `/api/discord/events`
- Global identifiers: none matched
- Literal DOM IDs: none matched

## public/js/clan-roster.js

- API source: window.OSRS_CLAN_RANKS.ready (one shared GET /api/clan/roster, with static JSON fallback)
- Global identifiers: OSRS_CLAN_RANKS
- Literal DOM IDs: `clan-roster-copy`, `clan-roster-group`

## public/js/site.js

- API literals: none matched
- Global identifiers: `OSRS_AUTH_CHAT`, `OSRS_BRAZIERS`, `OSRS_CORE`, `OSRS_GE`, `OSRS_SNOW`, `OSRS_TABS`, `OSRS_WOM_LEADERBOARD`, `OSRS_WORLD_POLY_BG`, `switchSideTab`
- Literal DOM IDs: `osrsToast`

## public/js/tabs-ui.js

- API literals: none matched
- Global identifiers: `switchSideTab`
- Literal DOM IDs: none matched
