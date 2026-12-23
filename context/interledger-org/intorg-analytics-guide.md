# interledger.org analytics guide (Umami)

What you need to know before reading interledger.org data in Umami: how the site is built, what changed at the relaunch, the quirks in the data, and how custom events are tracked.

---

## 1. Site structure

The site has three parts. Umami filters or segments can separate them.

| Part                     | Path            | What it is                                                                                                                                                                                                 |
| ------------------------ | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Foundation** (main site) | everything else | About and community pages, the blog, the podcast, a large grant section and a large tech section. The tech section includes the developer docs and the ILP spec (RFCs).                                   |
| **Summit** microsite     | `/summit/...`   | ILF's largest self-hosted event. It runs every year or every second year, in a different city each time.                                                                                                  |
| **Hackathon** microsite  | `/hackathon/...` | Our own hackathon, plus a resource hub for hackathons run by universities and others with NextGen grants or other ILF ties.                                                                                |

### URL patterns

| Content               | Pattern                                                                                   |
| --------------------- | ----------------------------------------------------------------------------------------- |
| Foundation pages      | `/about-us/`, `/community/`, `/grant/...` (one catch-all route)                           |
| Blog post             | `/blog/<slug>/`                                                                           |
| Blog listing          | `/blog/`, `/blog/2/` (pages), `/blog/category/<cat>/`, `/blog/category/<cat>/lang/<es\|en>/` |
| Grantee directory     | `/grant/grantee-directory/[<year>/][tag/<tag>/][<page>/]`                                 |
| Grantee reports       | `/grant/grantees/<slug>/reports/<report>/`                                                |
| Tech                  | `/tech/dev-portal/`, `/tech/open-payments/`, `/tech/web-monetization/`, `/tech/interledger-protocol/`, ... |
| Docs and RFCs         | `/developers/...`, `/developers/rfcs/<id>/`                                               |
| Summit                | `/summit/<year>/talks/<id>/`, `/summit/<year>/speakers/<id>/`                             |
| Hackathon             | `/hackathon/overview/`, `faq/`, `participation/`, `code-conduct/`, `open-payments/`       |
| Podcast               | `/podcast/`, `/podcast/category/<cat>/`                                                   |

### Audiences

The site serves five main audiences: **policy makers and regulators**, **fintechs**, **developers**, **students**, and the **financial inclusion** community. Most sections serve more than one of them, so a section's traffic does not tell you which audience it came from.

---

## 2. The 2 September 2026 relaunch

