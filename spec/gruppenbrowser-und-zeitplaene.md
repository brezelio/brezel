# Gruppenbrowser und Zeitpläne

Stand: 24.12.2026 · lokal implementiert, Abnahme offen · kein Rollout

Die Häkchen dokumentieren den Entwicklungsstand. Die Abnahmetests stehen separat unten.

- Gruppenprofil: `:native:group:<Aufnahme-ID>` bzw. eine zufällige Generation nach Reset. Die Aufnahme ist im System eindeutig. Persönliche Archivnamen bleiben unverändert.
- Case-Ergänzung: `case_approved` und `todo_assigned` mit freigegebener Entscheidung nutzen das persönliche Agentenprofil nur bei identischem menschlichem Freigebenden und privatem Empfänger. Keine Freigabe für Voruntersuchungen oder gewöhnliche Todos.
- Die Instanz-Buckets von Brownie und Oliverwich sind versioniert. Die Bereinigung entfernt alle Versionen und Löschmarkierungen des exakten Objekts, mit zweitem Durchlauf nach neun Stunden. Vor Auslieferung Löschrechte und Aufbewahrung prüfen.
- Lokal geprüft: 102 API-Tests, 41 SPA-Tests, vier Adaptertests. Camoufox mit zwei synthetischen Profilen: Testanmeldung in A, B leer, A nach Kaltstart angemeldet. Der lokale Adapter hat nur einen Browserplatz.
- Die aktiven Bestandsvarianten wurden lesend erhoben und mit synthetischen Daten geprüft: vier Zeitpläne mit Zeitzone Europe/Berlin, getrennter KI-Identität und stillen Antworten. Das fehlende Ziel wurde am geladenen Datensatz simuliert. Ein vollständiger Vergleich beider Modulversionen steht aus.
- Gruppenzeitpläne separat freigeben. Bei Entzug wird ein laufender Auftrag gestoppt; der Zeitplan wird beim nächsten fälligen Dispatch geprüft und gegebenenfalls pausiert.

## Ziel und Grenzen

Jeder Gruppenagent hat pro Gruppe genau ein eigenes dauerhaftes Browserprofil, sobald er dort erstmals
surft. Wer ihn in der Gruppe nutzen darf, kann ihn mit den dort angemeldeten Konten arbeiten lassen.
Marc und Sophie können parallel arbeiten und unabhängig angemeldet sein. Neue Mitglieder können bestehende
Anmeldungen über den jeweiligen Agenten mitnutzen. Es gibt keinen Aktivierungsschalter.

Persönliche Chats und persönliche Zeitpläne behalten ihre Profile. Es gibt kein allgemeines Gedächtnis über
andere Chats, Gruppen oder Anmeldungen. Ein Agent bekommt nur Auskunft über das gerade zulässige Profil.

**Vertrauensgrenze:** Die API schützt die Auswahl von Browser, Zugangsdaten und Live-Zugriff. Was der Agent
in einer öffentlichen Antwort zeigt, entscheidet er im Rahmen seiner bestehenden Rechte. Insbesondere bleibt
`browser_open_brezel` erlaubt. Ein Screenshot kann Informationen enthalten, die einzelne Gruppenmitglieder
selbst in Brezel nicht abrufen könnten. Dieses Risiko wird akzeptiert. Keine zusätzliche Rechteprüfung pro
Screenshot oder Betrachter. Die normalen Regeln für private Nachrichten, Anhänge und Geheimnisse bleiben in Kraft.

## 1. Verbindliche Zuordnung in der API

| Auslöser | Dauerhaftes Profil | Ergebnis |
| --- | --- | --- |
| Persönlicher Agentenchat, auch mehrere Themen | Agent × Benutzer | Privat |
| Persönlicher Zeitplan | Agent × menschlicher Ersteller | Bisheriger persönlicher Zeitplan-Chat |
| Eigener Proxy privat per @ in einer Gruppe | Eigener Proxy × Benutzer | Nur für diesen Benutzer |
| Aufgenommener Agent öffentlich in einer Gruppe | Agent × Gruppe | Gruppe |
| Expliziter Gruppenzeitplan (Phase 3) | Agent × Zielgruppe | Zielgruppe |
| Subagent, fremder Proxy, sonstiger automatischer Lauf ohne Freigabe | Kein Zugriff | Bestehende Regeln |

