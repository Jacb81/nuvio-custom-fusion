const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const sharp = require(process.env.FUSION_SHARP);

async function main() {
  const [source, target] = process.argv.slice(2);
  await fs.mkdir(target, { recursive: true });
  const manifest = JSON.parse(await fs.readFile(path.join(source, 'nuvio-custom-fusion-v1.0.1.json'), 'utf8'));
  const original = structuredClone(manifest);
  const origin = 'https://jacb81.github.io/nuvio-custom-fusion/';
  const files = new Map();
  let audio = 0;
  let subtitles = 0;
  let technical = 0;
  for (const rule of manifest.filters) {
    const match = /^v1\.0\.1-flags-([a-z]{2})\.svg$/.exec(rule.imageURL.slice(origin.length));
    assert.ok(rule.imageURL.startsWith(origin));
    if (!match) {
      assert.match(rule.imageURL.slice(origin.length), /^v1\.0\.1-technical-[a-z0-9-]+\.png$/);
      technical++;
      continue;
    }
    if (rule.groupId === 'gsub') {
      assert.equal(rule.borderColor, '#00D9F5');
      subtitles++;
    } else {
      assert.ok(rule.id.startsWith('lang_') || rule.id.startsWith('audio_') || rule.groupId === 'glang');
      audio++;
    }
    const name = 'v1.0.2-flag-' + match[1] + '.png';
    files.set(name, rule.imageURL.slice(origin.length));
    rule.imageURL = origin + name;
  }
  assert.deepEqual([manifest.groups.length, manifest.filters.length, audio, subtitles, technical, files.size], [12, 196, 48, 48, 100, 48]);
  for (const code of ['pa', 'mr', 'gu', 'ta', 'te', 'kn', 'ml']) assert.ok(files.has('v1.0.2-flag-' + code + '.png'));
  const restored = structuredClone(manifest);
  for (const rule of restored.filters) {
    const old = files.get(rule.imageURL.slice(origin.length));
    if (old) rule.imageURL = origin + old;
  }
  assert.deepEqual(restored, original);
  for (const [name, input] of files) {
    const svg = await fs.readFile(path.join(source, input), 'utf8');
    assert.match(svg, /viewBox="0 0 (640 480|64 48)"/);
    assert.doesNotMatch(svg, /<(?:text|image|foreignObject)\b|@font-face|(?:href|src)\s*=\s*"https?:/i);
    const [width] = /viewBox="0 0 (\d+) (\d+)"/.exec(svg).slice(1).map(Number);
    const png = await sharp(Buffer.from(svg), { density: Math.round(72 * 256 / width) })
      .resize(256, 192).ensureAlpha().png({ palette: false, progressive: false }).toBuffer();
    assert.deepEqual([...png.subarray(24, 29)], [8, 6, 0, 0, 0]);
    assert.equal(png.readUInt32BE(16), 256);
    assert.equal(png.readUInt32BE(20), 192);
    const stats = await sharp(png).stats();
    assert.ok(stats.channels.slice(0, 3).some(channel => channel.max > channel.min));
    await fs.writeFile(path.join(target, name), png);
  }
  await fs.writeFile(path.join(target, 'nuvio-custom-fusion-v1.0.2.json'), JSON.stringify(manifest, null, 2) + '\n');
  await fs.copyFile(path.join(source, 'v1.0.1-LICENSE-flag-icons.txt'), path.join(target, 'v1.0.2-LICENSE-flag-icons.txt'));
  const attribution = await fs.readFile(path.join(source, 'v1.0.1-ATTRIBUTION.txt'), 'utf8');
  await fs.writeFile(path.join(target, 'v1.0.2-ATTRIBUTION.txt'), attribution + '\nVersion 1.0.2 rasterizes the 48 original flag vectors into RGBA PNG.\n');
  const names = [...files.keys(), 'nuvio-custom-fusion-v1.0.2.json', 'v1.0.2-LICENSE-flag-icons.txt', 'v1.0.2-ATTRIBUTION.txt'].sort();
  const sums = [];
  for (const name of names) {
    const hash = createHash('sha256').update(await fs.readFile(path.join(target, name))).digest('hex');
    sums.push(hash + '  ' + name);
  }
  await fs.writeFile(path.join(target, 'v1.0.2-SHA256SUMS.txt'), sums.join('\n') + '\n');
  console.log({ audio, subtitles, technical, png: files.size, verifiedFiles: sums.length });
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
