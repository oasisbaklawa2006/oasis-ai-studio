/**
 * Vendored permission namespace from Core #272 migration
 * `20261101030000_ai_studio_scoped_access_v1.sql` (oasis-supabase-core).
 * CI does not clone Core; refresh this fixture when Mission Control certifies a new revision.
 */
export const CORE_272_SCOPED_ACCESS_PERMISSION_EVIDENCE = `
'ai_studio.app.access',
'ai_studio.products.read','ai_studio.products.create','ai_studio.products.update',
'ai_studio.products.review','ai_studio.media.manage','ai_studio.catalogues.view',
'ai_studio.catalogues.build','ai_studio.catalogues.review',
'ai_studio.catalogues.distribute','ai_studio.pricing.propose',
'ai_studio.pricing.select_approved','ai_studio.ai.use',
'ai_studio.settings.manage','ai_studio.users.manage','ai_studio.audit.read'
`;
