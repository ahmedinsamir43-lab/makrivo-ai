# MAKRIVO AI – KI-Ernährungstracker für Android

**Version 0.6.0 / Phase 6 – Quellcode, noch keine fertige APK.** Expo SDK 58, React Native, TypeScript, Expo Router, SQLite, Bundeslebensmittelschlüssel (BLS 4.0), Open Food Facts, Cloudflare Worker + Claude Vision. Dark-first mit tiefem Schwarz `#050505`, Kacheln `#161618`, Lime `#C9E36A` als Akzent (Vorlage: `docs/design-reference/`).

## Aktueller Funktionsumfang

- **Onboarding:** 11 Fragen mit Fortschritt, Validierung, Mifflin-St-Jeor-BMR, Aktivitätsfaktor, Zieltempo, Mindestkalorien und sechs Ernährungsstilen. Ergebnis mit Makros und Ringen; später im Profil aktualisierbar.
- **Dashboard:** Animierte Makro-Ringe, Restkalorien, Mahlzeitengruppen, schneller Hinzufügen-Button.
- **Lebensmittel:** Manuelle Erfassung und lokale Suche; Barcode-Scanner für EAN-13, EAN-8, UPC-A/E mit `expo-camera`, Open-Food-Facts-Abfrage, Portionsberechnung, Fallback für unbekannte Produkte und Offline-Warteschlange.
- **Persönliche Vorschläge:** „Was soll ich noch essen?“ nutzt historische Einträge der letzten 180 Tage, Kalorien- und Makrorestbedarf, übliche Portionen und Kombinationen. Rein lokaler Algorithmus.
- **KI-Fotoerkennung:** Foto per Kamera oder Galerie wählen, auf maximal 1280 Pixel Kantenlänge komprimieren und erst nach Betätigung von „Mit KI analysieren“ über einen gesicherten HTTPS-Proxy an Claude senden. Die Antwort ist strikt `{ "items": [{ "name", "geschaetzteMenge_g", "kcal", "kohlenhydrate_g", "eiweiss_g", "fett_g", "konfidenz" }] }`, mit Werten **je geschätzter Portion**. Nutzer können Lebensmittel, Mengen und *alle* Makros bearbeiten sowie Einzelposten abwählen. Niedrige Konfidenz (< 0,7) ist sichtbar markiert. Keine Speicherung ohne Bestätigung.
- **Lokale Datenhaltung:** SQLite für Profil, Plan, Produkte, Tagebucheinträge, Favoriten, Gewichtstagebuch und Barcode-Warteschlange. Bestätigte Foto-Ergebnisse werden als wiederverwendbare Lebensmittel **und** mit historischen Nährwert-Snapshots in einer gemeinsamen SQLite-Transaktion gespeichert. Das Bild und der Proxy-Zugangscode landen **nicht** in SQLite.

- **Verlauf (Phase 6):** 7/30/90 Tage Ernährungshistorie (echte Einträge statt Platzhalter), Durchschnittskalorien und -eiweiß **ausschließlich für Tage mit Einträgen**, Vergleich mit aktuellem Kalorienziel (±10 %). Für 30/90 Tage werden 7-Tage-Durchschnittsbalken angezeigt, die nur dokumentierte Tage berücksichtigen.
- **Gewichtstracking (Phase 6):** Tagesmessungen speichern, überschreiben oder löschen; Liniendiagramm über maximal 365 Tage und Veränderung zwischen erster und letzter Messung. Das Ausgangsgewicht eines neu angelegten Profils wird übernommen. Bei Migration aus einer alten Datenbank wird das gespeicherte Profilgewicht als **heutige** Ausgangsmessung übernommen – keine rückdatierten Messungen werden erfunden. Gewichtsmessungen ändern den Ernährungsplan **nicht automatisch**; eine Neuberechnung erfolgt nach Änderung des Profilgewichts in den Einstellungen.
- **Tagebuch (Phase 6):** Beliebige frühere Tage mit Pfeilen ansehen; bestehende Einträge ändern oder löschen. Beim Bearbeiten werden nur die Nährwert-Snapshots des betroffenen Eintrags aktualisiert, nicht das zugehörige Katalog-Lebensmittel. Neue Mahlzeiten erfassen die bisherigen Eingabewege für den heutigen Tag. Favoriten-Sterne sind in der lokalen Lebensmittelsuche verfügbar.

