# Design system

Tokens: `packages/design-tokens`. Components: `packages/ui`. Tailwind theme: `apps/web/tailwind.config.ts`.

| Token | Value | Use |
|---|---|---|
| navy | #102A46 (+ 50–900 scale) | Primary actions, headings, data marks |
| orange | #F07828 | Accent, eyebrows, alert stat tiles |
| gold | #D5B06B | Ratings, premium accents |
| soft | #F6F8FB | Page background |
| ink | #1D1D1D | Body text |
| success / warning / danger | emerald / amber / red | Reserved for status — always paired with a text label |

Principles: generous white space, rounded-2xl cards on a soft background, a single primary action per area, `ring-1` hairlines instead of heavy borders, and the Plus Jakarta Sans variable typeface (self-hosted via `@fontsource-variable/plus-jakarta-sans`, system fallback).

## Components (`@hnw/ui`)
`Button` (primary, accent, secondary, ghost, danger; sm/md/lg; loading), `buttonClass` (button styling for links — never nest `<button>` in `<a>`), `Card`/`CardHeader`/`CardBody`, `Badge` (tones), `Input`/`Select`/`Textarea`/`Field` (label, hint, error, required marker), `Skeleton`/`LoadingBlock`, `EmptyState`, `ErrorState` (with retry), `PageHeader`, `Stat` (KPI tile with optional `icon` chip and `accent`: navy, orange, gold, green, red; `tone="alert"` adds an orange marker bar), `Table`/`Td`, `Notice` (info, warning, danger, success), `Tabs`, `Modal`.

App-level: `PageHero` (photographic page hero), `WelcomeBanner` + `GlassStat` (dashboard greeting banner), `AuthShell` (split-screen sign-in/registration), `MembershipCard` (Oxygen, Silver, Gold, Platinum, Elite — CSS-rendered), `Logo`/`Wordmark`, `LinkButton`, `AvailabilityCalendar` (14-day grid; free/held per window), `BookingWorkspace`, `AgreementView`, `InvoiceView`, `ResourceCard`, `BookingStatusBadge`/`UrgencyBadge`, `EmergencyNotice`, `DemoNotice`, `RevenueChart`/`UtilizationChart`.

## States
Every data view renders a loading skeleton, an empty state that explains what will appear there, and an error state with the server's message and a retry.

## Charts
Single-series bars (revenue in an orange gradient, utilisation in navy), recessive grid, tooltips, no dual axes, and a table view next to every chart.

## Accessibility (target WCAG 2.2 AA)
Skip-to-content link; labelled form fields; `aria-current` on navigation; `role="dialog"` with `aria-modal`; status conveyed by text as well as colour; focus rings (`focus-visible:ring-4`); printable agreement and invoice (`.no-print`). An automated axe audit is still to do (see `testing-plan.md`).

## Visual language (homepage reference)
The public site follows the approved homepage reference: white header with dropdown menus, hero with family photography and a floating Platinum card, a five-pillar strip, an image-card ecosystem grid, a navy membership banner showing all tiers (Elite labelled "Proposed"), a stats strip labelled as network goals, and a dark navy footer.

* **Page heroes:** marketplace, search, provider portal, roadmap and every planned-module page open with a photographic hero (navy gradient wash for legible white text).
* **Dashboards:** dark navy sidebar with an orange active marker; a welcome banner with quick actions and glass KPI pills; icon KPI tiles; charts and vertical summaries on the overview.
* **Cards:** listing cards carry a representative photo by resource type (marked "Representative photo · not the listed facility" on detail pages).
* **Motion:** `animate-fade-up` for hero copy, `animate-float` for the hero card; both disabled under `prefers-reduced-motion`.

## Photography
Royalty-free photographs from Pexels (Pexels License: free for commercial use, no attribution required) are stored as optimised WebP files in `apps/web/public/images`, with source IDs in `CREDITS.md`. Image maps live in `apps/web/src/components/visuals.tsx` (`IMG`, `VERTICAL_IMAGE`, `KIND_IMAGE`, `ORG_IMAGE`, `moduleImage`). Photos are illustrative only and never represent a specific provider.

## Logo
No approved logo file was found in the repository. `Logo` is an SVG recreation of the HNW wordmark from the supplied homepage reference ("HNW" with orange swoosh and "Health & Wealth"); replace it with the approved vector asset when available.
