# submitWizard request

Minimum complete shape:

```json
{
  "name": "Acme Consulting",
  "description": "A factual description of 100-4999 characters covering the business, offer, audience, location, differentiators, and website goal.",
  "goal": "Offer services",
  "audiences": ["Business customers"],
  "style": "Modern",
  "country": "de",
  "region": "Berlin",
  "language": "de",
  "tags": ["consulting", "strategy"],
  "logo": null,
  "match_token": null,
  "extra_pages": ["Contact", "Imprint", "Privacy Policy"],
  "contact_company": "Acme Consulting GmbH",
  "contact_address": "Example Street 1, 10115 Berlin",
  "contact_mail_address": "hello@example.com",
  "contact_phone": "+49 30 123456",
  "contact_legal_form_of_company": "GmbH",
  "contact_authorized_representative": "Jane Example",
  "contact_commercial_register_number": "HRB 12345",
  "contact_vat_identification_number": "DE123456789",
  "contact_responsible_court": "Amtsgericht Berlin-Charlottenburg",
  "contact_further_professional_license_and_supervisory_authority": null,
  "sites": [
    {
      "name": "index",
      "slug": "index",
      "headline": "Acme Consulting",
      "description": "Home-page content intent.",
      "home": true
    },
    {
      "name": "services",
      "slug": "services",
      "headline": "Services",
      "description": "Service-page content intent."
    }
  ],
  "colorPalette": {
    "spacing": 0.25,
    "textFont": "sans-serif",
    "headingFont": "sans-serif",
    "fallbackFont": "sans-serif",
    "dropShadow": "lg",
    "borderRadius": "8",
    "letterSpacing": 0,
    "primaryColor": "#1D4ED8",
    "primaryContrast": "#FFFFFF",
    "secondaryColor": "#0F172A",
    "secondaryContrast": "#FFFFFF",
    "accentColor": "#F59E0B",
    "accentContrast": "#111827",
    "textPageColor": "#111827",
    "textMutedColor": "#64748B",
    "pageBackgroundColor": "#FFFFFF",
    "headerBackgroundColor": "#FFFFFF"
  },
  "blog": null,
  "shop": null
}
```

Before sending:

- Ask for missing legal/contact facts; never invent them.
- Ensure exactly one `index` page and unique normalized page names.
- Exact extra-page values are `Contact`, `Imprint`, and `Privacy Policy`.
- Do not duplicate selected special pages in `sites`.
- Omit `domain` for PageDepot subdomain mode; supply external hostname for external mode.
- Do not rely on `domain_slug`; the workflow currently generates its own slug.
- Prefer a current `themes` entity or current wizard palette rather than arbitrary controls.
