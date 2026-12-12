# Order quality control system

## Outcome
Create an order-linked, database-backed QC workflow for manufacturers and Ceriga operations: approved requirements, staged inspections, private evidence, defects, rework, reinspection, and explicit shipment release. Preserve existing orders, photos, payment verification, assignment rules, and unrelated working-tree changes.

## Database and authorization
- [NEW] `supabase/migrations/20261021030000_order_quality_control.sql`
- [MODIFY] `supabase/schema.sql`
- Add `qc_requirement_versions`, `qc_inspections`, `qc_defects`, `qc_defect_events`, `qc_evidence`, `qc_shipment_releases`, and `qc_audit_events` with UUID primary keys, order relationships, actor attribution, timestamps, validation constraints, and indexes for order, stage, result, and open defects. Store inspection check snapshots as validated JSON within each inspection.
- Requirements contain named checks, acceptance criteria, optional measurement target/tolerance/unit, and stage. Ceriga approves a version; inspections retain that immutable version. Changes require a new version and invalidate outstanding release when applicable.
- Inspections support sample, pre-production, in-production, final, and reinspection; drafts remain editable, submitted results are immutable. Capture batch/size/colour, produced/inspected/accepted/rejected/held quantities; enforce coherent counts and measurement results on the server. Record defective units separately from defect occurrences. Require explanations for not-applicable checks.
- Failed checks require linked defects. Defects capture severity, affected units, owner, action and due date. Rework completion requires evidence; only a passing linked reinspection closes a defect. Ceriga may explicitly accept a documented deviation.
- Releases record approved quantity, associated final inspection, reviewer and reason. Support partial release with a cumulative quantity ceiling; reject release with unresolved blocking defects or missing final inspection. Lock the order during quantity allocation to prevent concurrent over-release. Shipment transitions require an applicable current release; retain existing shipped records without retroactively rewriting them.
- Use authenticated, server-authorized RPCs for state changes, approval, submission and release; reject direct workflow mutation. Enforce assignments against the actual order, including after reassignment. Customers cannot read internal QC records by default.
- Extend `public.apply_superadmin_access()` with every new application table; invoke it in the migration. Preserve full-email `public.is_superadmin()` authorization and revoke helper execution from browser roles. Superadmins retain CRUD access while validation protects workflow integrity.
- Create a private `qc-evidence` storage bucket with order-scoped read/upload policies, file type/size limits and signed downloads. Submitted evidence cannot be silently replaced or removed by manufacturers. Do not expose service-role credentials.
- Factory account users perform inspections initially; do not rely on the existing local/demo team permission matrix for authorization. Shared staff access requires a verified server-side membership relationship before enabling it.

## Application modules
- [NEW] `src/app/data/qualityControl.ts`: typed domain records, checklist templates, measurement helpers and readable status labels.
- [NEW] `src/app/lib/qualityControlDb.ts`: real reads, RPC writes, evidence uploads/signed URLs, error propagation and report data loading; no demo fallbacks or local-only success messages.
- [NEW] `src/app/components/quality/OrderQualityControl.tsx`: shared order workspace with requirements, inspection history, drafts, open defects, rework, approval and release panels. Privileged controls depend on actual superadmin authorization; the server independently checks every action.
- [NEW] `src/app/components/quality/InspectionEditor.tsx`: mobile-friendly checklist, measurement calculations, photos, batch details, counts, draft save and explicit submission confirmation.
- [NEW] `src/app/components/quality/DefectWorkflow.tsx`: defect details, actions, evidence, event history and linked reinspection.
- [NEW] `src/app/components/quality/QualityControlQueue.tsx`: due inspections, open failures, reinspection, pending review and shipment release status across authorized orders, with search/filter and empty/error/loading states.
- [NEW] `src/app/lib/qualityControlReport.ts`: downloadable PDF report using existing jsPDF dependency, including requirements version, measurements, quantities, defects, evidence references and approval history.

## Integration
- [MODIFY] `src/app/components/manufacturer/AssignedOrderDetails.tsx`: embed the shared QC workspace for assigned production orders, including sample inspection before bulk release where appropriate.
- [MODIFY] `src/app/pages/manufacturer/ManufacturerProduction.tsx`: present the live QC queue alongside paid production orders without mixing demo jobs into QC records.
- [MODIFY] `src/app/pages/superadmin/SuperAdminOrderDetail.tsx`: embed the same workspace for requirement approval, review, deviations and shipment release using the verified persistent order ID.
- [MODIFY] `src/app/components/manufacturer/ManufacturerLayout.tsx` and `src/app/routes.tsx`: add a dedicated Quality Control navigation entry and route.
- [NEW] `src/app/pages/manufacturer/ManufacturerQualityControl.tsx`: dedicated QC queue and order navigation.
- [MODIFY] `src/app/pages/manufacturer/ManufacturerShipping.tsx`: show QC holds and approved quantities for actual orders; connect any persistent dispatch transition to the release checks. Existing local shipping examples must not imply database-backed dispatch.
- [MODIFY] `src/app/lib/ordersDb.ts` and `src/app/lib/superadminDb.ts` only where necessary to route existing persistent shipping/status actions through QC enforcement and refresh displayed order state.

## Verification and deployment
- [NEW] `scripts/test-quality-control.mjs`: isolated Postgres-compatible tests using the existing PGlite setup. Cover full successful workflow, empty results, invalid measurements/counts, requirement approval, immutable submissions, rework/reinspection, partial release limits, direct-write bypasses, reassignment, ordinary account isolation, customer isolation, superadmin access and dispatch holds. Apply the migration twice to verify repeatability and preserve existing fixtures.
- [NEW] `supabase/verify_quality_control_live.sql`: deployed tables, constraints, functions, grants, RLS/storage policies and migration verification.
- [NEW] `supabase/QUALITY_CONTROL.md`: operation guide, state transitions, setup and live verification results.
- [NEW] `task.md`: execution checklist updated during implementation.
- [NEW or MODIFY if present] `system_architecture.md`: persistent QC architecture and authorization notes after completion.
- Run meaningful database tests and `npm run build`; inspect manufacturer/admin UI at desktop and mobile widths. Verify PDF export and private evidence access.
- Apply the authorized additive migration to the configured Supabase project through available authenticated tooling. Verify actual persisted reads/writes and isolation with controlled fixtures and cleanup. If deployment credentials or access are unavailable, complete local implementation and checks, and explicitly report that QC is not live rather than claiming completion.

## Scope boundary
This delivers manual inspection and release workflows. Carrier booking, automatic sampling-standard calculations, customer-visible publishing and a replacement for the entire factory staffing system are outside this implementation.

## Execution
The user authorized implementation directly. Track execution and verification in `task.md`.
