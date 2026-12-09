# Bert-Probleme Dezember 2026: Analyse, Ursachen, Stand

Stand: 09.12.2026. Zeiten in UTC, sofern nicht anders angegeben.

## Ausgangslage

- Agenten antworten oft mit „Ich bin gerade ins Stolpern geraten …“ oder „Hoppla …“. Manche hängen etwa 30 Minuten oder bei Wiederholung stundenlang.
- LiteLLM zeigt vom 03.12. bis 09.12. 1.682 von 6.498 Requests als fehlgeschlagen. Bei `brezel-mid` liegt die Quote bei fast 50 %. Das CPA-Gateway meldet dagegen 99,8 % Erfolg.
- Reports in der Console: 40, 41, 43, 45, 46, 47, 48.
- Mail von Sven (branchenseo, `email.md`): Seit fast 3 Stunden scheitert Bert an einer Rollenänderung. Außerdem endet alles aus der Buchhaltung mit „The delegating run ended before this subagent started.“

## Ergebnis in einem Satz

Die LiteLLM-Fehler waren ein Budget-Thema einer einzelnen Instanz. Die Hänger hatten eine andere Ursache: Eine aufgestaute Operator-Query hat die gemeinsame Runtime-DB blockiert. Dadurch liefen Preview-Migrationen bis in den 30-Minuten-Timeout, und ein Verbindungs-Leck hat danach den Worker vergiftet.

---

## 1. LiteLLM: 50 % Fehler bei `brezel-mid`

**Befund (belegt über LiteLLM-Spend-Logs, Instanz-DB und Console-Ledger)**
- Alle 1.684 Fehler in den 7 Tagen sind `422 BudgetExceededError` für den Key `bc-branchenseo`. Dazu kommt ein einzelner `ReadError`. Davon entfallen 1.178 auf mid, 500 auf small und 5 auf large.
- Die Fehler liegen ausschließlich zwischen dem 06.12. 16:00 und dem 07.12. 15:41. Danach gab es keinen einzigen mehr.
- Das CPA-Gateway hat diese Requests nie gesehen, weil LiteLLM sie vorher ablehnt. Daher die 99,8 % dort.
- Der Credit-Sync zwischen Console und Operator ist **nicht** kaputt. Laut Ledger:
  - 05.12.: Trial mit 500 Credits (3,85 $).
  - 07.12.: Adjustment über 10.000 Credits („credits für sven“). `SyncAiUsage` hat das innerhalb weniger Minuten ins Key-Limit übernommen; heute stehen dort 80,81 $.

**Ursache der Request-Flut:** Bei leerem Budget hat der Signal-Batch (`signal-case-builder`, Mid-Tier) etwa alle 6 s einen neuen Batch gestartet. `ProcessSignalBatch` hatte `tries=120` und keinen Backoff. Jeder Versuch hat eine neue Chat-Session angelegt; in branchenseo entstanden so 1.197 Sessions mit 2.395 Fehlermeldungen. Parallel ist die Klassifizierung (small) gescheitert.

- [x] Ursache gefunden
- [x] Fix: Hintergrundarbeit pausiert, solange das Kontingent leer ist (api `5e5ef59fb`)
- [ ] Die 1.197 Fehler-Sessions der Signal-Batches in branchenseo aufräumen (nur Altlast, optional)

## 2. Hänger und „Stolpern“ beim Preview-Provisioning (Reports 45–48, Mail branchenseo)

**Befund**
- Fehlgeschlagene Runs dauern fast immer etwa 30 Minuten: 29:44 bis 30:24, gemessen sechsmal in fricken und branchenseo.
- Das Draft-Log bleibt jedes Mal bei „Migrating temporary system database.“ hängen, bis das Job-Timeout von 1800 s greift. Bis zum 07.12. dauerte die Migration 3–7 Minuten, am 08.12. 15 Minuten, danach immer mehr als 26 Minuten.
- Auf der gemeinsamen Runtime-DB (`runtime-db-0`, ein MariaDB-Server für alle Instanzen, `max_connections=300`) waren **294 Verbindungen von `brezel_operator`** belegt. Sie hingen in „Opening tables“ auf `SELECT SUM(DATA_LENGTH+INDEX_LENGTH) FROM information_schema.TABLES WHERE TABLE_SCHEMA LIKE 'brt\_<ns>\_%'`, die älteste seit 7,7 h.
- Dazu: CPU-Request 50m, 6 × OOMKilled (Limit 1536Mi), Buffer Pool 128M, 5,5 Mio. `Opened_tables` in 26 h.

