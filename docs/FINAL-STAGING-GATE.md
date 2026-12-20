# Końcowy etap prób optymalizacji Mennicy

Punkt odniesienia: [raport pomiarów](REQUEST-REDUCTION-AUDIT.md), branch optimization/request-reduction. Nie wdrażać na produkcję ani nie zmieniać pluginu/main.

## Firefox CI — izolowana próba

Oddzielna konfiguracja Playwright uruchamia rzeczywisty silnik Firefox w desktop 1440 × 900. Nie zmienia istniejącej macierzy Chromium i nie emuluje Firefox Android. Trzy zadania: regresja (te same testy co poprzednia macierz, w tym rzeczywiste karty i symulowana telemetria oraz fallback), 16 minut off i 16 minut request-reduction. Porównać LONG_SESSION_AUDIT, FULL_PROFILE_REQUEST_AUDIT, błędy i wygasłą obecność. API/WS fixture, bez rzeczywistego odtwarzacza, realnego RuneLite ani produkcyjnych kont. Nie uznawać CI za zakończone przed sprawdzeniem logów.

## Gate wymagający wyraźnie odizolowanego środowiska

Przed jakimkolwiek wdrożeniem produkcyjnym potrzebne są:

1. Adres osobnego hosta testowego, oddzielne D1 i Durable Objects, bez produkcyjnych sekretów lub danych; zatwierdzony zakres testów zewnętrznych. Nie używać miednica.site do mutacji testowych.
2. Próbne konto i testowy, niemodyfikowany klient istniejącego pluginu RuneLite z bezpiecznym wskazaniem hosta testowego, jeśli klient to umożliwia. Jeżeli nie, sprawdzenie realnego klienta wymaga oddzielnej zgody na sposób połączenia; nie omijać przez edycję produkcji ani pluginu. Weryfikacja kontraktu API w CI nie zastępuje testu klienta.
3. Dwa testowe konta/karty: parowanie, prywatny nick/wallet i głosy, brak przecieków, kolejka i skip, realny odtwarzacz i automatyczny następny utwór, pauza, zamknięcie ostatniej karty. Nie publikować testowych wiadomości do klanu ani Discorda.
4. Firefox desktop, Chromium desktop, Android i realne uśpienie/wznowienie: 45 s TTL, zmiana właściciela heartbeat, reconnect, fallback HTTP, odłączenie WS bez utraty spójności kolejki i danych prywatnych.
5. Oddzielny pomiar hosted Cloudflare CPU/duration/rames WS, Worker requests i D1 metadata, w kontrolowanym oknie o identycznym obciążeniu 1/10/25/50/100. Porównać koszt z i bez public coalescing i tag routing; nie sumować oszczędności z nieporównywalnych okien. W szczególności sprawdzić małe obciążenie i p95.
6. Rollback flag zależnych od realtime i profilu frontendu off, przy zachowaniu wymaganych schematów do czasu pełnej weryfikacji. Przed ewentualną migracją produkcji osobna decyzja, backup, próba D1 rollback i plan odtworzenia.

Status: lokalne i wcześniejsze natywne CI ukończone; Firefox CI zostaje uruchomione. Powyższy test hosted pozostaje nieprzeprowadzony do czasu ustalenia odizolowanego środowiska i dostępu; brak automatycznego deploy.
