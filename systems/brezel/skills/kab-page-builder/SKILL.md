---
name: kab-page-builder
description: Manage external KAB.page websites, pages, sections, menus, media, previews and publishing with brezel-api-client.
---
<!-- Adapted from kibro/openclaw-skills/skills/kab-page-builder (66164ba) for Brezel Cloud: shared API client, secret bindings, wizard example in references. -->

# KAB.page Page Builder

For external KAB.page instances only. First call `read_skill` with `skill: "brezel-api-client"`. If unavailable, stop and ask for both skills to be assigned and active (profession “KAB.page – Website-Redakteur/in”). Follow the client's credential, transport, write and verification rules. Use its existing `scripts/brezel_call.py` in the client's `shell_workspace` when present; no wrapper or script copy is needed there.

Read `references/api-quickstart.md` before connecting. Read this skill's files with `read_skill` using `skill: "kab-page-builder"` and `file` set to the listed path. Verify the target tenant, website and current module definitions before relying on examples.

Compatibility audited: KAB source and production Brezel API 3.43.0, 2026-07-28.

## Non-Negotiable Rules

1. Create complete websites with `submitWizard`. Never assemble them with raw CRUD.
2. `page_builder` is UI-only. It does not store website content.
3. A page belongs to a website through `page.domain`, not `page.website`.
4. Normal pages use the global layout named exactly `default_base`.
5. Keep exactly one home page: `name="index"`, `home=true`.
6. Keep at most one page slot row per slot name.
7. Derive legal page slot names from the selected layout before writing slots.
8. Fetch the referenced Section and follow its prop/style schemas before writing attributes.
9. Never edit shared global `sections` or `layouts` for one website.
10. Never send a partial `slots` or `menu` list.
11. Preserve existing nested IDs while editing; remove them recursively while duplicating.
12. Preview and publish are separate. Publish only on explicit instruction.
13. Read back all mutations and poll persisted state after async webhooks.

## Decision Table

| Intent | Safest operation |
|---|---|
| Create complete website | `submitWizard` |
| Clone website | `cloneWebsite` |
| Create from template code | `createWebsiteFromTemplateCode` |
| Add one page | Controlled page REST create; `addPage` is frontend-modal-only |
| Generate selected Section content | `fillSection`, validate, then page PUT |
| Rewrite one property with AI | `editPropWithAI`, then page PUT |
| Edit page metadata | Minimal page PUT |
| Edit page body | Full read/modify/write of `slots` |
| Edit navigation | Full read/modify/write of menu `menu` list |
| Preview | `buildPreview` |
| Publish | `buildSite`, then poll website and newest build |
| Abort | `abortBuild` |
| Unpublish | `unpublishSite` |
| Download | `DownloadSite`; requires downloader role |
| Delete website/deployment | Generic website DELETE, explicit confirmation, inspect `workflow_errors` |

## Create A Website

```http
POST /<tenant>/webhook/submitWizard/websites
```

**The wizard can publish automatically.** Explain this and obtain explicit publication approval before calling it. For a draft only, prepare the payload without executing it. Do not create a website resource first. The workflow returns `{ "id": <websiteId> }` and owns menus, pages, layouts, theme mapping, image jobs, optional blog/shop setup, state transitions, and the initial build chain.

Read `references/wizard.md` for the request body and preflight checks.

Poll website `wizard_status`, `wizard_status_data`, `status`, `last_deploy`, page statuses/slots, and the newest `builds` entity. Persisted completion is normally `done`; `done_for_frontend` is a frontend cast.

## Add A Page

There is no stateless `createPage` webhook today. Do not call `addPage`: it opens a frontend modal checkpoint. Do not rely on `fillPage` to save: its event entry does not set internal `save=true`.

1. Fetch website and pages filtered by `domain.id`.
2. Reject duplicate name or second home page.
3. Resolve `default_base` layout.
4. POST page with explicit website/layout relations and menu flags.
5. Read the page and both menus back.
6. Add content intentionally or via `fillSection` one Section at a time.
7. PUT the complete slots list.
8. Preview; publish only if requested.

```json
{
  "label": "Services",
  "name": "services",
  "title": "Services",
  "description": "SEO description",
  "domain": {"id": 123, "module_id": 17},
  "layout": {"id": 456, "module_id": 18},
  "home": false,
  "type": "page",
  "title_mode": "static",
  "description_mode": "static",
  "keep_old_route": true,
  "noindex": false,
  "add_to_header_menu_on_create": true,
  "add_to_footer_menu_on_create": true,
  "slots": [{"slot": "default", "index": 0, "sections": []}]
}
```

Discover all IDs in the target environment. The create flags only work when valid website header/footer menus already exist; verify both menus.

## Slots And Sections

Layout and page slots are different structures:

