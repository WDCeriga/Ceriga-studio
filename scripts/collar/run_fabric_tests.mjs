import { createServer } from 'vite';
import { mkdir, rm, readFile, readdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const output = fileURLToPath(new URL('../../.fabric-test-output/', import.meta.url));
await mkdir(output);
try {
  const vite = await createServer({
    configFile: false, root: fileURLToPath(new URL('../../', import.meta.url)), cacheDir: `${output}vite`,
    esbuild: { jsx: 'automatic' }, server: { middlewareMode: true, watch: null, hmr: false },
    optimizeDeps: { noDiscovery: true, include: [] },
  });
  try {
    const { FABRIC_LIBRARY } = await vite.ssrLoadModule('/src/app/data/garmentFabrics.ts');
    const { preloadFabricScanSurfaces } = await vite.ssrLoadModule('/src/app/lib/fabricTextureScans.ts');
    await preloadFabricScanSurfaces(FABRIC_LIBRARY.flatMap(fabric => [{ fabric }, { fabric, interior: true }]));
    // Each suite reports on its own, so one failure never hides the others.
    const suite = async (label, file, run) => {
      try { console.log('PASS', label, (await vite.ssrLoadModule(`/scripts/collar/${file}`))[run]()); }
      catch (error) { process.exitCode = 1; console.log('FAIL', label, String(error.message).split('\n')[0]); }
    };
    await suite('fabric model', 'test_garment_fabrics.ts', 'verifyFabricModel');
    await suite('material inheritance and interiors', 'test_fabric_inheritance.ts', 'verifyFabricInheritance');
    await suite('fabric texture intensity persistence model', 'test_fabric_texture_intensity.ts', 'verifyFabricTextureIntensity');
    await suite('sparse colour inheritance and drag payloads', 'test_construction_material_editing.tsx', 'verifyMaterialColourModel');
    await suite('hem editing and hem colour precedence', 'test_hem_styles.ts', 'verifyHemEditingState');
    await suite('dedicated source policy', 'test_fabric_sources.ts', 'verifyFabricSources');
    await suite('fabric controls and visible source warnings', 'test_fabric_controls.tsx', 'runFabricControlTests');
    const assetRoot = new URL('../../src/assets/fabrics/', import.meta.url);
    const json = async name => JSON.parse((await readFile(new URL(name, assetRoot), 'utf8')).replace(/^\uFEFF/, ''));
    const manifest = await json('sources.json'), checksums = await json('checksums.json');
    const expectedFiles = ['sources.json', 'checksums.json'];
    const available = manifest.presets.filter(record => record.sourceStatus !== 'unresolved');
    if (available.length !== 53) throw new Error('Library must render all 53 fabrics');
    if (checksums.length !== available.length) throw new Error('Stale checksum entries');
    for (const { fabricPresetId, source, reverse } of available) {
      const checksum = checksums.find(record => record.fabricPresetId === fabricPresetId);
      expectedFiles.push(`swatches/${fabricPresetId}.png`);
      const files = [[source.originalFile, source.sourceSha256], [source.normalizedFile, source.normalizedSha256]];
      if (reverse) files.push([reverse.normalizedFile, reverse.normalizedSha256]);
      for (const [file, expected] of files) {
        expectedFiles.push(file);
        const actual = createHash('sha256').update(await readFile(new URL(file, assetRoot))).digest('hex');
        if (actual !== expected) throw new Error(`Texture checksum mismatch: ${fabricPresetId} ${file}`);
      }
      if (checksum?.sourceSha256 !== source.sourceSha256 || checksum?.outputSha256 !== source.normalizedSha256) throw new Error('Manifest/checksum disagreement');
    }
    const allFiles = async (url, prefix = '') => {
      const result = [];
      for (const entry of await readdir(url, { withFileTypes: true })) {
        const name = `${prefix}${entry.name}`;
        if (entry.isDirectory()) result.push(...await allFiles(new URL(`${entry.name}/`, url), `${name}/`));
        else result.push(name);
      }
      return result;
    };
    if (JSON.stringify((await allFiles(assetRoot)).sort()) !== JSON.stringify(expectedFiles.sort())) throw new Error('Unregistered/placeholder texture files remain');
    console.log('PASS bundled source/output checksums and no orphan textures');
  } finally { await vite.close(); }
} finally { await rm(output, { recursive: true, force: true }); }