**Ursachenkette**
1. Die Größenmessung des Operators (`runtimedb.Usage`) liest `information_schema.TABLES`. MariaDB öffnet dafür jede Tabelle, bei fricken allein etwa 10.000.
2. Der Go-Client bricht nach 30 s ab, der Server rechnet aber weiter. Gelingt eine Messung nicht, startet sie bei jedem Reconcile neu. So stauen sich Zombie-Queries auf.
3. Migrationen der Preview-DBs warten in „Opening tables“ und laufen in das 30-Minuten-Timeout des Chat-Jobs, weil Previews inline im Worker gebaut werden (ADR 0049).
4. Danach ist der Worker vergiftet (siehe Punkt 3). Die nächste Cache-Abfrage, etwa `agent-stop:run:…`, scheitert mit `Table 'brt_….cache' doesn't exist`, und der Nutzer sieht „Stolpern“.
5. Der Agent versucht es mit `force_rebuild` erneut, wieder 30 Minuten. Das war die Schleife in Report 48 und in Svens Mail.

- [x] Ursache gefunden
- [x] Sofortmaßnahme: 295 Zombie-Queries per `KILL QUERY` beendet. Am 09.12. gegen 13:30 erledigt, danach war nur noch eine idle Verbindung übrig.
- [x] Operator-Fix: Messung über `INNODB_SYS_TABLESPACES` (öffnet keine Tabellen) plus `max_statement_time=20` → operator!26 (gepusht, nicht gemergt)
- [x] gitops: CPU 500m, Memory 2Gi/3Gi, Buffer Pool 512M, `GRANT PROCESS` für den Operator → gitops!157 (gepusht, nicht gemergt)
- [x] Auf prod `GRANT PROCESS ON *.* TO 'brezel_operator'@'%';` ausgeführt (09.12.). Die neue Messung läuft als `brezel_operator` (fricken: 1,82 GB). `init.sh` greift nur auf leeren Volumes; eine automatische Lösung per `postStart`-Hook wurde bewusst nicht umgesetzt.
- [ ] Reihenfolge beim Rollout: gitops!157 → operator!26
- [x] Stand 10.12.: Keine aufgestauten Operator-Queries mehr (nur eine idle Verbindung)
- [ ] Nach dem Rollout prüfen, dass `kubectl top` für runtime-db plausibel ist und in der Processlist keine Operator-Queries hängen
- [ ] Fehlgeschlagene Messungen ebenfalls drosseln. `measuredAt` wird nur bei Erfolg gesetzt; dafür bräuchte es ein eigenes Status-Feld.
- [ ] Offen und unklar: Warum dauert eine Preview-Migration ohne Last 3–7 Minuten? Nach dem Fix messen.

## 3. Verbindungs-Leck nach dem Wechsel auf ein Runtime-System

**Befund:** Nach dem Provisioning liefen `cache`, `cache_locks`, `jobs` und `failed_jobs` des Workers gegen die `brt_`-DB, obwohl die Config auf `bc_<instanz>` zeigte. Beispiele aus dem Worker-Log fricken vom 09.12. 08:10: `brt_fricken_….cache` und `….cache_locks` existieren nicht; `insert into jobs` scheitert an der fehlenden Spalte `workflow_identifier`.

**Ursache:** `SystemConnectionResolver::applyForSystem()` meldet die Verbindung per `DB::purge()` nur beim `DatabaseManager` ab. Wer das Objekt noch hält, etwa der Cache-Store von `CacheManager` oder die Queue, verbindet sich beim nächsten Zugriff über den Reconnector mit der *gerade aktiven* Config neu und behält diese PDO über alle späteren Wechsel. Zusätzlich hat `SystemMigrationRunner::runForSystems()` den Kontext am Ende geleert, statt das vorherige System wiederherzustellen.

- [x] Ursache gefunden, mit einem Regressionstest reproduziert, der vor dem Fix scheitert
- [x] Fix: Abgemeldete Verbindungen werden bei jedem Wechsel getrennt (`WeakMap`), und die Migration stellt das vorherige System wieder her (api `c6822d377`)
- [x] Geprüft: kein Konflikt mit dem 3-Way-Merge. `SystemDraftRebaseService` und `BakeryJsonMerger` arbeiten nur auf Dateien, ohne Migrationen oder Kontextwechsel.

## 4. Budget leer: Meldung an den Nutzer und Fortsetzen nach dem Aufladen

