import {RecoveryScreen} from './RecoveryScreen';
import {isChunkLoadError,shouldReloadForChunk,reloadCurrentPage} from './RouteError';
import { translateInterface as cerigaTranslate, translateInterfaceLabel as cerigaTranslateLabel, useCerigaTranslation } from '../i18n/i18n';
import { Component, type ErrorInfo, type ReactNode } from 'react';

type Props = { children: ReactNode };
type State = { error: Error | null };

/**
 * Top-level error boundary: a render crash anywhere in the app shows a
 * recoverable screen instead of a blank page.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Surface for diagnostics tools; replace with Sentry/monitoring capture later.
    console.error('Unhandled app error:', error, info.componentStack);
    if(isChunkLoadError(error)&&navigator.onLine&&shouldReloadForChunk(window.location.pathname))reloadCurrentPage();
  }

  private handleReload = () => {
    window.location.reload();
  };

  render() {
    if (!this.state.error) return this.props.children;
    return <RecoveryScreen detail={this.state.error.message} updated={isChunkLoadError(this.state.error)}/>;
  }
}

export default ErrorBoundary;
