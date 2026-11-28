import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// android/ e versionada: o EAS Build NAO sincroniza app.config.ts com ela. Este teste
// impede divergencia entre o manifesto nativo, a assinatura de release e a configuracao do app.
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const manifest = read('../android/app/src/main/AndroidManifest.xml');
const gradle = read('../android/app/build.gradle');
const appConfig = read('../app.config.ts');
const eas = JSON.parse(read('../eas.json'));

test('release nunca e assinado com a chave de debug e o build sem assinatura falha', () => {
  const release = /buildTypes\s*\{[\s\S]*?\n\s{8}release\s*\{([\s\S]*?)\n\s{8}\}/.exec(gradle)?.[1] ?? '';
  assert.ok(release.length > 0, 'bloco release encontrado');
  assert.doesNotMatch(release, /signingConfig\s+signingConfigs\.debug/);
  assert.match(gradle, /taskGraph\.whenReady/);
  assert.match(gradle, /config\.name == "debug"/);
});

test('App Links: host por placeholder, autoVerify e os mesmos caminhos de app.config.ts', () => {
  assert.match(gradle, /addManifestPlaceholders\(\[appLinkHost: appLinkHost\]\)/);
  assert.match(gradle, /EXPO_PUBLIC_LINK_HOST/);
  const filter = /<intent-filter android:autoVerify="true">([\s\S]*?)<\/intent-filter>/.exec(manifest)?.[1] ?? '';
  assert.match(filter, /android:host="\$\{appLinkHost\}" android:pathPrefix="\/accept-invitation"/);
  assert.match(filter, /android:host="\$\{appLinkHost\}" android:path="\/confirm-email-change"/);
  assert.doesNotMatch(manifest, /android:host="(?!\$\{appLinkHost\})/);
  assert.match(appConfig, /pathPrefix: "\/accept-invitation"/);
  assert.match(appConfig, /path: "\/confirm-email-change"/);
});

test('manifesto principal: sem backup automatico, notificacoes declaradas, sem overlay', () => {
  assert.match(manifest, /android:allowBackup="false"/);
  assert.match(manifest, /android\.permission\.POST_NOTIFICATIONS/);
  assert.doesNotMatch(manifest, /SYSTEM_ALERT_WINDOW/);
  assert.doesNotMatch(manifest, /usesCleartextTraffic="true"/);
});

test('distribuicao interna Android gera APK instalavel e producao usa canal proprio', () => {
  assert.equal(eas.build.staging.distribution, 'internal');
  assert.equal(eas.build.staging.android.buildType, 'apk');
  assert.equal(eas.build.production.channel, 'production');
  assert.notEqual(eas.build.staging.env.EXPO_PUBLIC_LINK_HOST, eas.build.production.env.EXPO_PUBLIC_LINK_HOST);
});
