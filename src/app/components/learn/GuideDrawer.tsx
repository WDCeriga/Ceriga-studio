import { Link } from 'react-router';
import { ArrowRight } from 'lucide-react';
import { Drawer } from '../brand/Overlay';
import { readTime, type Guide } from '../../data/resources';

/** One guide, read in place: numbered steps and a link to where you do it. */
export function GuideDrawer({ guide, onClose }: { guide: Guide | null; onClose: () => void }) {
  return (
    <Drawer open={Boolean(guide)} onOpenChange={(o) => { if (!o) onClose(); }} width={520} title={guide?.title ?? ''} sub={guide ? `${guide.category} · ${readTime(guide)} min read` : undefined}
      footer={guide && <><span className="bx-grow" /><Link to={guide.link.to} className="bx-btn bx-btn-dark" onClick={onClose}>{guide.link.label} <ArrowRight size={14} /></Link></>}>
      {guide && (
        <div className="ln-guide">
          <p className="ln-guide-sum">{guide.summary}</p>
          <ol>{guide.steps.map((s, i) => <li key={i}><span>{i + 1}</span><p>{s}</p></li>)}</ol>
        </div>
      )}
    </Drawer>
  );
}

export const openChat = () => window.dispatchEvent(new Event('ceriga:open-chat'));
