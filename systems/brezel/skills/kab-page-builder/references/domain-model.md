# KAB Website Domain Model

Compatibility: KAB source audited 2026-07-28.

## Graph

```text
website
  header_menu -> menu
  footer_menu -> menu
  directory -> files directory
  pages through page.domain
    layout -> global layout
    slots[]
      sections[]
        section -> global Section definition
        attributes/styles/container_styles
  routes, collections, posts, shop, builds, artifacts
```

## Website Fields

Important scalar/relation groups:

- Identity: `name`, `description`, `country`, `language`, `keywords`.
- Lifecycle: `status`, `wizard_status`, `wizard_status_data`, `last_change`, `last_deploy`.
- Deployment: `deployment`, `page_depot_domain_mode`, `page_depot_slug`, `page_depot_external_domain`, `domain`, `origin`.
- Navigation: `header_menu`, `footer_menu`.
- Branding/theme: files, `theme_*`, header/footer styles, CSS/scripts.
- Generation: `match_token`, `stock_images`.
- Build: `build_settings`, Lighthouse categories, screenshot.

`websites.styles` stores plain CSS without a `<style>` wrapper. Treat it as a shared source field: fetch first, preserve unrelated rules, and patch only the requested block. `scripts_head` and `scripts` are executable-code fields, not stylesheet fallbacks; change them only when explicitly requested.

Structured website fields:

```json
{
  "header_styles": {
    "backgroundColor": "#FFFFFF",
    "textColor": "#111827"
  },
  "footer_styles": {
    "backgroundColor": "#0F172A",
    "textColor": "#FFFFFF"
  },
  "social_media": [
    {
      "id": 1,
      "index": 0,
      "sm_icon": "mdi:linkedin",
      "sm_link": "https://www.linkedin.com/company/example",
      "sm_text": "LinkedIn"
    }
  ],
  "floating_buttons": [
    {
      "id": 2,
      "index": 0,
      "fb_icon": "mdi:phone",
      "fb_link": "tel:+4930123456",
      "fb_text": "Call us",
      "fb_color": "#1D4ED8",
      "fb_visible": true,
      "fb_classname": ""
    }
  ],
  "build_settings": {
    "generateLighthouseReport": true
  }
}
```

- Header/footer style maps have optional `backgroundColor` and `textColor`.
- Social/floating fields are complete Brezel lists with backend-owned row IDs.
- Use `mdi:*` Iconify identifiers.
- `logo`, `favicon`, `footer_logo`, and `screenshot` are scalar file relations.
- `stock_images` is a multiple file relation.
- Treat `wizard_status_data`, `domain_suggestions`, `domain_apex_ssl_status`, and `lighthouse_categories` as workflow-owned opaque JSON.

## Page Identity

```text
label       required
name        required path; index for home
domain      owning website relation
layout      global layout relation
home        boolean
type        page | post | category
title       static title
description static description
slots       page-owned content
```

Maintain one home page with `name=index` and `home=true`. `keep_old_route` defaults true and allows old-path redirect creation on name change.

Title/description modes:

```json
{
  "title_mode": "static",
  "title": "Services",
  "title_path": null,
  "dynamic_title": null,
  "description_mode": "static",
  "description": "SEO description",
  "description_path": null,
  "dynamic_description": null,
  "keywords": "consulting, strategy"
}
```

- `static` uses scalar title/description.
- `path` uses JSON arrays of string path segments and needs a known collection contract.
- `dynamic` stores source expressions, not evaluated output.
- Keywords are stored as a tags-style string.

## Layout Slots Versus Page Slots

Layout `slots` defines the skeleton:

```json
{
  "name": "default_base",
  "base": "PageLayout.astro",
  "slots": [
    {
      "slot": "header",
      "sections": [
        {
          "section": {"id": 70, "module_id": 12},
          "provide_slot": "header",
          "attributes": {"isSticky": true}
        }
      ]
    },
    {"slot": "default", "sections": [{"provide_slot": "default"}]},
    {
      "slot": "footer",
      "sections": [
        {
          "section": {"id": 71, "module_id": 12},
          "provide_slot": "footer"
        }
      ]
    },
    {"slot": "announcement"}
  ]
}
```

Meaning:

