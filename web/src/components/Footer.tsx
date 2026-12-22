import { Link } from 'react-router-dom';
import { Logo } from './Logo';

export function Footer() {
  return (
    <footer className="site-footer">
      <div className="container footer-inner">
        <div className="footer-brand">
          <Logo />
          <p>Appointments that hold their place. One slot, one confirmed booking.</p>
        </div>
        <div className="footer-cols">
          <div className="footer-col">
            <h3 className="footer-heading">Explore</h3>
            <Link to="/">Provider directory</Link>
            <Link to="/appointments">My appointments</Link>
            <Link to="/provider">Provider workspace</Link>
          </div>
          <div className="footer-col">
            <h3 className="footer-heading">For builders</h3>
            <a href="/api/docs" target="_blank" rel="noreferrer">
              API reference ↗
            </a>
            <a href="/api/docs.json" target="_blank" rel="noreferrer">
              OpenAPI JSON ↗
            </a>
            <a href="/health" target="_blank" rel="noreferrer">
              Service health ↗
            </a>
          </div>
        </div>
      </div>
      <div className="container footer-base">
        <span>© {new Date().getFullYear()} ZeroClash</span>
        <span>Times are always shown in the provider’s timezone.</span>
      </div>
    </footer>
  );
}
