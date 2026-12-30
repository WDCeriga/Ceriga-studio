/**
 * Ceriga AI design knowledge. Searchable by the assistant (search_design_knowledge) instead of living in the prompt.
 * Every entry says what kind of knowledge it is, so the assistant never passes general guidance off as a factory specification:
 *   general       - widely used design practice
 *   manufacturing - typical production guidance; the factory confirms actual limits
 *   ceriga        - what Ceriga's tools can do
 * Add entries freely: keep them short, factual and sourced from established practice.
 */
export type KnowledgeKind = 'general' | 'manufacturing' | 'ceriga';
export type KnowledgeEntry = { id: string; topic: string; kind: KnowledgeKind; title: string; text: string; tags: string[] };

export const DESIGN_KNOWLEDGE: KnowledgeEntry[] = [
  // Fabric and weight
  { id: 'gsm-tees', topic: 'fabric', kind: 'manufacturing', title: 'T-shirt fabric weights', tags: ['gsm', 'tshirt', 'jersey', 'heavyweight'],
    text: 'Light tees are about 130–160 GSM, standard 160–200 GSM, heavyweight 220–300 GSM. Heavier jersey drapes less and holds a boxy shape; it suits streetwear. Single jersey is the usual tee base; interlock is smoother and more stable.' },
  { id: 'gsm-fleece', topic: 'fabric', kind: 'manufacturing', title: 'Sweatshirt and hoodie fabric weights', tags: ['gsm', 'hoodie', 'fleece', 'terry', 'heavyweight', 'premium'],
    text: 'Midweight hoodies are about 280–350 GSM; heavyweight 380–500 GSM. French terry (looped back) is lighter and better for warm climates; brushed fleece is warmer and softer inside. Premium heavyweight hoodies typically pair 400–500 GSM fleece with 2×2 rib cuffs and hem. Actual availability and GSM are confirmed by the mill.' },
  { id: 'rib-trims', topic: 'fabric', kind: 'manufacturing', title: 'Rib trims', tags: ['rib', 'cuff', 'hem', 'neck', 'waistband'],
    text: '1×1 rib is fine and flexible (tee necklines). 2×2 rib is chunkier and recovers well (hoodie cuffs, hems, waistbands). Rib usually contains a little elastane (around 5%) for recovery.' },
  { id: 'fabric-library', topic: 'fabric', kind: 'ceriga', title: 'Ceriga fabric library', tags: ['library', 'fabric', 'composition'],
    text: 'The Builder fabric library gives representative compositions and weights for visualisation and specification drafts. They are not supplier claims: final composition and GSM are confirmed with the factory before production.' },
  // Fit
  { id: 'fits', topic: 'fit', kind: 'general', title: 'Fit vocabulary', tags: ['fit', 'oversized', 'boxy', 'slim', 'relaxed', 'cropped', 'drop shoulder'],
    text: 'Slim follows the body; regular has moderate ease; relaxed adds ease through chest and sleeve; boxy is wide and short with a square silhouette; oversized adds width and usually length plus a dropped shoulder. Cropped shortens body length (often 5–10 cm off). Dropped shoulders move the shoulder seam down the arm and widen the sleeve opening.' },
  { id: 'ease', topic: 'fit', kind: 'general', title: 'Changing proportion', tags: ['length', 'width', 'sleeve', 'proportion', 'measurements'],
    text: 'Small changes read clearly on garments: 2–3 cm in body length or 1–2 cm in sleeve opening is noticeable. When cropping a wide garment, check the width-to-length ratio so it does not look stunted. Wider sleeves usually need a wider armhole and bicep together.' },
  { id: 'grading', topic: 'fit', kind: 'manufacturing', title: 'Grading', tags: ['grading', 'sizes', 'size chart', 'tolerance'],
    text: 'Grading steps between sizes are often 2–5 cm on chest width and 1–2 cm on length for tops, but brands set their own rules. Production tolerances are commonly ±1–2 cm on large measurements and ±0.5 cm on small ones; the factory confirms them.' },
  // Print
  { id: 'print-areas', topic: 'print', kind: 'manufacturing', title: 'Typical print areas', tags: ['placement', 'chest', 'back', 'sleeve', 'size'],
    text: 'Full front: usually 25–30 cm wide, top about 7–10 cm below the collar seam. Left chest: 7–10 cm wide, centred roughly 18–23 cm below the shoulder point. Full back: up to about 30×40 cm. Back neck: 5–8 cm wide. Sleeve: up to about 8 cm wide. Exact maxima depend on the print method and garment size.' },
  { id: 'screen-print', topic: 'print', kind: 'manufacturing', title: 'Screen printing', tags: ['screen print', 'colours', 'ink', 'vector', 'halftone', 'plastisol', 'water-based'],
    text: 'Each colour needs its own screen, so cost rises with colour count; 1–4 spot colours is typical. Artwork should be vector or high-resolution separations. Keep lines at least about 0.5 mm and text cap height at least about 3–5 mm for clean results. Gradients become halftones (often 35–65 lpi on garments). Water-based and discharge inks feel softer; plastisol is brighter and more opaque.' },
  { id: 'dtg-dtf', topic: 'print', kind: 'manufacturing', title: 'DTG and DTF', tags: ['dtg', 'dtf', 'full colour', 'photo', 'raster'],
    text: 'DTG prints full colour straight onto the garment, best on high-cotton fabrics, softer hand, less vivid on dark garments. DTF transfers full-colour film, works on more fabrics and holds fine detail but has a film feel. Both accept raster artwork; provide at least 300 DPI at final print size.' },
  { id: 'puff', topic: 'print', kind: 'manufacturing', title: 'Puff and specialty inks', tags: ['puff', 'foil', 'specialty', 'texture'],
    text: 'Puff ink rises when cured; keep strokes at least about 2–3 mm and avoid tiny counters. Foil and metallic finishes need simple shapes and may crack with heavy stretch.' },
  { id: 'raster-vector', topic: 'print', kind: 'manufacturing', title: 'Raster vs vector', tags: ['vector', 'raster', 'resolution', 'dpi', 'generated', 'trace'],
    text: 'Vector artwork scales cleanly and suits screen printing, embroidery digitising and labels. Raster artwork (photos, generated illustrations) suits DTG/DTF at 300 DPI at print size; for screen print or embroidery it usually needs tracing or separation first.' },
  // Embroidery
  { id: 'embroidery', topic: 'embroidery', kind: 'manufacturing', title: 'Embroidery limits', tags: ['embroidery', 'stitch', 'text', 'small', 'patch'],
    text: 'Keep embroidered text at least about 5–6 mm cap height (about 4 mm minimum for simple sans serifs), lines at least about 1 mm, and satin columns no wider than about 10–12 mm (wider areas use fill stitches). Avoid gradients and very fine detail; limit thread colours (often up to 6–12). Artwork is digitised into a stitch file by the factory.' },
  // Typography
  { id: 'type-pairing', topic: 'typography', kind: 'general', title: 'Type pairing and hierarchy', tags: ['font', 'pairing', 'hierarchy', 'typography'],
    text: 'Use one display face for the headline and at most one supporting face. Create hierarchy with size (a 2–4× jump), weight and spacing rather than many fonts. Tracking out small uppercase captions (5–15%) improves legibility; tight tracking suits large condensed headlines.' },
  { id: 'type-styles', topic: 'typography', kind: 'general', title: 'Type by direction', tags: ['vintage', 'varsity', 'streetwear', 'luxury', 'western', 'gothic', 'script', 'racing'],
    text: 'Varsity and college: slab or athletic block faces (Graduate, Jersey 10), often arched. Streetwear: heavy condensed sans (Anton, Bebas Neue, Archivo Black), blackletter or graffiti marker. Luxury: high-contrast serif (Abril Fatface) or restrained sans with generous tracking. Vintage racing: condensed italics, number plates, speed stripes. Western: slab serifs like Rye. Script: Pinyon Script for elegant, Yellowtail or Lobster for retro.' },
  // Colour
  { id: 'palettes', topic: 'colour', kind: 'general', title: 'Limited palettes', tags: ['colour', 'palette', 'vintage', 'contrast'],
    text: 'Two or three inks read as intentional and keep screen-print costs down. Vintage palettes use warm off-whites, faded reds, mustard, navy and washed black. Ensure ink contrasts with the garment: light inks on dark garments may need an underbase in screen printing.' },
  { id: 'colour-refs', topic: 'colour', kind: 'manufacturing', title: 'Colour references', tags: ['pantone', 'tcx', 'colour match', 'reference'],
    text: 'Textiles are usually matched to Pantone TCX or the mill\'s lab dips; print inks to Pantone C/U. A screen hex is only a visual target until the brand confirms a physical reference.' },
  { id: 'washed', topic: 'colour', kind: 'general', title: 'Washed and faded colours', tags: ['washed', 'faded', 'vintage', 'pigment', 'acid', 'charcoal'],
    text: 'Washed colours are desaturated and slightly lighter (e.g. washed charcoal around #4a4a4c, washed black around #3a3a3c). Pigment dye and garment dye give soft, uneven vintage colour; acid or snow wash gives high-contrast mottling; enzyme and stone wash soften and fade.' },
  // Composition
  { id: 'composition', topic: 'composition', kind: 'general', title: 'Graphic composition', tags: ['layout', 'composition', 'hierarchy', 'balance', 'back print'],
    text: 'Pick one focal element, then support it with type and small details. Common garment layouts: centred stack, arch over emblem, badge or crest, top-left chest plus big back, vertical sleeve text. Leave breathing room inside the print area; align elements on the centre line.' },
  // Labels
  { id: 'woven-labels', topic: 'label', kind: 'manufacturing', title: 'Woven labels', tags: ['woven', 'neck label', 'size', 'detail'],
    text: 'Woven labels are durable and premium but cannot hold very fine detail: keep text at least about 1.5–2 mm cap height and strokes at least about 0.3 mm. Common neck sizes are about 50×20 to 70×30 mm with end or centre folds. Printed satin or cotton labels hold finer detail; heat-transfer labels are tagless.' },
  { id: 'care-legal', topic: 'label', kind: 'manufacturing', title: 'Care label content', tags: ['care', 'composition', 'origin', 'legal', 'fibre'],
    text: 'Many markets legally require fibre composition, care instructions and country of origin (for example the EU Textile Regulation 1007/2011 for fibre names, and the US Textile Act and Care Labeling Rule). Requirements differ by market. Only the brand can supply true values; Ceriga never fills them in for you.' },
  { id: 'hang-tags', topic: 'label', kind: 'general', title: 'Hang tags', tags: ['hang tag', 'swing tag', 'card'],
    text: 'Hang tags are typically 50×90 mm card, 350–450 GSM, with brand on the front and product or story on the back, plus space for size, price and barcode stickers.' },
  // Packaging
  { id: 'pack-safe', topic: 'packaging', kind: 'manufacturing', title: 'Packaging artwork', tags: ['bleed', 'safe area', 'dieline', 'packaging'],
    text: 'Printed packaging uses a dieline: add about 3 mm bleed beyond cut lines and keep text and logos about 3–5 mm inside them. Avoid placing key artwork across folds. Mailers need a clear area for the shipping label.' },
  { id: 'pack-unboxing', topic: 'packaging', kind: 'general', title: 'Premium unboxing', tags: ['premium', 'unboxing', 'tissue', 'sticker', 'insert', 'mailer box', 'rigid box'],
    text: 'Premium unboxing layers a printed outer (often minimal, brand on lid), a contrast interior print or message under the lid, branded tissue sealed with a sticker, and a thank-you or care insert. Rigid and magnetic boxes feel most premium; printed mailer boxes balance cost and impact. Finishes: soft-touch lamination, foil, emboss or deboss.' },
  { id: 'pack-sizes', topic: 'packaging', kind: 'manufacturing', title: 'Packaging sizes', tags: ['size', 'mailer', 'polybag', 'hoodie', 'tshirt'],
    text: 'Folded tees often fit about 250×350 mm polybags; folded hoodies about 300×400 mm mailers or boxes about 300×250×80 mm. Confirm with the folded garment and the factory before ordering.' },
  { id: 'polybag-warning', topic: 'packaging', kind: 'manufacturing', title: 'Polybag warnings', tags: ['polybag', 'warning', 'suffocation', 'recycling'],
    text: 'Many retailers and markets require a suffocation warning on polybags above a certain size, plus recycling marks. Check the destination market\'s rules.' },
  // Production
  { id: 'production-check', topic: 'production', kind: 'ceriga', title: 'Ceriga production checks', tags: ['production', 'ready', 'check', 'validation'],
    text: 'Ceriga checks small text, fine strokes, colour counts, raster resolution, label requirements and unconfirmed packaging dimensions. Passing the checks means no known issues; the factory still confirms final specifications.' },
  { id: 'ai-images', topic: 'production', kind: 'ceriga', title: 'Generated images', tags: ['generated', 'ai', 'image', 'vectorise', 'trace'],
    text: 'Ceriga AI draws graphics as editable layers of shapes and brush strokes. A print on an uploaded design or reference is recreated the same way, never cut out as a picture. Pictures it generates on request are raster image layers: they can be filtered, cropped, background-removed and traced, or rebuilt by the AI as editable shapes, but they are not vector until then.' },
  // Style
  { id: 'streetwear', topic: 'style', kind: 'general', title: 'Streetwear', tags: ['streetwear', 'oversized', 'graphic', 'heavyweight'],
    text: 'Heavyweight fabrics, boxy or oversized fits, dropped shoulders, large back prints with smaller front hits, bold condensed or blackletter type, washed or garment-dyed colours, puff or distressed prints.' },
  { id: 'luxury', topic: 'style', kind: 'general', title: 'Luxury and minimal', tags: ['luxury', 'minimal', 'premium', 'quiet'],
    text: 'Restraint: tonal colours, small embroidered or debossed marks, refined serif or widely tracked sans, premium fabrics (dense jersey, brushed fleece), clean finishing, woven labels and rigid packaging.' },
  { id: 'sport-technical', topic: 'style', kind: 'general', title: 'Sportswear and technical', tags: ['sportswear', 'technical', 'workwear', 'utility', 'athletic'],
    text: 'Sportswear: numbers, stripes, mesh, contrast panels, athletic type. Technical: nylon and taslan, reflective details, utility pockets, toggles, minimal monochrome branding. Workwear: twill and canvas, triple stitching, patch pockets, heritage badges.' },
  { id: 'vintage', topic: 'style', kind: 'general', title: 'Vintage and heritage', tags: ['vintage', 'retro', 'heritage', 'distressed', 'faded'],
    text: 'Faded or pigment-dyed garments, cracked or distressed prints at moderate strength, limited warm palettes, collegiate or racing typography, arched text, badges and established dates. Keep distressing light enough that text stays legible.' },
];

export function searchKnowledge(query: string, topic?: string, limit = 4) {
  const words = query.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length > 2);
  return DESIGN_KNOWLEDGE
    .filter(entry => !topic || topic === 'any' || entry.topic === topic)
    .map(entry => {
      const haystack = `${entry.title} ${entry.tags.join(' ')} ${entry.text}`.toLowerCase();
      const score = words.reduce((sum, word) => sum + (entry.tags.some(tag => tag.includes(word)) ? 3 : 0) + (entry.title.toLowerCase().includes(word) ? 2 : 0) + (haystack.includes(word) ? 1 : 0), 0);
      return { entry, score };
    })
    .filter(item => item.score > 0 || topic && topic !== 'any')
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ entry }) => ({ title: entry.title, kind: entry.kind, guidance: entry.text }));
}
