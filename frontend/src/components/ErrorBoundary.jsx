import { Component } from 'react';
import Button from './ui/Button';
import Card from './ui/Card';

export default class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, errorMessage: error?.message || 'Unexpected rendering error' };
  }

  componentDidCatch(error, info) {
    console.error('Route ErrorBoundary caught:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="app-main">
          <Card title="Something went wrong">
            <p style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }}>
              {this.state.errorMessage}
            </p>
            <Button
              onClick={() => {
                this.setState({ hasError: false, errorMessage: '' });
                window.location.href = '/';
              }}
            >
              Return to Dashboard
            </Button>
          </Card>
        </div>
      );
    }
    return this.props.children;
  }
}
