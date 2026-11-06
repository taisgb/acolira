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
