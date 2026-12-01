import { Link } from 'react-router-dom';
import Card from '../components/ui/Card';

export default function NotFound() {
  return (
    <div className="form-container">
      <Card>
        <div className="empty-state">
          <div className="empty-state-icon" aria-hidden="true">404</div>
          <h1 className="empty-state-title">Page Not Found</h1>
          <p className="empty-state-desc">
            The route you requested does not exist in this DApp.
          </p>
          <Link to="/" className="ui-btn ui-btn-primary">
            Back to Dashboard
          </Link>
        </div>
      </Card>
    </div>
  );
}
