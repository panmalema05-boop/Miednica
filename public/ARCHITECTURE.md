# Architektura serwisu Mennica

> Aktualizacja 2026-12-15: dokument zachowuje historyczne opisy funkcji. Aktualne kontrakty i mapa plików: `AGENTS.md`, `docs/HTML-MAP.md`, `docs/BACKEND.md`, `docs/MODULES.md`, `docs/PERFORMANCE.md`. W razie rozbieżności sprawdź aktualny kod i te dokumenty.

> Dokument roboczy dla osób rozwijających serwis, w tym kolejnych modeli AI. Aktualizuj go przy każdej zmianie podziału modułów, kontraktów DOM/API lub kolejności ładowania.

## 1. Cel architektury

Serwis jest aplikacją wielomodułową. Każdy element interfejsu powinien mieć możliwie własny:
- zakres DOM (root komponentu),
- arkusz CSS i prefiks klas,
- plik JavaScript i prywatny stan,
- kontrakt komunikacji z innymi modułami,
- dokumentację i checklistę testów.

Moduły mogą współpracować przez jawne API, zdarzenia lub endpointy. Nie powinny modyfikować prywatnego DOM ani stanu innego modułu.

## 2. Mapa katalogów i odpowiedzialności

### Dokument i komponenty
- `index.html` — szkielet dokumentu, markup komponentów, identyfikatory DOM i kolejność ładowania zasobów. Nie umieszczaj tu logiki biznesowej ani rozbudowanych stylów inline.
- `radio-banned.html` — osobny widok listy zbanowanych utworów; widok danych wymaga aktywnej sesji administratora lub DJ, a API ponownie weryfikuje uprawnienia.
- `public/ARCHITECTURE.md` — mapa architektury i reguły utrzymania.
- `public/css/` — style podzielone według obszarów.
- `public/js/` — logika przeglądarkowa podzielona według obszarów.

### CSS
- `css/site.css` — mała wspólna powłoka strony; moduły CSS i kolejność kaskady opisano w `docs/CSS-EXTRACTIONS.md` oraz `docs/HTML-MAP.md`.
- `css/chat.css` — wygląd Public Chat. Wszystkie selektory komponentu są ograniczone do `#osrsChat`; nie dodawaj reguł czatu poza tym korzeniem.
- `css/radio.css` — wygląd Mennica Radio. Używaj prefiksów `.mennica-radio-*`, `.radio-*` i korzenia `#mennicaRadioDock`.
- `css/radio-bans.css` — samodzielny wygląd strony moderacji zbanowanych utworów; nie współdzieli selektorów z dockiem radia.
- `css/osrs-skin.css` — wspólna warstwa wizualna OSRS. Nie dodawaj tu reguł specyficznych dla radia lub czatu.
- `css/wom-activity.css` — komponenty aktywności Wise Old Man.

