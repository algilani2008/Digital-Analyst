# Digital World — SaaS development

Goal: self-service subscriptions, not software sales. Preserve existing public site until release acceptance.

## Milestones
1. Inventory existing pages, tools, dependencies and security; establish baseline browser tests.
2. Responsive Arabic RTL and English LTR design system, accessible navigation, pricing and subscriber workspace.
3. Server-side authentication, tenant isolation, migrations, session revocation, quotas and audit events.
4. Excel/CSV ingestion, validation, deterministic analytics, forecasting, reports and private file storage.
5. AI provider adapters with opt-in data transfer, budgets and usage tracking.
6. Subscription lifecycle, signed payment webhooks, idempotency, sandbox checkout, invoices and admin dashboard.
7. CI: unit, integration, browser, dependency and security checks; load and backup restoration tests.

## Release gates
- No demo authentication in production; no cross-tenant reads or writes.
- No real payment or AI secrets in source; use sandbox and synthetic datasets.
- Verify numerical results against fixtures and Arabic PDF rendering.
- Verify signup, renewal, cancellation, payment failure and replayed webhooks.
- Measure resource use before selecting hosting. No paid services or production deployment without owner approval.
- Review changes in pull requests before merging main.

## Status
Roadmap established. Implementation and tests not yet verified. Existing documented backend target is PHP/MySQL; final architecture requires an inventory and resource assessment.
