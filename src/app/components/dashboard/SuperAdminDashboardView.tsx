import { ORDERS_TO_ASSIGN, QUALITY_ORDERS, QUOTES_TO_REVIEW } from '../../lib/ordersLinks';
import { activeLocale as cerigaLocale } from '../../i18n/i18n';
import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../../i18n/i18n';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Plus } from 'lucide-react';
import { displayMoney } from '../../lib/accountCurrency';
import {
  ACTIVITY_LABELS,
  STAGE_LABELS,
  TASK_LABELS,
  dashboardActivityPath,
  dashboardOrderPath,
  dashboardTaskPath,
  waitingSince,
  type DashboardData,
  type DashboardTask,
} from '../../lib/dashboard';

type Props = {
  data: DashboardData | null;
  loading: boolean;
  error: string;
  days: number;
  search: string;
  stage: string;
  sort: string;
  onSearch: (value: string) => void;
  onStage: (value: string) => void;
  onSort: (value: 'asc' | 'desc') => void;
  onRefresh: () => void;
};

/** Visible attention rows before "Show more". The RPC returns at most 12. */
const ATTENTION_PREVIEW = 3;
const DAY_MS = 86_400_000;

function stamp(iso: string | null): string {
  if (!iso) return cerigaTranslate('adminDashboard.notRecorded');
  const value = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(value.getTime())) return cerigaTranslate('adminDashboard.notRecorded');
  const day = value.toLocaleDateString(cerigaLocale(), { day: 'numeric', month: 'short' });
  if (iso.length === 10) return day;
  const time = value.toLocaleTimeString(cerigaLocale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  return `${day} · ${time}`;
}

function daysOverdue(deadline: string | null): number {
  if (!deadline) return 0;
  const due = new Date(deadline.length === 10 ? `${deadline}T23:59:59` : deadline).getTime();
  return Number.isFinite(due) ? Math.max(1, Math.ceil((Date.now() - due) / DAY_MS)) : 0;
}

function taskEyebrow(task: DashboardTask): string {
  if (task.overdue) {
    const count = daysOverdue(task.deadline);
    return count ? cerigaTranslate('adminDashboard.daysOverdue', { count }) : cerigaTranslate('adminDashboard.overdue');
  }
  if (task.priority === 1) return cerigaTranslate('adminDashboard.priority');
  return cerigaTranslateLabel(waitingSince(task.waiting_since));
}

