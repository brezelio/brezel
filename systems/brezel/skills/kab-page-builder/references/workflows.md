# KAB Website Workflow Reference

Webhook paths are protected unless explicitly documented otherwise. Use exact casing.

## Creation And Generation

| Event | Module/resource | Request | Response/behavior |
|---|---|---|---|
| `submitWizard` | `websites`, no existing ID | Complete wizard payload | `{id}`; creates full site and starts continuation chain |
| `getKeywords` | `websites` | Wizard form | `{keywords:[...]}` |
| `getSiteExamples` | `websites` | Wizard form plus `tags_string` | `{examples:[...]}` |
| `generateWebsitePictures` | `websites` | Goal/audience/style/theme/location/name/description | Match token arrives through streamed `AssignMatchToken`, not normal JSON |
| `retryPageFill` | website resource | No body | Only acts when `wizard_status=fill_page_error` |
| `fillSection` | page resource | Section placement, instructions, optional page fallback | Generated JSON; does not save page |
| `editPropWithAI` | page resource | Section, prop, attribute, value, instructions | Generated value; does not save page |

### `submitWizard`

```text
POST /<tenant>/webhook/submitWizard/websites
```

Core fields:

```text
name, description, goal, audiences, style
country, region, language, tags
logo, domain, match_token
extra_pages, sites, colorPalette
contact_* fields
blog, shop
```

The workflow:

1. Creates website and unique fallback slug.
2. Sets PageDepot deployment/domain mode.
3. Handles image token/jobs.
4. Creates Header/Footer menus.
5. Maps theme/contact fields.
6. Resolves `default_base`.
7. Creates canonical pages and special pages.
8. Builds menu structures.
9. Adds optional blog/shop.
10. Saves with events and returns ID.
11. Continuation fills pages and builds/publishes.

Special pages canonicalize to `contact`, `imprint`, and `privacy-policy`. Header excludes home/legal pages; footer is grouped.

### `fillSection`

```text
POST /<tenant>/webhook/fillSection/pages/{pageId}
```

```json
{
  "section": {
    "section": {"id": 77, "module_id": 12},
    "attributes": {}
  },
  "instructions": "Create concise factual content with one CTA.",
  "page": {"id": 321, "module_id": 20}
}
```

It loads sibling pages/theme/images, asks the prompt workflow, merges defaults, replaces image placeholders, normalizes links/text, and returns generated content. Validate and persist manually.

### `editPropWithAI`

```text
POST /<tenant>/webhook/editPropWithAI/pages/{pageId}
```

```json
{
  "section": {
    "section": {"id": 77, "module_id": 12},
    "attributes": {"title": "Current"}
  },
  "prop": {},
  "attribute": "title",
  "value": "Current",
  "instructions": "Make it shorter without inventing facts"
}
```

No persistence occurs.

## Page Lifecycle

`addPage` and `AddPageIndex` are not headless creation APIs. They open a workflow modal. Use controlled page REST create.

Page create events can append to website menus through:

```text
add_to_header_menu_on_create
add_to_footer_menu_on_create
```

Page update events advance generation state, update website `last_change`, and create old routes when `name` changes with `keep_old_route=true`.

Generic page DELETE runs menu cleanup, but nested footer links can remain. Verify and repair.

## Preview

```text
POST /<tenant>/webhook/buildPreview/pages/{pageId}
```

Body:

```json
{"prototype": {"id": 321, "module_id": 20, "domain": {}, "layout": {}, "slots": []}}
```

Send the freshly read full page as `prototype`. Response is `{preview}`. The workflow saves preview metadata and does not deploy.

## Publish

```text
POST /<tenant>/webhook/buildSite/websites/{websiteId}
```

No body required. Entitlement requires active trial, page-builder feature, or premium. Another build is blocked while `wizard_status=building`.

Build sequence:

1. Create build record `processing`.
2. Set website `building`.
3. Create temporary build service account.
4. Send website/pages/collections to PageDepot.
5. Save screenshot, optional Lighthouse, logs.
6. Deploy only after successful build.
7. Set `status=published`, `last_deploy`, `wizard_status=done`.

Poll website and newest build. Build result values: `processing`, `success`, `failure`, `aborted`, `timed_out`.

After a newly successful build, issue public HTTP GET requests to `website.origin` and important page routes. Confirm expected 2xx/3xx responses and rendered content. Persisted `published`/`done` does not test DNS, PageDepot hostname routing, redirects, or generated runtime routes.

## Other Lifecycle Webhooks

```text
POST /<tenant>/webhook/abortBuild/websites/{websiteId}
POST /<tenant>/webhook/unpublishSite/websites/{websiteId}
POST /<tenant>/webhook/DownloadSite/websites/{websiteId}
POST /<tenant>/webhook/cloneWebsite/websites/{websiteId}
```

- Abort asks PageDepot to stop stable identifier `website.<id>` and marks build failed.
- Unpublish uses `destroy=false` and sets status `unpublished`.
- Download needs role `downloader` and returns a file.
- Clone copies/remaps pages, slots, files, links, menus, and directory. It resets domain/trial/premium and generates a slug.

Website deletion uses generic REST DELETE. Post-delete workflow requests PageDepot `destroy=true`, but HTTP `success:true` can coexist with `workflow_errors`; check cleanup.

## Template Codes

```text
POST /<tenant>/webhook/createWebsiteTemplateCode/websites/{websiteId}
POST /<tenant>/webhook/checkWebsiteTemplateCode
POST /<tenant>/webhook/createWebsiteFromTemplateCode
```

Template creation uses `code`, `name`, `description`, and nominal `slug`; clone currently ignores requested slug.

## Polling

After asynchronous operations record current `updated_at`, `last_deploy`, and newest build ID. Poll with backoff and require a new terminal state. Do not interpret an old `done` as completion of a newly requested build.
