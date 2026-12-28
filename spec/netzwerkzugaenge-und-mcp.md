# Implementierungsroadmap: Netzwerkzugänge und MCP-Client

Stand 28.12.2026 · Phase 1 abgeschlossen, Phase 2 in Arbeit. Die Pakete innerhalb einer Phase sind in
Arbeitsreihenfolge aufgeführt. Phase 1 ist eigenständig nutzbar. Phase 3 verwendet Phase 1 und benötigt
Phase 2 für den privaten Tailscale-Abnahmetest. Phase 4 baut auf Phase 3 auf.

## Entscheidungen in den jeweiligen Repositories

| Repository | ADR | Vertrag |
| --- | --- | --- |
| api | `docs/adr/0122-optionale-netzwerkzugaenge.md` | Tresor, HTTP, SSH und Auswahl des Netzwerkwegs |
| api | `docs/adr/0123-mcp-verbindungen-fuer-agenten.md` | MCP-Client, Zuweisung und Sichtbarkeit |
| operator | `docs/adr/0018-tailscale-auf-abruf.md` | Isolation und Lebenszyklus |
| spa | `docs/adr/0017-netzwerkzugaenge-und-mcp-werkzeuge.md` | Bedienung, Herkunft und Status |

## Für alle Pakete

- [ ] Generisches Verhalten in `api` und `spa`. Deklarationen in `brezel/systems/brezel` und
  `runtime/template/systems/__SYSTEM__` synchron halten. Bakery-Seeds ohne echte Secrets ermöglichen.
  Rollen, Feldrechte, Menüs, Übersetzungen und mobile Bedienung je Änderung prüfen.
- [ ] CI führt die echte Fachlogik mit simulierten externen Grenzen aus. Keine zusätzlichen Proxy-, SSH-,
  MCP- oder OAuth-Dienste, Docker-Daemons, Cluster, Testnetze, Tailnet-Zugänge oder Modellaufrufe erforderlich.
  Bestehende Testdatenbanken bleiben unverändert. Transportaufrufe und Fehler mit Fakes aufzeichnen.
- [ ] Pro Paket passende Tests, Lint und Build prüfen. Bei Ressourcenänderungen Bakery-Plan und Apply,
  bei Workflows zusätzlich Load prüfen. Generierte Typen nur regenerieren. Keine Rollouts im Rahmen des Plans.

## Phase 1 – HTTP und SSH über vorhandene Proxys

### 1.1 Tresor und Auswahl des Netzwerkwegs · api → spa → brezel/runtime

- [x] `SecretDriverRegistry`, `SecretsCapability` und Broker um `network_access` mit HTTP(S) und SOCKS5
  erweitern. Host, Port und optionale Anmeldung validieren, keine Verkettung oder Klartextausgabe an Agenten.
  Referenz bei unterstützten HTTP- und SSH-Zugangsdaten ergänzen. Unveränderte Bestandsdaten bleiben direkt.
- [x] Zuerst Tests für keine, eine, mehrfach gleiche und widersprüchliche Vorgaben schreiben. Alle beteiligten
  Secret- und Rollenprüfungen vor Versand. Gesperrte, fehlende oder unerreichbare Referenz: Fehler ohne
  Direktversuch. Verwendete Zugänge vor versehentlichem Löschen schützen. Keine prozessweiten Proxy-Variablen.
- [x] Optionale Auswahl, Neuanlage und Verbindungstest nach SPA-ADR 0017 je funktionierendem Verbraucher
  freischalten. Diagnosen und Audit auf geheime URLs, Tokens und Proxy-Passwörter prüfen.

### 1.2 HTTP · api, spa

- [x] `WorkflowApiHttp`, `WorkflowSecretInjection` und HTTP-Transport zusammenführen: Vorgaben aus URI,
  Headern, Query, Body und OAuth vor Versand auflösen. Bei HTTP ohne Secrets explizite Auswahl ermöglichen.
  Bestehende Workflow-Fakes dürfen weiterhin keine Secrets abrufen.
