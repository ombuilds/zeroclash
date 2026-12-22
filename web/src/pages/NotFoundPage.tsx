import { Link } from 'react-router-dom';
import { useDocumentTitle } from '../lib/useDocumentTitle';

export function NotFoundPage() {
  useDocumentTitle('Page not found');
  return (
    <div className="container booking-page">
      <div className="state-card state-card--empty">
        <div className="state-card-mark" aria-hidden="true">
          404
        </div>
        <h1>This page isn’t on the ledger</h1>
        <p>The link may be old, or the page may have moved. The directory is a good place to start again.</p>
        <div className="state-card-actions">
          <Link to="/" className="btn btn-primary">
            Back to the directory
          </Link>
          <Link to="/appointments" className="btn btn-ghost">
            My appointments
          </Link>
        </div>
      </div>
    </div>
  );
}
