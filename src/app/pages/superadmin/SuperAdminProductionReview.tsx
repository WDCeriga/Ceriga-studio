import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { Link, useLocation, useParams, useSearchParams } from 'react-router';
import { ArrowLeft, ArrowUpRight } from 'lucide-react';
import { SuperAdminAssignmentConsole } from './SuperAdminAssignmentConsole';
import { SuperAdminQualityControl } from './SuperAdminQualityControl';
import { SuperAdminOrderReviewQueue } from './SuperAdminOrderReviewQueue';
import './superadmin-production-review.css';

export function SuperAdminProductionReview() {
  useCerigaTranslation();

  const { orderId } = useParams();
  const { pathname } = useLocation();
  const [params] = useSearchParams();
  const quality = Boolean(orderId) || pathname.startsWith('/superadmin/quality-control') || params.get('view') === 'quality';
  const pricing = !quality && params.get('view') === 'pricing';
  const view = quality ? 'Quality control' : pricing ? 'Price review' : 'Assignment';

  return (
    <div className="sa-page admin-production-review" data-view={quality ? 'quality' : pricing ? 'pricing' : 'assignment'}>
      <p className="sa-crumb">
        {cerigaTranslate("adminShell.operations")}<span aria-hidden="true"> / </span>{cerigaTranslate("nav.review")}
      </p>
      <header className="sa-page-head">
        <h1>{cerigaTranslate("nav.review")}</h1>
      </header>
      <nav className="sa-tabs" aria-label={cerigaTranslate("interface.text_ac577c79a7b57974")}>
        <Link className="sa-tab" to="/superadmin/assignment" aria-current={view === 'Assignment' ? 'page' : undefined}>{cerigaTranslate("interface.text_153cdaaec56103da")}</Link>
        <Link className="sa-tab" to="/superadmin/assignment?view=pricing" aria-current={pricing ? 'page' : undefined}>{cerigaTranslate("interface.text_69017a5771a9d89d")}</Link>
        <Link className="sa-tab" to="/superadmin/assignment?view=quality" aria-current={quality ? 'page' : undefined}>{cerigaTranslate("interface.text_4e732d31fab58380")}</Link>
      </nav>
      <section aria-label={view}>
        {orderId && <div className="production-review-report-links">
          <Link to="/superadmin/assignment?view=quality"><ArrowLeft size={14} />{cerigaTranslate("interface.text_bac78464d363591c")}</Link>
          <Link to={`/superadmin/orders/${orderId}`}>{cerigaTranslate("interface.text_17f9a9c935463a95")}<ArrowUpRight size={14} /></Link>
        </div>}
        {quality ? <SuperAdminQualityControl embedded /> : pricing ? <SuperAdminOrderReviewQueue /> : <SuperAdminAssignmentConsole embedded />}
      </section>
    </div>
  );
}