Alle Schlüssel gelten innerhalb eines Systems. Die Gruppe ist die stabile `chat_sessions.id` vom Typ `group`.
Umbenennen, Mitgliederwechsel, Themen oder ein anderer Fragesteller ändern sie nicht. Zwei Gruppen mit denselben
Mitgliedern bleiben getrennt. Sonstige Chattypen (z. B. Datensatz-Chats) behalten ihre bisherige Behandlung;
öffentliche Sichtbarkeit allein macht keinen Chat zur Gruppe.

- [x] Auftraggeber, ausführende Identität, Ziel und Profilinhaber getrennt halten. Die API ermittelt das Ziel
  aus autorisiertem Chat bzw. Zeitplan. Agent, Tool-Argumente, Freitext und Frontend dürfen kein Profil wählen.
  `acting_for_user_id` bestimmt niemals den Profilinhaber. Root-Lesezugriff allein erlaubt keine Browsersteuerung.
- [ ] Gruppenlauf beim Erstellen an Gruppe, konkrete Agentenaufnahme und auftraggebendes Mitglied binden.
  Mitgliedschaft, aktive Gruppe, Agentenidentität, aktuelle Aufnahme, Organigramm und Tool-Rechte beim Ausführen
  prüfen. Das gilt auch für Antworten, Reaktionen, Wiederaufnahme und verzögerte Jobs. Bei fehlender oder
  widersprüchlicher Zuordnung abbrechen. Nie aus einer fehlenden Gruppe auf ein persönliches Profil schließen.
- [x] Eigener Proxy: Eigentum und private Zustellung prüfen. Anfrage, Antwort, Tool-Details, Anhänge, Downloads,
  Screenshots und Übernahme bleiben privat. Gemischte Erwähnung mit öffentlichen Agenten weiterhin ablehnen.
  Maßgeblich sind `ChatMessagePoster` und `ChatAgentResponder`; die ältere Beschreibung in `group-chats.md`
  zur öffentlichen Proxy-Antwort ist überholt.
- [x] Eine gemeinsame Auflösung für `browser_profiles`, Öffnen, Folgebefehle, warme Sessions, Wiederherstellung
  und Live-Zugriff in `AgentBrowserSessionManager` verwenden. Derzeit prüft `allowsPersonalProfile()` nur den
  Auslöser `chat` bzw. den Ersteller eines Zeitplans. `AgentConversation` ist auch in Gruppen je Benutzer
  getrennt. Ihre ID eignet sich für die Zuordnung eines laufenden Browsers, nicht als Gruppenprofil-ID.
- [x] Persönliche Namen `:native:<user_id>`, Archivpfade, Schlüsselableitung und Identitäten unverändert lassen
  (API-ADR 0116). Für Gruppen einen getrennten Namen unter `:native:` verwenden, z. B.
  `:native:group:<session_id>:<chat_session_agents.id>`. Die ID der Aufnahme verhindert, dass Entfernen und
  erneutes Hinzufügen alte Zugänge wiederbeleben. Die stabile Agent-ID bleibt Teil des Profilschlüssels.
  Beim Zurücksetzen innerhalb derselben Aufnahme ebenfalls eine frische Archiv-ID verwenden. Keine Kopie
  früher in einer Gruppe verwendeter persönlicher Profile. Keine Änderung der Schlüssel für Bestandsdaten.

## 2. Gleichzeitige Nutzung und Übernahme

- [x] Bestehende Exklusivität des nativen Profils beibehalten, auch über getrennte Unterhaltungen, Worker und
  Zeitpläne hinweg. Bei laufender Aufgabe oder Übergabe erhält der zweite Lauf eine verständliche Belegt-Meldung.
  Kein Übernehmen des offenen Tabs, kein Beenden eines aktiven Pods, keine automatische Wiederholung unsicherer
  Aktionen. Nach Freigabe kann der nächste Lauf das gespeicherte Profil in einer eigenen Sitzung öffnen.
- [x] Beim Wechsel des Auftraggebers keine alten Refs, offenen Formulare, Datei-Dialoge oder Live-Handles
  weiterreichen. Persistierte Website-Daten und serverseitig gespeicherte Entwürfe können gruppenweit sichtbar
  bleiben. Andere Agenten derselben Gruppe dürfen parallel in ihren eigenen Profilen arbeiten.