**Anforderung:** Für den Nutzer muss klar sein, dass das Kontingent leer ist und auch Hintergrundarbeit ruht. Er soll sich an die Instanz-Administration wenden. Es darf kein Console- oder Brezel-Cloud-Link erscheinen. Nach dem Aufladen muss es sauber weitergehen.

- [x] Generischer Text `agent_errors.quota` (de/en) mit Hinweis auf die Administration und „weiter“. Das Anhängen von `AI_CREDITS_URL` an die Meldung entfällt; die Budget-Seite verlinkt weiterhin darauf.
- [x] Hintergrund-Pause (`AiCreditsExhausted::pauseBackground()` / `backgroundPaused()`): Sie endet, sobald `/key/info` wieder Guthaben meldet, spätestens nach 10 Minuten.
- [x] Signal-Batch: kein Retry-Sturm mehr, keine neue Session pro Versuch. Die Signale bleiben `accepted` und laufen nach dem Aufladen automatisch weiter.
- [x] Klassifizierung: Bei einem Budget-Fehler bleibt das Signal auf `pending_classification`, statt dauerhaft `classification_failed` zu werden.
- [x] Chat: Ein „weiter“ nach dem Aufladen setzt dort an, wo der Run stand. Das deckte `recordFailedTurn` bereits ab; die Meldung weist jetzt darauf hin.
- [ ] Altlast hakagmbh: 371 Signale stehen dauerhaft auf `classification_failed` mit Budget-Fehler. Sie lassen sich über den bestehenden Retry (`SignalClassificationRetryService`) wieder anstoßen; das wurde noch nicht ausgeführt.
- [ ] Geplante Runs (`ExecuteAutomaticAgentRun`) bei leerem Kontingent: Jede fällige Ausführung meldet sich einmal mit dem Quota-Text. Bewusst nicht pausiert; neu bewerten, falls das zu laut wird.

## 5. Signal-Batch hängt bei offener Klassifizierung (D)

**Befund:** In branchenseo standen 154 Signale seit dem Budget-Ausfall auf `pending_classification`. `ProcessSignalBatch` hat per `release(5)` darauf gewartet und ist nach 120 Versuchen gescheitert (`MaxAttemptsExceeded`, Dauerspam im Log). **Seit dem 07.12. 15:38 wurde dort kein Signal mehr verarbeitet**; 64 Signale warten auf `accepted`.

- [x] Ursache gefunden
- [x] Fix: Offene Klassifizierungen werden neu angestoßen (`ShouldBeUnique` verhindert Duplikate), der Batch kehrt zurück und der nächste Schedule-Lauf macht weiter. `tries=1` (api `0b4dd465b`).
- [ ] Nach dem Rollout prüfen, dass die 154 + 64 Signale in branchenseo abgearbeitet werden

## 6. Reports enthielten zu wenig für die Diagnose (C)

**Befund:** Die eigentliche Exception stand nur in `chat_messages.meta.error` der Instanz, im Report fehlte sie. Fehler-Antworten tragen keine `agent_run_id`, daher meldete der Report `linked_run_not_available` (Report 45). Fehlgeschlagene frühere Runs der Session fehlten ganz.

- [x] Der Report enthält `conversation[].error`, nutzt notfalls den letzten Run der Session (`run_link: session`) und führt mit `session_runs` die letzten Runs mit Status, Dauer, Fehler und Fehlercode auf (api `382650c05`).
- [ ] Prüfen, ob die automatische Analyse in der Console die neuen Felder nutzt (`schema_version` bleibt 1, die Felder sind rein additiv)

## 7. Runtime-DB läuft voll

**Befund:** Das Volume `data-runtime-db-0` war zu 97 % belegt (9,4 von 9,8 G, davon etwa 8,1 GiB `brt_*`). fricken hatte 69 Runtime-Systeme bzw. 2,1 GB, die meisten von längst übernommenen Drafts.

**Ursache:** Der Pruner `brezel:authoring:prune-runtime` (stündlich, ADR 0093) ist erst ab `dev-4.0.0-feat-ai.138` enthalten. Die Instanzen liefen bis zum heutigen Rollout von `.141` auf `.133`.

