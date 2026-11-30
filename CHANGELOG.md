# Änderungsprotokoll – MAKRIVO AI

## 0.6.0 · Phase 6

- Reales Ernährungstagebuch für frühere Tage einschließlich Tag-Wechsel und Erfassungslücken.
- Statistiken für 7/30/90 Tage mit nachvollziehbaren Durchschnittswerten nur aus protokollierten Tagen.
- Gewichtsverlauf mit Tagesmessung, Ersetzen/Löschen und Liniendiagramm über 365 Tage.
- SQLite-Datenbankmigration V1 → V2 mit eigenständigem `weight_logs`-Schema.
- Gespeicherte Tagebucheinträge bearbeiten: Portion, Mahlzeit, Name und Nährwert-Snapshot.
- Favoriten in der lokalen Lebensmittelsuche auswählen und bevorzugt anzeigen.
- 104 erfolgreiche Node-Unit-Tests und SQLite-Integrationstest inklusive Migration.
- npm-Registry in der Entwicklungsumgebung nicht erreichbar: vollständiger TS-Typcheck, Geräte-Build und APK weiterhin offen.

## 0.5.0 · Phase 5

- Fotoanalyse mit geschütztem Cloudflare-Worker-Proxy für Claude Vision.
- Bearbeitbare KI-Vorschläge, explizite Nutzerbestätigung.

## 0.4.0 · Phase 4

- Barcode-Scanner, Open Food Facts, lokale Produktdaten und Offline-Warteschlange.

## 0.3.1 · Persönliche Empfehlungen

- Lokale Empfehlung auf Grundlage der Ernährungshistorie und offenen Makros.

## 0.3.0 · Phase 3

- Dashboard, animierte Makro-Ringe und manuelle Lebensmittelerfassung.

## 0.2.0 · Phase 2

- Markenname MAKRIVO AI, Onboarding und Ernährungsplan-Berechnung.