The site was rebranded and relaunched on **2 Sept 2026**, and many URLs changed. Old URLs redirect to new ones, so **traffic to an old URL now counts on the new one.** For example, there are no `/news/` rows after the switch. Exact rules are in [`src/config/redirects.json`](https://github.com/interledger/interledger.org-v5/blob/staging/src/config/redirects.json).

> **Any query whose date range includes 2 Sept 2026 needs care.** Before that date the data comes from the old site; from that date on it comes from the new one.
>
> - **Paths:** the same content has different URLs on each side. Map old paths to new ones (below and in `redirects.json`) before comparing a page or section across the date. Otherwise it looks like old pages stopped and new pages started from nothing.
> - **Events:** the custom event schema (section 7) shipped with the new site. The old site also tracked events, but they were named by hand and inconsistently, without the schema's labels or properties. Events such as `button_cta`, `nav` or `link`, and properties like `base_component` or `current_path`, exist only from 2 Sept 2026. Old and new events cannot be compared by name, so a change in event counts on that date is a change in tracking, not in engagement.
> - **Spanish:** Spanish URLs changed pattern on that date (section 3).
> - **Safest approach:** report the periods before and after 2 Sept 2026 separately, or compare at section level using the mapping table below.

### What moved

1. **News became Blog**. `/news/<slug>/` → `/blog/<slug>/` (also under `/es/`). Most slugs stayed the same; some were shortened. Old Spanish `/es/node/<id>/` URLs now go to `/es/blog/<slug>/`. The **developer blog was merged** into the main blog: `/developers/blog/<slug>/` → `/blog/<slug>/`. Categories were merged: `announcements` → `news`, `grants-&-grantee-insights` → `grantmaking`, `community-&-events` → the main blog, `/blog/tag/...` → `/blog/category/...`.
2. **New `/tech/` section.** `/developers/` → `/tech/dev-portal/`, `/developers/roadmap/` → `/tech/roadmap/`, all Hacktoberfest pages → `/tech/hacktober/`. Product pages moved under it: `/open-payments/`, `/web-monetization/`, `/interledger/` → `/tech/interledger-protocol/`, `/overview/` and `/join-network/` → `/tech/overview/`. `/developers/` now holds only docs and RFCs. `/today/` and `/interledger.pdf` point to the ILP RFC.
3. **Grant programs nested under `/grant/`.** `/education/` → `/grant/education/`, `/art/` → `/grant/future-money/`, `/ambassadors/` → `/grant/fellowship/`. New `/grant/innovation/` level: `financial-services/`, `grant-web/`, `accelerator/` (was `/open-payments-accelerator/`), `sdk/`. Landing page: `/grant/`, `/grants/` → `/grant/our-grantmaking/`. Directory: `/grantee-directory/`, `/grant/grantee-database/` → `/grant/grantee-directory/`, and filters changed shape (`<year>/<tag>/` → `<year>/tag/<tag>/`). **7 call-for-papers pages became blog posts.**
4. **Hackathon split from Summit**. Hackathon content under `/summit/` (e.g. `/summit/hackathon/`, `/summit/judging-process-and-criteria/`) moved to `/hackathon/`, and `/hackathons/` → `/hackathon/`. The section is now 5 fixed pages. `/hackathon/` and event-specific pages (e.g. `2026-hackathon-medellin`) redirect to `/hackathon/overview/`.
5. **Summit talks and speakers.** Singular became plural: `/summit/<year>/talk/` → `/talks/`, `/speaker/` → `/speakers/`. Old Spanish `/es/node/<id>/` summit URLs → `/es/summit/2025/...`.
6. **Policy nested.** Top-level policy articles moved under `/policy-and-advocacy/`, some with shorter slugs. `/es/politica-y-defensa/` → `/es/policy-and-advocacy/`.
7. **About pages and Spanish slugs.** `/about/`, `/mission/`, `/vision/`, `/values/` → `/about-us/`. `/get-involved/` → `/community/`, `/media/` → `/press/`, `/home/` → `/`, `/terms-service/` → `/terms-of-service/`. `/team/<name>/` → `/team/`. Spanish slugs now use the English slug under `/es/` (e.g. `/es/contacto/` → `/es/contact/`, `/es/educacion/` → `/es/grant/education/`).

### Comparing before and after

| Old                                   | ≈ New          |
| ------------------------------------- | -------------- |
| `/news/` + `/developers/blog/`        | `/blog/`       |
| Top-level product pages               | `/tech/`       |
| `/summit/hackathon*` and related      | `/hackathon/`  |

- **Merged pages take on traffic from several old pages.** `/about-us/` replaces four pages, `/team/` replaces the individual bios, and `/hackathon/open-payments/` replaces about ten resource pages. A jump on these pages is not necessarily new interest.
- **Call-for-papers traffic moved from grant to blog.** Grant pages can look like they dropped, even though people still read the papers.

---

## 3. Spanish traffic

**Every Spanish URL is exactly its English URL with `/es/` in front.** Since the relaunch, slugs are never translated:

| English                       | Spanish                          |
| ----------------------------- | -------------------------------- |
| `/about-us/`                  | `/es/about-us/`                  |
| `/blog/<slug>/`               | `/es/blog/<slug>/`               |
| `/summit/2025/talks/<id>/`    | `/es/summit/2025/talks/<id>/`    |

**Before the relaunch it was different.** Before 2 Sept 2026, Spanish paths used a mix of styles: some had translated slugs (`/es/contacto/`), some were partly translated, and some were `/es/node/<id>/`. They now redirect to the `/es/` + English pattern, but not always to the obvious page. To match old Spanish URLs to new ones, check [`redirects.json`](https://github.com/interledger/interledger.org-v5/blob/staging/src/config/redirects.json) for the exact rule.

- Remove `/es` to compare EN and ES traffic for the same page.
- **A visit to `/es/...` does not mean the reader saw Spanish.** Every English page has an `/es/` route, but not every page is translated. Untranslated pages show the English content with a notice. There are 198 English blog posts and 30 Spanish ones, so most `/es/blog/...` traffic is English content.
- **Two different "Spanish" filters:** `/es/blog/` is the Spanish site. `/blog/category/<cat>/lang/es/` is a filter for posts *written* in Spanish. Do not treat them as the same thing.

---

## 4. Data quirks

### Search may inflate pageviews

Blog and grantee search write the query to the URL as `?q=`. The URL updates about 200 ms after each pause in typing (`history.replaceState`, `blog-search.ts:52-59`). Umami's tracker usually counts such URL changes as pageviews, and `data-exclude-search` is not set. So one search can log several pageviews (`/blog/?q=int`, `/blog/?q=interl`). **Not yet confirmed:** check Umami for `?q=` URLs.

- For search analysis, use the `blog_search` and grantee search **events**. They fire only when the search is committed (Enter or leaving the box).
- Do not simply turn on `data-exclude-search` to fix this. It strips all query parameters, which would probably also remove the UTM data that campaign reporting needs (section 5).
- `/blog-search-index.json` and `/grantee-search-index.json` are fetched by the page script. They show up in server logs but not in Umami.

### Grouped vs. raw paths

Umami's own Pages report shows full URLs. Only the **event properties** (`current_path`, `destination_path`) are grouped (section 7). Do not expect the two to match.

### Pagination in the Pages report

Each page of a listing is its own row in the Pages report: `/blog/`, `/blog/2/`, `/blog/3/`, and the same for blog categories, the podcast and the grantee directory. Only the event properties merge them (section 7, step 5). To get total traffic for a listing, add its paginated rows together yourself.

### Trailing slashes before the relaunch

Since 2 Sept 2026 every page URL ends in `/`; the build fails on an internal link without one. Data from before the relaunch may have the same page as two rows, `/about-us` and `/about-us/`. Merge them when you report on that period or compare it with later data.

---

## 5. Campaigns and acquisition

- **Newsletter:** the ILF newsletter goes out monthly through HubSpot, and its links carry UTM parameters. Use Umami's UTM report filtered on the newsletter's `utm_source`/`utm_campaign` to measure each issue. HubSpot can also add its own parameters (`_hsenc`, `_hsmi`) to links, which can split one page into several URL variants.
- **Social campaigns:** measure these with UTMs where links are tagged. Otherwise use the Referrers report. Many social and messaging apps do not send a referrer, so untagged social traffic often appears as **direct**.
- UTM values are set by hand by whoever made the link, and Umami treats them as case-sensitive. So one campaign or source can appear under several names (e.g. `LinkedIn` and `linkedin`). Combine these variants before comparing campaigns.

---

## 6. Donations: intent vs. outcome

Donations go through **Fundraise Up**.

| Event                                        | Meaning                                                                                         |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Donate button click (`button_cta`, etc.)     | **Intent only.** The checkout runs in a Fundraise Up iframe the site cannot see into.           |
| `donation_checkout_open` / `donation_checkout_close` | The checkout opened or closed. Sent from Fundraise Up's own events (`fundraiseup-analytics.ts`). |
| `donation_complete`                          | **The only real conversion.**                                                                    |

The bridge passes on only a fixed list of non-identifying fields. It never sends a donor's name or email.

---

## 7. Event tracking schema

### Context

Umami's UI filters on the event name first, with properties as a secondary breakdown. Too much detail in the name splits events into a long tail of noise. So the **event name says what kind of interaction it was**, and **properties say where it happened and where it goes**. The page is left out of the name because Umami segments can filter by page.

The trade-off: destination cannot be filtered on directly. In return, the totals are clearer. You can compare which components get the most interaction, which page groups drive engagement, and which CTAs get clicked.

### Event name: `{label}` only

| Label         | Has destination? | Covers                                                                                                                                   |
| ------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `button_cta`  | yes              | `primary_cta`, `secondary_cta`, `hero`, `cta_strip`, `download_button`                                                                   |
| `button_card` | yes              | `nav_cards`, `resource_cards`, `event_cards`, `tile_cards`                                                                               |
| `button_form` | yes              | `form`                                                                                                                                   |
| `button_ui`   | sometimes        | Sitewide UI controls whose "destination" is a locale or the next set of results: `language_switcher`, `pagination`                       |
| `nav`         | yes              | `menu`, `footer`                                                                                                                         |
| `toggle`      | no               | In-page state changes with no destination: `faq` expand/collapse, mobile `hamburger_menu`, desktop `submenu`, `carousel` prev/next/dots |
| `link`        | yes              | `inline_link`: a link in editor-driven body text                                                                                        |

**Other custom events:** `blog_search`, the grantee search event, `donation_checkout_open`, `donation_checkout_close`, `donation_complete`.

**Queries:** `Event contains "button_"` returns every component click (CTAs, cards, forms, UI controls). For **all** clicks that have a destination, also add `nav` and `link`. `toggle` never has a destination.

**Rich text exception:** body content is open-ended, so giving each inline link its own event name would create a large, low-volume tail. A custom Markdown link renderer adds tracking to every body link at build time, as `link` with `base_component: inline_link`.

### Properties on every event

This guide writes the properties with underscores. Umami stores them with hyphens: `base-component`, `link-text`, `current-path`, `current-section`, `destination-path`, `destination-section`. Filter and query Umami with the hyphenated names.

| Property              | Description                                                                                                                                                                                                                                                                                                       |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `base_component`      | Specific variant: `primary_cta`, `secondary_cta`, `cta_strip`, `nav_cards`, `resource_cards`, `event_cards`, `tile_cards`, `profile_grid`, `hero`, `form`, `menu`, `footer`, `inline_link`, `language_switcher`, `pagination`, `faq`, `hamburger_menu`, `submenu`, `carousel`, `timeline`, `podcast`, etc. |
| `link_text`           | Visible text, or the `aria-label` if there is none. Null for links that are only an icon or image.                                                                                                                                                                                                                |
| `lang`                | Locale of the current page.                                                                                                                                                                                                                                                                                       |
| `current_path`        | Grouped path of the page where the event fired. Always internal.                                                                                                                                                                                                                                                  |
| `current_section`     | `foundation` \| `summit` \| `hackathon`                                                                                                                                                                                                                                                                           |
| `destination_path`    | Grouped path, or external bucket, of the link target.                                                                                                                                                                                                                                                             |
| `destination_section` | `foundation` \| `summit` \| `hackathon` \| `external`                                                                                                                                                                                                                                                             |

### Path grouping

1. **External links** go into named buckets if the domain matches one of: `tito`, `submittable`, `github`, `webmonetization`, `openpayments`, `rafiki`, `learn_interledger`, `community_interledger`, `wallet`, `slack`, `x`, `linkedin`, `youtube`, `instagram`, `facebook`, `mastodon`, `podcast_interledger`, `eventtia`, `hubspot`, `google`. All other domains → `other_external`.
2. **Internal links:** remove the protocol, `www` and any query parameters.
3. Remove the locale prefix (`/es`). Filter by language with `lang` or Umami, not the path.
4. Remove the literal `summit` and `hackathon` segments. Use `*_section` to tell the microsites apart.
5. Remove segments that are only numbers or dates (`2026`, `2026-01`). These identify an *edition*, not a *content type*. This also merges pagination (`/blog/2/`).
6. If nothing remains → `{section}_home`.
7. Otherwise use the **first** remaining segment (`blog`, `grant`, `tech`, `policy-and-advocacy`).

The grouping is coarse on purpose: everything under `/grant/` is `grant`, and everything under `/tech/` is `tech`. For detail below that level, use Umami's Pages report.

| Input                                      | Grouped path      | Section      |
| ------------------------------------------ | ----------------- | ------------ |
| `/`                                        | `foundation_home` | `foundation` |
| `/es/grant/fellowship/sheena-allen`        | `grant`           | `foundation` |
| `/blog/thoughts-on-scaling`                | `blog`            | `foundation` |
| `/tech/open-payments/`                     | `tech`            | `foundation` |
| `/developers/rfcs/interledger-protocol/`   | `developers`      | `foundation` |
| `/summit`                                  | `summit_home`     | `summit`     |
| `/summit/2025/speakers/sheena-allen`       | `speakers`        | `summit`     |
| `/hackathon/overview/`                     | `overview`        | `hackathon`  |
| `https://github.com/interledger/rafiki`    | `github`          | `external`   |
| `https://openpayments.dev/...`             | `openpayments`    | `external`   |
| `https://linkedin.com/company/interledger` | `linkedin`        | `external`   |

### Consequences

**Positive**

- Funnels work through chained Path + Event steps, so the page never needs to be in the event name.
- `base_component` lets Dev and Design compare components directly.
- Grouped paths keep trend breakdowns readable instead of a long tail of near-unique paths.

**Negative**

- Destination cannot be filtered on. You can only see it per event, in the Properties tab. If two components with the same label are on one page (e.g. two `button_cta` pointing to different places), you cannot separate them in a segment or funnel. You only see both in that event's destination breakdown.
