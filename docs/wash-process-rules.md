# Wash and finish: process rules

Reviewed 21 October 2026. These rules describe the standard processes offered by the builder. Specialist factory methods can differ; a design confirmation is not a manufacturability certification.

## Technical evidence

- [Cotton Incorporated: Garment finishing](https://cottonworks.com/learning-hub/finishing/garment-finishing/): stonewashing abrades the garment during tumbling. Cellulase acts on cellulose and can reduce strength. Standard acid/snow washing creates irregular discharge during machine processing. Brushing and spraying are separate ways of applying discharge locally. Outcomes depend on fabric, dye and process conditions.
- [Archroma: BACTOSOL](https://www.archroma.com/textile-effects/products/bactosol): enzymes serve specific functions. The offered biopolishing wash targets cellulosic fabric; it must not be represented as a universal treatment for synthetic fibre.
- [Cotton Incorporated: Dyeing basics](https://cottonworks.com/learning-hub/dyeing/dyeing-basics/): pigment coloration needs a binder and is distinct from dyes penetrating fibre. Dye choice, fixation and fastness matter. Garment dye and overdye are coloration operations rather than arbitrary local fade masks.
- [Archroma: Dyeing](https://www.archroma.com/textile-effects/solutions/dyeing): cellulosic, polyester, polyamide and wool substrates need different dye systems. Synthetic fabric alone does not make every dyeing process impossible.
- [Cotton Incorporated: Lab dip process](https://cottonworks.com/learning-hub/dyeing/lab-dip-process/): shade approval uses the specified substrate; the recipe changes with fibre and dye class.
- [The LYCRA Company: fibre durability](https://www.lycra.com.cn/en/business/news/discover-secret-durable-swimwear): ordinary elastane can be damaged by chlorine; specially engineered chlorine-resistant fibres differ. No universal assumption about a stretch blend's chlorine resistance is justified.

## Implemented product limits (conservative design decisions)

- None: no added treatment controls.
- Enzyme: specifically cellulase biopolishing; whole-garment application. Disabled only when a fully specified composition has no cellulose. Blends remain sample-dependent. No guaranteed local bleaching or tinting.
- Stone: overall abrasion and relative worn appearance. A placed or brushed fade is allowed as hand-finishing intent (sanding or spray), sampled by the factory. No independent chemical-colour selector.
- Acid/snow: standard overall, irregular discharge. Placed and brushed fades are allowed as spray/brush discharge intent (Cotton Incorporated lists brushing and spraying as local discharge methods), never presented as the machine acid wash itself. Existing dye and stretch components need factory verification; the app does not prescribe chlorine or a chemical recipe.
- Vintage and legacy mineral: appearance briefs, not uniquely defined recipes. Local placement and brush tools remain available as reference intent, with an explicit factory-method/sample qualification.
- Pigment: overall pigment colour and washdown appearance; binder, preparation and suitability need verification. Placed and brushed fades are allowed as spray/brush washdown intent, sampled by the factory.
- Garment dye and overdye: overall target colour; no fading intensity, feathered edges, local brush or seam-wear construction controls. Dyeing synthetics is not categorically disabled.
- Saved unsupported masks are ignored by the effective process settings and specification. Choosing another process resets incompatible editable settings; the original state remains recoverable through undo.
- Strength numbers describe visual intent, never chemical concentrations, processing time or a guarantee of reproducibility. Generic previews are illustrative and do not certify a fabric/dye combination.

Known limits: supplier dye class, dye readiness, treatment recipes, coatings and trim compatibility are not stored in the current product. Unknown information prompts factory sampling instead of invented compatibility claims or unsupported numerical cutoffs.

[Rit: Overdyeing](https://www.ritdye.com/faq/can-i-change-the-color-of-a-garment-by-overdyeing-it-with-a-new-dye-color/) distinguishes darkening from colour removal needed before a lighter result. The builder uses a darkening-only overdye approximation and does not expose a lightening preview for overdye. Garment-dye target colours remain subject to fabric preparation and shade approval.


## Placement (updated 2026-12-10)

Fading washes (vintage, mineral, acid/snow, stone, pigment) offer: whole garment, centre, shoulders, hem, sleeves (garments with sleeves only), seams & edges, random patches, chosen panels and a custom painted/shaped area. Centre, shoulder, hem and random presets are positioned on the measured body panel, so hoods, sleeves and straps do not pull them off-centre. Enzyme, garment dye and overdye remain whole-garment.

## Visual appearance review — 12 December 2026

Reference checks: Los Angeles Apparel's [1801 finish comparison](https://losangelesapparel.net/pages/this-is-the-1801) and [mineral-wash product](https://www.losangelesapparel-imprintable.net/product/1801MW/SS-Mineral-Wash-Crew-65oz.html), Comfort Colors' [2026 catalogue](https://online.flippingbook.com/view/1026136313), and Cotton Incorporated's [garment washing bulletin](https://www.cottoninc.com/wp-content/uploads/2017/12/TRI-3005-Garment-Washing-Techniques-for-Cotton-Apparel.pdf). Product photographs and the supplied colour-block thermal are appearance references, not quantified factory recipes.

The shared preview now separates gentle pigment/vintage washdown, broader mineral mottling, broken acid/snow discharge, finer stone abrasion and restrained enzyme biopolishing. Garment dye remains a target colour and overdye remains darkening-only. A wash name alone cannot specify every commercial effect; fibre, original coloration and finishing conditions affect the outcome. Fold shadows and fabric weave must not be baked into pigment-wear marks.

The earlier preview attenuated fading through noise alpha, placement opacity and blend. Whole-garment fade coverage and centre spread were revised; families now have separate deterministic noise profiles, and enzyme lightening is restrained. Native blend/spread/softness/contrast/noise-scale/tone/seed controls are also exposed to the AI. These remain visual controls, not process dosages.

Free renderer validation: `node scripts/ai-eval/verify-wash-appearances.mjs` renders actual SVG pixels with equal controls. It checks visibility, distinct families, enzyme restraint, acid contrast, zero/no-wash identity and non-lightening overdye. It does not certify photorealistic garment drape or reproduction accuracy.

## Stitching (January 2027)

- Thread is drawn strand by strand in `sewnStitch.ts` and kept close to real size on the garment (`sewnScale`); pictures in the panel may enlarge it.
- Seams a garment leaves plain (hood edge, hood centre, neck, shoulders, sides, pocket) are listed from its own panels and only sewn once added (`added`).
- Lines customers draw are stored as fractions of the garment's size (`lines`), so they follow every size. They are also listed in the tech pack.
- Small pictures in the wash and stitching panels always show the customer's own garment, never a stand-in shape.
- Sashiko is specified at about 6 stitches per inch. Hand sashiko stitches are roughly 2 to 7 mm long with a shorter gap ([Creativebug](https://www.creativebug.com/transcript/pdf/1355), [Purl Soho](https://www.purlsoho.com/create/sashiko/)); there is no single standard, so the sample settles it.
- Tie dye uses fibre reactive dye, which needs cotton or another plant fibre ([Dharma Trading](https://www.dharmatrading.com/blogs/t/tie-dye-instructions)). Polyester does not take it and blends come out paler.