- [x] Remote-DNS, TLS, Proxy-Anmeldung, Redirects und Bindung an erlaubte Secret-Hosts testen. Direkte
  öffentliche URL-Prüfung erhalten. Bestehendes HTTP-OAuth einschließlich Austausch und Refresh prüfen;
  abweichende Identitätsanbieter separat an die konfigurierte Identität binden.

### 1.3 SSH/SFTP für Agenten · api

- [x] `AgentSshSessionManager` für Hostschlüsselprüfung und Anmeldung denselben Weg verwenden lassen.
  SOCKS5 oder HTTP CONNECT zum SSH-Ziel öffnen und Stream an phpseclib übergeben. Ablehnung des Ports,
  abweichenden Hostschlüssel, Upload, Download, Timeout und Schließen inklusive Fehlerpfade testen.

**Abnahme:** Alte öffentliche Aufrufe bleiben unverändert. HTTP und SSH verwenden denselben Zugang mit
getrennten Anmeldedaten. Tests belegen, dass bei Konflikt oder Ausfall kein direkter Versuch stattfindet.

**Prüfstand:** HTTP, HTTPS und SOCKS5 im isolierten Docker-Netz mit simulierter öffentlicher
Proxy-Adresse; SSH/SFTP über HTTP CONNECT und SOCKS5. OAuth-Anbieter simuliert. Agentenfreigabe
bis zum Tool und Broker geprüft, kein vollständiger Chatlauf. Mobiler Tresor mit Playwright geprüft.

## Ergänzung – Netzwerkzugänge in Workflows · api, spa

Für jedes Workflow-Element mit ausgehender Verbindung prüfen, welcher Treiber die Verbindung
öffnet. Im Editor und in der Workflow-JSON denselben optionalen Tresorverweis `network_access_secret`
wie bei `api/http` verwenden. Ohne Vorgabe gilt der Zugang der Anmeldedaten, sonst die Direktverbindung.
Bei Konflikt, fehlender Freigabe oder Ausfall abbrechen. Keine Zugangsdaten in Fehlerports oder Logs.

- [x] `api/http`: expliziter Zugang und Übernahme aus den verwendeten Secrets (Phase 1.2).
- [ ] Als Nächstes `api/sftp`: Der bisherige Aufruf `ssh2_connect()` öffnet selbst eine Verbindung.
  Für Netzwerkzugänge den verbundenen Stream nutzen, Hostschlüssel vor Anmeldung prüfen und
  Lesen, Schreiben, Rückgabewerte und Fehlerport testen. Bestehende Direktverbindungen erhalten.
- [ ] `api/domain*` je Registrar und `api/upload` je Upload-Ziel prüfen. Nur bei durchgängiger
  Unterstützung einschließlich Anmeldung, Weiterleitungen und Folgeaufrufen die Auswahl anbieten.
- [ ] `api/imap*`, `api/db` und `api/dns` separat nach Treiberunterstützung planen. `dns_get_record()`
  nutzt den Systemresolver. Datenbankzugriffe und Mail-OAuth bleiben spätere Arbeitspakete.
- [ ] Weitere ausgehende Elemente einschließlich externer KI-Treiber nach demselben Maßstab prüfen.

**Abnahme je unterstütztem Element:** Editor und geladene Workflow-JSON ergeben denselben Netzwerkweg.
CI prüft mit simuliertem Transport die direkte und vermittelte Ausführung sowie Fehler ohne Direktversuch.

## Phase 2 – Tailscale lokal und in der Cloud

### 2.1 Gemeinsames Verhalten · api, operator, brezel

- [ ] Tailscale-Variante mit OAuth-Secret und Tags ergänzen. Alle erlaubten Tailnet-Ziele ergeben sich aus
  den Tailscale-ACLs/Grants. Nur den Hinweis aus SPA-ADR 0017 zeigen. Keine zweite Liste in Brezel.