### JavaScript
- `js/site.js` — mały rdzeń strony: wspólne narzędzia `OSRS_CORE` i inicjalizator modułów. Nie zawiera już logiki zakładek, czatu, radia, popupów, widżetów ani animacji tła.
- `js/background-effects.js` — śnieg i low-poly Gielinor; udostępnia `OSRS_SNOW` i `OSRS_WORLD_POLY_BG`.
- `js/ge-widgets.js` — widżety Grand Exchange; udostępnia `OSRS_GE`.
- `js/wom-leaderboard.js` — ranking Wise Old Man; udostępnia `OSRS_WOM_LEADERBOARD`.
- `js/braziers.js` — animowane pochodnie/koksowniki; udostępnia `OSRS_BRAZIERS`.
- `js/tabs.js` — deklaruje pusty rejestr `OSRS_TABS_REGISTRY` dla modułów zakładek.
- `js/tabs-news.js`, `tabs-prayer.js`, `tabs-herblore.js`, `tabs-herby.js`, `tabs-trees.js`, `tabs-miscallenia.js`, `tabs-smithing.js`, `tabs-lunars.js`, `tabs-crafting.js`, `tabs-runecraft.js`, `tabs-fletching.js`, `tabs-cooking.js` — niezależne moduły zakładek. Każdy rejestruje tylko własny klucz w `OSRS_TABS_REGISTRY`.
- `js/tabs-finalize.js` — zamraża rejestr i wystawia `OSRS_TABS`; musi być załadowany po wszystkich modułach zakładek.
- `js/tabs-ui.js` — przełączanie paneli zakładek i efekty dźwiękowo-wizualne; zachowuje `window.switchSideTab(tabName, event)`.
- `js/radio.js` — Mennica Radio: odtwarzanie po stronie przeglądarki, kolejka, synchronizacja, głosy SKIP, sesja DJ/admin, przyciski Usuń/Ban i widoczność linku do listy blokad.
- `js/radio-bans.js` — niezależny panel aktywnych blokad: wyszukiwanie, odbanowywanie i historia moderacji; korzysta z chronionych endpointów Worker.
- `js/chat.js` — Public Chat: render wiadomości, wysyłanie jako administrator lub sparowany nick, usuwanie tylko przez admina, logowanie admina i DJ, zegar, zwijanie oraz zmiana rozmiaru. Ładowany po `site.js`, ponieważ korzysta z `OSRS_CORE` i `OSRS_TABS.news`.
- `js/header-actors.js` — niezależna animacja XP postaci w nagłówku. Zachowuje zgodność z `window.cycleHeaderActor(side)`.
- `js/clan-roster.js` — lista członków klanu i ticker.
- `js/wom-activity.js` — aktywność Wise Old Man.
- `js/wom-name-changes.js` — zmiany nicków Wise Old Man.
- `js/seasonal-popups.js` — sezonowe popupy.
- `js/tbow-popup.js` — popup Twisted Bow.

### Discord Event Board — ogłoszenia z WebhookBridge
- `POST /api/discord/events/webhook` — osobny odbiornik wiadomości z WebhookBridge. Wymaga `DISCORD_EVENTS_WEBHOOK_SECRET` przekazanego jako `?key=` lub nagłówka `X-Mennica-Webhook-Key`. Nie współdzieli sekretu ani tabeli z radiowym powiadomieniem Discord.
- `GET /api/discord/events` — publiczny feed maksymalnie 50 najnowszych wpisów dla tablicy ogłoszeń na stronie głównej.
- Tabela D1 `discord_event_posts` przechowuje treść, autora, identyfikatory kanału/wiadomości, link do wiadomości, załączniki oraz daty. Zachowywanych jest maksymalnie 100 wpisów; wiadomości z ID Discord są aktualizowane idempotentnie.
- WebhookBridge przekazuje tylko kanały jawnie połączone przez administratora. Połączenie należy ograniczyć do kanału `Eventy`. Jeśli ustawiono opcjonalną zmienną `DISCORD_EVENTS_CHANNEL_ID`, odbiornik wymaga dokładnego zgodnego ID; bez niej sprawdza nazwę kanału, gdy payload ją zawiera.
- `wrangler.jsonc` wymaga sekretu `DISCORD_EVENTS_WEBHOOK_SECRET`. Ustaw go jako Cloudflare Worker secret przed wdrożeniem. Nie wpisuj jego wartości do repozytorium.
- Parser przyjmuje typowe warianty obiektu wiadomości (`message`, `data`, `content`/`text`, `author`, `channel`, `attachments`); rzeczywisty payload WebhookBridge nie był jeszcze potwierdzony testem dostawy. Po wdrożeniu należy wykonać zwykłą publikację na kanale Eventy i sprawdzić, czy wpis pojawia się w feedzie.
- Wygląd tablicy jest zdefiniowany w `css/discord-event-board.css`: półprzezroczysty panel, oszczędne złoto-pomarańczowe akcenty i lekkie karty wpisów, spójne z menu klanu, radiem i Public Chat. Autor jest oznaczany inicjałem zamiast avatara. Renderer zachowuje bezpieczne formatowanie Markdown, załączniki i podgląd obrazów. Kontrakt DOM (`#discordEventBoardList/Status/Refresh`, `.discord-event-board-inner`) oraz liczniki `#debStatCount` i `#debStatLatest` pozostają bez zmian.
- Frontend tablicy jest osobnym kolejnym etapem; nie dodawaj logiki ogłoszeń do `radio.js` ani istniejących endpointów `radio/plugin/discord-*`.
### Backend i dane
- `worker.js` — punkt wejścia Cloudflare Worker; domeny API w `src/routes/`, autoryzacja w `src/auth.mjs`, storage w `src/storage/`. Szczegóły: `docs/BACKEND.md`.
- `wrangler.jsonc` — konfiguracja Cloudflare Worker, statycznych assetów i D1.
- `schema.sql`, `migration_*.sql` — schemat i migracje bazy D1. Migracje są zmianami danych/struktury, nie uruchamiaj ich automatycznie przy refaktorze kodu.
- `clan-members.json` i `public/clan-members.json` — dane listy członków; przed zmianą ustal, który plik jest źródłem prawdy.