- `layout.slots[].slot`: an area in the Astro base.
- Layout row with `section`: fixed layout content.
- `provide_slot`: page insertion-point name.
- Row with only `provide_slot`: pure placeholder.
- Header/Footer are fixed Sections that use website/menu data.

Legal page slot names are the unique union of:

```text
layout.slots[*].slot
layout.slots[*].sections[*].provide_slot
```

Reject unknown names and duplicates. A page can omit unused slots. Ordinary authored body content uses `default` for `default_base`.

Page-owned slots:

```json
{
  "slots": [
    {
      "id": 5001,
      "index": 0,
      "slot": "default",
      "sections": [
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
      ]
    }
  ]
}
```

## Placed Section Contracts

| Field | Contract |
|---|---|
| `section` | Relation to shared global Section definition |
| `attributes` | Values keyed by `section.props` |
| `styles` | Instance overrides keyed by `section.styles` |
| `container_styles` | Outer overrides keyed by `section.container_styles` |
| `classes` | Additional class string |
| `version` | Match Section `1.0` or `2.0` |
| `container_tag` | Outer semantic HTML tag |
| `section_tag` | Inner semantic HTML tag |
| `subslots` | Opaque Section/PageDepot-specific JSON; preserve unless contract is known |

Fetch the Section before writing. A list prop becomes an array under its attribute key; an object prop preserves declared children. Do not infer shape from another Section.

Preview can merge default styles over persisted overrides. Missing/null values do not always erase defaults. Do not persist the merged preview result unless intentionally freezing defaults.

## Dynamic Stored Values

Dynamic wrapper:

```json
{
  ".script": "expression",
  "takeFrom": ["path", "segments"],
  "showCode": false,
  "loop": false,
  "static": "fallback"
}
```

List loop:

```json
{
  ".loop": ["source", "path"],
  "varName": "$item",
  "template": {},
  "start": null,
  "end": null,
  "limit": null
}
```

Text/WYSIWYG can contain `{{ recipe }}` templates. Persist source wrappers/templates, not browser-rendered values.

Never persist builder link URLs, collection preview wrappers, synthetic file `src`, browser context/list IDs, or preview-computed defaults.

## Ordering And IDs

- Array order is authoritative.
- Keep indexes contiguous and zero-based after structural edits.
- Preserve row IDs while editing.
- Remove IDs recursively while duplicating.
- Never send a partial slots/menu/list field.

## Menus

Header item:

```json
{
  "index": 0,
  "type": "internal",
  "page": {"id": 10, "module_id": 20},
  "text": "About",
  "links": []
}
```

Grouped footer item:

```json
{
  "index": 0,
  "text": "Company",
  "links": [
    {
      "index": 0,
      "link_type": "internal",
      "link_page": {"id": 10, "module_id": 20},
      "link_text": "About"
    }
  ]
}
```

Internal pages must belong to the menu website. Update the complete `menu` list. Website publication uses `header_menu` and `footer_menu`, not legacy `websites.menu`.

Page-create flags append top-level header and nested first-footer-group entries. They only act on create and require valid menu relations. Page-delete cleanup can miss nested footer links; always verify both levels.

Use short menu labels independently of long SEO page titles. Home/Start is normally omitted when existing header behavior already links home. These are content conventions rather than schema constraints; preserve an established site pattern.

## Files

Website directory is conventionally `/Websites/<website-id>`. Upload to a verified `website.directory.id`. Unknown parent IDs can become root uploads; path typos can create directories.

Use file relation stubs in website fields and Section attributes. Do not use image metadata objects where a file relation is expected.

## Domain And URL

URL precedence:

1. Active/resolving registered domain.
2. External domain mode.
3. PageDepot subdomain.

Slug accepts letters, numbers, and dashes and must be unique. Wizard-generated sites currently ignore requested `domain_slug` and generate one. Domain mode interpretation is asymmetric across validation/deployment; prefer wizard output instead of manually constructing it.

## Important Source Quirks

- Wizard status declarations and written values are not perfectly aligned.
- `addPage` needs a frontend modal checkpoint.
- `fillPage` headless invocation does not set internal `save=true`.
- Page deletion can leave nested footer links.
- Clone ignores requested slug and has a rare slug-collision dead end.
- Lighthouse trend expects at least two records.
- Manual unpublish retains deployment data; trial expiry and delete request destruction.
- Entity DELETE can succeed while post-delete PageDepot cleanup fails.
