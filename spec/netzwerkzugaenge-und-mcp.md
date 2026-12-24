# Netzwerkzugänge und MCP-Client

Konzeptentwurf für Brezel Cloud. Die Phasen sind getrennt abnehmbar. Ziel ist,
dass ein Agent über ein privates Netz ausgewählte Werkzeuge eines entfernten
MCP-Servers nutzen kann. HTTP-Workflows und SSH profitieren unabhängig von MCP.

## Phase 1 – Optionale Netzwerkzugänge, HTTP und SSH

Im Tresor erhält der Typ **Netzwerkzugang** die Varianten HTTP(S)-Proxy und
SOCKS5. Konfiguration: Name, Proxy-Host und Port, optionale Authentifizierung,
erlaubte Zielhosts und Ports. Zugangsdaten schützt der Secret Broker. Kein
Klartextzugriff für Agenten, keine Verkettung von Netzwerkzugängen.

Bei unterstützten Zugangsdaten gibt es eine optionale Referenz:

> **Netzwerkzugang** · Direkt (Standard)
>
> Öffentliche Dienste erreichst du in der Regel direkt. Wähle für private
> Dienste oder einen vorgeschriebenen Proxy einen Netzwerkzugang aus.

Neben der Auswahl: „Neu anlegen“ und „Verbindung testen“. Der Test trennt
Erreichbarkeit des Proxys, Zielverbindung und Anmeldung. Keine sensiblen
Werte in Diagnose, Audit oder Modellkontext. Die Auswahl erscheint nur, wenn
der konkrete Verbraucher sie durchsetzen kann. Für HTTP ohne Zugangsdaten
kann die Verbindung selbst einen autorisierten Netzwerkzugang festlegen.

### Verbindungsregeln

- Keine Auswahl bedeutet direkt. Bei mehreren Secrets einer HTTP-Anfrage
  zählen alle expliziten Vorgaben einschließlich der Verbindung. Genau ein
  eindeutiger Zugang gilt für die Anfrage. Widersprüche vor Versand ablehnen.
  Sämtliche Zielbindungen der Secrets bleiben wirksam.
- Eine gelöschte, gesperrte oder unerreichbare Referenz ist ein Fehler.
  Löschen bei bestehenden Verwendungen verhindern; kein stiller Direktzugriff.
- Rechte für Auswahl, Nutzung und Bearbeitung über Brezel-Rollen und bestehende
  Tresorprüfungen durchsetzen. Nutzung einer gebundenen Verbindung erlaubt
  keine freie Wahl von Zielen oder Proxys.
- Proxy-Adresse selbst gegen unzulässige interne Ziele prüfen. Cluster-Dienste,
  Metadaten und lokale Verwaltungsendpunkte schützen. Private Zielnamen über
  den vorgesehenen Zugang auflösen. Zielbeschränkungen auch am Netzübergang
  durchsetzen; fremde Proxys müssen vertrauenswürdig sein. TLS prüfen.
- Kein globaler Worker-Proxy. Vorhandene externe Proxys direkt verwenden;
  parallele Aufrufe haben eigene Verbindungen und Anmeldedaten.

### Verbraucher und Abnahme

- HTTP: `WorkflowApiHttp` und `WorkflowSecretInjection` berücksichtigen alle
  Secret-Referenzen. Zielprüfung bei Weiterleitungen erhalten. Für bestehendes
  HTTP-OAuth auch Token-Austausch und Refresh berücksichtigen; bei externem
  Identitätsanbieter dessen Ziel separat autorisieren. Öffentliche URL-Prüfungen
  für direkte Zugriffe beibehalten.
- SSH: `AgentSshSessionManager` öffnet für Hostschlüsselprüfung und SSH/SFTP
  denselben Verbindungsweg per SOCKS5 oder HTTP CONNECT, sofern der Proxy den
  Port erlaubt. phpseclib akzeptiert offene Streams. Vertrauen bleibt an das
  tatsächliche SSH-Ziel gebunden. Auch Upload und Download testen.
- Datenbanken: `GetSecretTool` gibt für `database` derzeit Werte zurück.
  Vor einem Auswahlfeld braucht es einen kontrollierten Verbraucher oder einen
  zielgebundenen Tunnel mit Laufzeitbegrenzung und korrekter TLS-Identität.
  Separater Prüfpunkt, keine Voraussetzung für Phase 2.
