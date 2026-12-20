# Boss tygodnia — etap strony
Punkt wyjścia 53f06f091c16912cb734f4b8cd927395f391bb0e. Wersja robocza, bez migracji produkcyjnej. Nie wykonano testów przeglądarkowych ani integracji D1 i gry.
GET /api/boss-week zwraca round lub null. Nagłówek odpytuje co 15 s podczas konkursu i co 60 s poza konkursem, przerywa przy ukrytej karcie. Popover w body omija przycinanie nagłówka. GE pozostaje w nieaktywnym template, OSRS_GE.init kończy pracę bez kontenera.
GET /admin/boss-tygodnia wymaga isAdmin. GET i POST /api/boss-week/admin wymagają tej samej sesji. Zapis wymaga Origin i rev. Tabele bw_log oraz bw_config są tworzone przy pierwszym użyciu. Reset zamyka rundę i tworzy nową. Dziennik przechowuje operacje, interfejs pokazuje ostatnie 200 dla rundy. Eksport obejmuje wyniki.
## RuneLite
Po włączeniu połączenia ze stroną i sparowaniu radia plugin zgłasza KC obsługiwanych bossów automatycznie. Nie pobiera ani nie przesyła listy klanu. POST /api/boss-week/session weryfikuje token i odpowiada z aktywną rundą oraz celami. POST /api/boss-week/kc sprawdza tę samą sparowaną tożsamość, aktywną rundę, bossa, czas i unikalność zdarzenia. Jeden zaakceptowany numer KC daje jeden punkt.

Plugin odczytuje komunikaty systemowe RuneLite GAMEMESSAGE i SPAM. Panel diagnostyczny losuje bossa z tej samej puli i pokazuje stan zgłoszenia. Zdarzenie diagnostyczne może dodać punkt do aktywnej rundy.

## Katalog i grafiki
Katalog zawiera 22 bossów. Zmiany listy synchronizuj w routes/boss-week.mjs, formularzu boss-week-admin.js i BossWeekManager.java. Portrety znajdują się w public/boss-week. Źródło grafik: [OSRS Wiki](https://oldschool.runescape.wiki/w/Boss), grafiki Jagex.

Podgląd bossa pokazuje postęp, stan i czas rundy, największy wkład oraz ostatnie zgłoszenia. Otwiera się na hover lub po kliknięciu.