## 2A. Kolejność ładowania skryptów

Kolejność w `index.html` jest kontraktem zależności:
1. `header-actors.js` — niezależny moduł nagłówka.
2. `site.js` — tworzy `OSRS_CORE` i rejestruje inicjalizator; nie uruchamia modułów przed DOMContentLoaded.
3. `background-effects.js`, `ge-widgets.js`, `wom-leaderboard.js`, `braziers.js` — korzystają z rdzenia i wystawiają moduły inicjalizowane przez rdzeń.
4. `tabs.js` — tworzy `OSRS_TABS_REGISTRY`.
5. `tabs-*.js` — rejestrują poszczególne zakładki; każdy plik musi poprzedzać finalizer.
6. `tabs-finalize.js` — tworzy immutable `OSRS_TABS`.
7. `tabs-ui.js` — udostępnia obsługę kliknięć w zakładki.
8. `chat.js` — korzysta z `OSRS_CORE` i `OSRS_TABS.news`.
9. Pozostałe moduły niezależne (`wom-activity.js`, `wom-name-changes.js`, popupy, roster, radio).

Nie przenoś skryptu na inną pozycję bez sprawdzenia jego zależności i inicjalizacji.

## 3. Granice modułów — reguły obowiązkowe

1. **DOM lokalny:** moduł wyszukuje elementy wewnątrz własnego korzenia. Globalne `document.querySelector` jest dopuszczalne tylko dla rzeczywiście globalnych elementów lub podczas pobrania własnego root elementu.
2. **CSS lokalny:** każdy selektor komponentu zaczyna się od jego korzenia lub unikalnego prefiksu. Nie styluj ogólnych tagów (`button`, `input`, `section`) poza resetem i świadomie globalną powłoką.
3. **Brak przecieków:** nie używaj ogólnych nazw klas, globalnych zmiennych CSS ani nieograniczonych selektorów dla elementów konkretnego modułu.
4. **Stan prywatny:** stan, timery, listenery i cache należą do modułu, który ich używa. Nie nadpisuj globalnych handlerów należących do innego komponentu.
5. **Jawne API:** współpraca modułów odbywa się przez nazwane funkcje, CustomEvent z udokumentowanym payloadem albo endpointy API. Nie wywołuj prywatnych funkcji innego modułu.
6. **Bez duplikowania listenerów:** inicjalizacja musi być idempotentna; ponowne wywołanie nie może dodać kolejnych identycznych listenerów ani timerów.
7. **Bez globalnych obejść:** nie dodawaj reguł `!important`, szerokich selektorów ani zmian w `site.css` jako szybkiej poprawki dla pojedynczego komponentu.
8. **Kontrakty DOM:** przed zmianą ID, klas, atrybutów lub struktury sprawdź wszystkie odwołania w HTML, JS, CSS i testach. ID używane przez JS są kontraktem.
9. **Kontrakty API:** nie zmieniaj nazw endpointów, metod, payloadów, statusów ani kształtu odpowiedzi bez jednoczesnej aktualizacji wszystkich klientów i dokumentacji.
10. **Małe refaktory:** jeden etap powinien dotyczyć jednej granicy modułu i mieć własną walidację. Nie przepisuj całej aplikacji jednocześnie.

## 4. Konwencje nazewnictwa i dokumentowania

