# Mennica Design System — standard wizualny
Stan: 2026-12-18. Dokument referencyjny dla ludzi i modeli AI. Źródłem prawdy jest aktualny CSS danego modułu i jego kaskada; poniższe wartości pochodzą z istniejącego kodu, nie stanowią nowego motywu.

## Charakter
OSRS / ciemny metal i kamień, brązowe płyty, subtelna faktura, nity w narożnikach, fazowane krawędzie, pomarańczowo-złote nagłówki. Minimalistycznie, gęsto informacyjnie, bez przypadkowych nowoczesnych kart, dużych zaokrągleń, neonów i zbędnych ozdób. Radio jest pierwotnym wzorcem skórki.

## Paleta (public/css/osrs-skin.css)
| Token | HEX | Zastosowanie |
|---|---|---|
| --mx-panel | #3e3529 | płyta |
| --mx-panel-d | #2b241b | belka / zagłębienie |
| --mx-deep | #1d1812 | tło tabel, pól |
| --mx-edge | #110d09 | obrys |
| --mx-hi | #6e604f | jasna faza, suwak |
| --mx-mid | #5a4d3c | separator |
| --mx-orange | #ff981f | nagłówek |
| --mx-text | #e0d5c0 | tekst |
| --mx-muted | #9a8b6e | metadane |
| --mx-green | #2fa12f | aktywność |
| --mx-amber | #e8b84a | aktywna zakładka |
| hover | #4a4033 | podświetlenie |
| ciemna faza | #17120d | cień |
Tokeny --mx są lokalne dla header i .container; nie zakładaj ich dostępności poza tym zakresem. Zachowuj lokalne warianty kolorów modułów.

## Typografia
--font-rpg: Cinzel, Georgia, serif — nagłówki, nazwy, zakładki; zwykle 700–800, uppercase i odstępy 1–3 px.
--font-ui: Plus Jakarta Sans, systemowe sans-serif — treść, statystyki, metadane. Liczby tabular-nums, wyrównane kolumnami. RuneScape Chat Font jest dostępny w site.css; zachowaj istniejące zastosowania.
Przykłady z CSS: nagłówek WoM 12 px, zakładka 18 px, nazwa GE 13 px; profil 1440p ma własne większe wartości. Nie stosuj tych rozmiarów globalnie.

## Rama i faktura
Wzorzec: .osrs-wom-section, .osrs-tab-panel.osrs-box, .mennica-radio-frame.
- 3 px solid #110d09, radius 0, inset 2px 2px #6e604f, inset -2px -2px #17120d, zewnętrzny cień 0 10px 26px rgba(0,0,0,.75).
- Użyj istniejącego --mx-grain (SVG noise) i --mx-rv (nity); nie twórz innej faktury bez powodu. Drobne nity w czterech narożnikach.
- Belki: 2 px obrys, ciemna płyta, faza 1 px, pomarańczowy Cinzel, opcjonalny istniejący ornament ✠.
- Wpuszczone pola: ciemne tło, cienka rama, bez zbędnych cieni i animacji.
- Przykład lokalny (nie globalna reguła):
```css
.new-module .panel {
  background: var(--mx-grain), var(--mx-panel);
  border: 3px solid var(--mx-edge);
  border-radius: 0;
  box-shadow: inset 2px 2px 0 var(--mx-hi), inset -2px -2px 0 #17120d, 0 10px 26px #000b;
}
```
Używaj w zakresie istniejących tokenów lub jawnie zdefiniuj lokalne odpowiedniki.

## Komponenty i pliki referencyjne
| Element | Plik w public/css/ |
|---|---|
| Główna skórka, zakładki, tabele, GE, WoM | osrs-skin.css |
| Radio, pierwotny wzorzec metalowej ramy | radio.css |
| Czat | chat.css, chat-shell.css, chat-*-overrides.css |
| Boss tygodnia, ranking, hover | boss-week.css |
| Aktywność i zmiany nicków | wom-activity.css |
| Kalendarz | discord-calendar.css, discord-event-board.css |
| Dropy i osiągnięcia | clan-achievements.css |
| Ticker | clan-roster.css |
| Nagłówek i tło | world-background-layout.css, header-actors.css, header-seasonal.css |
| Profile rozdzielczości | responsive-scale.css |
| Fonty i bazowe reguły | site.css |
Sprawdź kolejność ładowania w public/index.html i dokumentację CSS-ISOLATION.md przed edycją.

## Boss tygodnia
Wzorzec .bw-card / .bw-detail: płyta #3e3529 z drobną kropkowaną fakturą, obrys #110d09, faza #6e604f, tekst #efe2c7, akcent #ffac42. Panel szczegółów: 13px/1.4, padding 10px 18px, separator #69573e, etykiety 10px uppercase, wartości 14px. Ranking: zwykłe numery, bez medali, bez limitu uczestników; przewijana lista max-height 175px. Suwak #6e604f na #17120d (Firefox), WebKit 11px, track #120d08. Paski postępu mają lokalny --tone według bossa, np. Vorkath #369bbb, Zulrah #98a926, Nex #8257a3; pełna mapa w boss-week.css. Zachowaj hover-to-stay i obsługę klawiatury; nie obcinaj panelu przez nagłówek.