- [x] Geprüft, dass der Pruner nichts Falsches löscht. Dry-Run fricken: 61 von 69 würden entfernt (42 `draft_applied`, 18 `outdated_baseline`, 1 `draft_deleted`, gegengeprüft). Die Umgebungen aller offenen Drafts bleiben, ebenso alles, was jünger als 2 h ist. Bei branchenseo ist er um 14:00 korrekt gelaufen.
- [x] Nach den Pruner-Läufen ist das Volume am 10.12. von 97 % auf 23 % (2,2 von 9,8 G) gefallen. Eine Vergrößerung ist vorerst nicht nötig.
- [ ] Quotas vs. Volume: Fünf Team-Instanzen mit je 2 GiB Quota sind schon mehr als 10 GiB Volume
- [ ] Nach dem Operator-Rollout misst `ALLOCATED_SIZE` etwa 2,3–2,5× mehr als bisher. Ohne Aufräumen würde fricken gesperrt (2065 MiB bei 2 GiB Quota). Mit dem Pruner sollte sich das erledigen; nachprüfen.

## 8. Weitere Funde aus den Reports (noch nicht bearbeitet)

- [ ] **Report 43:** Es ist **keine Nachricht verloren gegangen**, belegt über die DB von nrg24gmbh.
  - Ein wartender Run bekam das Lock eine Sekunde nach Berts Rückfrage und legte dabei seine Nachrichtenliste fest. Das „Ja“ des Nutzers landete korrekt im Folge-Run und wurde um 21:12:33 beantwortet.
  - Der laufende Run schickte vorher noch eine überholte Antwort, die dieselbe Frage erneut stellte. Der Report wurde mitten im Folge-Run erstellt, deshalb fehlt er darin.
  - Mögliche Verbesserung: Eine reine Textantwort verwerfen, wenn inzwischen neue Nachrichten da sind, und alles zusammen neu beantworten. Vorher klären, ob verworfene Antworten im Agenten-Gedächtnis bleiben. Geplant nach 41.
- [ ] **Report 46 (Nebenthema):** `create_case` wird abgelehnt („Use system authoring instead of creating a case.“). Der Agent behauptet trotzdem, er habe den Blocker festgehalten. Eine Eskalation bei Infrastrukturfehlern ist so nicht möglich. Das Hauptproblem von 46 ist gelöst (Punkt 2).
- [ ] **Report 46–48:** Der Hinweis `"Fix the draft, then preview.provision again."` lenkt bei Infrastrukturfehlern in eine Reparaturschleife am Draft (hoher Tokenverbrauch laut Nutzer).
- [ ] **Reports 40/41/46/47:** Der Agent macht unbelegte Zustandsaussagen. Beispiele: „live“ ohne Prüfung (40), „falscher Dateispeicher“ als Tatsache (41), ein Exception-Zitat ohne Quelle (47).
- [x] **Report 41:** Der PDF-Workflow lässt sich in Business-Workflow-Tests nicht testen.
  - **Ursache:** `http: blocked` war als `Http::fake()` umgesetzt. Damit bekommt jeder Request ein leeres HTTP 200, auch der Export-Service. `action/convert` speicherte den leeren Inhalt als File-Entity ohne Datei, und `viewFile` bekam 404.
  - **Zweiter Fehler** (erwartet 0 Dateien, gefunden 1): Alle Fälle einer Suite teilten sich eine Transaktion.
  - **Fixes (api):**
    - `24b7cb632`: Der Export-Service rendert in Tests echt.
    - `338865765`: Ein leerer Export scheitert mit klarer Meldung statt eine Phantom-Datei anzulegen.
    - `cc2ea32ed`: Jeder Testfall läuft in einem eigenen Savepoint.
  - [ ] Nach dem Rollout die Tests von Draft `a3620675` bei fricken erneut laufen lassen.
  - **Dateiname `Angebot-${offer.offer_number}.pdf`:**
    - Die Syntax wird von `expressionRegex` zwar angenommen, in der Preview kam aber `Angebot-.pdf` heraus. Die genaue Ursache wurde nicht weiter verfolgt.
    - Lösung über die Leitlinien: zusammengesetzte Texte mit `op/recipe` bilden und nur die Variable übergeben. Steht jetzt im System-Authoring-Prompt (api `7ad03a835`).
  - Nebenthema, offen: Ohne grüne Tests ist die Veröffentlichung blockiert, ein Ausweg fehlt.