```json
{
  "slots": [
    {"slot": "header", "sections": [{"section": {"id": 70, "module_id": 12}, "provide_slot": "header"}]},
    {"slot": "default", "sections": [{"provide_slot": "default"}]},
    {"slot": "footer", "sections": [{"section": {"id": 71, "module_id": 12}, "provide_slot": "footer"}]},
    {"slot": "announcement"}
  ]
}
```

- `layout.slots[].slot` names an Astro layout area.
- A layout row with `section` is fixed layout content.
- `provide_slot` exposes a name that `page.slots[].slot` may target.
- Legal page slot names are the deduplicated union of both sets.
- Ordinary body sections belong in page slot `default`.
- Do not copy fixed Header/Footer Sections into body slots.

Canonical page placement:

```json
{
  "id": 6001,
  "index": 0,
  "section": {"id": 77, "module_id": 12},
  "attributes": {},
  "styles": {},
  "container_styles": {},
  "classes": "",
  "version": "2.0",
  "container_tag": "div",
  "section_tag": "section",
  "subslots": null
}
```

- `attributes` follows `section.props`.
- `styles` follows `section.styles` and missing values can inherit definition defaults.
- `container_styles` follows `section.container_styles`.
- Match `version` to the Section definition.
- Preserve unknown `classes` and opaque `subslots` unless the exact contract is known.
- Array order is authoritative; keep indexes contiguous.

Never persist frontend preview output: builder URLs, rendered template text, collection wrappers, synthetic file `src`, browser context/list IDs, or preview-merged defaults.

## Menus

Header uses top-level page entries. Wizard footer uses grouped top-level entries with pages under `links[].link_page`.

Fetch, modify, and PUT the complete `menu` list. Keep main and nested indexes contiguous and ensure every internal page belongs to the menu website. Do not write legacy `websites.menu`; use website `header_menu` and `footer_menu` relations.

After page deletion, inspect both direct `page` and nested `link_page` references. Current delete cleanup can leave nested footer links.

Use short navigation labels rather than long SEO titles. Do not add Home/Start by default when the logo/header already provides a home link. Preserve the website's existing navigation convention unless the user requests a redesign.

## Content And Branding Policy

- Ask for objective, audience, search intent/keywords, tone, CTA, legal facts, and logo decision before creating a new site/page set.
- Never invent legal/company claims or credentials.
- Ask before creating or replacing a logo.
- Prefer existing website media; generate new images only when explicitly needed.
- Build pages from complementary Sections appropriate to the intent; avoid thin single-block pages and cloning the same Section sequence everywhere.
- Treat page-count, long-form length, and legal-page inclusion as user/editorial requirements, not API invariants.
- When legal pages are required, use canonical wizard extras and slugs rather than localized slug guesses.

## Custom CSS And Scripts

Store site CSS in `websites.styles` as plain CSS without `<style>` tags. Fetch and preserve existing CSS, then patch only the requested rules; never clear or overwrite unrelated styles. Do not put stylesheet changes into `scripts_head`. Change scripts only when explicitly requested and authorized.

## AI Helpers

`fillSection` and `editPropWithAI` return generated values but do not save the page. Validate against the current Section schema and persist through a fresh full-slots read/modify/write.

```text
POST /<tenant>/webhook/fillSection/pages/{pageId}
POST /<tenant>/webhook/editPropWithAI/pages/{pageId}
```

Do not directly create `image_prompts` with a hard-coded driver. Let `submitWizard` own initial image generation; use existing media for maintenance unless generation is explicitly requested.

## Preview And Publication

```text
POST /<tenant>/webhook/buildPreview/pages/{pageId}
POST /<tenant>/webhook/buildSite/websites/{websiteId}
POST /<tenant>/webhook/abortBuild/websites/{websiteId}
POST /<tenant>/webhook/unpublishSite/websites/{websiteId}
POST /<tenant>/webhook/DownloadSite/websites/{websiteId}
```

Preview requires the current full page as top-level `prototype`. Build/publish has no required body and is asynchronous in business behavior. Poll website plus newest build and compare timestamps/build IDs so an old `done` is not mistaken for the new build.

Without credentials or secret bindings, after a new successful build smoke-test the public `website.origin` and important routes. Require expected HTTP 2xx/3xx behavior and usable rendered content. A successful build record does not prove DNS, hostname routing, redirects, or generated routes work publicly.

Deleting a website through generic DELETE removes the entity and then attempts PageDepot destruction. Inspect `workflow_errors`; `success:true` alone does not prove deployment cleanup succeeded.

## Stop Conditions

Stop instead of guessing when legal facts are missing, target ownership is ambiguous, multiple home pages/duplicate slots exist, nested IDs changed since preflight, a Section schema is unknown, entitlement blocks work, a build is already running, or a destructive action lacks confirmation.

## References

- `references/domain-model.md`: complete JSON structures and invariants.
- `references/workflows.md`: exact webhook contracts and lifecycle behavior.
- `references/api-quickstart.md`: Brezel shell setup and client commands.
- `references/wizard.md`: wizard payload and validation.
