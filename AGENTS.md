# AGENTS.md — Digital World execution instructions

## Owner mandate
This repository is **Digital World (العالم الرقمي)**, a subscription SaaS for individuals and companies to analyze their data. **Do not sell source code or software licenses.** Implement actual functionality, not just a roadmap, mock screens or status reports. The repository is public: never commit secrets or customer data.

## Working protocol
1. Inspect the current repository and existing functionality before replacing anything. Prefer incremental changes and preserve useful features and the deployed GitHub Pages website.
2. Work in `development` or feature branches based on it; do not merge into `main`, deploy production, purchase paid services, turn on live payments, or use real customer data without owner's approval.
3. Make pragmatic architecture decisions yourself; minimize maintenance and hosting cost for 50–200 initial subscribers, while allowing future growth. Existing documentation mentions PHP/MySQL, but inspect what truly exists before choosing a server stack.
4. **Write code and run tests**; for each feature report tested/not tested, links to commits/PRs, and any external blocker. If the execution environment lacks shell, browser, deployment or write access, be explicit; do not claim complete implementation.
5. Keep a current `DEVELOPMENT_STATUS.md` checklist: completed + tested, in progress, remaining, exact next command, environment variables required. Do not quietly replace functioning flows with demonstrations.
6. No need to ask owner about ordinary UI, code, library or architecture choices. Obtain explicit permission for spending, production release, live payments, or destructive migrations.
7. For each completed update, keep the working source in the execution environment, push the reviewed revision to GitHub, and prepare a versioned source ZIP for the owner’s desktop. Use `scripts/export-source.sh` on a committed revision and share the matching GitHub archive link when the owner’s device is unavailable. Never include customer files, local databases or credentials in the source archive.

## Product and UX
- Premium cohesive responsive accessible design, Arabic RTL + English LTR, light/dark modes, mobile/tablet/desktop. Build homepage, features, use cases, pricing, FAQ, legal/help/contact, login/register/reset, authenticated workspace and owner admin dashboard.
- Free trial plus configurable monthly/annual paid tiers, storage/analysis/AI quotas, cancellation, upgrade/downgrade, invoices, coupons and tenant/team permissions.
- Subscriber workspace: projects, Excel/CSV/JSON files, cleaning, transformations, KPI dashboards, deterministic statistics, forecasts with measured error/uncertainty, reports (Arabic PDF, Excel, CSV), history, private storage and AI data chat.
- Specialized templates for sales, finance, HR, inventory, marketing, e-commerce, operations and feasibility study.
- Admin: subscriptions, users, roles, pricing, coupons, content, payments/invoices, MRR/ARR, AI usage/costs, logs, support tickets, platform health, backups.

## Security, infrastructure, integration
- Real server-side authentication/session management, tenant isolation on every data access path, authorization, CSRF/XSS/SQLi/rate-limit defenses, file validation, private object storage and audit trail. No localStorage-only production auth.
- AI provider adapters for OpenAI, Claude and Gemini with server-held API keys, metering/budgets, consent before transfer, tenant separation and safe prompt handling. Use mocks for integration tests when keys are absent; do not claim live integrations pass.
- Payment gateway abstraction compatible with Saudi and international options; use sandbox, signed and idempotent webhook handling; no live credentials or real charges. Currency/tax/invoicing designed for Saudi applicability, flag legal/accounting review required before launch.
- Choose deployment and hosting after measuring actual resource requirements; document Docker/Compose, environment examples, backup/restore, monitoring, CI/CD and rollback.

## Execution sequence
A. Audit repository, run existing app/tests, document baseline and risks; begin design system and remove/contain demo auth risks.
B. Build accessible responsive public site and functional subscriber/admin layout; capture screenshots in test runs.
C. Implement back-end auth, tenancy, migrations, storage and quotas with automated isolation tests.
D. Implement deterministic CSV/Excel analytics and accurate exports, then forecasting and provider-independent AI adapters.
E. Implement subscription lifecycle, sandbox payment and invoices; test renewal, failed payment, cancellation and webhook replays.
F. Implement admin, support, localization and monitoring.
G. Run unit/integration/API/browser/security/accessibility tests, load benchmarks at 10/50/100/200 concurrent users where environment permits, backup/restore drill, then prepare deployment docs.

Use Playwright for browser E2E, appropriate unit/integration runner for chosen stack, dependency/secrets scanning, and GitHub Actions. Repair failures and rerun. No untested claims.

## Acceptance criteria
- A user can sign up, choose sandbox tier/payment, upload a real workbook, analyze it, save private results, generate a correctly rendered Arabic PDF and manage a subscription.
- The owner can configure plans and see actual subscription and platform usage metrics.
- Users cannot access another tenant's records/files/AI conversations.
- No secrets or production customer data committed; no insecure demo credentials used in production.
- CI is green and key workflows have automated tests. Unavailable external systems are clearly documented as blockers.
- Provide demo URL only if actually deployed and verified, with exact tested status.
