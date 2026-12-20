# Wdrożenie optymalizacji zapytań — procedura do zatwierdzenia

Nie jest to zgoda na wdrożenie. Nie zmieniać pluginu RuneLite, produkcyjnej bazy ani main bez osobnej zgody.

## 1. Backup i warunki wejścia
- Zapisać rzeczywisty SHA main oraz SHA aktualnie wdrożonego Workera, konfigurację i wersję pluginu. Zweryfikować istniejący branch backup/19.12-przed-optymalizacja-zapytan; utworzyć nowy backup aktualnego main przed wdrożeniem.
- Przed migracją wykonać eksport produkcyjnego D1 i zapisać punkt Time Travel; sprawdzić możliwość odtworzenia na osobnej bazie. Nie zapisywać sekretów ani eksportu w GitHub.
- Sprawdzić wszystkie siedem migracji oraz faktyczny schemat produkcji w trybie odczytu. Szczególnie hard_balance: nie wykonywać ALTER bez sprawdzenia kolumny. Nie zakładać, że lokalny fixture odpowiada produkcji.
- Zweryfikować różnice main vs branch, wszystkie flagi i ich rzeczywiste nazwy, ścieżki ładowania skryptów, konfigurację bundlera i limity Cloudflare.

## 2. Staging
Osobny Worker, osobna D1 i Durable Object, bez produkcyjnych sekretów/webhooków. Aktualna konfiguracja wrangler.jsonc nie zawiera produkcyjnego bindingu realtime; przygotowanie bindingów, migracji DO, limitera i sposobu aktywacji flag frontendowych jest osobnym warunkiem wejścia. Nie kopiować konfiguracji testowej bez przeglądu.
- Uruchomić migracje na kopii danych, porównać schemat i rekordy.
- Testować niezmieniony build RuneLite: parowanie, nick, kolejka, skip, postęp, obecność, moderacja, portfel i pozostałe funkcje zgodnie z docs/CONTRACTS.md.
- Sprawdzić desktop/mobile, wiele kart, rzeczywiste odtwarzanie, reconnect i fallback.

## 3. Kolejność aktywacji po osobnej zgodzie
1. Wdrożyć kompatybilny backend i frontend z opcjonalnymi flagami wyłączonymi; pamiętać, że zmiany stałych interwałów i retencji działają niezależnie od flag.
2. Po sprawdzeniu migracji włączać flagi gotowości schematów pojedynczo, zgodnie z kodem.
3. Aktywować adaptacyjne odpytywanie i telemetrię, następnie współdzielenie między kartami.
4. Uruchomić realtime z wymaganymi bindingami, najpierw ograniczona grupa testowa, następnie radio i czat. Kolejne tematy tylko po sprawdzeniu powiadomień backendu.
5. Każdy etap: sprawdzić błędy HTTP, opóźnienia, Worker requests, D1 rows read/written, DO i zachowanie pluginu. Porównać z bazą odniesienia przy porównywalnym ruchu.

## 4. Rollback
Natychmiast zatrzymać rozszerzanie wdrożenia przy regresji API, utracie danych, błędach autoryzacji lub odtwarzania. Wyłączyć flagę problematycznego mechanizmu; w razie potrzeby przywrócić poprzedni Worker i frontend. Zmiany niezależne od flag wymagają rollbacku kodu. Pozostawić kompatybilne dodatkowe tabele/kolumny, nie wykonywać DROP. Przywrócenie D1 z backupu jest ostatecznością wymagającą osobnej zgody i analizy utraty zapisów od czasu backupu. Ponownie wykonać smoke testy.

## 5. Dowody i ograniczenia
- Backend: https://github.com/zlotych30/Miednica/actions/runs/50494229529
- Browser: https://github.com/zlotych30/Miednica/actions/runs/50494229533
- D1: https://github.com/zlotych30/Miednica/actions/runs/50494229500
- Telemetria: https://github.com/zlotych30/Miednica/actions/runs/50492566632

Izolowane testy: 51 -> 11 HTTP/65 s (porównanie historyczne), 39 -> 11 (bieżący test), telemetria 60 -> 20 na symulowaną minutę, głosowanie 43 -> 25 SQL, telemetria POST+GET 5 -> 3 SQL bez zmiany liczby wierszy. Nie są to pomiary produkcyjne ani pełna certyfikacja pluginu. Backup produkcyjny, staging i aktywacja nie zostały wykonane przez utworzenie tego dokumentu.

## 6. Local full Worker staging gate
- `node scripts/build-staging.mjs off` creates `dist/staging-public` with the ordinary bundled HTML; the optional `radio-chat` profile inserts precisely the two public realtime flags and three dependencies before consumers. Both profiles require a fresh output directory. Production build and source HTML are untouched. The staging example remains off by default; enabling a browser profile requires matching server configuration.
- `wrangler.staging.local.jsonc` is for local rehearsal only: dummy database UUID, no real secrets or routes. The GitHub workflow builds the opted-in staging assets, seeds a fresh disposable local D1 and starts the actual Worker entrypoint with the same Durable Object class. No test publishing route is present in that entrypoint.
- Native checks cover real D1 heartbeat and track advance, stale mutation rejection, two WebSocket clients, disconnect and snapshot reconciliation, last-listener cleanup, the existing plugin events cursor contract and authenticated/anonymous chat. The run is not a real RuneLite client session, YouTube playback or a cloud deployment.
- Boss Week and announcement flags remain disabled in staging profiles until their authoritative writes publish invalidations; announcement callback itself is covered by a deterministic regression test.

## 7. Matrix of actual Worker API contracts
- The native test matrix uses two fresh local D1 states: legacy runtime initialization and the seven migrations with six verified-in-source readiness flags. The queue_position column is explicitly added in the synthetic fixture; both wallet balances are seeded. No production schema or data participates.
- Both profiles exercise real pairing confirmation/revocation, website and plugin duplicate SKIP voting, telemetry, authenticated reorder, stale reorder, collective queue removal, moderator ban/unban, wallet spend and private per-client balances/chat identity. Every expected notification is the exact public three-field invalidation envelope. No YouTube external requests or RuneLite binary execution.
- A successful wallet spend now invalidates the shared radio state, not the private wallet. Chat and wallet invalidation respect REALTIME_ENABLED; API payloads and status codes are unchanged.

## 8. Native HTTP and socket load audit
Five independent local CI runners cover 1, 10, 25, 50 and 100 synthetic active listeners. Each uses real Workerd, migrated disposable D1, real WebSocket transport and the shipped radio/chat polling scheduler: 65 s fallback schedule vs 65 s healthy schedule, excluding start-up, plus 15 s listener heartbeats. One physical socket per virtual browser serves both topics. The test records actual HTTP counts by route, errors, p50/p95 latency, socket attempts, recovery and invalidation-to-snapshot fanout. It terminates actual sockets and temporarily sends reconnects to a loopback 503 endpoint; HTTP continues against the actual Worker and reconciles a committed track change. It then restores connections and checks all clients see another authoritative change.
The generated local-only config uses a dummy DB UUID and 1000 connections/min/IP solely because all virtual clients share one loopback runner IP; it is not a proposed production limiter. Production configuration and original rate-limit tests are unchanged. This measures a controlled radio/chat/heartbeat subset, not total website requests, full browser playback, CPU bill, D1 row usage or real RuneLite execution. Report the measured counts, not extrapolated savings or production capacity.

See [capacity and rollout gate](REQUEST-REDUCTION-CAPACITY.md) for measured HTTP counts, quota estimates and unresolved external prerequisites.
