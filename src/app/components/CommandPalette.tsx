import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Search, CornerDownLeft } from 'lucide-react';
import { useUserOrders } from '../data/userOrders';
import { useProjects } from '../hooks/useProjects';
import { useAuth } from '../contexts/AuthContext';
import { listAssetProjects, listLocalAssetProjects, type AssetProject } from '../lib/assetLibrary';
import { builderPath } from '../lib/projectFlow';
import { garmentLabel } from '../lib/appOverview';
import { useCerigaTranslation, type TranslationKey } from '../i18n/i18n';

type Item = { id: string; group: string; label: string; hint?: string; to: string; keywords?: string };
type StaticItem = { id: string; groupKey: TranslationKey; labelKey: TranslationKey; to: string; keywords?: string };

const PAGES: StaticItem[] = [
  { id: 'p-home', groupKey: 'palette.goTo', labelKey: 'palette.home', to: '/dashboard' },
  { id: 'p-projects', groupKey: 'palette.goTo', labelKey: 'palette.projects', to: '/projects', keywords: 'drafts saved' },
  { id: 'p-orders', groupKey: 'palette.goTo', labelKey: 'palette.orders', to: '/orders', keywords: 'production quotes tracking' },
  { id: 'p-purchases', groupKey: 'palette.goTo', labelKey: 'palette.billing', to: '/orders/billing', keywords: 'purchases payments receipts invoices billing' },
  { id: 'p-inbox', groupKey: 'palette.goTo', labelKey: 'palette.inbox', to: '/inbox', keywords: 'notifications messages' },
  { id: 'p-settings', groupKey: 'palette.goTo', labelKey: 'palette.settings', to: '/settings', keywords: 'profile account preferences' },
  { id: 'p-delivery', groupKey: 'palette.goTo', labelKey: 'palette.defaultAddress', to: '/settings?tab=delivery', keywords: 'shipping address' },
  { id: 'p-help', groupKey: 'palette.goTo', labelKey: 'palette.help', to: '/help', keywords: 'support faq questions guide' },
  { id: 'p-resources', groupKey: 'palette.goTo', labelKey: 'palette.resources', to: '/resources', keywords: 'guides learn tutorials how to' },
  { id: 'p-chat', groupKey: 'palette.goTo', labelKey: 'palette.chat', to: '/support', keywords: 'support contact message team' },
  { id: 'p-library', groupKey: 'palette.goTo', labelKey: 'palette.assetLibrary', to: '/library', keywords: 'library artwork logos graphics' },
];
const ACTIONS: StaticItem[] = [
  { id: 'a-new', groupKey: 'palette.create', labelKey: 'palette.newProject', to: '/create' },
  { id: 'a-pack', groupKey: 'palette.create', labelKey: 'palette.uploadTechPack', to: '/studio/tech-pack', keywords: 'pdf check' },
  { id: 'a-design', groupKey: 'palette.create', labelKey: 'palette.designToTechPack', to: '/create/new/design', keywords: 'upload sketch mockup ai' },
  { id: 'a-scratch', groupKey: 'palette.create', labelKey: 'palette.designFromScratch', to: '/create/new/garment', keywords: 'builder tshirt hoodie joggers tank' },
  { id: 'a-pkg', groupKey: 'palette.create', labelKey: 'palette.designPackaging', to: '/create/new/packaging', keywords: 'polybag box tag' },
  { id: 'a-photo', groupKey: 'palette.create', labelKey: 'palette.photoToMockup', to: '/create/new/photo' },
];

