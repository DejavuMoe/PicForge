import { Component, type ErrorInfo, type ReactNode } from 'react';
import i18n from '../../i18n';
import { Button } from '../ui/Button';
import { StateCard } from '../ui/StateCard';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
}

/** One field: an error is present or it is not. */
interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  constructor(props: Props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught:', error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    if (this.props.fallback) return this.props.fallback;

    return (
      <div className="pf-error-fallback">
        <StateCard
          title={i18n.t('errorBoundary.title')}
          body={i18n.t('errorBoundary.copy')}
          detail={this.state.error.message}
          action={
            <Button variant="primary" onClick={() => window.location.reload()}>
              {i18n.t('errorBoundary.reload')}
            </Button>
          }
        />
      </div>
    );
  }
}
