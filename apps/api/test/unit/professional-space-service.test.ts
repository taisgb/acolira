import { readFileSync } from 'node:fs';
import { expect, it, vi } from 'vitest';
import { ProfessionalSpaceService, type ProfessionalSpaceRepository } from '../../src/modules/professional-space/service.js';
import { BillingService } from '../../src/modules/billing/service.js';
import type { BillingRepository } from '../../src/modules/billing/repository.js';
import type { EntitlementService } from '../../src/modules/entitlements/service.js';
const patient = { userId: '01996c00-0000-7000-8000-000000000001', role: 'PATIENT' as const };
const professional = { ...patient, role: 'PSYCHOLOGIST' as const };
function fixture() {
  const repository = { patientProfessionalSpace: vi.fn(async () => null), patientProfessionalSpaceBySlug: vi.fn(async () => null), setProfessionalLogo: vi.fn(), slugAvailable: vi.fn() };
  const entitlements = { hasFeature: vi.fn(async () => false) };
  const service = new ProfessionalSpaceService(repository as unknown as ProfessionalSpaceRepository, entitlements);
  return { repository, entitlements, service };
}
it.each(['ADMIN', 'PSYCHOLOGIST'] as const)('rejects %s patient identity requests before querying', async role => {
  const f = fixture();
  await expect(f.service.patientProfessionalSpace({ ...patient, role })).rejects.toMatchObject({ code: 'ACCESS_DENIED', statusCode: 403 });
  expect(f.repository.patientProfessionalSpace).not.toHaveBeenCalled();
});
it('preserves absent linkage and scopes slug lookup to the authenticated patient', async () => {
  const f = fixture();
  await expect(f.service.patientProfessionalSpaceBySlug(patient, 'consultorio')).resolves.toBeNull();
  expect(f.repository.patientProfessionalSpaceBySlug).toHaveBeenCalledWith(patient, 'consultorio');
});
it('keeps the plan gate before querying slug availability', async () => {
  const f = fixture();
  await expect(f.service.slugAvailability(professional, 'consultorio')).rejects.toMatchObject({ code: 'FEATURE_NOT_AVAILABLE' });
  expect(f.repository.slugAvailable).not.toHaveBeenCalled();
});
it('rejects invalid logo data before persistence', async () => {
  const f = fixture();
  await expect(f.service.setProfessionalLogo(professional, Buffer.from('invalid'), 'image/png')).rejects.toMatchObject({ code: 'INVALID_IMAGE' });
  expect(f.repository.setProfessionalLogo).not.toHaveBeenCalled();
});
it('keeps the legacy billing facade compatible without requiring a payment provider', async () => {
  const f = fixture();
  const billing = new BillingService(f.repository as unknown as BillingRepository, f.entitlements as unknown as EntitlementService, null);
  await expect(billing.patientProfessionalSpace(patient)).resolves.toBeNull();
  expect(f.repository.patientProfessionalSpace).toHaveBeenCalledWith(patient);
});

const settings = { spaceName: null, welcomeMessage: null, accentTheme: 'SAGE', active: true, publicBio: null, guidance: null, registration: null, showCrp: false, showBio: false, siteUrl: null, schedulingUrl: null, whatsappUrl: null, instagramUrl: null };
it('does not treat PROFESSIONAL_SPACE as permission to set a custom color', async () => {
  const repository = { setProfessionalSpace: vi.fn() };
  const service = new ProfessionalSpaceService(repository as unknown as ProfessionalSpaceRepository, { hasFeature: vi.fn(async (_identity, feature) => feature === 'PROFESSIONAL_SPACE') });
  await expect(service.setProfessionalSpace(professional, { ...settings, accentHex: '#112233' })).rejects.toMatchObject({ code: 'FEATURE_NOT_AVAILABLE' });
  expect(repository.setProfessionalSpace).not.toHaveBeenCalled();
});
it('allows old clients to save settings without erasing stored HEX after downgrade', async () => {
  const repository = { setProfessionalSpace: vi.fn(async () => true), professionalSpace: vi.fn(async () => ({ accent_theme: 'SAGE', accent_hex: '#112233' })) };
  const service = new ProfessionalSpaceService(repository as unknown as ProfessionalSpaceRepository, { hasFeature: vi.fn(async (_identity, feature) => feature === 'PROFESSIONAL_SPACE') });
  const result = await service.setProfessionalSpace(professional, settings);
  expect(result).toMatchObject({ accentHex: '#112233', customColorEnabled: false });
  expect(repository.setProfessionalSpace).toHaveBeenCalledWith(professional, settings);
});
it('permits HEX updates only with the dedicated feature', async () => {
  const repository = { setProfessionalSpace: vi.fn(async () => true), professionalSpace: vi.fn(async () => null) };
  const service = new ProfessionalSpaceService(repository as unknown as ProfessionalSpaceRepository, { hasFeature: vi.fn(async () => true) });
  await service.setProfessionalSpace(professional, { ...settings, accentHex: '#123456' });
  expect(repository.setProfessionalSpace).toHaveBeenCalledWith(professional, { ...settings, accentHex: '#123456' });
});

it.each(['ADVANCED', 'BETA', 'GUEST'])('0048 enables custom color settings for %s without changing plan limits', async code => {
  const sql = readFileSync(new URL('../../migrations/0048_professional_space_hex.up.sql', import.meta.url), 'utf8');
  const grant = sql.match(/SELECT\s+p\.id\s*,\s*'CUSTOM_SPACE_COLOR'\s*,\s*p\.code\s+IN\s*\(([^)]+)\)\s*FROM\s+app\.plans\s+AS\s+p\b/i);
  expect(grant).not.toBeNull();
  const eligible = [...grant![1]!.matchAll(/'([^']+)'/g)].map(match => match[1]);
  expect(eligible).toEqual(['ADVANCED', 'BETA', 'GUEST']);
  expect(sql).not.toMatch(/(?:UPDATE|DELETE FROM|ALTER TABLE) app\.(?:plans|plan_prices|subscriptions)\b/i);
  const repository = { setProfessionalSpace: vi.fn(async () => true), professionalSpace: vi.fn(async () => null) };
  const service = new ProfessionalSpaceService(repository as unknown as ProfessionalSpaceRepository, { hasFeature: vi.fn(async (_identity, feature) => feature === 'PROFESSIONAL_SPACE' || feature === 'CUSTOM_SPACE_COLOR' && eligible.includes(code)) });
  const view = await service.setProfessionalSpace(professional, { ...settings, accentHex: '#112233' });
  expect(view).toMatchObject({ enabled: true, customColorEnabled: true });
  expect(repository.setProfessionalSpace).toHaveBeenCalledWith(professional, { ...settings, accentHex: '#112233' });
});
