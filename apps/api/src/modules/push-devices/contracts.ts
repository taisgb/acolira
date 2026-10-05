import { z } from 'zod';

export const pushPlatform = z.enum(['IOS','ANDROID']);
export const pushProvider = z.literal('EXPO');
export const expoPushToken = z.string().min(16).max(256).regex(/^(Expo|Exponent)PushToken\[[A-Za-z0-9_-]{1,220}\]$/);
export const installationId = z.uuid().regex(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i).transform(v=>v.toLowerCase());
export const registerPushDevice = z.strictObject({
  installationId,
  platform: pushPlatform,
  provider: pushProvider,
  token: expoPushToken,
  appVersion: z.string().trim().min(1).max(32),
});
export const revokePushDevice = z.strictObject({ installationId });
export const pushDeviceView = z.strictObject({ id:z.uuid(), installationId, platform:pushPlatform, provider:pushProvider, registeredAt:z.iso.datetime() });
export type PushRegistration = z.infer<typeof registerPushDevice>;
