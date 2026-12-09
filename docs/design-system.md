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

Principles: generous white space, rounded-2xl cards on a soft background, a single primary action per area, `ring-1` hairlines instead of heavy borders, and system font stack (Inter where available).

## Components (`@hnw/ui`)
`Button` (primary, accent, secondary, ghost, danger; sm/md/lg; loading), `buttonClass` (button styling for links — never nest `<button>` in `<a>`), `Card`/`CardHeader`/`CardBody`, `Badge` (tones), `Input`/`Select`/`Textarea`/`Field` (label, hint, error, required marker), `Skeleton`/`LoadingBlock`, `EmptyState`, `ErrorState` (with retry), `PageHeader`, `Stat`, `Table`/`Td`, `Notice` (info, warning, danger, success), `Tabs`, `Modal`.

App-level: `LinkButton`, `AvailabilityCalendar` (14-day grid; free/held per window), `BookingWorkspace`, `AgreementView`, `InvoiceView`, `ResourceCard`, `BookingStatusBadge`/`UrgencyBadge`, `EmergencyNotice`, `DemoNotice`, `RevenueChart`/`UtilizationChart`.

## States
Every data view renders a loading skeleton, an empty state that explains what will appear there, and an error state with the server's message and a retry.

## Charts
Single-series bars in navy, recessive grid, tooltips, no dual axes, and a table view next to every chart.

## Accessibility (target WCAG 2.2 AA)
Skip-to-content link; labelled form fields; `aria-current` on navigation; `role="dialog"` with `aria-modal`; status conveyed by text as well as colour; focus rings (`focus-visible:ring-4`); printable agreement and invoice (`.no-print`). An automated axe audit is still to do (see `testing-plan.md`).

## Logo
No approved logo was found in the repository. `Wordmark` is a typographic placeholder and should be replaced with the approved asset.
