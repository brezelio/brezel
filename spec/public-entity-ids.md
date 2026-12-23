# Öffentliche Entity-IDs in Brezel

Stand: 22.12.2026 · Konzept für ein Breaking-Change-Release, noch nicht implementiert.

## Ziel und Grenzen

Die SPA verwendet kurze, stabile Strings für Entity-IDs in URLs, Requests, Responses und Live-Updates.
Datenbank, interne Entities, Policies, Backend-Recipes und Workflows behalten Integer-IDs.
Keine neue Spalte, keine Zuordnungstabelle und kein zusätzlicher Datenbankzugriff für die Umwandlung.

Sqids verbirgt die sichtbare Reihenfolge, ist aber reversibel. Auch mit zwei Prüfzeichen bietet dieses
Format weder Vertraulichkeit noch belastbaren Schutz vor Enumeration. Jeder Zugriff unterliegt weiterhin
den Brezel-Rollen, Filtern und Feldrechten. Eine ID allein berechtigt nie zum Zugriff oder zur Freigabe.

## Format für v1

`B~` + `Sqids([module_id, entity_id], minLength: 8)` + zwei Prüfzeichen. Normalfall: 12 Zeichen.
Formatbeispiel aus dem Benchmark mit Standardalphabet und temporärem Schlüssel: `B~jF9wITYhwB`.

| Teil | Festlegung |
|---|---|
| `B~` | Groß-/Kleinschreibung beachten. Implizit Version 1, spätere Formate erhalten ein eigenes Präfix. |
| Mittlerer Teil | Pro Installation und System permutierte 62 alphanumerische Zeichen, für v1 fixierte Blocklist. Zwei positive Integer in fester Reihenfolge. |
| Letzte zwei Zeichen | Erste zwei Zeichen des Base64url-kodierten binären HMAC-SHA-256 über `B~` und den vollständigen Sqids-Teil. Alphabet `A–Z a–z 0–9 - _`. |

Der Prüfwert umfasst 12 Bit (4.096 Werte). Bei einem unabhängigen, gleichverteilten Prüfwert
liegt die zufällige Übereinstimmung bei 1/4.096 pro Versuch, sofern der Sqids-Teil bereits stimmt
und der Schlüssel unbekannt ist. Die letzten zwei Zeichen immer prüfen. Das erschwert blindes Raten,
bietet aber keine Zugriffskontrolle. Rate-Limits und Autorisierung bleiben erforderlich.