export function SuperAdminDashboardView({ data, loading, error, days, search, stage, sort, onSearch, onStage, onSort, onRefresh }: Props) {
  useCerigaTranslation();
  const navigate = useNavigate();
  const [showAllTasks, setShowAllTasks] = useState(false);
  const counts = data?.counts;
  const today = new Date().toLocaleDateString(cerigaLocale(), { weekday: 'long', day: 'numeric', month: 'long' });

  const kpis = [
    { key: 'active', labelKey: 'adminDashboard.kpiActive', noteKey: 'adminDashboard.kpiActiveNote', value: counts?.active, to: '/superadmin/orders' },
    { key: 'assignment', labelKey: 'adminDashboard.kpiAssignment', noteKey: 'adminDashboard.kpiAssignmentNote', value: counts?.assignment, to: ORDERS_TO_ASSIGN },
    { key: 'quotes', labelKey: 'adminDashboard.kpiQuotes', noteKey: 'adminDashboard.kpiPendingNote', value: counts?.quoteReview, to: QUOTES_TO_REVIEW },
    { key: 'qc', labelKey: 'adminDashboard.kpiQc', noteKey: 'adminDashboard.kpiPendingNote', value: counts?.qcPending, to: QUALITY_ORDERS },
  ];

  const tasks = data?.tasks ?? [];
  const visibleTasks = showAllTasks ? tasks : tasks.slice(0, ATTENTION_PREVIEW);
  const hiddenTasks = tasks.length - visibleTasks.length;
  const filtered = Boolean(search.trim()) || stage !== 'all';
  const quoteHours = data?.metrics.quoteHours;

  return (
    <div className="sa-page sa-dashboard" aria-busy={loading}>
      <p className="sa-crumb">
        {cerigaTranslate('adminShell.workspace')}<span aria-hidden="true"> / </span>{cerigaTranslate('adminShell.dashboard')}
      </p>
      <header className="sa-page-head">
        <div>
          <h1>{cerigaTranslate('adminDashboard.title')}</h1>
          <p className="sa-page-sub">
            {counts
              ? cerigaTranslate('adminDashboard.subtitle', { date: today, count: counts.active })
              : today}
          </p>
        </div>
        <div className="sa-page-actions">
          <button type="button" className="sa-btn sa-btn-secondary" disabled={loading} onClick={onRefresh}>
            {loading ? cerigaTranslate('adminDashboard.refreshing') : cerigaTranslate('adminDashboard.refresh')}
          </button>
          <Link to="/superadmin/orders?create=1" className="sa-btn sa-btn-primary">
            <Plus aria-hidden="true" />
            {cerigaTranslate('adminDashboard.createOrder')}
          </Link>
        </div>
      </header>

      {error && (
        <div className="sa-alert" role="alert">
          <span>
            {cerigaTranslateLabel(error)}
            {data ? ` ${cerigaTranslate('adminDashboard.staleData')}` : ''}
          </span>
          <button type="button" className="sa-link-button" disabled={loading} onClick={onRefresh}>
            {cerigaTranslate('adminDashboard.tryAgain')}
          </button>
        </div>
      )}

      {!data && loading && (
        <div className="sa-panel sa-loading" role="status">{cerigaTranslate('adminDashboard.loading')}</div>
      )}

      {data && counts && (
        <>
          <section className="sa-panel" aria-labelledby="sa-attention-title">
            <div className="sa-panel-head">
              <h2 id="sa-attention-title">
                {cerigaTranslate('adminDashboard.needsAttention')}
                {counts.attention > 0 && <span className="sa-count">{counts.attention}</span>}
              </h2>
              <Link to="/superadmin/orders?view=needs" className="sa-panel-link">
                {cerigaTranslate('adminShell.orders')} <span aria-hidden="true">→</span>
              </Link>
            </div>
            {tasks.length ? (
              <>
                <ul className="sa-attention-list">
                  {visibleTasks.map((task) => {
                    const urgent = task.overdue || task.priority === 1;
                    const labels = TASK_LABELS[task.task];
                    return (
                      <li key={`${task.id}-${task.task}`} className={urgent ? 'sa-attention sa-attention-urgent' : 'sa-attention'}>
                        <div className="sa-attention-main">
                          <span className="sa-eyebrow">{taskEyebrow(task)}</span>
                          <strong>{cerigaTranslateLabel(labels?.title || task.task)}</strong>
                        </div>
                        <span className="sa-attention-order">
                          {task.product_name} · #{task.id.slice(0, 8)}
                        </span>
                        <Link to={dashboardTaskPath(true, task)} className={urgent ? 'sa-btn sa-btn-primary' : 'sa-btn sa-btn-secondary'}>
                          {cerigaTranslateLabel(labels?.action || cerigaTranslate('adminDashboard.openOrder'))}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                {(hiddenTasks > 0 || showAllTasks) && (
                  <button type="button" className="sa-link-button sa-more" onClick={() => setShowAllTasks((value) => !value)}>
                    {showAllTasks
                      ? cerigaTranslate('adminDashboard.showLess')
                      : cerigaTranslate('adminDashboard.showMore', { count: hiddenTasks })}
                  </button>
                )}
                {counts.attention > tasks.length && (
                  <p className="sa-footnote">
                    {cerigaTranslate('adminDashboard.tasksCapped', { shown: tasks.length, count: counts.attention })}
                  </p>
                )}
              </>
            ) : (
              <div className="sa-empty">
                <strong>{cerigaTranslate('adminDashboard.allClear')}</strong>
                <span>{cerigaTranslate('adminDashboard.allClearNote')}</span>
              </div>
            )}
          </section>

          <section className="sa-kpis" aria-label={cerigaTranslate('adminDashboard.currentWork')}>
            {kpis.map((kpi) => (
              <Link key={kpi.key} to={kpi.to} className="sa-panel sa-kpi">
                <span className="sa-kpi-label">{cerigaTranslate(kpi.labelKey)}</span>
                <span className="sa-kpi-value">
                  <strong>{kpi.value ?? 0}</strong>
                  <small>{cerigaTranslate(kpi.noteKey)}</small>
                </span>
              </Link>
            ))}
          </section>

          <section className="sa-panel" aria-labelledby="sa-orders-title">
            <div className="sa-panel-head">
              <h2 id="sa-orders-title">{cerigaTranslate('adminDashboard.activeOrders')}</h2>
              <Link to="/superadmin/orders" className="sa-panel-link">
                {cerigaTranslate('adminDashboard.viewAllOrders')} <span aria-hidden="true">→</span>
              </Link>
            </div>
            <div className="sa-toolbar">
              <input
                type="search"
                className="sa-input sa-search"
                aria-label={cerigaTranslate('adminDashboard.searchLabel')}
                placeholder={cerigaTranslate('adminDashboard.searchPlaceholder')}
                maxLength={100}
                value={search}
                onChange={(event) => onSearch(event.target.value)}
              />
              <div className="sa-toolbar-end">
                <select className="sa-input sa-select" aria-label={cerigaTranslate('adminDashboard.stageFilter')} value={stage} onChange={(event) => onStage(event.target.value)}>
                  <option value="all">{cerigaTranslate('adminDashboard.allStages')}</option>
                  {Object.entries(STAGE_LABELS)
                    .filter(([key]) => key !== 'completed')
                    .map(([key, label]) => (
                      <option key={key} value={key}>{cerigaTranslateLabel(label)}</option>
                    ))}
                </select>
                <select className="sa-input sa-select" aria-label={cerigaTranslate('adminDashboard.sortLabel')} value={sort} onChange={(event) => onSort(event.target.value === 'asc' ? 'asc' : 'desc')}>
                  <option value="desc">{cerigaTranslate('adminDashboard.newestFirst')}</option>
                  <option value="asc">{cerigaTranslate('adminDashboard.oldestFirst')}</option>
                </select>
              </div>
            </div>

            {data.orders.length ? (
              <div className="sa-table-wrap">
                <table className="sa-table">
                  <thead>
                    <tr>
                      <th scope="col">{cerigaTranslate('adminDashboard.colOrder')}</th>
                      <th scope="col">{cerigaTranslate('adminDashboard.colBrandFactory')}</th>
                      <th scope="col">{cerigaTranslate('adminDashboard.colStage')}</th>
                      <th scope="col">{cerigaTranslate('adminDashboard.colValue')}</th>
                      <th scope="col">{cerigaTranslate('adminDashboard.colUpdated')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.orders.map((order) => {
                      const path = dashboardOrderPath(true, order.id, order.stage);
                      const factory = order.manufacturer === 'Unassigned' ? cerigaTranslate('adminDashboard.unassigned') : order.manufacturer;
                      return (
                        <tr key={order.id} onClick={() => navigate(path)}>
                          <td data-label={cerigaTranslate('adminDashboard.colOrder')}>
                            <Link to={path} className="sa-row-title" onClick={(event) => event.stopPropagation()}>
                              {order.product}
                            </Link>
                          </td>
                          <td data-label={cerigaTranslate('adminDashboard.colBrandFactory')}>{order.brand} / {factory}</td>
                          <td data-label={cerigaTranslate('adminDashboard.colStage')}>
                            {cerigaTranslateLabel(STAGE_LABELS[order.stage])}
                            {order.delayed && <span className="sa-flag">{cerigaTranslate('adminDashboard.delayed')}</span>}
                          </td>
                          <td data-label={cerigaTranslate('adminDashboard.colValue')}>
                            {order.valueCents !== null && order.currency
                              ? displayMoney(Number(order.valueCents), order.currency)
                              : cerigaTranslate('adminDashboard.notQuoted')}
                          </td>
                          <td data-label={cerigaTranslate('adminDashboard.colUpdated')}>{stamp(order.updatedAt)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="sa-empty">
                <strong>{filtered ? cerigaTranslate('adminDashboard.noMatches') : cerigaTranslate('adminDashboard.noOrders')}</strong>
                <span>{filtered ? cerigaTranslate('adminDashboard.noMatchesNote') : cerigaTranslate('adminDashboard.noOrdersNote')}</span>
              </div>
            )}
          </section>

          <div className="sa-split">
            <section className="sa-panel" aria-labelledby="sa-activity-title">
              <div className="sa-panel-head">
                <h2 id="sa-activity-title">{cerigaTranslate('adminDashboard.recentActivity')}</h2>
              </div>
              {data.activity.length ? (
                <ol className="sa-activity">
                  {data.activity.slice(0, 6).map((event) => (
                    <li key={event.id}>
                      <time dateTime={event.at}>{stamp(event.at)}</time>
                      <Link to={dashboardActivityPath(true, event)}>
                        {cerigaTranslateLabel(ACTIVITY_LABELS[event.kind] || cerigaTranslate('adminDashboard.orderUpdated'))} · #{event.order_id.slice(0, 8)}
                      </Link>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="sa-muted">{cerigaTranslate('adminDashboard.noActivity', { count: days })}</p>
              )}
            </section>

            <section className="sa-panel" aria-labelledby="sa-performance-title">
              <div className="sa-panel-head">
                <h2 id="sa-performance-title">{cerigaTranslate('adminDashboard.performance')}</h2>
                <Link to="/superadmin/statistics" className="sa-panel-link">
                  {cerigaTranslate('adminShell.statistics')} <span aria-hidden="true">→</span>
                </Link>
              </div>
              <ul className="sa-facts">
                <li>
                  {cerigaTranslate('adminDashboard.periodSummary', {
                    count: days,
                    received: data.metrics.received,
                    completed: data.metrics.completed,
                  })}
                </li>
                <li>
                  {quoteHours === null || quoteHours === undefined
                    ? cerigaTranslate('adminDashboard.quoteResponseNone')
                    : cerigaTranslate('adminDashboard.quoteResponse', {
                        hours: Number(quoteHours).toLocaleString(cerigaLocale(), { maximumFractionDigits: 1 }),
                      })}
                </li>
              </ul>
            </section>
          </div>

          <footer className="sa-page-foot">
            {cerigaTranslate('adminDashboard.updated', { time: stamp(data.generatedAt) })}
          </footer>
        </>
      )}
    </div>
  );
}
