import { invitationCreate } from '../care/contracts.js';
import { AppError } from '../../shared/errors.js';

/** Public field-specific codes only; never return Zod input, database errors or recipient data. */
export function parseInvitationCreate(value: unknown) {
  const result = invitationCreate.safeParse(value);
  if (result.success) return result.data;
  const fields = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  const issues = result.error.issues;
  let code = 'INVITATION_INVALID_REQUEST';
  if (!issues.some(issue => issue.code === 'unrecognized_keys')) {
    if (issues.some(issue => issue.path[0] === 'email')) code = 'INVITATION_INVALID_EMAIL';
    else if (typeof fields.firstName === 'string' && typeof fields.lastName === 'string'
      && `${fields.firstName.trim()} ${fields.lastName.trim()}`.length > 100) code = 'INVITATION_NAME_TOO_LONG';
    else for (const [field, required, invalid] of [
      ['firstName', 'INVITATION_FIRST_NAME_REQUIRED', 'INVITATION_INVALID_FIRST_NAME'],
      ['lastName', 'INVITATION_LAST_NAME_REQUIRED', 'INVITATION_INVALID_LAST_NAME'],
    ] as const) {
      if (issues.some(issue => issue.path[0] === field)) {
        const fieldValue = fields[field];
        code = fieldValue === undefined || (typeof fieldValue === 'string' && !fieldValue.trim()) ? required : invalid;
        break;
      }
    }
  }
  throw new AppError(code, 400);
}
