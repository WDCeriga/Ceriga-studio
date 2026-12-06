export type SupportFaq = {
  id: string;
  question: string;
  answer: string;
  /** Where the answer points, for the Help page. */
  link?: { to: string; label: string };
  topic: 'Getting started' | 'Projects' | 'Orders and payment' | 'Account';
};

/** Short answers used by the chat's quick questions and the Help page. Keep them true to the current app. */
export const SUPPORT_FAQS: SupportFaq[] = [
  {
    id: 'start-project',
    topic: 'Getting started',
    question: 'How do I start a new project?',
    answer:
      'Press New project, or open Create in the sidebar, and choose how to start: build a garment from scratch, upload a tech pack you already have, or start from a design. Labels, packaging and artwork have their own editors in Create too.',
    link: { to: '/create', label: 'Open Create' },
  },
  {
    id: 'phone',
    topic: 'Getting started',
    question: 'Can I design on my phone?',
    answer:
      'The editors need a larger screen. On a phone you can upload a tech pack, or turn a design you already have into a tech pack, and follow your orders and inbox.',
  },
  {
    id: 'drafts',
    topic: 'Projects',
    question: 'Where are my saved projects?',
    answer:
      'Everything you save is in Projects. Filter by type and open any project to carry on where you left off.',
    link: { to: '/projects', label: 'Open Projects' },
  },
  {
    id: 'orders',
    topic: 'Orders and payment',
    question: 'How do I track an order?',
    answer:
      'Open Orders and choose an order. It shows what happens next, the current stage, photos from the factory once production starts, and tracking when it ships.',
    link: { to: '/orders', label: 'Open Orders' },
  },
  {
    id: 'payment',
    topic: 'Orders and payment',
    question: 'When am I charged?',
    answer:
      'Nothing is charged when you send a production order. We send a quote, you choose a price option on the order, and you pay for that option. Tech packs are paid for when you buy them. Every payment has a receipt in Billing.',
    link: { to: '/orders/billing', label: 'Open Billing' },
  },
  {
    id: 'files',
    topic: 'Orders and payment',
    question: 'How do I get my tech pack files?',
    answer:
      'Open the tech pack order in Orders. Once it is paid and ready, the order shows how to get your files.',
    link: { to: '/orders?kind=tech-pack', label: 'Tech pack orders' },
  },
  {
    id: 'address',
    topic: 'Account',
    question: 'Can I save my delivery address?',
    answer:
      'Yes. Add a default address in Settings and it is filled in each time you place an order. You can still change it for a single order.',
    link: { to: '/settings?tab=delivery', label: 'Open Settings' },
  },
  {
    id: 'support-human',
    topic: 'Account',
    question: 'Can I talk to a real person?',
    answer:
      'Yes. Write to us in the chat. Quick answers come straight away, and a member of the Ceriga team follows up on anything about your account or orders.',
    link: { to: '/support', label: 'Chat with us' },
  },
];