- [ ] Vor dem Containerbau mit einem kleinen Versuch klären: Wie erreicht ausschließlich der autorisierte
  Aufruf seinen Proxy? Wie erhält der Container einen einmaligen Schlüssel ohne dauerhafte OAuth-Daten?
  Isolation von lokalen Verwaltungsdiensten, Cluster und anderen Zugängen nachweisen. Bei fehlender Isolation
  keine Freigabe. Schnittstelle für Anfordern, Bereitmeldung, Freigabe und Widerruf festhalten.
- [ ] Vorlage `gitlab/.tailscale.gitlab-ci.yml`: Userspace, ephemerer Node, Tags, MagicDNS, SOCKS5,
  Healthcheck und echter Zieltest. Mit simulierter Uhr und Containerverwaltung Parallelstart, aktive
  Langzeitverbindungen, zehn Minuten Leerlauf, Absturz, Rotation und Widerruf testen.

### 2.2 Lokale Laufzeit · brezel

- [ ] Ein einfaches `bin/brezel serve` ermöglicht echte Zugänge ohne Schalter, Testprofil oder vorab
  gestarteten Tailscale-Dienst. Erst der erste Zugriff startet einen Container pro System und Zugang.
  Externe Proxys direkt verwenden. Keine Docker-Socket-Freigabe an App oder Worker.
- [ ] Als erste Variante die laufende Host-CLI in `tooling/brezel/commands/serve.ts` zur Steuerung prüfen.
  Nur fest vorgegebene Containerparameter erlauben. Interaktiven Start, Neustart, stop, teardown und
  verwaiste Container nach CLI-Abbruch berücksichtigen. Docker-Aufrufe in CLI-Tests simulieren.

### 2.3 Cluster · operator, runtime

- [ ] Isolierten Pod nach Operator-ADR 0018 anfordern und bereinigen. Keine pauschale Lockerung der
  NetworkPolicies. Gleiche fachliche Lebenszyklustests wie lokal mit simuliertem Kubernetes-Client.

**Abnahme:** Zwei gleichzeitige Verwendungen teilen einen Node. Ein zweiter Zugang bleibt isoliert. Eine
ruhende SSH-Sitzung überlebt die Leerlauffrist. Nach Schließen wird aufgeräumt. Bei Widerruf endet die Nutzung
sofort. Lokaler Standardstart und Cloud bieten dieselbe Bedienung.

## Phase 3 – MCP-Client und Agenten

**Stand 28.12.2026:** Verbindungen, signierter Katalog, Auswahl am Agenten und Beruf sowie die vier
Agentenwerkzeuge sind lokal integriert. Der Transport wurde über einen isolierten HTTP-Proxy gegen
`tooling/mcp-lab` geprüft (Dashboard lesen, ändern, erneut lesen, Sitzung schließen). Die Tests mit
simuliertem Transport prüfen unter anderem Entzug, reine Katalogsicht und einmalige Rückfragen.
Die untenstehenden Punkte bleiben bis zur jeweiligen vollständigen Abnahme offen. Ausstehend sind
insbesondere die Prüfung mit eingeschränkten Verwaltungsrollen, die Verwendungsübersicht, der gesamte
Ablauf über Chat und Tresor sowie der Test mit Home Assistant.

### 3.1 Verbindung und Katalog · api, spa, brezel/runtime

- [ ] MCP-Capability, Modul, Menü und Rollen ausliefern. Gemeinsame Identität: ohne Anmeldung, Bearer,
  API-Key-Header, Basic oder geheimer Endpunkt im Tresor. Netzwerkweg aus Phase 1 übernehmen.
- [ ] Streamable HTTP mit JSON und SSE-Antworten, Initialisierung, Versionsaushandlung, Sitzungsende,
  paginiertem `tools/list` und `tools/call` über aufgezeichnete Protokollbeispiele testen. Zeit- und
  Größenlimits, ungültige Antworten, Sitzungsverlust und unklare Schreibresultate ohne blindes Wiederholen.
- [ ] Katalog je Identität synchronisieren. Suche, Schema, Verwendung und Regeln in der Übersicht zeigen.
  Neue oder wesentlich geänderte Werkzeuge sperren, entfernte unaufrufbar machen. Keine automatische
  Freigabe durch Serverhinweise oder Wechsel des Endpunkts.