- Abnahme: direkte Bestandsfälle, nur per Proxy erreichbare HTTP- und SSH-Ziele,
  abgewiesener Hostschlüssel, falsche Proxy-Anmeldung, widersprüchliche Secrets,
  gesperrtes Ziel, Widerruf sowie Ausfall ohne Direktzugriff testen.

## Phase 2 – Tailscale und lokaler Betrieb

Vorlage `gitlab/.tailscale.gitlab-ci.yml`: offizielles Image, Userspace,
SOCKS5, MagicDNS, eigener Hostname, Tags, ephemere vorab genehmigte Anmeldung.
Nach `/healthz` folgt ein echter Zieltest. CI-spezifische Tags und automatische
Wiederholung ganzer Jobs entfallen. Kein privilegierter Container oder TUN.

- Der Operator startet bei Bedarf einen isolierten Pod pro Instanz und
  Netzwerkzugang. Gleichzeitige erste Anfragen starten ihn nur einmal.
  Alle berechtigten Nutzer dieses Zugangs teilen die Tailnet-Geräteidentität.
  Unterschiedliche ACL-Identitäten benötigen getrennte Netzwerkzugänge.
- Nur autorisierte Aufrufe dürfen den Proxy erreichen. Den nackten SOCKS-Port
  nicht im Cluster veröffentlichen. Ziel und Port kontrollieren, Tailnet-Grants
  einschränken, vorhandene NetworkPolicies für Worker beibehalten. Vor dem Bau
  klären, wie der Broker kurzlebige Anmeldeschlüssel sicher bereitstellt, ohne
  dauerhafte OAuth-Secrets in Pod-Spezifikationen abzulegen.
- Während aktiver SSH-Sitzungen oder HTTP-Streams bleibt der Pod verfügbar.
  Nach letzter Nutzung zunächst zehn Minuten Leerlauf vorsehen. Abstürze über
  auslaufende Nutzungsreservierungen abfangen. Bei Widerruf sofort sperren und
  beenden; bei Konfigurationswechsel keine alten Verbindungen weiterverwenden.
  Den Pod aktiv entfernen. Die ephemere Tailscale-Registrierung räumt separat auf.

### Testen mit `bin/brezel serve` (ab Phase 1)

Optionales Compose-Profil `network-test` nach dem Muster `db-explore` über
`tooling/brezel` integrieren, einschließlich stop, restart und teardown.
HTTP- und SOCKS5-Testproxy verbinden das Testnetz mit einem separaten internen
Netz für HTTP-, SSH- und später MCP-Testserver. App und Worker haben keinen
direkten Weg dorthin. Keine veröffentlichten Proxy-Ports. Standardstart ohne
Zusatzdienste. Tests mit echten Netzwerkaufrufen ergänzen die Workflow-Fakes.

Für Tailscale ein separates freiwilliges Profil mit dediziertem Test-Tailnet
und lokal bereitgestellten Secrets. Ein fester Compose-Dienst genügt für den
Transporttest. Keine Docker-Socket-Freigabe an die Anwendung. Parallelstart,
Mandantentrennung, Leerlauf, Rotation und Bereinigung zusätzlich am Operator
und in einer isolierten Cluster-Testinstanz abnehmen.

## Phase 3 – MCP-Verbindungen und Agenten

Eigene Core-Capability mit Menüeintrag, Bakery-Konfiguration, Rollen,
Übersetzungen und mobiler Ansicht. Lokales System und Runtime-Template synchron
halten. Brezel ist MCP-Client für Streamable HTTP einschließlich SSE-Antworten.
Zunächst gemeinsame Identität: ohne Anmeldung, Bearer, API-Key-Header, Basic
oder geheimer Endpunkt im Tresor. Netzwerkzugang wie in Phase 1 übernehmen.

### Werkzeuge zuweisen

- Verbindung: vollständiger synchronisierter Werkzeugkatalog mit Suche, Status,
  Einzelheiten und Verwendungen. Serverweite Obergrenze je Werkzeug: gesperrt,
  nur nach Rückfrage oder erlaubt. Neue und wesentlich geänderte Werkzeuge
  bleiben bis zur Prüfung gesperrt.