`~` ist gemäß [RFC 3986](https://www.rfc-editor.org/rfc/rfc3986#section-2.3) in URLs zulässig
und kommt in Base64 und Base64url nicht vor. Query-Encoder können es als `%7E` übertragen.
Nach normalem URL-Decoding nur vollständige Werte betrachten, keine Teilstrings ersetzen.

Das Padding übernimmt Sqids über `minLength: 8` für die Ausgabe. Beispiel: `encode([45, 123])`.
Keine dezimale Verkettung und keine Füllzeichen in den Eingaben. Die Trennung der beiden Zahlen
bleibt so auch bei wachsenden IDs eindeutig. Präfix und Prüfwert zählen separat.

Bei Modul-IDs bis 3.720 und Entity-IDs bis 13.845.840 reichen acht Zeichen für den Mittelteil.
Darüber darf er wachsen. Niemals abschneiden. Bei zwei positiven 64-Bit-Integern reichen maximal
24 Zeichen für den Sqids-Teil (zwei Zahlen mit je höchstens elf Stellen zur Basis 61 plus zwei
Steuerzeichen). Die letzten zwei Zeichen bleiben immer der Prüfwert.

Normale Module teilen sich `resources`, Benutzer `users`, Dateien `files`. Die Modul-ID macht die
Referenz innerhalb eines Systems eindeutig. Eine Neuzuweisung interner Modul- oder Entity-IDs ändert Links.

## Schlüssel und Stabilität

Jede Installation benötigt einen eigenen zufälligen `APP_KEY`. Je System ein eigenes deterministisches
Alphabet und einen getrennten Prüfschlüssel ableiten. Kein weiteres persistiertes Secret. Gleiche
Schlüssel und Systemkennungen erzeugen auch bei Klonen identische IDs. Unabhängige Installationen
dürfen deshalb weder Schlüssel noch vollständige Produktionskonfigurationen übernehmen.

Technischer Vorschlag für reproduzierbare Ableitung: PHP `hash_hkdf` (SHA-256, 32 Byte), Schlüsselbytes
wie von Laravel dekodiert, leeres Salt. Zwei getrennte `info`-Werte, jeweils gefolgt von den exakten
Bytes von `System::identifier`:

- `brezel:entity-id:v1:alphabet:` für den Seed der Alphabet-Permutation.
- `brezel:entity-id:v1:check:` für HMAC-SHA-256 über Präfix und Sqid.

Vorschlag für eine plattformunabhängige Permutation: die 62 Zeichen des fixierten Sqids-Standardalphabets
nach dem hexadezimalen HMAC-SHA-256 des jeweiligen ASCII-Zeichens mit dem Alphabet-Seed lexikografisch
per `strcmp` sortieren, bei Gleichstand nach ASCII. Keine globale Zufallsquelle umkonfigurieren.
Alphabet und Sqids-Objekt einmal pro System und Request vorbereiten. Vor Release Referenzwerte fixieren.

Stabilität über Sitzungen und Deployments setzt unveränderte Schlüssel, Systemkennung, interne IDs und
Codec-Konfiguration voraus. Hostname und Anzeigename gehen nicht ein. Änderung des technischen
Identifiers bewirkt mit diesem Vorschlag einen ID-Wechsel. Bei Restore mit gewünschter Linkstabilität
Schlüssel und Kennung erhalten.

Bei Rotation nur den aktuellen `APP_KEY` für öffentliche IDs verwenden, auch wenn Laravel alte Schlüssel
zum Entschlüsseln anderer Daten vorhält. Kein Fallback. Alle Systeme derselben Installation sind betroffen.
API, Worker und Scheduler koordiniert umstellen, langlebige Prozesse neu starten und Caches verwerfen.
Links, externe Referenzen, NFC-Tags und Offline-Daten können brechen. Vor Rotation andere mit Laravel
verschlüsselte Bestandsdaten und Sessions berücksichtigen. Keine Rotation allein wegen einer bekannten
öffentlichen ID. Ein kurzer Prüfwert garantiert keine kollisionsfreie Sperrung alter IDs; bei Bedarf
Zugriffsrechte, Tokens und Sitzungen separat widerrufen.

## Vertrag für alle Clients

Breaking Change für SPA und sämtliche API-Integrationen. In öffentlichen Entity-Referenzen ausschließlich
`B~`-Strings akzeptieren. Integer und numerische Strings ablehnen, auch in Filtern, Bulk-Operationen und
Relations. Keine Header-Ausnahme, kein Legacy-Routing. Fehlende bzw. erlaubte `null`-Referenzen erhalten.
Modul- und Feld-IDs bleiben numerisch. Interne Workflow-Aufrufe bleiben unverändert.

In `api/routes` und den HTTP-Controllern wurde kein eigenständiges CRUD für `ListEntity` gefunden.
Die eigene Zeilen-ID und Verweise auf Elternzeilen bleiben Integer. Echte Entity-Referenzen in beliebig
verschachtelten Listen einschließlich Select und Multiselect werden umgewandelt. `ListEntity extends Entity`:
Typprüfung allein reicht nicht aus. Zuordnung zum richtigen Elternobjekt beim Schreiben prüfen.

Beispiel für einen Ausschnitt eines PUT-Payloads: `positions[0].id = 17` bleibt numerisch,
`positions[0].product.id = "B~jF9wITYhwB"` wird aufgelöst, `positions[0].product.module_id` bleibt numerisch.

Keine Migration alter Offline-Daten oder vorgemerkter Requests. Alte Datenbestände beim Versionswechsel
isolieren oder verwerfen, ausstehende Requests niemals gegen den neuen Vertrag abspielen. Vor dem Release
auf möglichen Verlust nicht synchronisierter Änderungen hinweisen. Keine automatische Umschreibung von
Recipes mit numerischen ID-Literalen. Präsenzprüfungen und dynamische Vergleiche müssen weiter funktionieren.

## Transportgrenze

- Eingang: System bestimmen, vollständiges Format und Länge prüfen, Suffix abtrennen und per
  `hash_equals` prüfen. Sqid dekodieren, genau zwei positive Integer verlangen, kanonisch erneut
  kodieren und exakt vergleichen. Erwartetes Modul prüfen, bevor die ID als Integer weitergereicht
  wird. Ungültige Referenzen vor der Abfrage ablehnen. Keine automatische Rückfallkonvertierung.
- Routen: `api/app/Providers/RouteServiceProvider.php` beim Binding von `resource_id` vor
  `getResource` ansetzen. Separate File-, Chat- und Spezialrouten erfassen.
- SPA-Payloads: bekannte Referenzen einschließlich Relations, Bulk-Auswahl, `selected`, `prototype`
  und `context` vor der Workflow-Verarbeitung normalisieren. Sowohl `request->all()` als auch
  `request->json()` müssen dieselben internen IDs liefern. Filter nach dem JSON-Parsing in
  `api/app/Query/Filters.php` berücksichtigen, auch `IN` und `pre_filters`.
- Freie Custom-Felder und Webhook-Parameter: rekursiv alle vollständigen Stringwerte mit `B~`
  als Kandidaten prüfen, unabhängig vom Feldnamen. Bei vollständiger Validierung durch die interne
  Entity-ID ersetzen. Bei ungültigem Format, Prüfwert, Überlauf oder nichtkanonischer Kodierung den
  Originalstring unverändert weitergeben. Diese Rückfallregel gilt nie für bekannte Referenzfelder.
  Keine DB-Abfrage zur Erkennung. Validierung bestätigt weder Existenz noch Zugriffsrechte.
- Ein gültiger Einzelwert ist in diesen freien Daten für Brezel reserviert. Auch eine absichtlich als
  Text eingefügte gültige ID wird konvertiert. Ohne Feldkontext geht dabei die Modulinformation
  verloren. Für modulübergreifende Referenzen deshalb typisierte Referenzobjekte verwenden.
  Schlüssel, Teilstrings, eingebettete URLs und JSON in normalen Textstrings unangetastet lassen.
  Keine Regex-Ersetzung auf dem serialisierten Body. Passwörter, Secrets, Dateien und Rohdaten
  ausnehmen. Signierte Webhooks vor der Normalisierung anhand des unveränderten Originals prüfen.
- Ausgang: `api/app/Http/Resources/EntityResource.php::toArray()` als gemeinsamen Einstieg nutzen.
  Beide Rückgabepfade nach der jeweiligen Feld- und Autorenmaskierung über dieselbe Transportfunktion
  führen. `EntityCollection::toArray()` ruft diese Methode für jede Zeile auf. `ResourceController`
  verwendet die Resource bei Show, Store und Update; auch `GeneralController` und `FilesController`
  verwenden sie an mehreren Stellen. Nur tatsächlich enthaltene, freigegebene Felder transformieren.
- `EntityResource::mask()` arbeitet bereits mit Arrays. Für eingebettete Referenzen Modul- und
  Felddefinitionen heranziehen, siehe `Module::maskFieldsForRead()` für Listen und Relations.
  Multiselect pro Element, reduzierte Autoren, History und Metadaten separat testen. Kein globaler Hook
  in `Entity::toArray()` oder `jsonSerialize()`: interne Speicherung verwendet ebenfalls `toArray()`.
- Antworten außerhalb von `EntityResource`, etwa Brotcast, freie Workflow-Responses, `eventResponse`,
  Datei- und Chat-Sonderpfade gesondert prüfen. Freie Zahlen lassen sich nicht automatisch zuordnen;
  für explizite Entity-Referenzen bei Bedarf eine Recipe-Funktion `publicId(entity)` bereitstellen.

- SPA: IDs als undurchsichtige Strings behandeln. Router, `EntityId`, numerische Konvertierungen,
  Brotcast-Channels und Events, Offline-Queue, IndexedDB, Service Worker, NFC, Widgets und generierte
  Typen prüfen. `local-*` für ungespeicherte Objekte erhalten. Frontend-Recipes mit Integer-Literalen
  und statisch konfigurierten IDs prüfen. Modul- und Feld-IDs bleiben zunächst numerisch.

## Laufzeitmessung vom 22.12.2026

Lokaler App-Container, PHP 8.5.13 CLI, GMP, `sqids/sqids` 0.5.0, Standardalphabet und Standardblocklist,
Mindestlänge 8. Ein Sqids-Objekt und ein abgeleiteter Testschlüssel pro Lauf. Je 1.000 verschiedene
IDs (Modul 123, Entities 1.000.001 bis 1.001.000), ein Aufwärmlauf, Median aus neun weiteren Läufen.

| Vorgang | ms pro 1.000 IDs |
|---|---:|
| Prüfwert erzeugen inkl. Extraktion des Eingabetexts | 0,299 |
| Sqids kodieren | 5,306 |
| Ausgang inkl. Präfix und Prüfwert | 5,844 |
| Sqids dekodieren | 4,081 |
| Eingang inkl. Format, Prüfwert, Dekodierung, Vergleich mit Testdaten und erneuter Kodierung | 10,179 |

Die Gesamtzeiten enthalten die jeweiligen Teilschritte. Keine HTTP-, JSON-, Traversierungs-, DB- oder
Policy-Kosten. Der Benchmark enthält keine Ableitung des individuellen Alphabets. Laufzeit wächst
ungefähr linear mit der Zahl der unterschiedlichen IDs plus dem Aufwand für die Feldverarbeitung.

## Verbindlicher Request-Cache

Ein gemeinsamer Cache pro Request und System für Eingang und Ausgang. In Jobs auf die jeweilige
Ausführung begrenzen. Nach erfolgreicher Umwandlung beide Richtungen befüllen:

- `(module_id, entity_id) → öffentliche ID`
- `öffentliche ID → (module_id, entity_id)`

Nur vollständig validierte Werte übernehmen. Modulkontext, Rollen und Feldrechte bei jeder Verwendung
prüfen. Keine Berechtigungsentscheidungen oder Entities in diesem Cache speichern. Keine Wiederverwendung
zwischen Requests oder Systemen. Bei Stream-Exporten Speicherbedarf messen und ggf. pro Chunk begrenzen.

## Abnahmekriterien

1. Referenzwerte für stabile Links und verschiedene Alphabete pro System und Installation prüfen.
   Rotation ohne alten Decoder, Restore und Bibliotheksupdates testen. Blocklist fixieren: [Sqids FAQ](https://sqids.org/faq).
2. Wiederholte Referenzen in Select, Multiselect und Listen nur einmal berechnen. Auch bei Cache-Treffern
   falsche Module ablehnen. Numerische Entity-IDs für alle Clients ablehnen, Listenzeilen erhalten.
3. Roundtrips für kleine und große IDs, falsches Modul, ungültige Prüfwerte, nichtkanonische IDs,
   Systemwechsel, Base64 und `%7E` testen. Rechte unabhängig vom Prüfwert testen. In freien Feldern
   und verschachtelten Webhook-Parametern gültige Einzelwerte konvertieren, ungültige `B~`-Strings
   und eingebettete IDs unverändert lassen. Dieselben ungültigen Werte in Referenzfeldern ablehnen.
4. CRUD mit Relations und Listen, Filter, Webhooks mit Integer-Eingaben im Workflow, Live-Updates
   und Offline-Synchronisation Ende zu Ende prüfen. Reale Tabellen mit vielen Relations vor und nach
   der Umstellung vergleichen (Anzahl der IDs, Antwortgröße, CPU-Zeit, Median und p95 der Latenz).

## Alternativen: dauerhafte IDs

Vergleich zur Entscheidungsfindung. Der oben beschriebene v1-Entwurf bleibt unverändert.

| Variante | Länge in URLs | Persistenz | Wirkung einer `APP_KEY`-Rotation |
|---|---:|---|---|
| Aktueller Sqids-Entwurf | meist 12 | Keine zusätzliche Spalte | Neue IDs |
| UUID v4 oder v7 als Entity-Primärschlüssel | 36, kompakt 22 | 16 Byte binär je Schlüssel | Stabil |
| Zufälliger 96-Bit-Primärschlüssel | 16 | 12 Byte binär je Schlüssel | Stabil |
| Zufällige zusätzliche Public ID | z. B. 16, mit `B~` 18 | Zusatzspalte und Unique-Index je Basistabelle | Stabil |

Die Längen für kompakte Zufallswerte und UUIDs gelten für Base64url ohne Padding. Eine UUID bleibt
vollständig erhalten, wenn ihre 16 Bytes kodiert werden. Kürzen durch Abschneiden ist kein Ersatz.
UUID v4 enthält 122 Zufallsbits. UUID v7 erleichtert zeitlich geordnete Inserts, legt aber die
Erzeugungszeit der ID offen. Bei einer Migration ist das typischerweise die Zeit der Umstellung.

**Vollwechsel:** Alle Entity-Referenzen in Basistabellen, dynamischen Modultabellen, Listen,
Relations, History und sonstigen Verbrauchern migrieren. `Module.php` und `Field.php` erzeugen
aktuell `resource_id` als `unsignedBigInteger`. Eigene Listenzeilen- und Modul-IDs können numerisch
bleiben. Für neue und bestehende Systeme gleichzeitig Schemaerzeugung, Eloquent, Backend-Recipes,
Workflows, Policies und Integrationen auf die neue Identität umstellen. Persistierte freie JSON-Werte
und ID-Literale brauchen eine fachliche Zuordnung. Vor dem Umschalten Mapping, Referenzintegrität,
Restore und Rollback prüfen. Ein direkter String-Schlüssel vereinfacht danach den Transport.

**Zusätzliche Public ID:** Interne Integer und bestehende Fremdschlüssel erhalten. Je Basistabelle
Zufallswerte sicher erzeugen, bestehende Zeilen befüllen, Eindeutigkeit erzwingen und bei Kollision
neu generieren. Binär oder als Base64url mit case-sensitivem Vergleich speichern. Modulkontext für
Lookups mitgeben oder ein zentrales Mapping vorsehen. Freie Webhook-Werte lassen sich ohne Kontext
nicht zuverlässig einer Basistabelle zuordnen. Referenzen gesammelt auflösen, um Einzelqueries pro
Relation zu vermeiden. Die tatsächliche Laufzeit beider DB-Varianten ist noch nicht gemessen.