**Genauigkeit:** Aus Bildern lassen sich Nährwerte, Öl, Zutaten und Portionen oft nicht zuverlässig bestimmen. Jede Fotoantwort ist eine Schätzung. Allergene und Ernährungsausschlüsse können durch ein Foto nicht verlässlich geprüft werden; eine Gesundheitsnotiz wird als Warnung gezeigt, nicht zur medizinischen Prüfung an den Dienst übertragen.

## Projektübersicht

```text
src/app/                  Expo Router, Tabs, Onboarding, Empfehlungen, Barcode, Fotoanalyse
src/components/           Makro-Ringe, Karten, Erfassungsmenü
src/domain/               Formeln, Validierung, Foto-JSON, Empfehlungen, Verlauf/Eintragsbearbeitung
src/services/             Open Food Facts, Offline-Queue, Vision-Proxy-Client
src/db/                   SQLite-Schema V1/V2, Migration und Transaktions-Repositories
src/theme/                Dark/Light-Palette
backend/src/index.ts      Cloudflare Worker: Authentifizierung, Validierung, Claude Vision
backend/wrangler.jsonc    Cloudflare-Worker-Konfiguration
backend/.dev.vars.example Lokale Beispiel-Secrets, keine echten Schlüssel
tests/                    Unit- und SQLite-Integrationstests
design-preview/           Visuelle HTML-Vorschau (Beispieldaten, keine App-Screenshots)
```

## KI-Proxy einmalig einrichten

1. Du benötigst ein Cloudflare-Konto, einen Anthropic-API-Schlüssel mit aktiver Abrechnung und lokal Node.js. **Der API-Schlüssel gehört ausschließlich in Cloudflare-Secrets**, niemals in `EXPO_PUBLIC_*`, den App-Code, Git oder die APK.
2. Gehe auf dem Computer ins Projektverzeichnis `backend`. Für lokalen Worker-Entwicklungsbetrieb kopiere `.dev.vars.example` nach `.dev.vars` und füge deine tatsächlichen Werte ein. `.dev.vars` ist in `.gitignore` ausgeschlossen.
3. Für den öffentlich erreichbaren **privaten Test-Worker** verwende:

```bash
cd backend
npx wrangler login
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put CLIENT_ACCESS_TOKEN
npx wrangler deploy
```

4. Wähle für `CLIENT_ACCESS_TOKEN` einen langen, zufällig generierten Wert (nicht den Claude-Key). Merke dir diesen privaten Test-Zugangscode; er wird bei jeder neuen Fotoanalyse-Sitzung in der App eingegeben, **nicht in die App einkompiliert**. Den Worker-Link aus `wrangler deploy` trägst du in `.env` im Projektstamm ein:

```env
EXPO_PUBLIC_VISION_PROXY_URL=https://makrivo-vision-proxy.<dein-subdomain>.workers.dev
```

5. **Der Claude-Modellname ist konfigurierbar** (`ANTHROPIC_MODEL`, Worker-Secret) und verwendet sonst `claude-opus-5-5` (mit automatischem Ersatzmodell, falls eine Anfrage abgelehnt wird). Wenn Anthropic dieses Modell nicht mehr für deinen Schlüssel anbietet, musst du einen zugelassenen Modellnamen konfigurieren. Die Cloudflare Worker-Konfiguration liegt in `backend/wrangler.jsonc`.
6. Über „+“ → „Foto aufnehmen“ → Kamera/Galerie → privaten Proxy-Zugangscode eingeben → „Mit KI analysieren“ startet die Übertragung. Ergebnisse erscheinen nur als bearbeitbarer Vorschlag.