- Klasy CSS: `<modul>-<element>[-<wariant>]`, np. `mennica-radio-queue-remove`.
- Zmienne i funkcje JS: nazwy opisujące domenę; nie używaj krótkich, współdzielonych nazw typu `state`, `data`, `update` w globalnym zakresie.
- Publiczne API modułu: jeden jawny obiekt/fasada z krótkim opisem metod i payloadów.
- Każdy plik modułu zaczyna się od komentarza: odpowiedzialność, root DOM, zależności, publiczne API i sposób inicjalizacji.
- Każda większa sekcja ma nagłówek z zakresem odpowiedzialności.
- Komentarze opisują **dlaczego** istnieje nietypowa logika, ograniczenia API, zależności i skutki uboczne; nie powtarzają dosłownie kodu.
- Dla każdej funkcji eksportowanej/globalnej opisz parametry, wynik, skutki uboczne i ewentualne wymagania uprawnień.
- Zaktualizuj ten dokument, gdy zmienia się plik, kolejność ładowania lub kontrakt modułu.

## 5. Zasady CSS

- Tokeny globalne (kolory, fonty, skala odstępów) definiuj centralnie, ale nazwy tokenów muszą wskazywać ich przeznaczenie.
- Style layoutu strony trzymaj oddzielnie od stylów komponentów.
- Komponenty pływające (czat, radio, popupy) muszą mieć własne warstwy z-index opisane w jednym miejscu.
- Unikaj stylowania po samym ID, jeśli można użyć prefiksowanej klasy komponentu.
- Nie przenoś reguł między arkuszami bez sprawdzenia kolejności ładowania i kaskady.
- Nie wprowadzaj `@layer` ani zmian kolejności arkuszy bez testu przeglądarkowego — zmieniają priorytety kaskady.

## 6. Zasady JavaScript

- Każdy moduł powinien mieć prywatny zakres (IIFE lub ES module) i jawny punkt inicjalizacji.
- Unikaj dopisywania nowych funkcji do `window`. Jeśli HTML nadal używa `onclick`, zachowaj kompatybilność do czasu osobnego usunięcia inline handlerów.
- Każdy timer/listener musi mieć właściciela i mechanizm sprzątania, jeśli komponent może być ponownie inicjalizowany.
- Operacje sieciowe powinny korzystać ze wspólnego, udokumentowanego helpera tylko wtedy, gdy helper nie wiąże ze sobą domen modułów.
- Błędy jednego widżetu nie mogą zatrzymać inicjalizacji pozostałych.
- Unikaj współdzielonego mutowalnego stanu. Współdzielone dane przekazuj jako kopie lub wartości niemutowalne.

## 7. Kontrakty komunikacji

- Frontend ↔ backend: wyłącznie udokumentowane endpointy `/api/*`.
- Moduł UI ↔ moduł UI: preferuj jawne zdarzenia lub małe publiczne API.
- Zdarzenia: nazwy namespaced, np. `mennica:radio:track-changed`; payload musi być opisany.
- Uprawnienia DJ/admin są weryfikowane po stronie Worker. Ukrycie przycisku w przeglądarce nie jest zabezpieczeniem.
- Nie umieszczaj sekretów ani haseł w kodzie frontendu.

## 7A. Mennica Radio — blokowanie utworów

- Aktywne bany są przechowywane w D1 w tabeli `radio_banned_tracks`, z kluczem głównym `video_id` (ID filmu YouTube), tytułem, miniaturą, rolą moderatora i datą.
- Historia operacji jest zapisywana w `radio_ban_history` (ban/ unban, video ID, tytuł, rola, data). Historia panelu pokazuje ostatnie 200 operacji.
- Worker tworzy obie tabele leniwie przez `ensureRadioBanTables()`; nie wymaga ręcznego uruchomienia migracji.
- `GET /api/radio/bans` zwraca aktywne blokady i historię. Wymaga `isDJ(request, env)`.
- `POST /api/radio/admin` obsługuje `action: "ban-track"` oraz `action: "unban-track"`; obie operacje wymagają tej samej autoryzacji.
- `isDJ` dopuszcza zarówno zalogowanego DJ, jak i administratora; UI używa pola `isDJ` z `/api/admin/status` do pokazywania przycisków Ban i linku do panelu.
- Ban opiera się na 11-znakowym ID filmu YouTube, a nie na tytule. Dodawanie jest blokowane po stronie serwera; kolejka publiczna i zapytania wybierające następny utwór pomijają zbanowane ID.
- Ban bieżącego utworu usuwa go z odtwarzania i przełącza na następny dostępny; ban pozycji kolejki usuwa ją z kolejki.
- Odbanowanie usuwa aktywną blokadę, ale nie dodaje filmu automatycznie do kolejki.
- Ponieważ logowanie DJ/admin używa wspólnych haseł, historia zapisuje rolę (`Administrator` lub `DJ`), a nie indywidualną nazwę osoby. Pole powodu blokady celowo nie występuje.
- `radio-banned.html` jest statyczną powłoką strony, ale `wrangler.jsonc` ustawia `assets.run_worker_first` dla tej ścieżki; Worker sprawdza `isDJ` przed podaniem pliku i przekierowuje niezalogowanych do strony głównej. Lista i operacje są dodatkowo chronione przez API.

