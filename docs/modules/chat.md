# Public chat

Owner: public/js/chat.js, chat-commands.js and chat CSS files. Root #osrsChat. Public API window.OSRS_AUTH_CHAT and legacy inline handlers; preserve existing signatures. Dependencies OSRS_CORE, OSRS_TABS.news and window.OSRS_CHAT_COMMANDS. Radio integration via window.OSRS_RADIO_AUTH_REFRESH and setDJChatAccess. Private message array, admin/DJ unlock flags, paired nick, explicit password mode, loading/sending locks, suggestion index and refresh timer. GET/POST/DELETE chat operations and DJ login/logout are Worker-authorized. Poll messages every 10 seconds; clock every second. Do not treat UI flags as authorization. Before changing auth, test admin, DJ, anonymous, logout, command permissions and radio access together.

Chat init now exits if #osrsChat is absent. Clock timer is private to the module, not a window property; existing public auth API and inline handlers remain unchanged. No change to polling intervals.

All chat child ID lookups now resolve through chatElement() inside #osrsChat. Every existing child ID was checked against current index.html. Root lookup, global compatibility handlers and auth contracts remain unchanged.


## Public Chat dla sparowanych graczy (2026-12-18)
- Każdy nadal odczytuje ostatnich 40 wiadomości. Wysyłanie wymaga sesji administratora lub ważnej sesji czatu wydanej podczas potwierdzenia parowania RuneLite. DJ bez parowania ma tylko dostęp do radia; DJ z parowaniem pisze pod nickiem gracza, bez dodatkowych uprawnień. Usuwanie, czyszczenie i komendy administracyjne pozostają wyłącznie dla admina.
- GET /api/chat zachowuje dotychczasową tablicę wiadomości i interwał 10 s. Prywatny nagłówek X-Mennica-Chat-Nick (Cache-Control: no-store; Vary: Cookie) występuje wyłącznie dla ważnego parowania z aktualnym poprawnym nickiem. Zdarzenie mennica-radio-paired odświeża czat. Nie uruchamiamy nowego timera ani nasłuchu w pluginie.
- POST /api/chat przyjmuje content oraz opcjonalne asAdmin i expectedNick. Serwer wyznacza autora wyłącznie z sesji i parowania; ignoruje username, clientId, rangę i pozostałe deklaracje klienta. expectedNick jest jedynie kontrolą przed zmianą tożsamości w trakcie pisania (409), asAdmin=true wymaga ważnej sesji admina (401). Limit 140 znaków i 3 sekundy między wiadomościami jest zachowany, osobno dla administratora i każdego znormalizowanego nicku. Atomowe INSERT ... SELECT WHERE NOT EXISTS nie pozwala ominąć limitu przez równoległe żądania.
- Ciasteczko __Host-mennica_chat_session (losowe 256 bitów, HttpOnly, Secure, SameSite=Strict, jeden rok) nie jest identyfikatorem słuchacza radia. D1 chat_browser_sessions przechowuje tylko hash ciasteczka, hash powiązanego tokenu parowania i expires_at. Tabela tworzona automatycznie przy potwierdzaniu/odwołaniu parowania. Każdy odczyt tożsamości sprawdza aktualny rekord parowania, ostatni nick i brak odwołania. Wyłączenie radia lub zamknięcie RuneLite nie unieważnia parowania. Odłączenie, zastąpienie lub wygaśnięcie sesji odbiera możliwość pisania; wiadomości historyczne pozostają.
- Starsze parowania nie mają tego ciasteczka. Jednorazowo wyłączyć/ponownie włączyć połączenie ze stroną w pluginie i potwierdzić na właściwej przeglądarce. Nie przyznajemy uprawnień z publicznego ID radia ani przez migrację jego starego cookie. Nie potrzeba zmiany JAR-a; bieżący plugin już przesyła nick w pair/start oraz plugin/status. Tożsamość jest raportowana przez plugin, nie weryfikowana przez Jagex.
- Interfejs: tryby admin, paired, dj (bez parowania), login. W trybie paired przycisk Admin/DJ przełącza na jawny tryb hasła, Wroc anuluje; hasło nigdy nie trafia do publicznego POST /api/chat. Zmiana trybu czyści zawartość pola, tak aby szkic hasła nie stał się wiadomością. Wylogowanie admina/DJ zachowuje dostęp sparowanego gracza. Brak sesji pozostawia publiczny odczyt i dotychczasowe logowanie hasłem.
- Nick w polu pisania i autor wiadomości korzystają z OSRS_CLAN_RANKS.set/html, wspólne SVG i 1.15em, bez odrębnych map lub zapytań o rangę. Przycisk chatRoleLoginBtn używa lokalnego stylu chat-role-login-btn w chat.css. Reszta okna, ticker i radio bez zmian.

## A7b candidate
Successful DJ login/logout sends a constant local revalidation hint, and server-verified admin status is reflected in the chat's role UI. Message sending and pairing are unchanged and remain server-authorized.

## A8b candidate
Healthy history checkpoint 300s, 10s on HTTP/socket failure; invalidations,
pairing and visibility return refresh promptly. Paired nick stays in private
response headers and every mutation rechecks server authentication. No
history+identity response shared between tabs. See docs/REALTIME-A8B.md.