- Beruf und Agent (Tab „Fähigkeiten“): Verbindung wählen, einzelne Werkzeuge
  zuweisen, Herkunft und effektive Rechte anzeigen. Direkte und geerbte
  Auswahlen addieren sich. Bei mehreren Freigaben gilt die strengste Rückfrage.
  Explizite Sperre am Agenten hat Vorrang. „Nicht zugewiesen“ ist keine Sperre.
  Rollen, Tresorberechtigungen und serverweite Grenzen gelten immer.
- Verwaltung: Katalog lesen, definierte Rechte weitergeben und Werkzeuge nutzen
  sind getrennte Berechtigungen. Die Verwaltungswerkzeuge für Anlage und Änderung
  liefern dieselben Informationen und prüfen dieselben Regeln wie die UI.
  Ein Management-Agent darf ohne Ausführungsrecht im freigegebenen Katalog suchen,
  Details lesen und innerhalb seiner Delegationsrechte zuweisen. Kein Zugriff
  auf Secrets, keine Selbstaufwertung über Berufe oder Unteragenten. Auswirkungen
  auf weitere Mitglieder vor Änderungen am Beruf anzeigen.
- Ein eindeutiger Auftrag erlaubt im delegierten Umfang direktes Speichern.
  Bei unklarem Umfang Änderungen vorschlagen und nachfragen. Ein Auftrag zur
  Einrichtung ersetzt keine Freigabe zur späteren Ausführung. Änderungen mit
  Akteur, Ziel und Differenz protokollieren.

### Werkzeugauswahl zur Laufzeit

1. Im Kontext nur nutzbare Verbindungen mit Kurzbeschreibung und Werkzeuganzahl.
2. Auf Nachfrage kompakte, durchsuchbare Liste je Verbindung, mit stabiler ID,
   Kurztext und Freigabestatus. Große Listen seitenweise liefern.
3. Details und Eingabeschema gezielt für ein oder mehrere Werkzeuge laden.
4. Beim Aufruf Rechte, aktuelle Definition und Argumente erneut prüfen. Eine
   Rückfrage an Agent, Verbindung, Werkzeug, Version und Argumente binden.

`AgentToolGrantResolver` und `AgentToolResolver` einbeziehen. Kataloge nach
Identität trennen, Sitzungen isolieren, alle Ergebnisse als externe Daten
behandeln und bestehende Ausgabelimits beachten. Keine automatischen Wiederholungen
unsicherer Schreibvorgänge. Fähigkeiten vermitteln Arbeitsweisen; ein Skill
verleiht keine Rechte. Kein verpflichtender Home-Assistant-Skill.

**Abnahme:** Ein Management-Agent kann Dashboard-Lesen und -Bearbeiten finden
und einem anderen Agenten zuweisen, selbst aber keines davon ausführen. Der
Zielagent liest über einen privaten MCP-Testserver, fragt vor dem Schreiben nach
und kann nicht löschen. Bei geändertem Schema oder entzogenen Rechten wird ein
alter Aufruf abgewiesen. Mit HA-MCP optional an einem Testdashboard prüfen.

## Phase 4 – MCP-OAuth und persönliche Identitäten

Bestehende OAuth-Infrastruktur um Discovery, PKCE, Ressourcenbindung und passende
Client-Registrierung erweitern. Anmeldeseite muss im Browser erreichbar sein.
Token-Austausch, Refresh und Discovery über den autorisierten Netzwerkweg testen.
Pro Agent persönliche Tresorverbindung ermöglichen. Bei fehlender Anmeldung
gezielt zur Verbindung auffordern; kein Wechsel auf eine gemeinsame Identität.

## Further work

- Kontrollierter Datenbankzugriff, Browser und weitere Protokolle.
- MCP Resources (lesbare Inhalte) und Prompts (abrufbare Vorlagen).
- stdio-MCP-Server als isolierte Prozesse in Sandboxes.
- Handeln im Namen des Auftraggebers mit eigener Delegationsregelung.
- Brezel als MCP-Server: späteres, eigenständiges Vorhaben außerhalb dieses Plans.