- [x] Eine Übernahme ist immer einer konkreten Person zugeordnet: im Chat dem Fragesteller, beim Gruppenzeitplan
  dem berechtigten Ersteller. Nur diese Person darf Live-Bilder, Eingaben, Upload und Fortsetzen nutzen.
  Vor jedem Zugriff Lauf, aktuelle Berechtigung und Zuordnung prüfen. Ein alter Link oder ein offener Tab
  verleiht keine Rechte. Nach Pod-Verlust bleibt die explizite Wiederaufnahme erforderlich.
- [x] `browser_open_brezel` bleibt flüchtig, laufgebunden und mit bisheriger Ausführungsidentität verfügbar.
  Keine Übernahme seiner Tokens ins Gruppenprofil. Beim Wechsel zurück zum externen Browser das richtige Profil
  erneut bestimmen. Ein öffentlicher Screenshot ist keine Freigabe für die interaktive Browsersteuerung.

## 3. Hinweise, Bestätigungen und Vault

- [ ] Vor jeder Übernahme eines Gruppenprofils den Hinweis **in der Übergabenachricht des Agenten** sichtbar
  ergänzen. Die API liefert Typ, Gruppe und Agent verbindlich mit; die SPA zeigt den Hinweis vor der ersten
  Eingabe und kennzeichnet den Browser während der Übernahme. Keine Login-Erkennung nötig. Keine zusätzliche
  Bestätigung pro Seite. Beim privaten Proxy persönliche Kennzeichnung ohne Gruppenwarnung.

  > Gemeinsamer Browser von Marc in „Marketing“. Wenn du dich hier anmeldest, können auch andere und künftige
  > Gruppenmitglieder dieses Konto über Marc nutzen. Verwende nur Konten, die du mit der Gruppe teilen darfst.

- [x] `ChatGroupPanel.vue`: Beim Hinzufügen von Personen nur dann einen allgemeinen Hinweis anzeigen, wenn
  mindestens eine Person ausgewählt ist und die Gruppe nach der Auswahl mindestens einen aufgenommenen Agenten
  enthält. Auch gemeinsame Auswahl berücksichtigen. Kein Hinweis bei reiner Agentenauswahl oder allein wegen
  eines privaten Proxys. Keine Liste von Logins.

  > Neue Mitglieder können die Agenten dieser Gruppe im Gruppenkontext nutzen, soweit sie dazu berechtigt sind.

- [ ] Derzeit bestätigt nur der eigene Austritt per Popconfirm. Vor `users_remove` und `agents_remove` jeweils
  eine Bestätigung einbauen. Abbrechen sendet keine Änderung. Beispiele:
  - „Max aus der Gruppe entfernen?“
  - „Marc aus der Gruppe entfernen? Sein Browserprofil für diese Gruppe wird einschließlich aller Anmeldungen gelöscht.“

  Nur die Löschung des Gruppenbrowserprofils zusagen. Nachrichten und der bisherige Gruppenverlauf bleiben
  erhalten. Hinweise und Aktionen auch mobil, per Tastatur und in allen unterstützten Sprachen prüfen.
- [x] Vault: Persönliche Berechtigungen allein reichen für das Befüllen eines Gruppenbrowsers nicht aus.
  Eine zur Freigabe berechtigte Person muss das konkrete Secret für diese Gruppe und diesen Agenten ausdrücklich
  freigeben. Dabei die dauerhafte Wirkung der Anmeldung erklären. Vorhandene Rechte bleiben Voraussetzung.
  Bei `request_secret_access` und nochmals vor Einlösung in `BrowserFillSecretTool`/Broker Ziel, Aufnahme,
  Operation (`browser`, `totp`), Lauf und Widerruf prüfen. Keine Wiederverwendung privater Handles.
  Solange diese Freigabe nicht sicher abbildbar ist, automatisches Befüllen dort ablehnen; manuelle Übernahme bleibt möglich.
- [x] Widerruf sperrt neue Secret-Nutzung. Eine bereits angemeldete Website bleibt ggf. angemeldet. Darauf
  hinweisen und Gruppenadmins das Zurücksetzen genau dieses Profils mit Bestätigung ermöglichen. Zurücksetzen
  widerruft auch zugehörige Freigaben. Externe Sitzungen kann der Kontoinhaber beim Anbieter widerrufen.

## 4. Entzug und Löschung

