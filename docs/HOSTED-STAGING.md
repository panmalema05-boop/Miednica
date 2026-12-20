# Oddzielna instancja Cloudflare dla optymalizacji

Wyłącznie branch `optimization/request-reduction`. Planowane nazwy zasobów:
- Worker: `miednica-optimization-staging`
- D1: `miednica-optimization-staging-db`
- Durable Object: `RealtimeHub` w nowym Workerze (bez `script_name` do istniejącej instancji).

## 1. Przygotowanie zasobów
Wybierz właściwe konto w Cloudflare. Sprawdź, czy obie nazwy są wolne; nie nadpisuj istniejących zasobów.
Utwórz pustą bazę D1 o powyższej nazwie. Nie importuj danych, sesji, haseł ani sekretów produkcyjnych.
Po autoryzacji przez właściciela konta wygeneruj spis D1 z tego samego konta:
```sh
npx wrangler d1 list --json > /tmp/mennica-staging-d1-list.json
node scripts/prepare-hosted-staging.mjs ACCOUNT_ID /tmp/mennica-staging-d1-list.json
node scripts/build-staging.mjs off
```
ACCOUNT_ID to rzeczywisty identyfikator wybranego konta, nie token. Generator nie wykonuje zapytań sieciowych ani deployu. Wymaga dokładnie jednej bazy o nowej nazwie, odrzuca znany produkcyjny UUID, lokalne identyfikatory oraz duplikaty. Spis musi pochodzić z tego samego konta; nie stanowi niezależnej weryfikacji zdalnego stanu. Nie zatwierdzać wygenerowanego pliku w Git ani nie przechowywać w nim sekretów.

## 2. Zamknięta konfiguracja
Wygenerowany `wrangler.staging.hosted.generated.jsonc` nie ma tras, własnych domen, adresu workers.dev ani preview URLs. Nie uruchamia automatycznego deployu i nie deklaruje żadnego produkcyjnego sekretu. Nie wybierać domyślnego wrangler.jsonc, który dotyczy produkcji.

Przed deployem sprawdzić nazwę Workera, konto, świeży UUID bazy, brak tras, brak zdalnych bindingów i unikalny identyfikator rate-limit namespace na koncie. Schemat i dane wyłącznie syntetyczne. Użyć sprawdzonych migracji w tej nowej bazie, zweryfikować schemat, dopiero potem włączyć zależne flagi. Nie używać produkcyjnych tokenów Discorda.

## 3. Prywatny dostęp i testy
Przed udostępnieniem hosta staging skonfigurować i zweryfikować Cloudflare Access tylko dla hosta testowego. Aktualne Worker-level Access ma ograniczenie WebSocket, dlatego użyć ochrony opartej na hostname; nie włączać globalnej polityki dla produkcji. Zob. https://developers.cloudflare.com/workers/configuration/cloudflare-access/ oraz https://developers.cloudflare.com/workers/configuration/routing/workers-dev/. Najpierw potwierdzić odmowę dla nieautoryzowanego żądania HTTP i upgrade, później udany upgrade osoby dopuszczonej do testów. Nie wystawiać otwartych testowych endpointów.

Testy i kryteria: [FINAL-STAGING-GATE.md](FINAL-STAGING-GATE.md). Najpierw baseline off; następnie identyczny scenariusz na profilu request-reduction oraz porównanie metryk hostowanych. Dla automatycznych klientów użyć zatwierdzonego sposobu uwierzytelnienia na stagingu (bez udostępniania sekretów w logach). Rollback: wyłączyć flagi w testowym Workerze i przestawić frontend na off; zostawić produkcję bez zmian.
