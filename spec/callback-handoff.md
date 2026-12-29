# Auf freie Tool-Kapazität warten

Ziel: In allen Run-Arten einschließlich Subagenten kann ein Agent bei einem Engpass weiterarbeiten, abbrechen oder denselben Run pausieren und bei freier Kapazität fortsetzen. Zuerst Browser und Shell-Sandbox.

## Anlass

Brownie, 28.12.2026 (MEZ): Ein Chat endete um 21:07, sein Browser blieb warm. Der Kommentar-Zeitplan erhielt um 21:15:42 und :49 `quota_exhausted`. Um :53 räumte der Sandbox-Dienst den Browser auf. Die API wartet beim Löschen 30 Sekunden. Kurze Freigabeverzögerungen zuerst intern abfangen.

## Vereinbartes Verhalten

- Nur eindeutig vor Ausführung blockierte Aktionen sind wartbar. Keine automatische Wiederholung unsicherer Schreibaktionen. Aktive Browserübergaben schützen. Nach kurzem internem Freigabeversuch den Grund nennen, soweit bekannt, und ein undurchsichtiges, an Run und Ressource gebundenes `wait_token` liefern. Keine fremden Run- oder Profildaten offenlegen.
- Der Agent entscheidet und erklärt dem Nutzer sichtbar, worauf und warum er wartet. Die Anmeldung sichert den Platz sofort. Unabhängige Arbeit geht weiter. Erst wenn nichts mehr zu tun ist, pausiert der Run persistent, ohne belegten Worker oder LLM-Aufrufe. Wartende Kinder pausieren den Hauptagenten nicht automatisch.
- Im Chat zeigt eine Uhr alle offenen Wartevorgänge von Haupt- und Subagenten mit Agent, Ressource, Grund, Restzeit und Einzelabbruch, auch mobil. Nach Neuladen aus persistentem Zustand wiederherstellen. „Warten beenden“ lässt den Run weiterarbeiten; „Run stoppen“ räumt seine offenen Anfragen und Reservierungen auf.
- Neue Nachrichten wecken den pausierten Hauptagenten im selben Run. Er weist auf offene Anfragen hin. Rückfragen verändern weder Platz noch Frist. Nur bei eindeutiger Anweisung beendet er gezielt eigenes Warten oder das eines zugehörigen Subagenten. Bei unklarem Bezug nachfragen.
- Der Agent wählt 1–15 Minuten, insgesamt höchstens 15 Minuten Wartezeit je Run. Bei Timeout informiert er den Nutzer über den ausgebliebenen Schritt und die Möglichkeit, einen neuen Versuch zu starten. Kein stilles Neuanmelden. Während der Pause fällige Folgetermine desselben Zeitplans überspringen und protokollieren.
- Interaktive Runs zuerst, innerhalb jeder Gruppe ältester erfüllbarer Bedarf zuerst. Zeitpläne, Case Builder und Case-Agenten nach längerer Wartezeit gleichstellen. Ein belegtes Profil darf andere erfüllbare Anfragen nicht blockieren.

## Umsetzung

1. Operator (`../operator/internal/sandbox`): stabile Fehlercodes für die Zuteilung. `server.go` verwendet 429 für Pod-Quota und laufende Shell-Ausführungen, `profile.go` für Profilkonflikte und 503 bei verzögerter Terminierung. `BrowserServiceClient` übernimmt die Codes; ältere Dienste liefern bei der Zuteilung nur HTTP 429. `execution_limit` beim Start einer Shell-Ausführung führt zu keiner automatischen Wiederholung.
2. API: `AgentSandboxRegistry::release` entfernt Einträge vor dem DELETE und zählt Löschversuche. Die 30 Sekunden sind ein HTTP-Timeout. Auch nach erfolgreichem DELETE kann Kubernetes noch Quota belegen. Bei Anmeldung, Freigabe und Run-Ende sofort prüfen, bei offenen Anfragen zusätzlich alle 10 Sekunden per Queue. Verlorene Jobs per Scheduler nachholen. Frühe Freigabe durch den Agenten optional; keine Abhängigkeit von einem letzten Tool-Aufruf oder Operator-Callback.
3. Pro Instanz koordinieren: Live- und Preview-Systeme teilen Quota, haben aber getrennte Run-Datenbanken. Nur interne Verweise zur Koordination teilen, Rechte im Ursprungssystem prüfen. Subagenten erben die Priorität des auslösenden Runs. Nach fünf Minuten automatische Anfragen mit ursprünglicher Anmeldezeit in die interaktive Gruppe aufnehmen. Neue konkurrierende Zuteilungen ebenfalls berücksichtigen.
4. Über `AgentBrowserSessionManager::ensurePod` bzw. `RemoteSandboxBackend` die passende Sandbox ohne Nutzaktion anfordern. Erst bestätigte Zuteilung ergibt `available`. Reservierungen gelten 90 Sekunden. Vor der Nutzung werden die Rechte erneut geprüft. Bei Ablauf, Rechteentzug oder Abbruch nur die eigene ungenutzte Reservierung lösen. Warme Chat-Pods gehören der Unterhaltung, Subagenten haben eigene Pods (`AgentSandboxKey`).
5. Anmeldung, Pause und Abbruch getrennt abbilden. Pro Run und Bedarf deduplizieren. Ergebnisse persistent hinterlegen, laufenden Runs am nächsten sicheren Schritt zustellen. Vor dem Parken atomar auf Nachrichten und Ergebnisse prüfen. Pausierte Runs bei konkurrierenden Signalen einmal fortsetzen und alle ausstehenden Ereignisse liefern. Keine parallelen Modellschleifen. Nutzeranweisung vor erneuter Tool-Ausführung berücksichtigen.
6. `AgentRunInterrupt`, `AgentRuntime::resumeRun` und `ExecuteAutomaticAgentRun` sind auf menschliche Eingabe ausgelegt. Eigenen Pausengrund durch alle Ausführungspfade, Aktivitätsprüfungen, Abbruch, Aufräumen und `DispatchDueAgentSchedules` führen. `SubagentService::wait` pollt im Worker: Ressourcenpause des Kindes an den Eltern-Run melden und bei Bedarf auch diesen persistent parken. Timeout eines Kindes auch nach Ende des Eltern-Runs über den Chat zustellen (siehe `SubagentChatDelivery`).