| Ereignis | Wirkung |
| --- | --- |
| Person entfernt oder ausgetreten | Zugriff dieser Person sofort sperren, Übernahme beenden und ihre offenen Gruppenaufträge stoppen. Gruppenprofil und persönliche Profile bleiben. |
| Agent entfernt | Zugriff sofort sperren, betroffene Läufe beenden, zugehörige Gruppenfreigaben entziehen und nur sein Gruppenprofil löschen. |
| Agent erneut aufgenommen | Neuer Eintrag, leeres Profil, keine alten Freigaben, Jobs oder Zeitpläne automatisch reaktivieren. |
| Letzte Person verlässt Gruppe / Gruppe gelöscht | Gruppe sperren und alle Gruppenprofile wie bei Agentenentfernung löschen. `ChatGroups::leave()` archiviert heute die leere Gruppe. |

- [x] Entzug in `ChatGroups::change()` und `leave()` sowie bei Löschung außerhalb des Panels berücksichtigen.
  Bislang entfernt `change()` die Aufnahme direkt. Vorher betroffene IDs sichern und den Löschauftrag dauerhaft
  mit der Änderung erfassen. Bei Rollback keine Löschung. Nach erfolgreicher Änderung ohne Aufbewahrungsfrist
  bereinigen. Laufende externe Aktionen lassen sich nicht garantiert zurückholen.
- [ ] Cache, Übernahmen und alle zugehörigen Pods berücksichtigen. Erst alte Schreibzugriffe und ausstehende
  Speicherwiederholungen beenden, dann Archiv und Profildatensatz löschen. Ein verspäteter Upload darf das
  Archiv nicht wiederherstellen. Bei Fehlern Zugriff gesperrt lassen, Löschung erneut versuchen und Fehler
  sichtbar machen. Wiederholungen dürfen nur die alte Profilgeneration treffen. Versionierung und Aufbewahrung
  des Speichers vor Auslieferung prüfen. Kein Versprechen über Löschung beim externen Dienst.

## 5. Gruppenzeitpläne als separate Erweiterung

**Kompatibilitätsregel:** Bestehende Zeitpläne bleiben persönlich. Keine automatische Ableitung aus dem Chat,
in dem der Auftrag formuliert wurde. Kein Umschreiben bestehender Datensätze, Konversationen oder Profilarchive.

- [x] Ohne konfiguriertes Zielfeld bzw. bei bisher leerem Ziel bleibt der bestehende Pfad über `createdBy`,
  `DispatchDueAgentSchedules`, `AutomaticAgentRunDispatcher` und `ExecuteAutomaticAgentRun` vollständig erhalten.
  Das gilt auch für neue persönliche Zeitpläne. Keine Änderung an Agent, `actAsRecipient`, Triggerreferenz,
  Deduplizierung, Thread, Zeitzone, nächster Ausführung, Erinnerung, `quiet_replies` oder privater Zustellung.
  Der persönliche Profilzugriff setzt wie in API `e8876991f` einen bestätigten menschlichen Ersteller voraus.
  Ältere bereits gestartete Läufe ohne Nachweis erhalten keine nachträgliche Profilfreigabe.
- [x] Nur durch explizite Auswahl „Ergebnisse an Gruppe …“ einen Gruppenzeitplan erstellen. Ziel und konkrete
  Agentenaufnahme dauerhaft festhalten. Gelöschte oder unzulässige Ziele bleiben als ungültiges Gruppenziel
  erkennbar, auch wenn eine Relation geleert wird. Niemals auf persönliche Zustellung zurückfallen.
  Für einen Zielwechsel einen neuen Zeitplan anlegen; keine Übertragung früherer privater Ergebnisse über
  `ScheduledRunMemory`. Den bisherigen Zeitplan nur auf ausdrücklichen Wunsch beenden.
- [ ] Ersteller muss Mitglied sein und den aufgenommenen Agenten nutzen dürfen. Bestehende Verwaltungsrechte
  (Ersteller/Root, ADR 0057) beibehalten. Keine Rechteerweiterung durch Gruppenmitgliedschaft. Vor Dispatch,
  Ausführung, Wiederaufnahme und Veröffentlichung erneut prüfen. Bei Entzug pausieren, Ersteller soweit zulässig
  privat informieren, keine Details in fremde Chats senden. Neue Beauftragung durch ein berechtigtes Mitglied.
