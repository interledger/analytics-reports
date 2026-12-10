# Analytics event tracking schema

## Context

Umami's UI is event-name-first: the event name is the primary filter, with properties as secondary breakdown. Page context belongs in the name — but too much detail fragments events into long-tail noise. The schema must balance queryability with clean aggregation.

The event label encodes **what kind of interaction this is**, and uses event properties to convey **where it happened and where it goes**. Page details do not live in the event name, since page-level filtering can be handled through segments in Umami instead.

The trade-off: we lose the ability to filter on destination directly, but gain better aggregate information — we can compare which components generate the most interaction, see which page groups drive the most engagement, and see which CTAs are getting clicked and attracting the most attention.

### Event name: `{label}` only

| Label         | Has destination? | Covers                                                                                                                                                                                     |
| ------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `button_cta`  | yes              | `primary_cta`, `secondary_cta`, `hero`, `cta_strip`, `download_button`                                                                                                                     |
| `button_card` | yes              | `nav_cards`, `resource_cards`, `event_cards`, `tile_cards`                                                                                                                                 |
| `button_form` | yes              | `form`                                                                                                                                                                                     |
| `button_ui`   | sometimes        | Destination-bearing sitewide UI controls — `language_switcher` and `pagination`, whose "destination" is a target locale or the next set of content rather than a new page.                 |
| `nav`         | yes              | `menu`, `footer`                                                                                                                                                                           |
| `toggle`      | no               | Bare, in-page, destination-less state changes: `faq` expand/collapse, mobile `hamburger_menu` drawer open/close, desktop `submenu` dropdown expand/collapse, `carousel` prev/next/dot-nav. |
| `link`        | yes              | `inline_link` — a link inside rich-text/editor-driven body content (paragraph).                                                                                                            |

Every link-click label is prefixed `button_`, so a segment or breakdown built on `Event contains "button_"` catches every destination-bearing interaction in one query, while `toggle` and `link` stay bare since neither is a destination-bearing chrome link.

Rich text is a deliberate exception: body content is editor-driven and open-ended, so encoding every inline destination into its own name would produce a large, unstructured, low-volume tail that clutters the Umami event list. A custom Markdown link renderer still intercepts every link at build time and stamps on the tracking attributes automatically — it now emits the flat `link` label with `inline_link` as `base_component`.

### Properties on every event

| Property              | Description                                                                                                                                                                                                                                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `base_component`      | Fine-grained variant: `primary_cta`, `secondary_cta`, `cta_strip`, `nav_cards`, `resource_cards`, `event_cards`, `tile_cards`, `profile_grid`, `hero`, `form`, `menu`, `footer`, `inline_link`, `language_switcher`, `pagination`, `faq`, `hamburger_menu`, `submenu`, `carousel`, `timeline`, `podcast`, etc. |
| `link_text`           | Visible text, falling back to `aria-label`. Null for icon/image-only links.                                                                                                                                                                                                                                    |
| `lang`                | Locale of the current page.                                                                                                                                                                                                                                                                                    |
| `current_path`        | Grouped, cleaned path of the page the event fired on (see below). Always internal — the page itself is always on-site.                                                                                                                                                                                         |
| `current_section`     | `foundation` \| `summit` \| `hackathon`                                                                                                                                                                                                                                                                        |
| `destination_path`    | Grouped, cleaned path or domain of the link target (see below).                                                                                                                                                                                                                                                |
| `destination_section` | `foundation` \| `summit` \| `hackathon` \| `external`                                                                                                                                                                                                                                                          |

### Path grouping

1. External links from the webiste are categorised in buckets. If the path is external, and the domain matches one of a fixed set of special cases; it resolves to that name, otherwise it simply resolves to `other_external`. The special cases are: `tito`, `submittable`, `github`, `webmonetization`, `openpayments`, `rafiki`, `learn.interledger`, `wallet`, `slack`, `x`, `linkedin`, `youtube`, `instagram`, `facebook`, `mastodon`, `podcast_interledger`, `eventtia`, `hubspot`, `google`. 
2. If the path is internal, strip `https://`, `http://`, `www`, and any URL parameters.
3. Locale prefixes are stripped so any Spanish pages match their English counterparts and language should be handled as a filter through Umami rather than on the event property level.   
4. Our site is diviided into a fouyndation site with a summit microsite and a hackathon microsite. We assume the microsite can be filtered at teh Ummai level and so we strip the literal `summit` and `hackathon` segments out of path properties. 
5. From what remains, drop any purely numeric or date-shaped segments (`2026`, `2026-01`, etc.). These identify an _edition_, not a _content type_ — exactly the long-tail granularity this grouping is meant to collapse.
6. If nothing remains, return `{section}_home`.
7. Otherwise, take the **first** remaining segment as the grouped value (e.g., extracting `blog`, `grant`, or `policy-and-advocacy`).

### Examples

| Input                                      | `current_path` / `destination_path` | `section`    |
| ------------------------------------------ | ----------------------------------- | ------------ |
| `/`                                        | `foundation_home`                   | `foundation` |
| `/es/grant/fellowship/sheena-allen`        | `grant`                             | `foundation` |
| `/blog/thoughts-on-scaling`                | `blog`                              | `foundation` |
| `/summit`                                  | `summit_home`                       | `summit`     |
| `/summit/hackathon/2026/judges/jane-doe`   | `judges`                            | `hackathon`  |
| `/summit/2024/speakers/sheena-allen`       | `speakers`                          | `summit`     |
| `https://github.com/interledger/rafiki`    | `github`                            | `external`   |
| `https://submittable.com/...`              | `submittable`                       | `external`   |
| `https://openpayments.dev/...`             | `openpayments`                      | `external`   |
| `https://linkedin.com/company/interledger` | `linkedin`                          | `external`   |

---

## Consequences

**Positive**

- Funnels work via chained Path + Event steps; the page never needs to be encoded in the name.
- `Event contains "button_"` gives a one-query view of all destination-bearing interactions across the whole site.
- `base_component` gives Dev/Design their component-comparison view directly, with no name design required.
- Grouped `current_path`/`destination_path` keep trend breakdowns readable instead of producing a long tail of near-unique paths.

**Negative**

- Destination is not filterable — only viewable per-event via the Properties tab. If a page has two destination-bearing components sharing a label (e.g., two `button_cta` instances on the same page pointing at different destinations), you cannot isolate them in a segment or funnel; you can only see both in that event's destination breakdown.
