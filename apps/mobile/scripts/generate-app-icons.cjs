// Generate launcher assets from the official vector; do not redraw the brand.
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../../..');
const mobile = path.resolve(__dirname, '..');
const sharpPackage = fs.readdirSync(path.join(root, 'node_modules/.pnpm')).find(name => name.startsWith('sharp@'));
if (!sharpPackage) throw new Error('Install workspace dependencies before generating icons.');
const sharp = require(path.join(root, 'node_modules/.pnpm', sharpPackage, 'node_modules/sharp'));
const source = fs.readFileSync(path.join(root, 'assets/brand/acolira-simbolo.svg'), 'utf8');
const background = '#F5F7F5';
const out = path.join(mobile, 'assets/app-icon');
fs.mkdirSync(out, { recursive: true });
function svg(size, monochrome = false) {
  let result = source.replace('width="30" height="30"', `width="${size}" height="${size}"`);
  if (monochrome) result = result.replace('stroke="#365d4c"', 'stroke="#FFFFFF"');
  return Buffer.from(result);
}
async function icon(size, ratio, transparent = false, monochrome = false) {
  const mark = await sharp(svg(Math.round(size * ratio), monochrome)).png().toBuffer();
  return sharp({ create: { width: size, height: size, channels: 4, background: transparent ? '#00000000' : background } })
    .composite([{ input: mark, gravity: 'centre' }]).png().toBuffer();
}
(async () => {
  const main = await icon(1024, .62);
  const foreground = await icon(1024, .5, true);
  const mono = await icon(1024, .5, true, true);
  fs.writeFileSync(path.join(out, 'icon.png'), main);
  fs.writeFileSync(path.join(out, 'adaptive-foreground.png'), foreground);
  fs.writeFileSync(path.join(out, 'adaptive-monochrome.png'), mono);
  // Keep the existing native checkout in sync without regenerating unrelated plugins.
  const res = path.join(mobile, 'android/app/src/main/res');
  if (fs.existsSync(res)) {
    for (const [density, scale] of Object.entries({ mdpi:1, hdpi:1.5, xhdpi:2, xxhdpi:3, xxxhdpi:4 })) {
      const dir = path.join(res, `mipmap-${density}`);
      fs.mkdirSync(dir, { recursive: true });
      const size = Math.round(48 * scale);
      await sharp(main).resize(size, size).webp({ lossless:true }).toFile(path.join(dir, 'ic_launcher.webp'));
      const mask = Buffer.from(`<svg width="${size}" height="${size}"><circle cx="${size/2}" cy="${size/2}" r="${size/2}" fill="white"/></svg>`);
      await sharp(main).resize(size, size).composite([{input:mask,blend:'dest-in'}]).webp({lossless:true}).toFile(path.join(dir,'ic_launcher_round.webp'));
      await sharp(foreground).resize(Math.round(108*scale)).png().toFile(path.join(dir,'ic_launcher_foreground.png'));
      await sharp(mono).resize(Math.round(108*scale)).png().toFile(path.join(dir,'ic_launcher_monochrome.png'));
    }
    const dir = path.join(res, 'mipmap-anydpi-v26');
    fs.mkdirSync(dir, { recursive:true });
    const xml = '<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n  <background android:drawable="@color/acolira_icon_background"/>\n  <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n  <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>\n</adaptive-icon>\n';
    for (const name of ['ic_launcher','ic_launcher_round']) fs.writeFileSync(path.join(dir, `${name}.xml`),xml);
    fs.writeFileSync(path.join(res, 'values/acolira_icon.xml'),`<?xml version="1.0" encoding="utf-8"?>\n<resources><color name="acolira_icon_background">${background}</color></resources>\n`);
  }
  console.log('Acolira app icons generated from assets/brand/acolira-simbolo.svg');
})().catch(error => { console.error(error); process.exitCode=1; });