## Zasady dla nowych funkcji
- Najpierw znajdź najbliższy istniejący komponent i wykorzystaj jego styl, ikony, format liczb i interakcje.
- Nowe selektory ogranicz do korzenia modułu. Nie zmieniaj globalnych reguł, by poprawić jeden panel.
- Zachowaj osobne profile 1080p i 1440p, pozycje, proporcje i kolejność komponentów.
- Używaj istniejących kolorów przedmiotów i ikon monet; GP, KC, daty i nicki mają pozostać czytelne. Nie zmieniaj ustalonego formatowania danych przy zmianie stylu.
- Kalendarz i panele aktywności pozostają minimalistyczne i półprzezroczyste zgodnie z ich własnym CSS; nie narzucaj im pełnej metalowej ramy.
- Animacje oparte na czasie, bez kosztownych filtrów Canvas w każdej klatce w Firefoxie. Zachowaj wygląd, proporcje i osobne ścieżki przeglądarek. Uwzględnij prefers-reduced-motion.
- Przy zmianie stylu aktualizuj ten dokument i odpowiedni CSS. Przy rozbieżności najpierw sprawdź kod i intencję właściciela.
- Przy projektowaniu makiet i paneli RuneLite stosuj tę samą paletę i hierarchię w granicach możliwości Swing/RuneLite; nie zakładaj, że CSS strony jest bezpośrednio dostępny w Javie.
- Nie wykonuj testów ani wdrożeń wbrew aktualnym instrukcjom właściciela; raportuj brak weryfikacji.

## Nick klanowicza i ikona rangi (wspólna konwencja)
- Każde **ustrukturyzowane pole nicku** (nie dowolny tekst czatu/Discorda) renderuj przez `window.OSRS_CLAN_RANKS.set(element, nick)`, `create(nick)` lub bezpieczne `html(nick)` w rendererze HTML. Opcjonalny argument `display` zachowuje dotychczasowe formatowanie i historyczny alias z WOM. Nie skanuj tekstów globalnie.
- Wspólny CSS: `public/css/clan-ranks.css`, klasa `.mennica-ranked-name > .mennica-rank-icon`. Ikona przed nickiem, domyślnie 1.15em × 1.15em, odstęp 0.3em, wyrównanie w pionie, object-fit:contain i image-rendering:auto. Lokalne `--mennica-rank-size` tylko gdy konkretny widok tego wymaga. Zachowaj kolory i font rodzica.
- Grafiki domyślne: `public/images/clan-ranks/mennica/*.svg`. Oryginalne WebP zostają wyłącznie na górnym pasku. Zobacz mapowanie tytułów w `clan-ranks.js`. Nie zgaduj ikon nieznanej rangi. Osoba spoza aktualnego składu: sam nick. W WOM zdarzenie awansu może mieć osobną ikonę historycznej rangi obok opisu zdarzenia.
- Ticker używa wspólnego źródła i mapowania ikon, ale zachowuje własną geometrię 19px/23px, pomiar szerokości, prędkość, WAAPI i pozostałe reguły Firefox; nie zmieniaj go na globalny observer.
- Nie dodawaj zapytania API dla każdego nicku. Jeden snapshot na załadowanie strony, bez cyklicznego monitoringu członków. Szczegóły: [moduł składu klanu](modules/clan-roster.md).

### Ikony rang na stronie
Na listach Dropów i Collection Logu ikona rangi ma 1em × 1em względem czcionki nicku. Liczniki i pozostałe etykiety zachowują domyślne 1.15em.
SVG w `public/images/clan-ranks/mennica/{id}.svg` odtwarzają kontury i paletę oryginalnych WebP (siatka 13×13). Bez monogramów, ramek i nowych symboli.

Korekta czytelności: klucze i gwiazdy mają jednolite ręcznie zbudowane kontury, gradient w dotychczasowej palecie, bez czarnego podkładu. Pozostałe trzy symbole zachowują kontury z poprzedniej wersji, z kolorowym podkładem ograniczającym prześwity.


### Public Chat — sparowany nick
Pole autora i wiersze czatu stosują wspólną ikonę rangi SVG 1.15em. Przycisk Admin/DJ (w trybie hasła Wroc) używa lokalnej klasy #osrsChat .chat-role-login-btn z istniejącymi tokenami panelu, pomarańczowym tekstem, fazą i cieniem. Wygląd i rozmiar pozostałych elementów oraz profili strony pozostają niezmienione.
