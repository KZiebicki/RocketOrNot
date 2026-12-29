# Rocket or Not

Przeglądarkowa gra multiplayer. Host pokazuje mały fragment zdjęcia, a gracze zgadują: **ROCKET** czy **NOT**? Pełne zdjęcie dostają wyłącznie ci, którzy się pomylili albo nie zdążyli zagłosować.

Node.js, Express i Socket.IO, frontend w czystym JavaScripcie bez kroku budowania. Bez bazy danych i bez płatnych usług.

## Uruchomienie lokalne

Potrzebny jest [Node.js](https://nodejs.org) w wersji 22 lub nowszej.

```bash
npm install
npm start
```

Otwórz <http://localhost:3000>. Każda karta przeglądarki to osobny gracz, więc całą grę sprawdzisz sam na kilku kartach.

- **Gra w domowej sieci:** otwórz na telefonie `http://ADRES-IP-KOMPUTERA:3000`. Przycisk „Wklej ze schowka” wymaga HTTPS, ale Ctrl+V działa.
- **Tryb deweloperski** (restart po zmianie plików serwera): `npm run dev`
- **Testy:** `npm test`

## Publikacja na Render (plan darmowy)

1. Utwórz puste repozytorium na GitHubie i wyślij do niego projekt:

   ```bash
   git init
   git add .
   git commit -m "Rocket or Not"
   git branch -M main
   git remote add origin https://github.com/TWOJ-LOGIN/rocket-or-not.git
   git push -u origin main
   ```

2. Zaloguj się na [render.com](https://render.com) przez GitHub.
3. Wybierz **New → Blueprint** i wskaż repozytorium. Render odczyta ustawienia z `render.yaml`.
4. Po zakończeniu budowania dostaniesz publiczny adres `https://….onrender.com`. Wyślij go znajomym albo utwórz pokój i użyj linku zapraszającego.

Bez Blueprintu: **New → Web Service**, Runtime `Node`, Build Command `npm ci --omit=dev`, Start Command `node server/index.js`, Instance Type `Free`, Health Check Path `/healthz`.

Każdy `git push` publikuje nową wersję. Wdrożenie restartuje serwer i kończy trwające gry.

### Ograniczenia darmowego planu

Stan na grudzień 2026, źródło: [dokumentacja Render](https://render.com/docs/free).

| Ograniczenie | Co to znaczy dla gry |
| --- | --- |
| Uśpienie po 15 minutach bez ruchu | Pierwsze wejście po przerwie trwa około minuty. Trwająca gra nie zaśnie, bo wiadomości WebSocket liczą się jako ruch. |
| Render może zrestartować usługę w dowolnej chwili | Pokoje są w pamięci, więc przepadają. Gracze zobaczą komunikat i wrócą na ekran główny. |
| 750 godzin działania na miesiąc | Wystarcza na jedną usługę. Pokój bez żadnej akcji zamyka się po godzinie, żeby zapomniana karta nie zużywała limitu. |
| Limit transferu | Zdjęcia są pomniejszane i kompresowane przed wysłaniem. |
| Jedna instancja | Serwer trzyma stan w pamięci i jest do tego przystosowany. |

## Zasady

- Trafienie: **100 punktów** i do **50** za szybkość, proporcjonalnie do czasu, który został na zegarze serwera.
- Błędna odpowiedź lub brak głosu: 0 punktów.
- O miejscu decydują punkty, potem liczba trafień. Pełny remis daje wspólne miejsce.
- Runda kończy się, gdy zagłosują wszyscy gracze online, gdy minie czas albo gdy zakończy ją host.
- Host może przekazać swoją rolę, żeby zdjęcia wybierał ktoś inny.

Skróty: w głosowaniu `R` i `N`; w edytorze strzałki przesuwają ramkę, `Shift` + strzałki zmieniają jej rozmiar, `+` i `-` przybliżają.

## Architektura

```
server/
  index.js              start i zamykanie serwera
  app.js                Express: pliki statyczne, link /r/KOD, nagłówki bezpieczeństwa
  config.js             limity, czasy, punkty
  sockets/index.js      zdarzenia Socket.IO: limity → walidacja → uprawnienia → akcja
  sockets/validate.js   walidacja wszystkich danych wejściowych
  game/Room.js          pokój: gracze, fazy, rundy, rozłączenia, wysyłanie zdjęć
  game/RoomManager.js   rejestr pokoi i sprzątanie
  game/scoring.js       punkty i ranking
  game/views.js         stan przefiltrowany dla konkretnego gracza
  images/               kontrola JPEG, usuwanie metadanych, limit pamięci
public/
  js/main.js            wybór ekranu i obudowa gry
  js/net.js             połączenie, wznawianie sesji, zegar serwera
  js/editor/            wczytywanie zdjęć i edytor kadrowania
  js/views/             ekrany
  js/ui/                ranking, timer, ustawienia, okna
  css/                  style
test/                   testy jednostkowe i testy z prawdziwymi połączeniami
```

Fazy gry: `lobby → prepare → voting → results → (prepare | finished) → lobby`

### Jak chronione jest pełne zdjęcie

1. Fragment powstaje w przeglądarce hosta jako **osobny plik** z samych wyciętych pikseli.
2. Serwer usuwa z obu plików metadane. EXIF może zawierać miniaturę całego zdjęcia i lokalizację.
3. Zdjęcia są tylko w pamięci serwera. Nie mają adresu URL i nie trafiają na dysk.
4. W kodzie nie ma rozgłaszania do pokoju. `Room#sendImages` decyduje osobno o każdej osobie, a pełny plik wysyła dopiero po rundzie i tylko po błędnej odpowiedzi lub braku głosu.
5. Prawidłowa odpowiedź nie pojawia się w danych gracza przed końcem rundy.

Pilnuje tego test `pełne zdjęcie dostają wyłącznie ci, którzy się pomylili lub nie zagłosowali`, który sprawdza wszystko, co przyszło do gracza siecią.

### Rozłączenia

| Sytuacja | Zachowanie |
| --- | --- |
| Odświeżenie strony lub zerwane połączenie | Gracz wraca automatycznie z punktami i oddanym głosem |
| Zamknięta karta | Ekran główny proponuje powrót do pokoju |
| Gracz znika w trakcie głosowania | Runda czeka na niego 5 sekund |
| Host znika | Po 45 sekundach rolę przejmuje inny gracz |
| Dołączanie w trakcie głosowania | Zablokowane do końca rundy |

### Zmienne środowiskowe (opcjonalne)

| Nazwa | Domyślnie | Znaczenie |
| --- | --- | --- |
| `PORT` | 3000 | Port (Render ustawia go sam) |
| `MAX_ROOMS` | 100 | Najwięcej pokoi naraz |
| `MAX_PLAYERS` | 30 | Najwięcej osób w pokoju |
| `IMAGE_MEMORY_MB` | 150 | Pamięć na zdjęcia we wszystkich pokojach |
| `HOST_GRACE_SECONDS` | 45 | Czas na powrót hosta |

## Licencje

Czcionki Unbounded i Onest są na licencji SIL Open Font License (`public/fonts/`).