**Sicherheit:** Die App sendet über HTTPS und kennt den eigentlichen Anthropic-Schlüssel niemals. Der separat eingegebene Test-Zugangscode ist für private Tests vorgesehen, nicht für eine App mit vielen Nutzern. Vor öffentlicher Vermarktung fehlen insbesondere Benutzer-Authentifizierung, serverseitiges Rate-Limiting, Nutzungslimits/Kostenkontrolle, Datenschutz-/Löschkonzept und Penetrationstests. Ein geteilter Test-Token ist ohne diese Maßnahmen nicht ausreichend sicher. Bilder werden für die Analyse extern verarbeitet und können bei den jeweiligen Dienstanbietern gemäß Vertrag behandelt werden.

## Android starten

Mit Node.js 22.13+, Android Studio/Android SDK, JDK, USB-Debugging am Samsung:

```bash
cd makrivo-ai
npm install
cp .env.example .env
# .env mit Proxy-URL und EXPO_PUBLIC_OFF_CONTACT bearbeiten
npm run check
npm test
python3 tests/schema_sqlite_test.py
npx expo install --check
npx expo run:android
```

APK per EAS, falls Konto eingerichtet:

```bash
npm install -g eas-cli
eas login
eas build:configure
eas build --platform android --profile preview
```

Das EAS-Profil `preview` erzeugt ein APK. Beim EAS-Build muss `EXPO_PUBLIC_VISION_PROXY_URL` als **öffentliche** Build-Umgebungsvariable konfiguriert werden. Echte Secrets verbleiben ausschließlich auf dem Server. Das Projekt verwendet `expo-image-picker` für Kamera/Galerie und `expo-image-manipulator` für Kompression vor dem Upload. Vor einem echten Build `npx expo install --fix` nur nach Prüfung der gemeldeten Paketinkompatibilitäten verwenden.

## Lebensmitteldatenbank (BLS 4.0)

Grundlebensmittel kommen offline aus dem **Bundeslebensmittelschlüssel 4.0** des Max Rubner-Instituts (7.090 Lebensmittel mit deutschen Namen, Werte je 100 g). Lizenz: [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de), Namensnennung in der App unter *Profil → Datenquellen* und in der Suche. Zitation: Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0. DOI 10.25826/Data20251217-134202-0.

- `src/data/bls.json` ist generiert (Auszug: kcal, Eiweiß, Kohlenhydrate, Fett, Ballaststoffe, Zucker, Salz; gerundet). Nicht von Hand bearbeiten.
- Neu erzeugen: ZIP von https://www.blsdb.de/download laden, entpacken, dann `node scripts/build-bls.mjs <Pfad>/BLS_4_0_Daten_2025_DE.xlsx`.
- Ein ausgewähltes BLS-Lebensmittel wird als `source = 'bls'` (ID `bls_<Code>`) in die lokale `foods`-Tabelle übernommen; dafür baut Schema-Version 3 die Tabelle einmalig neu auf (Favoriten und Tagebuch bleiben erhalten).

## Automatische Updates (EAS Update)

APKs aus dem Profil `preview` holen sich beim Start neue App-Stände aus dem Kanal `preview`. Das Update wird im Hintergrund geladen und gilt ab dem nächsten Start.

```bash
npm run update:preview -- --message "Kurze Beschreibung"
```

- Per Update verteilbar: JavaScript/TypeScript, Design, Texte, Berechnungen, Bilder.
- Neue APK nötig: neue oder aktualisierte native Pakete, Expo-SDK-Wechsel, Berechtigungen, App-Symbol/Name, Änderungen an nativen Einträgen in `app.json`. Dann zuerst `version` in `app.json` erhöhen (Laufzeitversion = App-Version), sonst bekommen alte APKs unpassende Updates.

## Tests und Einschränkungen

