/** Panels inside an uploaded part. Run: npx vite-node scripts/collar/test_uploaded_part_panels.ts */
import { uploadedPartPanels } from '../../src/app/data/uploadedPartPanels';

let passed = 0;
const check = (ok: unknown, message: string) => { if (!ok) throw new Error(message); passed++; };
const sleeve = (lines: string) => `<svg xmlns="http://www.w3.org/2000/svg" width="2048" height="2048" viewBox="0 0 2048 2048"><title>Custom sleeve</title>`
  + `<g id="fabric" fill="#000000"><path fill-rule="evenodd" d="M400,800L700,800L700,1800L400,1800Z"/></g>`
  + `<g id="outline" fill="none" stroke="#141414" stroke-width="4.8"><path d="M400,800L700,800L700,1800L400,1800Z"/></g>`
  + `<g id="construction" fill="none" stroke="#141414">${lines}</g></svg>`;

check(uploadedPartPanels(sleeve(''), 'sleeveLeft', 'Left sleeve').panels.length === 0, 'a plain sleeve has no extra panels');

// A curved panel seam that stops just short of the outline, and a cuff band line.
const seam = '<path data-line-kind="construction" data-panel-seam="true" d="M700,1000C620,1150 520,1300 412,1500" fill="none"/>';
const band = '<path data-line-kind="construction" d="M400,1700L700,1700" fill="none"/>';
const stitch = '<path data-line-kind="stitch" d="M400,1720L700,1720" fill="none" stroke-dasharray="6 6"/>';
const { panels, svgRaw } = uploadedPartPanels(sleeve(seam + band + stitch), 'sleeveLeft', 'Left sleeve');
check(svgRaw === sleeve(seam + band + stitch), 'nothing removed leaves the drawing as it was');
check(panels.length === 2, `the seam and the band each make a panel (got ${panels.length})`);
check(panels.every((panel, index) => panel.id === `sleeveLeftUploadPanel${index + 1}`), 'panel ids are stable');
check(panels[0].name === 'Left sleeve panel 2', 'panels are named after their part');
check(panels.every(panel => /<g id="fabric" fill="#000000"><path fill-rule="evenodd" d="M/.test(panel.svgRaw)), 'each panel has its own fill');
check(panels.every(panel => panel.svgRaw.includes('data-panel-seam') && panel.svgRaw.includes('clip-path=')), 'each panel keeps the lines over it');
check(panels[1].svgRaw.includes('data-line-kind="stitch"'), 'stitching stays on the panel it sits on');

// Taking the seam panel off merges it into the sleeve: its seam goes, the band stays.
const merged = uploadedPartPanels(sleeve(seam + band + stitch), 'sleeveLeft', 'Left sleeve', ['sleeveLeftUploadPanel1']);
check(merged.panels.map(panel => panel.id).join() === 'sleeveLeftUploadPanel2', 'a removed panel is gone and the others keep their ids');
check(!merged.svgRaw.includes('data-panel-seam') && merged.svgRaw.includes('M400,1700L700,1700'), 'only the seam it shared with the sleeve goes');
check(merged.panels[0].svgRaw.includes('data-line-kind="stitch"'), 'stitching elsewhere stays');
// Taking the band off merges it into the panel above, which grows to cover it.
const band2 = uploadedPartPanels(sleeve(seam + band + stitch), 'sleeveLeft', 'Left sleeve', ['sleeveLeftUploadPanel2']);
check(band2.panels.map(panel => panel.id).join() === 'sleeveLeftUploadPanel1' && !band2.svgRaw.includes('M400,1700L700,1700'), 'a band merges into its neighbour');
check(!band2.svgRaw.includes('data-line-kind="stitch"'), 'topstitching along a removed seam goes with it');
console.log(`Uploaded part panels: ${passed} checks passed`);
