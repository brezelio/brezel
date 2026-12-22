# Lokaler Agentenbrowser

Voraussetzungen: `../operator/sandbox/browser` neben dem Brezel-Checkout und eine verlinkte API mit `AGENT_SANDBOX_SHELL_ENABLED`. Einmalig im Brezel-Projekt ausführen (Bash, Node.js):

```sh
mkdir -p .brezel-state
node -e 'const key = () => require("crypto").randomBytes(32).toString("hex"); require("fs").writeFileSync(".brezel-state/browser.env", `LOCAL_BROWSER_TOKEN=${key()}\nLOCAL_S3_SECRET=${key()}\n`, {mode: 0o600, flag: "wx"})'
bin/compose build browser
bin/brezel serve
```

Die lokal ignorierte `browser.env` aktiviert die Compose-Erweiterung. Zum Abschalten zuerst den Stack stoppen und die Datei umbenennen. Bei Änderungen am Operator-Image `bin/compose build browser` und den Stack neu starten. Logs: `bin/compose logs -f browser browser-api seaweedfs`.

Der Adapter stellt einen Browserplatz bereit. Nach 15 Minuten ohne Aktionen wird der Browser geschlossen. Livebilder und Ping verlängern die Frist nicht. Die API kann bei der nächsten Bildanforderung eine neue Sitzung starten. Shell-Ausführung bleibt lokal. Der Browser hat ein eigenes Docker-Netz mit Internetzugriff; lokale Netze sind nicht wie in der Cloud durch Egress-Regeln geschützt. Nur mit Testkonten verwenden.

SeaweedFS stellt `http://seaweedfs:8333` mit Bucket `brezel-local` intern bereit. Die Erweiterung überschreibt die S3-Konfiguration von App, Workern und Scheduler. Wie in der Cloud verwenden Standard- und Systemdatenträger S3 unter `tenancy/tenants/<system-uuid>`. Vor dem ersten Wechsel vorhandene Systemdateien in diesen Prefix kopieren und verifizieren. Browserprofile nutzen bis zur Umstellung der API weiter den bisherigen Playwright-Export. Die lokale Erweiterung allein stellt keine Benutzertrennung für gespeicherte Profile her.

Adaptertest: `bin/compose exec -T browser-api python -B /local/test_api.py`.
