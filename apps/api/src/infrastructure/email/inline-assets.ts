import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

/**
 * Assets incorporados ao MIME do e-mail, não servidos pelo site.
 *
 * A pasta apps/api/email-assets deve acompanhar o deploy da API.
 * Os nomes são uma allowlist: conteúdo de usuário nunca vira caminho de arquivo.
 */
export const EMAIL_ASSET_NAMES = [
  'account-updated-v2.png',
  'acolira-logo.png',
  'activity-v2.png',
  'footer-wave.png',
  'goal-v2.png',
  'password-reset-v2.png',
  'patient-invite-v2.png',
  'payment-failed-v2.png',
  'payment-success-v2.png',
  'plan-renewal-v2.png',
  'security-alert-v2.png',
  'subscription-v2.png',
  'verify-email-v2.png',
  'welcome-v2.png',
] as const;

export type EmailAssetName = (typeof EMAIL_ASSET_NAMES)[number];

const cidFor = (name: EmailAssetName): string => `acolira-${name}@assets.acolira.com.br`;

export function inlineAssetUrl(name: EmailAssetName): string {
  return `cid:${cidFor(name)}`;
}

/**
 * Resolve assets a partir do arquivo compilado em dist/src/infrastructure/email.
 * A segunda opção atende execução direta do TypeScript durante testes.
 */
const ASSET_DIRECTORIES = [
  fileURLToPath(new URL('../../../../email-assets/', import.meta.url)),
  fileURLToPath(new URL('../../../email-assets/', import.meta.url)),
] as const;

async function readAsset(name: EmailAssetName): Promise<Buffer> {
  for (const directory of ASSET_DIRECTORIES) {
    try {
      return await readFile(join(directory, name));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
  }

  throw new Error(
    `Acolira email asset missing: ${name}. ` +
    'Ensure apps/api/email-assets is included in the API deployment.',
  );
}

export async function getEmailAssetAttachments(html: string): Promise<Array<{
  filename: EmailAssetName;
  cid: string;
  content: Buffer;
  contentType: 'image/png';
  contentDisposition: 'inline';
}>> {
  const requested = new Set(
    [...html.matchAll(/src=["']cid:([^"' >]+)["']/gi)].map((match) => match[1]),
  );

  const matches = EMAIL_ASSET_NAMES.filter((name) => requested.has(cidFor(name)));
  if (matches.length !== requested.size) {
    throw new Error('An unknown CID image is referenced in the email HTML.');
  }

  return Promise.all(matches.map(async (filename) => ({
    filename,
    cid: cidFor(filename),
    content: await readAsset(filename),
    contentType: 'image/png' as const,
    contentDisposition: 'inline' as const,
  })));
}