## 8. Plan bezpiecznego porządkowania

Kolejność prac:
1. Inwentaryzacja wszystkich selektorów, globali, listenerów, timerów i endpointów; zapisanie bazowego stanu.
2. Wydzielenie z `site.js` niezależnych efektów tła i popupów do osobnych modułów — po jednym na etap.
3. [WYKONANE] Wydzielenie logiki czatu z `site.js` do osobnego `chat.js`, z zachowaniem istniejących ID i globalnych punktów kompatybilności.
4. [WYKONANE] Wydzielenie animacji postaci nagłówka do `header-actors.js`, z zachowaniem `window.cycleHeaderActor(side)`.
5. [WYKONANE] Wydzielenie zakładek do osobnych plików domenowych; wspólny rejestr i finalizer zachowują kontrakt `OSRS_TABS`.
6. [WYKONANE] Wydzielenie przełączania i efektów zakładek do `tabs-ui.js`.
7. [WYKONANE] Wydzielenie śniegu i tła świata do `background-effects.js`.
8. [WYKONANE] Wydzielenie GE, rankingu WOM i pochodni do osobnych plików.
9. Rozdzielenie CSS `site.css` na powłokę strony i arkusze konkretnych komponentów; po każdym kroku kontrola kaskady.
10. Podział `worker.js` na moduły routingu, autoryzacji i domen API bez zmiany kontraktów endpointów.
11. Dodanie automatycznych testów kontraktów DOM/API, walidacji składni i testów przeglądarkowych najważniejszych ścieżek.

Nie wykonuj kilku powyższych etapów jednym dużym commitem.

## 9. Checklista przed każdym commitem

- [ ] Zmiana ograniczona do właściwego modułu.
- [ ] Wszystkie używane ID/klasy i publiczne API sprawdzone.
- [ ] Brak nowych globali, szerokich selektorów i nieudokumentowanych listenerów.
- [ ] Składnia JS poprawna; CSS/HTML poprawne.
- [ ] Sprawdzone linki do assetów i kolejność ładowania.
- [ ] Przetestowane zachowanie zmienionego modułu oraz sąsiednich komponentów.
- [ ] Zaktualizowane komentarze i dokumentacja.
- [ ] Brak niezamierzonych zmian backendu, danych lub migracji.
- [ ] Brak deploya/publikacji bez osobnego polecenia użytkownika.

## 10. Aktualny dług techniczny

- `js/site.js` został ograniczony do wspólnego rdzenia i inicjalizatora (ok. 400 linii); domeny UI są w osobnych plikach.
- Każda zakładka ma własny plik JS; zmiany danych/renderowania jednej zakładki nie wymagają edycji pozostałych.
- Historyczne nadpisania czatu/radia wydzielono do osobnych arkuszy; ich konsolidacja wymaga testów kaskady.
- Logika czatu została wydzielona do `js/chat.js`; rejestr komend znajduje się w `js/chat-commands.js`, a arkusz `chat.css` ma selektory ograniczone do `#osrsChat`.
- Animacja postaci nagłówka została wydzielona do `js/header-actors.js`.
- Podział głównego CSS zakończono; ścisła izolacja selektorów pozostaje zadaniem kontrolnym.
- Część HTML używa inline handlerów, co utrudnia pełną enkapsulację JS.
- Routing domen wydzielono do modułów; rzeczywiste integracje produkcyjne wymagają osobnej weryfikacji.
- Istniejące pliki `chat.css` i `radio.css` są już wydzielone; nie należy ponownie tworzyć ich kopii ani przenosić ich reguł bez audytu kaskady.