- [x] Gruppenresultat genau einmal in die Zielgruppe stellen. Interne Auftragsnachricht, technische Fehlerdetails,
  persönliche Freigaben und Live-Zugriff nicht öffentlich übernehmen. Für stille Erfolge keine Pushes oder neuen
  Ungelesen-Markierungen; bestehende ungelesene Nachrichten anderer Mitglieder unangetastet lassen. Fehler und
  Blockaden gemäß API `893d4690d` melden. Bei `completed` bleibt die fachliche Bewertung Aufgabe des Agenten.
- [x] Modul und Capability optional erweitern. Zeitplanverwaltung, `ManageAgentSchedulesTool`, Übersicht,
  Layouts, Rollen, Übersetzungen und generierte Typen prüfen. Runtime-Template und lokales Brezel-System synchron
  halten. Keine Pflichtfelder für Bestandsinstanzen. API muss vor und nach Bakery-Update funktionieren.

## 6. Reihenfolge und Abnahme

1. **API und Browser:** Zuordnung, Exklusivität, Entzug, Löschung und Sperre unfreigegebener Secrets entwickeln.
   Gegen echte Browser mit synthetischen Konten prüfen. Operator nur ändern, falls Pod- und Speicherbereinigung
   das erfordern. ADR 0116 aktualisieren.
2. **SPA und Freigaben:** Hinweise, Bestätigungen, private Übernahme, Reset und explizite Vault-Freigabe.
   Gruppenübernahmen erst mit wirksamer Warnung und Zugriffsschutz verfügbar machen. Ältere Clients dürfen
   die Warnung nicht umgehen. Keine persönliche Ersatzsession bei gemischten Versionsständen.
3. **Zeitpläne:** Erst nach Abnahme der Gruppenbrowser separat liefern. Bis dahin bleibt jeder Zeitplan persönlich.

### Regressionstests und Freigabekriterien

- [ ] Matrix aus Abschnitt 1 mit zwei Personen, zwei Gruppen, zwei Agenten und einem Proxy testen. Profil-ID,
  Sichtbarkeit und Zugriff prüfen, einschließlich umbenannter Gruppe, neuer Mitglieder und fremder Proxy-Anfrage.
- [ ] Gleichzeitiger Chat und Cron, Übernahme, Pod-Neustart, Rollenentzug, entfernte Mitglieder mit offenem
  Browser sowie Entfernen und sofortiges Wiederaufnehmen eines Agenten testen. Speicherfehler und verspäteten
  Upload simulieren. Kein altes Archiv erreichbar; andere Profile unverändert.
- [ ] Vault-Freigabe, fehlende Freigabe, falsches Ziel, TOTP, Widerruf und private Handles prüfen. Interner
  Brezel-Browser bleibt funktionsfähig, Tokens werden am Laufende widerrufen.
- [ ] SPA: beide Entfernungen bestätigen und abbrechen, Hinweise mit und ohne Agenten, privater Proxy,
  Übergabe auf Mobilgerät und Desktop. Nur die angefragte Person kann steuern.
- [ ] **Oliverwich und Brownie:** vor Freigabe anonymisierte Bestandsfälle nachbilden. Für Brownie insbesondere
  Marc mit drei persönlichen Zeitplänen, abweichender Ausführungsidentität und `quiet_replies`. Für Oliverwich
  die tatsächlichen Varianten vorab lesend erheben. Mit altem und erweitertem Modul identische persönliche
  Profil-ID, Ziel-Chat, Laufrechte, Takt, Erinnerung und Benachrichtigung prüfen. Keine produktiven Aktionen auslösen.
- [x] `AgentBrowserTest`, `AgentScheduleDispatchTest`, Prompt-Snapshots, Gruppen-, Vault- und SPA-Tests ergänzen.
  Negativfälle: ungültiges Gruppenziel, verspätete Jobs, erneute Aufnahme, doppelte Zustellung, private Historie.
- [ ] Vor Rollback auf eine API ohne Gruppenziele Gruppenzeitpläne pausieren und betroffene Jobs stoppen.
  Alte Worker dürfen Gruppenaufträge nie als persönliche Aufträge ausführen. Auch beim Browser-Rollback alte
  Worker mit rein benutzerbezogener Profilwahl von Gruppenläufen fernhalten.
