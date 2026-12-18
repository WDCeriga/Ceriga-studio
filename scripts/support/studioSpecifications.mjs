/** Specifications shaped like the ones the Studio saves: a short summary, plus the whole design under `builderState`. */
const sizes = (xs, step) => Object.fromEntries(['xs', 's', 'm', 'l', 'xl', 'xxl'].map((size, index) => [size, xs === '' ? '' : String(xs + step * index)]));
const measurements = { chestWidth: sizes(49, 3), halfLength: sizes(65, 2), armhole: sizes(22, 1.5), hoodDepth: sizes('', 0) };
const frames = { front: { key: '["hoodie","regular",0,0]', frames: { base: { x: 182, y: 180, width: 356, height: 360 } } } };
const base = { schemaVersion: 3, source: 'builder', projectId: '11111111-2222-4333-8444-555555555555', fit: 'regular', decoration: [], labels: [], packaging: [], constructionDetails: [], artworkPieces: 1, measurements, measurementUnit: 'cm', displayMeasurementUnit: 'cm', requiredCapabilities: ['DTG'] };
const assignments = { interior: { matchExteriorColour: true, matchExteriorFabric: true }, assignments: {}, garmentDefault: 'french-terry', unlinkedGroups: [], categoryDefaults: { hem: 'rib-1x1', neck: 'rib-1x1', cuffs: 'rib-1x1', lining: 'single-jersey', waistband: 'rib-1x1' } };
const layer = { x: 354.24, y: 377.4787485985984, locked: false, opacity: 100, rotation: 0, shadowBlur: 0, borderWidth: 0, shadowColor: 'rgba(0,0,0,0.55)', aspectLocked: true, shadowOffsetY: 6, printMethod: 'DTG' };

export const plainStudio = { ...base, color: '#242B32', colorName: '', colours: [{ hex: '#242B32', pantone: '' }], imageFiles: { '0123456789abcdef01234567': 'studioArtwork-0123456789abcdef01234567.png' }, extraDetails: {},
  builderState: { fit: 'regular', colors: [{ hex: '#242B32', pantone: '' }], garmentType: 'hoodie', productId: 'hd-001', partColors: { hood: '#9B9B91', neck: '#9B9B91', bodyHem: '#242B32', sleeveLeft: '#E9E2D5', sleeveRight: '#E9E2D5', sleeveHemLeft: '#242B32', sleeveHemRight: '#242B32' },
    materialSpecs: { 'colour:base': '', 'colour:hood': '' }, fabricAssignments: assignments, artworkLayoutFrames: frames, detailPositions: { neck: { top: '10%', left: '14px' } }, fabricTextureIntensity: { parts: {}, garment: 40 }, tshirtAssetSelection: { base: 'studio-hoodie:regular-pullover' },
    studioArtwork: [{ ...layer, id: '1797335860641', side: 'front', type: 'image', content: 'ceriga-image:0123456789abcdef01234567', imagePixels: { width: 834, height: 1198 } }] } };

export const detailedStudio = { ...base, fabricType: 'Piqué', gsm: 220, color: '#304DAC', colorName: '', colours: [{ hex: '#304DAC', pantone: '' }], extraDetails: { fabric: 'Pre-shrunk, please.', labels: 'Use a soft backing.' }, dyeLot: 'Keep one lot',
  builderState: { ...plainStudio.builderState, colors: [{ hex: '#304DAC', pantone: '' }], partColors: { hood: '#E9EEF7', neck: '#E9EEF7', bodyHem: '#304DAC', sleeveLeft: '#D7DB78', sleeveRight: '#304DAC', sleeveHemLeft: '#304DAC', sleeveHemRight: '#304DAC' },
    materialSpecs: { composition: '100% cotton', 'colour:hood': 'Cloud' }, torsoCrop: 8.6, tshirtStitching: { armhole: { style: 'flatlock' } },
    fabricAssignments: { ...assignments, garmentDefault: 'pique', assignments: { base: 'pique', hood: 'pique', bodyHem: 'pique', sleeveLeft: 'pique', sleeveRight: 'pique', sleeveHemLeft: 'pique', sleeveHemRight: 'pique' } },
    tshirtAssetSelection: { base: 'studio-hoodie:regular-pullover', hoodieType: 'oversized', hoodieLining: 'lined', hoodieSleeve: 'flared', hoodiePosition: 'raised', hoodieShoulder: 'drop-shoulder', hoodOpeningFinish: 'stitched' },
    tshirtHemStyles: { editing: { regions: Object.fromEntries(['bodyHem', 'sleeveHemLeft', 'sleeveHemRight'].map(id => [id, { finish: 'none', depthCm: 2.5, firstFoldCm: .8, construction: 'distressed' }])) } },
    garmentWash: { mode: 'natural', seed: 17, type: 'vintage', views: { front: { strokes: [] } }, colour: '#b8afa1' },
    garmentDetails: [{ x: .5, y: .73, id: 'a', fill: '#304DAC', name: 'Kangaroo pocket 1', type: 'pocket', view: 'front' }, { x: .02, y: 1.07, id: 'b', fill: '#2A2424', name: 'Patch 1', type: 'patch', view: 'front', patch: { text: 'cold', material: 'leather', textDepth: .7 } }],
    garmentLabels: [{ id: 'l', category: 'neck', method: 'woven', widthMm: 50, heightMm: 25, position: 'neck-inside', fold: 'end', brand: 'Example', size: 'M', background: '#ffffff', foreground: '#171717', regions: { top: { x: 0, scale: 100 } } }],
    studioArtwork: [{ ...layer, id: 't', side: 'back', type: 'text', content: 'TEAM NAME', color: '#FFFFFF', fontFamily: 'Graduate', colourSlots: [{ id: 'ink', source: '#ffffff', swatch: { hex: '#ffffff' } }] }] } };