## 11. Zasada nadrzędna

Najpierw rozpoznaj zależności, potem zmieniaj jedną granicę modułu, następnie uruchom walidację i testy regresji. Jeśli nie da się potwierdzić zachowania bez testu w przeglądarce lub na działającym backendzie, oznacz etap jako niezweryfikowany — nie deklaruj pełnej izolacji ani gotowości produkcyjnej.


### Clan Coffer — wycofany

Interfejs, komenda i endpoint zostały usunięte. Dane historyczne pozostają w D1; zobacz `docs/modules/clan-coffer.md`.

## 12. Hybrydowe dopasowanie responsywne

- `css/responsive-scale.css` — warstwa pierwszego etapu: płynne odstępy i odzyskiwanie przestrzeni w nagłówku oraz głównym obszarze, bez zmiany kolejności modułów. Arkusz jest ładowany po stylach komponentów.
- `js/responsive-scale.js` — drugi etap: skaluje całą kompozycję proporcjonalnie dopiero wtedy, gdy kompaktowy układ 1280x720 CSS px nie mieści się w dostępnym obszarze.
- Kolejność dopasowania: odzyskanie pustej przestrzeni i odstępów przez CSS, następnie skala proporcjonalna, a po osiągnięciu minimum 55% przewijanie zamiast dalszego zmniejszania lub ukrywania elementów.
- Moduł ustawia jawny stan `data-mennica-scale`: `natural`, `scaled` albo `scroll`. Stan `scroll` oznacza, że nawet minimalna skala nie mieści całej kompozycji w oknie.
- Wysokość okna bierze udział w dopasowaniu powłoki, ale długie panele i zawartość zakładek pozostają przewijalne; nie próbujemy zmniejszać całej strony do wysokości jednego ekranu.
- Zmiana DPR po załadowaniu jest normalizowana względem początkowej wartości, aby warstwa responsywna nie przeciwdziałała ręcznemu powiększeniu przeglądarki. Ustawienia zoom przeglądarki pozostają pod kontrolą użytkownika.
- Moduły czatu i radia zachowują własne mechanizmy zmiany rozmiaru; moduł responsywny nie zapisuje ani nie nadpisuje ich wymiarów.
- Długie wiadomości i tytuły mają zawijać tekst w granicach komponentu, a szerokie tabele otrzymują lokalne przewijanie.
- Nie zmieniamy API ani backendu. Walidacja składni i CSS nie zastępuje testów wizualnych w przeglądarce. Obowiązkowy zestaw kontroli: 1920x1080, 1600x900, 1366x768, 1280x720, 1024x768, 768x1024 oraz zoom przeglądarki 80%, 100%, 125% i 150%.



## Discord Event Board — tablica ogloszen
- `public/index.html` — panel `#panel-news` zawiera szkielet niezaleznej tablicy `#discordEventBoard`.
- `public/css/discord-event-board.css` — style tablicy sa ograniczone do `#discordEventBoard`; aktywny panel `#panel-news` przywraca wyswietlanie.
- `public/js/discord-event-board.js` — niezalezny modul pobiera `GET /api/discord/events?limit=50`, renderuje tresc jako tekst, dopuszcza tylko linki HTTPS i odswieza dane co 30 sekund.
- Feed jest tylko do odczytu. Oryginalna wiadomosc otwiera sie w Discordzie; zalaczniki HTTPS sa pokazywane pod trescia.
- Testy wymagane przed produkcja: pusty feed, wpis tekstowy, wpis z obrazem/zalacznikiem, dluga tresc, niedostepny endpoint, reczne i automatyczne odswiezanie, widok mobilny.


