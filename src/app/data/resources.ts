/** Written guides for Help and Resources. Each one walks through a real flow in Ceriga and links to it. */
export type GuideCategory = 'Getting started' | 'Builders' | 'Production' | 'Branding' | 'Tips';

export type Guide = {
  id: string;
  title: string;
  category: GuideCategory;
  summary: string;
  steps: string[];
  link: { label: string; to: string };
};

export const GUIDE_CATEGORIES: GuideCategory[] = ['Getting started', 'Builders', 'Production', 'Branding', 'Tips'];

export const GUIDES: Guide[] = [
  {
    id: 'getting-started',
    title: 'Getting started with Ceriga',
    category: 'Getting started',
    summary: 'From an empty account to your first quote: create a project, design it, and send it to us.',
    steps: [
      'Press New project and choose what you are making: a garment, labels, packaging or artwork.',
      'Give it a name. Projects save as you go, and you can reopen them from Projects at any time.',
      'Work through the Builder sections on the left: Fit & sizing, Fabric & colour, Garment details, Artwork & prints, Labels & tags and Packaging.',
      'In Quantities & quote, choose how many of each size and request a quote. It’s free. We reply in your Inbox with prices for each quantity.',
      'Choose a quantity and pay to start production. Track it in Orders.',
    ],
    link: { label: 'Start a project', to: '/create' },
  },
  {
    id: 'brand-kit',
    title: 'Set up your Brand Kit',
    category: 'Branding',
    summary: 'Save your logo, colours and fonts once, then find them first in every Builder.',
    steps: [
      'Open Brand Kit and add your logo. Ceriga checks its background and can suggest colours from it.',
      'Confirm each colour, and add a production reference only when you have checked it against a physical swatch.',
      'Choose display, body and label fonts. They appear first in every font picker.',
      'Use in a project copies what you choose into one project. Later kit changes never change it by themselves.',
    ],
    link: { label: 'Open Brand Kit', to: '/brand' },
  },
  {
    id: 'garment-builder',
    title: 'Design a garment in the Builder',
    category: 'Builders',
    summary: 'Fit, fabric, colour and garment details, with a live garment that updates as you go.',
    steps: [
      'In Fit & sizing, choose a fit and adjust measurements for each size. Units follow your Settings.',
      'In Fabric & colour, choose a fabric, then drag a colour onto the garment or a single part.',
      'Garment details covers necklines, sleeves, hems, pockets, seams and stitching. Each choice shows on the garment.',
      'Everything is saved to the project, so you can leave and come back.',
    ],
    link: { label: 'Design a garment', to: '/create/new/garment' },
  },
  {
    id: 'artwork',
    title: 'Add artwork and prints',
    category: 'Builders',
    summary: 'Upload artwork or make it in Artwork Studio, then place it on the garment.',
    steps: [
      'Open Artwork & prints and upload a PNG, SVG or JPG, or create artwork in Artwork Studio.',
      'Drag it onto the garment and set the print method, size and position.',
      'Saved artwork lives in your Asset Library, so you can reuse it on any project.',
    ],
    link: { label: 'Open Artwork Studio', to: '/create/new/artwork' },
  },
  {
    id: 'labels',
    title: 'Design labels and tags',
    category: 'Builders',
    summary: 'Main labels, care labels, size tabs and hang tags, with the details factories need.',
    steps: [
      'Start a label set from Create, or add labels in a garment’s Labels & tags section.',
      'Choose a label type, then its material, size and fold. The preview shows the real proportions.',
      'Fibre content, care and country of origin are set per garment, and checked before you order.',
      'Save a set to your Brand Kit to copy it into other garments.',
    ],
    link: { label: 'Design labels', to: '/create/new/labels' },
  },
  {
    id: 'packaging',
    title: 'Create custom packaging',
    category: 'Builders',
    summary: 'Mailers, boxes and polybags with your artwork on every face.',
    steps: [
      'Start a packaging project and choose the type and size.',
      'Pick the material and colour, then place artwork on each face.',
      'Send it for a quote on its own or with a garment order.',
    ],
    link: { label: 'Create packaging', to: '/create/new/packaging' },
  },
  {
    id: 'tech-pack',
    title: 'Upload a tech pack',
    category: 'Production',
    summary: 'Already have a tech pack? Upload it and get a quote without redesigning.',
    steps: [
      'Choose Upload tech pack and add your PDF or files.',
      'Tell us the garment type and the quantities you are considering.',
      'We check it and reply with questions or a quote in your Inbox.',
    ],
    link: { label: 'Upload a tech pack', to: '/studio/tech-pack' },
  },
  {
    id: 'quotes',
    title: 'Quotes, samples and bulk orders',
    category: 'Production',
    summary: 'How pricing works, what a sample includes, and when you pay.',
    steps: [
      'Every quote lists a price for a sample and for each production quantity, with the price per piece.',
      'Prices are held for six weeks from the quote date.',
      'You pay when you choose a quantity. Nothing is charged before that.',
      'A sample is one garment made first, so you can check fit and finish before the full production run.',
    ],
    link: { label: 'See your orders', to: '/orders' },
  },
  {
    id: 'tracking',
    title: 'Track production and delivery',
    category: 'Production',
    summary: 'Follow an order from confirmation to your door.',
    steps: [
      'Orders shows each order’s stage: confirmed, in production, quality check and shipping, and tells you when you need to act.',
      'Updates also arrive in your Inbox, and by email if you turn that on in Settings.',
      'Tracking appears on the order as soon as it ships.',
    ],
    link: { label: 'Open Orders', to: '/orders' },
  },
  {
    id: 'colour-tips',
    title: 'Getting colours right',
    category: 'Tips',
    summary: 'Screens and fabric differ. How to make sure the colour you see is the colour you get.',
    steps: [
      'Treat on-screen colours as a guide. Monitors and dyes never match exactly.',
      'If colour matters, give a Pantone TCX code from a physical swatch book, or send us a swatch.',
      'Ask for a lab dip on your quote to approve the dyed colour before bulk.',
    ],
    link: { label: 'Open Brand Kit colours', to: '/brand?tab=colours' },
  },
  {
    id: 'files-tips',
    title: 'Preparing artwork files',
    category: 'Tips',
    summary: 'File types and sizes that print cleanly.',
    steps: [
      'Vector files (SVG, PDF) stay sharp at any size. Use them for logos and type.',
      'For images, export at the print size at 300 DPI with a transparent background.',
      'Convert fonts to outlines, or upload the font to Ceriga with the rights to use it.',
    ],
    link: { label: 'Open Asset Library', to: '/library' },
  },
];

export const LEARNING_PATHS: { id: string; title: string; text: string; guides: string[] }[] = [
  { id: 'first-garment', title: 'Your first garment', text: 'Design, quote and order one piece.', guides: ['getting-started', 'garment-builder', 'artwork', 'quotes'] },
  { id: 'brand', title: 'Build your brand', text: 'Logo, colours, labels and packaging that match.', guides: ['brand-kit', 'labels', 'packaging', 'colour-tips'] },
  { id: 'production', title: 'From tech pack to delivery', text: 'Bring your own specs and get them made.', guides: ['tech-pack', 'quotes', 'tracking'] },
];

/** Minutes to read, at about 200 words a minute. */
export function readTime(g: Guide) {
  const words = [g.summary, ...g.steps].join(' ').split(/\s+/).length;
  return Math.max(1, Math.round(words / 200));
}