/** ⌘K: one box to reach any page, project, order or action. */
export function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useCerigaTranslation();
  const navigate = useNavigate();
  const orders = useUserOrders();
  const { projects } = useProjects();
  const [query, setQuery] = useState('');
  const { user } = useAuth();
  const [assets, setAssets] = useState<AssetProject[]>([]);
  // Artwork is loaded only when the palette opens, so it never slows the page.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const userId = user?.id ?? null;
    void listAssetProjects(userId)
      .catch(() => listLocalAssetProjects(userId))
      .then((list) => { if (!cancelled) setAssets(list); })
      .catch(() => { /* search still works without artwork */ });
    return () => { cancelled = true; };
  }, [open, user?.id]);
  const [active, setActive] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActive(0);
    requestAnimationFrame(() => input.current?.focus());
  }, [open]);

  const items = useMemo(() => {
    const goTo = t('palette.goTo');
    const groupProjects = t('palette.groupProjects');
    const groupArtwork = t('palette.groupArtwork');
    const groupOrders = t('palette.groupOrders');
    const all: Item[] = [
      ...ACTIONS.map((a) => ({ id: a.id, group: t(a.groupKey), label: t(a.labelKey), to: a.to, keywords: a.keywords })),
      ...PAGES.map((a) => ({ id: a.id, group: t(a.groupKey), label: t(a.labelKey), to: a.to, keywords: a.keywords })),
      ...projects.map((p) => ({ id: `pr-${p.id}`, group: groupProjects, label: p.name, hint: garmentLabel(p.garment_type), to: builderPath(p.product_id, p.flow_type, p.id) })),
      ...assets.map((a) => ({ id: `as-${a.id}`, group: groupArtwork, label: a.name || t('palette.untitledArtwork'), hint: t('palette.groupArtwork'), to: `/artwork/${encodeURIComponent(a.id)}`, keywords: 'asset logo graphic' })),
      ...orders.map((o) => ({ id: `or-${o.id}`, group: groupOrders, label: o.productName, hint: o.statusLabel, to: `/orders/${o.id}`, keywords: `${o.id} ${o.garmentType}` })),
    ];
    const q = query.trim().toLowerCase();
    if (!q) return all.filter((i) => i.group !== groupOrders && i.group !== groupProjects && i.group !== groupArtwork).concat(all.filter((i) => i.group === groupOrders).slice(0, 4));
    const words = q.split(/\s+/);
    return all.filter((i) => {
      const hay = `${i.label} ${i.hint ?? ''} ${i.keywords ?? ''} ${i.group}`.toLowerCase();
      return words.every((w) => hay.includes(w));
    }).slice(0, 30);
  }, [query, projects, orders, assets, t]);

  useEffect(() => setActive(0), [query]);
  useEffect(() => {
    list.current?.querySelector(`[data-index="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  if (!open) return null;

  const go = (item?: Item) => {
    if (!item) return;
    onClose();
    navigate(item.to);
  };

  let lastGroup = '';
  return (
    <div className="cx cx-palette-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="cx-palette" role="dialog" aria-modal="true" aria-label={t('common.search')}>
        <div className="cx-palette-input">
          <Search size={15} aria-hidden="true" />
          <input
            ref={input}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('palette.searchPlaceholder')}
            aria-label={t('common.search')}
            role="combobox"
            aria-expanded="true"
            aria-controls="cx-palette-list"
            aria-activedescendant={items[active] ? `cx-pal-${items[active].id}` : undefined}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(items.length - 1, a + 1)); }
              else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
              else if (e.key === 'Enter') { e.preventDefault(); go(items[active]); }
              else if (e.key === 'Escape') { e.preventDefault(); onClose(); }
            }}
          />
          <kbd>{t('palette.esc')}</kbd>
        </div>
        <div className="cx-palette-list" id="cx-palette-list" role="listbox" ref={list}>
          {items.length === 0 && <p className="cx-meta" style={{ padding: '18px 14px', margin: 0 }}>{t('palette.noResults', { query })}</p>}
          {items.map((item, index) => {
            const header = item.group !== lastGroup ? item.group : null;
            lastGroup = item.group;
            return (
              <div key={item.id}>
                {header && <p className="cx-palette-group">{header}</p>}
                <button
                  type="button"
                  id={`cx-pal-${item.id}`}
                  role="option"
                  aria-selected={index === active}
                  data-index={index}
                  className="cx-palette-item"
                  onMouseMove={() => setActive(index)}
                  onClick={() => go(item)}
                >
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</span>
                  {item.hint && <span className="cx-meta">{item.hint}</span>}
                  {index === active && <CornerDownLeft size={13} color="var(--cx-faint)" />}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