### Discord Event Board — aktualizacja stylu OSRS
- Tablica korzysta z tej samej palety, faktury, fazowanych obramowan, nitow i fontow `--font-rpg` / `--font-ui` co radio i czat.
- Karty ogloszen pozostaja ciemnymi panelami z czytelnym tekstem; zalaczniki obrazkowe sa prezentowane w ramkach o ciemnym tle.
- Wykrywanie zdjec uwzglednia typ MIME, nazwe pliku oraz rozszerzenie sciezki URL Discord CDN.


### Discord Event Board — avatary i podglad zalacznikow
- Webhook zapisuje bezpieczny HTTPS avatar autora w kolumnie `author_avatar_url`; dla starszej tabeli kolumna jest dodawana automatycznie przez sprawdzenie `PRAGMA table_info`.
- API feedu zwraca URL avatara, a frontend pokazuje go obok nazwy autora w ukladzie zblizonym do Discorda. Akceptowane sa hosty CDN Discorda; brak avatara nie blokuje wpisu.
- Zdjecia sa domyslnie miniaturami; na desktopie powiekszaja sie po najechaniu, bez zmiany rozmiaru pozostalych kart. Na ekranach dotykowych pozostaja linkami do pelnego obrazu.
- Naglowek tablicy nie zawiera juz etykiety „GILDIA MENNICA”; nity maja przyciemnione metaliczne wykonczenie bez jasnego refleksu.


### Discord Event Board — Discord formatting, author identity and engraved separator
- Webhook author parsing accepts nested author/user/member objects, direct avatar URLs, Discord avatar hashes and guild-specific member avatars. If only a Discord user ID is available, the feed can use the matching default Discord avatar.
- Announcement text remains raw Discord markdown in D1. The frontend converts supported formatting to DOM nodes using text nodes and safe HTTPS links; it does not render message HTML.
- Supported message formatting: bold, italic, underline, strikethrough, spoiler, inline code, fenced code blocks, block quotes and HTTPS links.
- The author row uses a 40px circular avatar, a black engraved boss-motif separator (Theatre of Blood bosses, TzTok-Jad, TzKal-Zuk, Great Olm and Zulrah), and the post date.
- Image hover previews are detached into the document body and displayed at 225% of thumbnail size, avoiding clipping and stacking contexts inside the scrollable post list. Touch devices retain the direct full-image link.
- Larger typography improves readability. Browser testing is still required for real WebhookBridge payload variants, nested markdown combinations, hover layering and mobile layout.

### Discord Ogłoszenia — forwarding do tablicy (aktualny stan)
- Istniejący `POST /api/radio/plugin/discord-webhook` nadal zapisuje zdarzenie w `radio_plugin_discord_events`, z którego korzysta plugin RuneLite. Zachowano ten zapis i osobny sekret `DISCORD_WEBHOOK_SECRET`.
- Ten sam endpoint dodatkowo próbuje odczytać JSON WebhookBridge i, jeśli zawiera tekst lub obsługiwane załączniki HTTPS, zapisuje wiadomość do wspólnej tabeli `discord_event_posts`. Dzięki temu wpisy z kanałów Ogłoszenia i Eventy trafiają do jednego feedu `GET /api/discord/events` i jednej tablicy.
- Odbiornik Ogłoszenia nie stosuje filtra `DISCORD_EVENTS_CHANNEL_ID`; jest osobno autoryzowany sekretem Ogłoszenia i zakłada, że WebhookBridge dla tego webhooka jest przypięty do kanału Ogłoszenia. Gdy payload nie zawiera nazwy kanału, używa etykiety `ogłoszenia`.
- Brak/nieobsługiwany JSON, pusty body lub błąd samego przekazania do tablicy nie blokuje dotychczasowego zapisu sygnału dla RuneLite. Endpoint zwraca pole `board_post_stored` informujące, czy wpis trafił również na tablicę.
- Obsługiwany zakres danych jest taki sam jak obecny odbiornik Eventy: tekst, autor, dostępne dane avatara, do 10 załączników HTTPS i timestamp/link wiadomości. Treść jest ograniczona do 4000 znaków. Rich embeds Discorda nie są jeszcze renderowane.
- Po wdrożeniu trzeba wykonać testową publikację na kanale Ogłoszenia i sprawdzić `board_post_stored: true` oraz wpis z etykietą `#ogłoszenia` w `GET /api/discord/events`. Zmiana w repozytorium sama nie wdraża Workera na Cloudflare.