## Abschluss und Fehler

- Bei offenem eigenem Bedarf den Run parken. Unabhängige Hintergrund-Subagenten dürfen wie bisher weiterlaufen.
- Bleibt die Aufgabe wegen eines Timeouts unerledigt, gilt der Zeitplan als fehlgeschlagen. Das Ergebnis auch bei stillen Zeitplänen sichtbar zustellen.

## Betrieb und Grenzen

- Die zentrale Migration `2026_12_29_120000_create_agent_resource_waits.php` muss vor der API-Nutzung installiert sein. Der Betrieb setzt asynchrone Queue-Worker, einen gemeinsamen Cache für Sperren und den minütlichen Scheduler voraus. Der Prüfjob wechselt für jede Anfrage ins Ursprungssystem.
- `wait_for_resource` verlangt eine sichtbare Begründung und die Wartezeit. `cancel_resource_wait` beendet einen einzelnen Eintrag, `release_resource` gibt eine bereits verwendete, eigene Sandbox frühzeitig frei. Wartet der Agent noch, wechselt der Run zu `waiting_for_resource`. Menschliche Rückfragen behalten ihren eigenen Status.
- Die Uhr liest die offenen Anfragen über den Subagenten-Endpunkt. Ein Abbruch prüft Sitzung und Empfänger. Die Warteschlange speichert den Bedarf verschlüsselt, ohne den ursprünglichen Shell-Befehl oder die Browseraktion. Die Fortsetzung verwendet den bisherigen Neuron-Verlauf.
- Nach einem Timeout gilt der Zeitplan standardmäßig als fehlgeschlagen. Konnte der Agent die Aufgabe auf einem anderen Weg vollständig prüfen, kennzeichnet er das Ergebnis intern mit `[RESOURCE_RECOVERED]`. Die API entfernt die Kennzeichnung vor der Zustellung. Die Einschätzung, ob der Ersatzweg genügt, trifft das Modell.

## Abnahme

Automatisierte Tests verwenden einen simulierten Sandbox-Dienst. Der Neustarttest leert den Cache und erzeugt neue Job- und Serviceinstanzen. Für die Abnahme im Cluster bleiben insbesondere echte Worker-Neustarts, konkurrierende Live- und Preview-Anfragen und verzögerte Kubernetes-Freigaben zu prüfen. Die mobile Bedienung ist zusätzlich auf einem Gerät zu prüfen.

- Zwei Zeitpläne konkurrieren um einen Browser. Der zweite pausiert, übersteht einen Worker-Neustart, überspringt den nächsten Termin und läuft genau einmal weiter. Auch mit Shell prüfen.
- Freigabe während Anmeldung oder Parken, verlorene und doppelte Signale, fehlgeschlagenes DELETE, Reservierungsablauf, Rechteentzug, aktive Browserübergabe und Abbruch während Zuteilung prüfen.
- Zwei Chats und zwei automatische Runs: Reihenfolge vor und nach Hochstufung, blockiertes Profil und geteilte Quota prüfen.
- Hauptagent arbeitet weiter, Kind wartet. Uhr nach Reload, Rückfrage ohne Platzverlust, eindeutiger Abbruch per Text und per Knopf, gleichzeitige Freigabe und Nachricht, sichtbarer Timeout mit erneutem Nutzerauftrag prüfen.