- [x] **System-Authoring-Prompt:** Die Brezel-Semantik aus der `AGENTS.md` ist ergänzt (Module und Felder, Typwechsel als Migration, Recipes, die drei Workflow-Slots mit ihrer Syntax, Buttons, Webhooks und Async).
  - Budget 10.000 → 14.000 Zeichen.
  - Standard-Skills haben ein eigenes Tool-Output-Limit von 20.000 Zeichen statt 12.000, damit sie nicht abgeschnitten werden (api `7ad03a835`).
  - [ ] Weitere Punkte nachziehen, sobald sie in der `AGENTS.md` landen.
- [ ] **Report 40:** Ein entfernter Menüeintrag „Übersicht“ kommt nach einem späteren Apply zurück. Vermutete Ursache: Der richtige 3-Way-Merge (Live-Änderungen und Draft-Änderungen zusammenführen) ist noch nicht fertig implementiert.
- [x] **Grafik 3 der Mail („delegating run ended before this subagent started“):** Folgefehler. Der Eltern-Run ist an Punkt 2/3 gescheitert, bevor der Subagent starten konnte.
- [ ] Prüfen, ob verwaiste Subagenten dem Nutzer verständlich gemeldet werden; derzeit erscheint nur der technische Text.
- [ ] Nur gesehen, nicht untersucht: IMAP-Fehler in branchenseo (Login schlägt fehl, DNS `imap.branchen-seo.de` nicht auflösbar) und `file_get_contents(...)` scheitert bei Belegen in der Buchhaltung (Thumbnails)

## Reports: Stand nach Push und Rollout

| Report | Status |
|---|---|
| 45 | gelöst (Runtime-DB-Blockade, Worker-Leck A, Report C) |
| 46 | gelöst (gleiche Ursache); Nebenthema `create_case` offen |
| 47 | gelöst (gleiche Ursache, A) |
| 48 + Mail Sven | gelöst (gleiche Ursache; Buchhaltungs-Subagent war ein Folgefehler) |
| 41 | gelöst (Export in Tests, leerer Export als Fehler, Isolation pro Testfall) |
| 43 | kein Datenverlust; Verbesserung „überholte Antwort verwerfen“ offen |
| 40 | offen, hängt am 3-Way-Merge |

## Commits und MRs

| Repo | Stand | Inhalt |
|---|---|---|
| api `feat/ai` | `d8a002149` lokal, nicht gepusht | fix(system): keine Verbindung bleibt nach einem Wechsel auf der alten DB |
| api `feat/ai` | `1a4a37b9a` lokal, nicht gepusht | fix(ai): Hintergrundarbeit pausiert bei leerem Kontingent |
| api `feat/ai` | `145eecdb7` lokal, nicht gepusht | fix(signals): verlorene Klassifizierungen neu starten statt warten |
| api `feat/ai` | `5c29dba86` lokal, nicht gepusht | feat(agents): Report enthält technischen Fehler und Runs der Session |
| api `feat/ai` | `24b7cb632` lokal, nicht gepusht | fix(workflow-tests): Export-Service rendert in Tests |
| api `feat/ai` | `7ad03a835` lokal, nicht gepusht | feat(agents): System-Authoring-Regeln aus AGENTS.md, eigenes Skill-Limit |
| api `feat/ai` | `338865765` lokal, nicht gepusht | fix(workflow): leerer Export scheitert statt leerer Datei |
| api `feat/ai` | `cc2ea32ed` lokal, nicht gepusht | fix(workflow-tests): jeder Testfall startet mit denselben Daten |
| operator | MR !26, gepusht | fix(runtimedb): Messung ohne Tabellen-Öffnen |
| gitops | MR !157, gepusht | fix(runtime-db): Ressourcen und `GRANT PROCESS` |

Hinweis: Die Operator- und gitops-MRs wurden gepusht, bevor die Regel „erst nach Freigabe pushen“ galt.

## Verifikation

- [x] Neue und betroffene Tests grün: System (228), Signals (150), AI/Chat/Budget (185), AgentDiagnostics (6)
- [x] Volle api-Suite lokal: Alle verbleibenden Fehler treten auch ohne die Commits auf (`16739a318`). Ursachen sind Tabellenreste eines abgebrochenen Laufs, `qpdf`, Runtime-DB-Config, CSRF und Supervisor. Einzige echte Folge war `GenerateImageToolTest` (Quota-Text), angepasst im Fix-B-Commit.
- [x] Seit dem Fix für 41 laufen lokal System, Workflow und Business-Workflow-Tests grün (398 Tests).
- [ ] CI auf den gepushten Commits
- [ ] Nach dem Release: Preview in fricken neu bauen lassen. Erwartung: Migration in Minuten, der Chat bleibt danach funktionsfähig.