## Persistent OSRS header announcements

- One administrator command accepts a slot number and full custom message: `/ogloszenie 1 <text>`, `/ogloszenie 2 <text>`, or `/ogloszenie 3 <text>`.
- The commands update the Twisted Bow hunter, Full Dragon warrior, and Full Rune knight respectively. Each text is stored in the D1 table `header_announcements` and persists until that same slot is changed. Characters display only the supplied text; no built-in phrases or prefixes are added.
- The public GET endpoint `/api/header-announcements` supplies the three texts to the header. The administrator-only POST endpoint updates exactly one slot; authorization is enforced by `isAdmin` in the Worker.
- Polish diacritics are normalized to ASCII both on write and before display. Each character speaks in sequence with yellow, black-outlined OSRS-style overhead text at half the previous font size; the sequence repeats continuously while the page is open. Clients poll for updates every 12 seconds.
- The old floating XP labels are removed from the three header characters.


## OSRS ducks on the leaderboard heading

- Three OSRS duck sprites are anchored as an absolute overlay inside `#osrsWomHeading`; they do not contribute to leaderboard layout dimensions.
- Each duck receives an independent random horizontal position along the heading width and a random horizontal mirror direction on page load and viewport resize.
- Administrator commands `/ogloszenia 1 <text>`, `/ogloszenia 2 <text>` and `/ogloszenia 3 <text>` update the corresponding persistent announcement slots through the existing `POST /api/header-announcements` endpoint. D1 storage and server-side administrator authorization remain unchanged.
- Announcements are displayed sequentially above their matching duck, using RuneScape Chat Font, yellow text and black outline. Text is normalized to ASCII.
- The previous header characters remain hidden and Clan Coffer remains hidden. Browser checks are required for sprite availability, visual placement, random distribution, mobile widths and announcement rendering.

## Clan Achievements and drop screenshots

- `public/js/clan-achievements.js` owns the `#clanAchievements` UI; `public/css/clan-achievements.css` is scoped to the same root.
- `GET /api/clan/achievements` returns the permanent achievement history and the ten most recent shared screenshots.
- RuneLite posts parsed `CLAN_MESSAGE` events to `POST /api/clan/achievements/events`. The endpoint accepts only a valid existing RuneLite pairing token and deduplicates by the supplied SHA-256 event key.
- The owner-only share token is returned only when the submitted local player name matches the achievement player name. This is a client-side identity assertion, not cryptographic proof that a game drop occurred.
- RuneLite captures the screenshot on explicit click through RuneLite's `ImageCapture`; the original PNG bytes are uploaded to `POST /api/clan/drops/share`.
- D1 stores permanent achievement metadata, share state, gallery metadata and screenshot bytes. Each original PNG is split into 1,500,000-byte BLOB chunks in `clan_drop_photo_chunks`, below D1's 2 MB per-row/value limit. The image endpoint concatenates chunks in order and returns the original PNG without resizing or recompression.
- The Worker retains the newest ten gallery objects and deletes the D1 chunks belonging to older screenshots. Administrator deletion requires the existing administrator session and removes the achievement, gallery record and all image chunks.
- No R2 bucket or additional storage binding is required. The ten retained original screenshots share the database's available 500 MB free-plan quota.
- No production deployment or RuneLite Plugin Hub publication is implied by commits. Validate D1 chunk writes/reads, paired event submission, owner/non-owner share visibility, exact PNG round-trip, ten-image retention and administrator deletion before treating the feature as production-ready.


### Shared clan rank presentation
The central window.OSRS_CLAN_RANKS module fetches the last accepted full roster from /api/clan/roster once per document, with /clan-members.json as fallback. Explicit player labels use its create/set/html helpers; icon scaling belongs to css/clan-ranks.css. The ticker reuses its data and icon mapping but retains its independent Firefox/Chrome rendering. See docs/modules/clan-roster.md in the repository. The public list is not an authorization source.

## R87 candidate
Public shared-reader batch endpoint and gallery screenshot reuse: see `docs/R87-PUBLIC-SNAPSHOT.md`. Existing individual endpoints, DOM contracts and scheduling remain unchanged.
