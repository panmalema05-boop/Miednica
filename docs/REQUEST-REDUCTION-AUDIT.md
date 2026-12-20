# Mennica — zbiorczy audyt optymalizacji, 19.12.2026

**Zakres:** zlotych30/Miednica, optimization/request-reduction, commit bazowy dla tego raportu 08c07eb2d71d846581769965ecf42c5b0e4572b9. Dane izolowane; produkcja, main i kod RuneLite bez zmian. Nie są to dane rozliczeniowe Cloudflare.

## Zweryfikowany test natywnego D1

[GitHub Actions 50545316559](https://github.com/zlotych30/Miednica/actions/runs/50545316559), 5/5 PASS, w obu oknach 65 s zero błędów i potwierdzony powrót z awarii. Baseline: HTTP fallback, stary indeks obecności; wariant: WebSocket invalidations z okresową kontrolą HTTP, dokładny licznik i guarded expiry. Heartbeat w tych oknach nadal HTTP; pełny opt-in kolejnych flag porównywany w osobnych burstach. Bez rzeczywistego odtwarzacza, pluginu i pozostałych modułów strony.

| Użytkownicy | HTTP przed → po | Odczyty D1 przed → po | Zapisy D1 przed → po | Instrukcje SQL przed → po |
|---:|---:|---:|---:|---:|
| 1 | 32 → 9 | 426 → 116 | 8 → 5 | 272 → 77 |
| 10 | 320 → 90 | 6600 → 1151 | 80 → 41 | 2720 → 770 |
| 25 | 791 → 225 | 25872 → 2876 | 200 → 101 | 6701 → 1925 |
| 50 | 1574 → 500 | 83258 → 6252 | 400 → 252 | 13314 → 4200 |
| 100 | 3084 → 1000 | 286428 → 12502 | 800 → 502 | 25924 → 8400 |

Różne liczby cykli (scheduler, obciążenie i czas wykonania), dlatego nie przypisywać redukcji jednej fladze. Nie sumować procentów z odrębnych eksperymentów.

## Pojedyncze optymalizacje

- [50524536149](https://github.com/zlotych30/Miednica/actions/runs/50524536149): równoczesny publiczny odczyt radia 100 klientów: 1600→916 odczytanych wierszy D1; przy 1 kliencie 16→17. WS obecność 100→0 HTTP przy zachowaniu 100 wiadomości WS i 100 zapisów.
- [50530664741](https://github.com/zlotych30/Miednica/actions/runs/50530664741): stabilny heartbeat 8→7 odczytanych wierszy, 7→4 SQL, 1→1 zapis na użytkownika/odświeżenie. Rollback potwierdzony.
- [50545316559](https://github.com/zlotych30/Miednica/actions/runs/50545316559): dokładnie identyczny znacznik czasu 1→0 zapis; zwykła zmiana znacznika 1→1, 4 zbędne powiadomienia na jedno dedykowane połączenie radio→0. Nie jest to redukcja wszystkich heartbeatów ani wszystkich ramek.
- [50545316567](https://github.com/zlotych30/Miednica/actions/runs/50545316567): przeglądarka, desktop/mobile, 32/32 PASS. W oknie 65 s HTTP 503 z mockowanym WS, 39→11 żądań (radio 22→4, chat 6→1, admin 6→1, obecność 5→5). Nie ma aktywnego odtwarzacza ani sukcesu API. Telemetria osobno 60→20/60 s; współdzielenie w 1/2/5/10 kartach 20 żądań łącznie w symulacji. Nie dodawać tych wyników do powyższych bez wspólnego scenariusza.

## Inwentaryzacja modułów strony (źródła public/index.html i public/js)

| Obszar | Aktualna częstotliwość z kodu | Uwagi |
|---|---|---|
| Radio snapshot | 3 s fallback / 15 s przy WS | Exact D1; publiczne odczyty współdzielone tylko przy nakładaniu |
| Obecność | 15 s, wygasanie 45 s | Idle opt-in, WS opt-in, jawne przejścia HTTP |
| Telemetria RuneLite | próba co 1 s, opt-in adaptacyjnie co ~3 s | Jedna dzierżawa, hint WS; zależy od stanu odtwarzacza |
| Admin status | 10 s; opt-in 60 s zwykły użytkownik, 10 s uprzywilejowany | Nie cache'ować autoryzacji działań |
| Chat | 10 s fallback / 60 s przy WS | Alerty z WS; prywatny nick osobno |
| Boss tygodnia | 5 min + powrót do widoczności | Opcjonalne invalidacje, nie skracać bazowego okresu |
| Ogłoszenia nagłówka | 5 min + powrót do widoczności | Opcjonalne invalidacje |
| Discord events / tablica | 5 min gdy widoczna | Osobny endpoint od kalendarza; ręczne odświeżenie |
| Kalendarz Discord | 10 min gdy widoczny | Zachować niezależny format |
| WOM aktywność | 15 min | Zewnętrzny WOM, proxy jako fallback |
| WOM zmiany nicków | 15 min | Proxy, zewnętrzny WOM jako fallback |
| Roster/rangi | ładowanie strony | Fallback na statyczny JSON |
| Osiągnięcia/drop/CL | start, użytkownik, reset | Brak interwału sieciowego; zachować paginację |
| News | start i akcje użytkownika | Brak stałego interwału |
| GE/ceny | na żądanie kalkulatorów | Ruch zewnętrzny i/lub proxy, osobno mierzyć interakcje |
| Animacje/zegar/postęp | lokalne timery, nie wywołania HTTP | Nie liczyć każdej animacji jako zapytania |

Statyczna częstotliwość ≠ gwarantowana liczba żądań; widoczność, invalidacje, błędy, akcje użytkownika, opóźnienie i cache zmieniają wyniki.

## Kolejny test całej strony

`node scripts/build-staging.mjs request-reduction` tworzy wyłącznie izolowany profil testowy z aktualnymi flagami frontendowymi; nie dodaje konfiguracji produkcyjnej ani automatycznej migracji. Backendowe flagi nadal zależą od wcześniejszych migracji i weryfikacji. Dotychczasowe profile off/radio-chat bez zmian. Profil off pozostaje rollbackiem dla frontendu, backendowe flagi wyłącza się zgodnie z MODULES.md.

Rozszerzony test `tests/browser/request-audit.spec.mjs`: sukces lokalnych fixture API, radio wyłączone i aktywny słuchacz bez YouTube, HTTP fallback po zamknięciu WS, osobne metryki HTTP i WS, lista niezamodelowanych endpointów. Blokada sieci zewnętrznej. Wyniki w markerze FULL_PROFILE_REQUEST_AUDIT; nie traktować nieukończonego CI jako PASS. Pełne połączenie z prawdziwymi kontami, realnym YouTube, koszty oraz 15-minutowa sesja wszystkich modułów z interakcjami pozostają odrębnymi etapami.

## 20.12.2026 — wynik pierwszej próby pełnego profilu i długi test
- [50550630627](https://github.com/zlotych30/Miednica/actions/runs/50550630627): 32 PASS, 2 FAIL (desktop/mobile); w obu próbach pełnego profilu 1 odświeżenie WS w oknie 33 s zamiast oczekiwanych 2. Asercje idle i wcześniejszych scenariuszy przeszły, asercja HTTP fallback nie została osiągnięta. Nie rozstrzygnięto, czy wynika to z granicy interwału/współdzielenia, czy z innego zachowania.
- Poprawiona próba mierzy 65 s aktywnej obecności przed/po i 40 s fallback; zachowuje minimalną liczbę odświeżeń, modeluje dokładne 45 s wygaśnięcia, sprawdza przerwy między udanymi odświeżeniami, brak wygasłych snapshotów/odrzuconych WS i loguje każdą fazę przed asercją. Nie zmieniono logiki produkcyjnej ani czasu wygaśnięcia.
- `tests/browser/long-session.spec.mjs`: 16 minut czasu rzeczywistego, radio idle/aktywne przez 5 minut/idle, ręczne odświeżenie osiągnięć i tablicy Discord, automatyczne cykle 5/10/15 minut. Osobne zadania CI dla off/request-reduction × desktop/mobile, porównywalny scenariusz, surowe żądania i udane heartbeat'y oraz próby zewnętrzne zablokowane. Matrix ma wyłącznie izolowane fixture HTTP i mock WS; nie używa prawdziwego odtwarzacza, D1 produkcyjnego, pluginu ani Discorda i nie potwierdza kosztu Cloudflare. Nie łączyć 16-minutowych danych z natywnymi 65-sekundowymi pomiarami jako jednego eksperymentu. Marker LONG_SESSION_AUDIT; wyniki zapisane również przy niepowodzeniu.

## 20.12.2026 — potwierdzone wyniki końcowej serii CI

Stan kodu: [8b0d7cb](https://github.com/zlotych30/Miednica/commit/8b0d7cb23cf5e8e4c1c4c883964e64b3f097db30). Wyłącznie branch optimization/request-reduction; żadnego wdrożenia.

### Długi audyt frontendowy (16 min)

[Workflow 50556251097](https://github.com/zlotych30/Miednica/actions/runs/50556251097): 4/4 PASS, profil off i request-reduction na desktop/mobile. Identyczne liczby dla obu projektów.

| Faza | Off | Request-reduction |
|---|---:|---:|
| Startup (osobno) | 16 | 19 |
| Idle przed | 72 | 14 |
| Aktywna obecność | 184 | 34 |
| Idle po | 334 | 64 |
| Ręczne odświeżenia | 3 | 3 |
| Łącznie bez startupu | 593 | 115 |
| Łącznie ze startupem | 609 | 134 |

Redukcja bez startupu 80,61%; ze startupem 78,00%. GET radio 320→64; POST obecności 66→2; chat 96→16; admin status 97→17; boss 3→5 (dodatkowe odświeżenia w scenariuszu opt-in). Pozostałe odczyty bez zmian. Udane odświeżenia WS: desktop 13, mobile 10; brak odrzuconych WS i wygasłych snapshotów; największe aktywne odstępy 30 052 ms i 30 009 ms, wobec nominalnego TTL 45 s. Próby ruchu zewnętrznego po 93, zablokowane przez fixture; nie są żądaniami do Workera. Brak niezamodelowanych API w tym scenariuszu.

Bezpośrednie zadania: [desktop off](https://github.com/zlotych30/Miednica/actions/runs/50556251097/job/155996203855), [desktop opt](https://github.com/zlotych30/Miednica/actions/runs/50556251097/job/155996203679), [mobile off](https://github.com/zlotych30/Miednica/actions/runs/50556251097/job/155996203891), [mobile opt](https://github.com/zlotych30/Miednica/actions/runs/50556251097/job/155996203892).

[Browser audit 50556761101](https://github.com/zlotych30/Miednica/actions/runs/50556761101): 34 PASS. Oba projekty: 65 s idle 39→6 HTTP, aktywne 39→7 HTTP; 40 s fallback 22 HTTP, bez wygasłej obecności. To test fixture z mockowanym WS i bez prawdziwego odtwarzacza. Nie jest testem realnego YouTube, kont, Discorda ani dodatku RuneLite.

### Natywny Workerd + izolowana D1 (65 s na wariant)

[Workflow 50556761082](https://github.com/zlotych30/Miednica/actions/runs/50556761082): 5/5 PASS; log REALTIME_NATIVE_LOAD_AUDIT, wszystkie scenariusze odzyskały połączenia i miały 0 błędów.

| Użytkownicy | HTTP przed→po | Wiersze odczytane D1 | Wiersze zapisane D1 | SQL | p95 HTTP ms przed→po |
|---:|---:|---:|---:|---:|---:|
| [1](https://github.com/zlotych30/Miednica/actions/runs/50556761082/job/155997837750) | 32→9 | 426→116 | 8→5 | 272→77 | 19→18,4 |
| [10](https://github.com/zlotych30/Miednica/actions/runs/50556761082/job/155997837700) | 320→90 | 6600→1151 | 80→41 | 2720→770 | 52,4→63,4 |
| [25](https://github.com/zlotych30/Miednica/actions/runs/50556761082/job/155997837655) | 796→225 | 26082→2876 | 200→101 | 6756→1925 | 120,7→214,8 |
| [50](https://github.com/zlotych30/Miednica/actions/runs/50556761082/job/155997837657) | 1570→500 | 82990→6252 | 400→252 | 13270→4200 | 318,3→336,4 |
| [100](https://github.com/zlotych30/Miednica/actions/runs/50556761082/job/155997837442) | 3033→1000 | 280461→12502 | 800→502 | 25363→8400 | 791,9→470,9 |

Przy 100: HTTP -67,03%, odczytane wiersze -95,54%, zapisy -37,25%, SQL -66,88%. Okna schedulerów wykonały różną liczbę cykli; nie przypisywać redukcji pojedynczej fladze. p95 zwiększył się dla 10/25/50; nie jest to gwarancja niższego opóźnienia każdego żądania. Krótkie testy porównawcze w tym samym przebiegu są odrębne od 65 s okien.

### Osobne porównania w natywnych logach

| N | SQL snapshot baseline→steady→steady+coalesce→rollback | D1 odczyty snapshot baseline→steady→combined | Heartbeat HTTP→WS, SQL |
|---:|---:|---:|---:|
| 1 | 12→10→9→12 | 16→15→16 | 7→4 |
| 10 | 120→100→66→120 | 160→150→96 | 70→40 |
| 25 | 300→250→156→300 | 400→375→216 | 175→100 |
| 50 | 600→500→312→600 | 800→750→432 | 350→200 |
| 100 | 1200→1000→609→1200 | 1600→1500→824 | 700→400 |

Snapshot: zero zapisów, zgodność odpowiedzi (poza serverNow); public coalescing przy 1 nie zmniejsza odczytów, wymaga dodatkowego RPC. Heartbeat: jeden prawdziwy zapis na słuchacza nadal obowiązuje. Tagi: wszystkie 5 rozmiarów zweryfikowało 2N otagowanych socketów, N subskrybentów ogólnych i takie samo dostarczenie 4N powiadomień ogólnych oraz 2N radio przed/po/rollback (NATIVE_SCOPE_TAG_AUDIT). Nie mierzono czasu pracy ani stawek DO.

### Decyzja o dalszych krokach

- [Backend](https://github.com/zlotych30/Miednica/actions/runs/50556761218) PASS, [integracja legacy/migrated/guarded i local](https://github.com/zlotych30/Miednica/actions/runs/50556761087) 4/4 PASS.
- Kandydat gotowy do następnej **izolowanej** próby staging, nie do bezwarunkowego wdrożenia produkcyjnego. Dotychczasowe testy nie używają rzeczywistej instancji RuneLite ani prawdziwego odtwarzacza YouTube; zgodność kontraktów API to nie test end-to-end pluginu.
- Przed decyzją: osobno sprawdzić realny odtwarzacz i przełączenie utworów, kolejkę/skip/pauzę, dwie karty i konto sparowane, starą wersję klienta RuneLite oraz Firefox i uśpienie karty mobilnej, na odizolowanym środowisku. Przeprowadzić kontrolowaną próbę awarii WS i rollback oraz pomiar hostowanego DO CPU/duration i emisji ramek; nie akceptować oszczędności kosztu wyłącznie na podstawie liczby SQL.
- Wyłączać flagi etapowo z zachowaniem wymagań schematów według MODULES.md; rollback frontendu do off, w pierwszej kolejności wyłączenie flag zależnych od realtime i nowych flag opt-in; nie usuwać schematów ani nie migrować produkcji bez odrębnej decyzji. Zachować tag routing i coalescing jako eksperymentalne, aż pomiar wykaże korzyść także w kosztach. Nie zmieniono produkcji, main ani pluginu.
