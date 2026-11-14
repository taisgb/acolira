// A recuperação de conta encerrada acontece na página web (sem deep link novo): o app só a abre no navegador.
export const ACCOUNT_RECOVERY_WEB_PATH = "/recuperar-conta";
export const ACCOUNT_RECOVERY_LINK_LABEL = "Recuperar conta encerrada";

export function accountRecoveryUrl(linkHost: string): string {
  if (!/^[a-z0-9.-]+$/i.test(linkHost)) throw new Error("Host de link inválido");
  return `https://${linkHost}${ACCOUNT_RECOVERY_WEB_PATH}`;
}
