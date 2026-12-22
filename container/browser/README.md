# Lokaler Agentenbrowser

Voraussetzungen: `../operator/sandbox/browser` neben dem Brezel-Checkout und eine verlinkte API mit `AGENT_SANDBOX_SHELL_ENABLED`. Einmalig im Brezel-Projekt ausführen (Bash, Node.js):

```sh
mkdir -p .brezel-state
node -e 'const key = () => require("crypto").randomBytes(32).toString("hex"); require("fs").writeFileSync(".brezel-state/browser.env", `LOCAL_BROWSER_TOKEN=${key()}\nLOCAL_S3_SECRET=${key()}\nLOCAL_PROFILE_KEY=${key()}\n`, {mode: 0o600, flag: "wx"})'
bin/compose build browser browser-api
bin/brezel serve
```

Die lokal ignorierte `browser.env` aktiviert die Compose-Erweiterung. Zum Abschalten zuerst den Stack stoppen und die Datei umbenennen. Bei Änderungen am Operator-Image `bin/compose build browser` und den Stack neu starten. Logs: `bin/compose logs -f browser browser-api seaweedfs`.

Der Adapter stellt einen Browserplatz bereit. Nach 15 Minuten ohne Aktionen wird der Browser geschlossen. Livebilder und Ping verlängern die Frist nicht. Die API kann bei der nächsten Bildanforderung eine neue Sitzung starten. Shell-Ausführung bleibt lokal. Der Browser hat ein eigenes Docker-Netz mit Internetzugriff; lokale Netze sind nicht wie in der Cloud durch Egress-Regeln geschützt. Nur mit Testkonten verwenden.

SeaweedFS stellt `http://seaweedfs:8333` mit Bucket `brezel-local` intern bereit. Die Erweiterung überschreibt die S3-Konfiguration von App, Workern und Scheduler. Wie in der Cloud verwenden Standard- und Systemdatenträger S3 unter `tenancy/tenants/<system-uuid>`. Vor dem ersten Wechsel vorhandene Systemdateien in diesen Prefix kopieren und verifizieren.

## Native Profile im lokalen Testbetrieb

`AGENT_BROWSER_NATIVE=true` aktiviert im direkten Chat ein Profil pro System, Agent und Benutzer. Alte benannte Profile bleiben unberührt. Im selben Chat bleiben Browser und Tabs für denselben Agenten und Benutzer zwischen Läufen offen. Nach 15 Minuten Inaktivität, bei Freigabe für einen anderen Chat oder beim geordneten Stoppen des Adapters wird das Profil gesichert. Zeitpläne und Delegation erhalten vorerst keinen Zugriff auf persönliche Profile. `_brezel` bleibt flüchtig.

Der Adapter archiviert maximal 512 MiB Profildaten und lädt das mit AES-GCM verschlüsselte Archiv in einem PUT nach `browser-profiles/`. Nur ein Browserplatz und ein Adapter pro Stack sind zulässig. Die lokale Datei `.brezel-state/browser.env` enthält den Schlüssel `LOCAL_PROFILE_KEY` (32 zufällige Bytes in Hex). Bei bestehenden Installationen den Schlüssel einmal ergänzen und dauerhaft aufbewahren. Änderungen am Schlüssel machen gespeicherte Profile unlesbar. Bei einem harten Abbruch können Änderungen seit dem letzten erfolgreichen Schließen verloren gehen.

Adaptertest: `bin/compose exec -T browser-api python -B /local/test_api.py`.

## Testablauf im Agentenchat

1. `http://browser-test:8765/` über `browser_open` öffnen, „Testanmeldung“ anklicken und den Status prüfen. Den Lauf abschließen lassen.
2. Im selben Chat per `browser_snapshot` prüfen, dass die Seite noch offen ist. Für einen erzwungenen Kaltstart ohne aktive Läufe zuerst `bin/compose stop browser-api` ausführen, die erfolgreiche Sicherung prüfen und dann `bin/compose up -d --force-recreate --no-deps browser browser-api` ausführen.
3. In einem neuen Chat mit demselben Agenten dieselbe URL öffnen. Erwartet: „Angemeldet“. Die Testseite prüft Cookie, localStorage und IndexedDB gemeinsam. Ein anderer Benutzer sieht beim ersten Aufruf „Abgemeldet“.
4. Auf „Abmelden“ klicken. Im nächsten Lauf muss „Abgemeldet“ erhalten bleiben.

Im eigenen Browser ist die Testseite unter `http://127.0.0.1:8765/` erreichbar. Der Agent verwendet `http://browser-test:8765/`. Beide Browser speichern den Testlogin unabhängig voneinander. Die Seite verwendet keine echten Zugangsdaten.