- **104/104 Node-Unit-Tests:** BMR/TDEE/Makros, Tagebuch, Barcode-/OFF-Fehlerfälle, Offline-Sync, Empfehlungen, strikte KI-JSON-Validierung, Mengen- und Makroänderungen, HTTP-Proxy-Sicherheit/Fehler, Verifikation vor Transaktionsspeicherung.
- **SQLite-Integration:** V1/V2 (acht Tabellen), Eintrags-Snapshots, Fremdschlüssel, Rollback, Offline-Queue, Empfehlungshistorie, Gewichtsmigration und Bearbeitung: erfolgreich.
- **TypeScript/TSX-Syntax:** 39 TypeScript-/TSX-Dateien inklusive Backend durch den lokalen Compiler ohne Syntaxfehler geprüft.
- **Noch nicht möglich in dieser Laufzeit:** Installation der npm-Abhängigkeiten (`registry.npmjs.org` DNS `EAI_AGAIN`), deshalb **kein vollständiger TypeScript-Typcheck**, keine Metro-/Kamera-Tests auf dem Samsung, kein Live-Test gegen Anthropic/Cloudflare, kein reales APK. Die Demo-Bilder sind manuell aus den UI-Styles gerenderte Designvorschauen, keine nativen Screenshots.

## Phase 6 – Bedienung und Migrationsverhalten

- Öffne den Tab **„Verlauf“** und wähle 7, 30 oder 90 Tage. Bei sieben Tagen öffnet ein Balken den entsprechenden Tag im Tagebuch; ältere Tage sind auch über die Pfeile im Tagebuch erreichbar.
- Unter **„Gewichtsentwicklung“** kannst du ein Datum bis heute und eine Messung in kg eingeben. Pro Datum wird höchstens ein Wert gespeichert. Historische Daten werden nicht künstlich auf null gesetzt.
- Für einen Tagebucheintrag tippe auf **„Bearbeiten“**, korrigiere Portion und Nährwerte pro 100 g und bestätige mit **„Änderungen speichern“**.
- Ein Stern in der lokalen Lebensmittelsuche markiert oder entfernt einen Favoriten.
- Beim ersten App-Start nach einem Update von SQLite-Datenbankversion 1 auf Version 2 läuft eine additive Migration. `weight_logs` wird hinzugefügt; bestehende Lebensmittel, Mahlzeiten und deren historische Nährwerte bleiben unverändert. Wichtige Daten trotzdem vor einem Upgrade regelmäßig sichern. Eine eingebaute Backup-/Exportfunktion fehlt noch.
- Die derzeitige Verlaufsstatistik vergleicht historische Konsumwerte mit dem **heutigen** Kalorienziel, nicht mit seiner damaligen Version; historische Zieländerungen sind noch nicht verfügbar. Bei nur teilweise protokollierten Tagen kann die Kalorienbilanz zu niedrig wirken.

## Noch erforderlich für die Installation auf einem Samsung-Gerät (Phase 7)

1. `npm install`, `npm run check`, `npm test` und `python3 tests/schema_sqlite_test.py` in einer Node.js-/Android-Entwicklungsumgebung ausführen.
2. `npx expo install --check` und `npx expo run:android` mit USB-Debugging auf einem echten Android-Gerät testen. Kamera, EAN-Scanner, Navigation und SQLite-Persistenz brauchen Gerätetests.
3. Optional: `eas build --platform android --profile preview` erzeugt ein APK **erst nach erfolgreichem Build**. Das Projektarchiv enthält derzeit kein APK.
4. Claude/Cloudflare-Konto und HTTPS-Proxy müssen für KI-Fotos separat konfiguriert werden. Open Food Facts erfordert Internetzugang.

Samsung Health bleibt eine optionale spätere Erweiterung. Für eine öffentliche Veröffentlichung sind außerdem Datenschutz, Konto-/Zugriffsschutz, KI-Kostenbegrenzung und Markennamenprüfung notwendig.
