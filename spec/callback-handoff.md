# Auf freie Tool-Kapazität warten

Ziel: Ein Agent kann bei einem Engpass weiterarbeiten, abbrechen oder denselben Run pausieren und bei freier Kapazität fortsetzen. Zuerst Browser und Shell-Sandbox. Vor der Umsetzung mit dem Nutzer die offenen Punkte klären.

## Anlass

Brownie, 28.12.2026 (MEZ): Ein Chat endete um 21:07, sein Browser blieb warm. Der Kommentar-Zeitplan erhielt um 21:15:42 und :49 `quota_exhausted`. Um :53 räumte der Sandbox-Dienst den Browser auf. Die API wartet beim Löschen 30 Sekunden. Kurze Freigabeverzögerungen zuerst intern abfangen.

## Vorschlag

1. Bei längerer Blockade nennt das Tool den Grund (Profil belegt, Kapazität ausgeschöpft oder Freigabe läuft, soweit bekannt) und liefert ein undurchsichtiges, an Run und Ressource gebundenes `wait_token`. Keine fremden Run- oder Profildaten offenlegen.
2. Nur dann `wait_for_resource(wait_token, timeout_minutes)` anbieten. Der Agent entscheidet. Wartezustand persistent speichern, Worker freigeben, keine LLM-Aufrufe während der Pause. Status und Abbruch in der UI zeigen.
3. Bei Freigabe möglichst FIFO wecken, Kapazität kurz reservieren und denselben Run mit `available` oder `timeout` fortsetzen. Berechtigungen erneut prüfen. Abbruch und Ablauf lösen Reservierungen. Doppelte Signale dürfen nur einmal fortsetzen.
4. Nur eindeutig vor Ausführung blockierte Aktionen sind wartbar. Keine automatische Wiederholung unsicherer Schreibaktionen. Aktive Browserübergaben schützen.

## Einstieg und offene Fragen

- API (`../api`): `AgentSandboxRegistry::reclaim`, `AgentBrowserSessionManager::ensurePod`, `BrowserServiceClient`, `RemoteSandboxBackend`. Für Resume `AgentRunInterrupt`, `ExecuteAutomaticAgentRun` und `AgentRuntime::resumeRun` prüfen; bisher auf menschliche Eingabe ausgelegt.
- Operator (`../operator/internal/sandbox`): `server.go` und `profile.go` liefern für verschiedene Engpässe HTTP 429. Wo lässt sich die tatsächliche Freigabe erkennen? Ereignis oder zeitversetzter Queue-Check? Wie lange warten, wenn der nächste Zeitplanlauf fällig wird?
- Test: Zwei Zeitpläne konkurrieren um einen Browser. Der zweite pausiert, übersteht einen Worker-Neustart und läuft genau einmal weiter. Auch Freigabe während der Registrierung, Abbruch, Timeout und Rechteentzug prüfen.
