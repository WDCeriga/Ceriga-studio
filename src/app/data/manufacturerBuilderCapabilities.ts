/** Optional production choices audited against the redesigned builder (December 2026).
 * Editor tools, exact dimensions, colour codes and fits are order data, not capabilities.
 * Extra specialist processes support future orders; nothing is selected automatically.
 */
export const builderProductionCapabilities = {
  "printing": [
    "Water-based printing",
    "Plastisol printing",
    "Silicone printing",
    "High-density printing",
    "Metallic printing",
    "Fluorescent printing"
  ],
  "washing": [
    "Overdyeing",
    "Preshrinking"
  ],
  "construction": [
    "Single needle stitching",
    "Double needle stitching",
    "Coverstitch",
    "Overlock stitching",
    "Chain stitch sewing",
    "Blind hemming",
    "Binding",
    "Rib bands",
    "Elasticated hems",
    "Adjustable hems",
    "Custom panelling",
    "Pocket construction",
    "Zip installation",
    "Button attachment",
    "Custom necklines",
    "Custom sleeves",
    "Material mixing",
    "Colour matching",
    "Custom fabric blends",
    "Seam sealing",
    "Laser cutting"
  ],
  "branding": [
    "Size labels",
    "Hem labels",
    "Printed fabric labels",
    "Silicone labels",
    "Heat transfer labels",
    "Custom mailers",
    "Custom boxes",
    "Recycled packaging",
    "Compostable packaging"
  ]
} as const;
