# User roles & permissions

## Platform roles (`User.platformRole`)
| Role | Marketplace capabilities |
|---|---|
| Guest | Browse, search, view listings, provider profiles and quotes |
| MEMBER (HNW member) | Everything a guest can do, plus B2C booking requests (eligible listings only), pay, cancel, rate and dispute their own bookings, and register a provider organisation |
| SUPPORT_AGENT | Read-only admin console and org workspaces; cannot see patient details |
| PLATFORM_ADMIN | Approve and suspend organisations, credentials and listings; resolve disputes; settle; run the expiry job |
| SUPER_ADMIN | Same as platform admin (role management UI is planned) |

## Organisation roles (`OrgMembership.role`), ranked VIEWER < STAFF < ADMIN < OWNER
| Action | Minimum |
|---|---|
| View workspace, bookings, analytics | VIEWER |
| Availability windows, census, bed verification, checklist, confirm admission, start/complete, cancel, open disputes | STAFF |
| Approve/reject requests, create and edit listings, add credentials and professionals, sign agreements, pay (B2B), view finance, respond to ratings | ADMIN |
| Submit the organisation for verification | OWNER |

Dashboards per provider type (`/partner/[orgId]`): **hospital** (bed census, OTs, staff, admissions, B2B hiring), **doctor practice** (own availability and credentials), **diagnostic lab** (tests, equipment time, B2B), **equipment owner** (rentals and time), **staffing agency** (roster and staff listings). The HNW administrator uses `/admin/marketplace`.

Role checks are enforced in the API (`requireOrgRole`, `@PlatformRoles`, `@AdminOnly`) and covered by integration tests.