### 3.2 Zuweisung · api, spa, brezel/runtime

- [ ] `ProfessionsCapability` und `AgentProxyOwnerCapability`: Verbindung, Werkzeugauswahl und optional
  „Auch den restlichen Katalog sehen“. Direkte und geerbte Auswahl vereinigen, Schalter je Verbindung
  mit ODER verknüpfen. Herkunft und wirksame Grenzen im Tab „Fähigkeiten“ und im Beruf zeigen.
- [ ] `AgentToolGrantResolver` und `AgentToolResolver` einbeziehen. Alle vier Fälle aus API-ADR 0123,
  mehrere Berufe, Entzug, reine Katalogsicht und verborgene Details per direkter ID testen.
- [ ] Management-Agenten über die bestehenden Entity-Wege anlegen und bearbeiten lassen. Rollenfilter,
  Feldrechte, Begründung und geltende Freigaben auch im Setup prüfen. Keine eigene Delegationsberechtigung.
  Test: schreibgeschützte Zuweisung scheitert, erlaubte Fremdzuweisung funktioniert ohne Ausführungsrecht.
  Mit eingeschränkter Rolle eigene Entity und eigene Berufe gegen Selbstzuweisung prüfen.

### 3.3 Laufzeit · api, spa

- [ ] Kontext: sichtbare Verbindungen mit Kurztext und Anzahl → gefilterte Suche mit Status → gezielte
  Schemas → Aufruf. Auch reine Katalogsicht auffindbar machen. Prompt-Snapshots prüfen. Externe Texte als
  Daten behandeln. Subagenten auf die zulässigen konkreten Werkzeuge begrenzen.
- [ ] Unmittelbar vor Aufruf und nach Rückfragen Rechte, Identität, Schema und Parameter prüfen. Human Input
  an den konkreten Aufruf binden. Fehler und Aktivität ohne Geheimnisse darstellen.

**Abnahme:** Management-Agent sieht den ganzen Katalog und richtet einen anderen Agenten ein. Er kann selbst
kein Werkzeug ausführen. Der Zielagent liest ein Dashboard, benötigt zum Schreiben eine Rückfrage und darf
nicht löschen. Ein Schalterwechsel erweitert nur die Sicht. Automatisiert mit einem simulierten MCP-Server.

## Phase 4 – MCP-OAuth und persönliche Identitäten · api, spa, brezel/runtime

- [ ] Bestehenden OAuth-Ablauf um Discovery, PKCE, Ressourcenbindung und passende Client-Registrierung
  erweitern. Browser-Erreichbarkeit erklären. Discovery, Austausch und Refresh über den gewählten Weg prüfen.
- [ ] Persönliche Tresorverbindung je Agent. Getrennte Kataloge, Sessions und Tokens testen. Fehlende oder
  widerrufene Anmeldung führt zur Aufforderung, niemals zum Wechsel auf ein gemeinsames Konto.

## Optionale manuelle Entwicklungsumgebung (ab 1.2)

Ein separates Compose-Profil kann HTTP- und SOCKS5-Testproxy mit einem privaten Netz für HTTP, SSH und
später MCP verbinden. App und Worker dürfen die Ziele nicht direkt erreichen. Keine veröffentlichten
Proxy-Ports. Dieses Labor ist weder für `serve` noch für CI erforderlich. Ein echter Tailnet-Test verwendet
den normalen Start. Optional mit HA-MCP an einem gesicherten Testdashboard lesen, Änderung freigeben,
erneut auslesen und zurücksetzen. Kein spezieller Home-Assistant-Skill erforderlich.

## Further work

- Datenbankzugriff, Browserprofile und weitere Protokolle.
- MCP Resources, Prompts und isolierte stdio-MCP-Server in Sandboxes.
- Handeln im Namen des Auftraggebers.
- Brezel als MCP-Server ist ein eigenständiges späteres Vorhaben.
