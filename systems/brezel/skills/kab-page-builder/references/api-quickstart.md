# KAB.page via the Brezel API client

1. Load `brezel-api-client` with `read_skill`. Follow its Credentials section: find the approved KAB API secret, verify its HTTPS API URL including tenant, and request access. Never use the public website origin as the API endpoint. If the tenant or secret is ambiguous, stop.
2. In `shell_execute`, use the **client’s** returned `cwd` (`skills/brezel-api-client`). If no workspace was returned, follow the client's file setup instructions and use `brezel_call.py` from that directory instead. Resolve any missing shell, secret or network permissions before proceeding.
3. For each API call, bind `BREZEL_API_KEY` via `secret_bindings_json`, set `network_access: true`, and prefix the command with `BREZEL_BASE_URL=... BREZEL_TENANT=...` from the verified secret URL. Never put the key in commands or files. Examples below omit this prefix. Use workspace-relative files and replace example IDs with verified IDs.

## Find the website and its pages

```bash
python3 scripts/brezel_call.py modules
python3 scripts/brezel_call.py list websites --columns id,name,status,wizard_status
python3 scripts/brezel_call.py list pages --filters '[[{"field":"domain.id","operator":"=","value":456}]]' --columns id,label,name,home
python3 scripts/brezel_call.py get pages 123 --save page.json --path slots
```

Check all result pages. Verify `page.domain.id`, layout, Section schemas and nested IDs. `--save` retains the full response even with `--path`. Never build a replacement list from a truncated display.

## Review a change

These are independent dry runs. Prepare only the files for the requested operation. Read `references/workflows.md` for webhook effects and `references/domain-model.md` for field shapes.

```bash
python3 scripts/brezel_call.py webhook submitWizard --module websites --data-file wizard.json
python3 scripts/brezel_call.py create pages --data-file page-create.json
python3 scripts/brezel_call.py update pages 123 --data-file slots-update.json
python3 scripts/brezel_call.py upload image.png --parent-id 789
python3 scripts/brezel_call.py webhook buildPreview --module pages --resource-id 123 --data-file preview.json
python3 scripts/brezel_call.py webhook buildSite --module websites --resource-id 456
```

- Wizard: validate `references/wizard.md` and obtain approval for automatic publication.
- Slots: send the complete modified `slots` list only. Re-fetch before execution; if changed, rebuild and review again.
- Upload: use the verified `website.directory.id`, never root.
- Preview: wrap the fresh full page as `{"prototype": ...}`. Publication requires separate explicit approval.

Append `--execute` only to the reviewed, authorized operation. Read back affected records, including both menus after page creation. Poll asynchronous work with backoff; verify a new build ID and terminal state. Test public routes separately without API credentials.
