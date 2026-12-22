import { Link, NavLink, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { firstName, initials } from '../lib/format';
import { Logo } from './Logo';

export function Header() {
  const { user, logout } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();

  const handleSignOut = async () => {
    await logout();
    pushToast('Signed out. See you soon.', 'info');
    navigate('/');
  };

  const navClass = ({ isActive }: { isActive: boolean }) => `nav-link${isActive ? ' is-active' : ''}`;

  return (
    <header className="site-header">
      <div className="container header-inner">
        <Logo />
        <nav className="site-nav" aria-label="Primary">
          <NavLink to="/" end className={navClass}>
            Directory
          </NavLink>
          {user?.role === 'customer' && (
            <NavLink to="/appointments" className={navClass}>
              My appointments
            </NavLink>
          )}
          {user?.role === 'provider' && (
            <NavLink to="/provider" className={navClass}>
              Workspace
            </NavLink>
          )}
          {!user && (
            <NavLink to="/login" className={navClass}>
              Sign in
            </NavLink>
          )}

          {user ? (
            <div className="header-user">
              <span className="header-user-chip" title={user.email}>
                <span className="header-avatar" aria-hidden="true">
                  {initials(user.name)}
                </span>
                <span className="header-user-name">{firstName(user.name)}</span>
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void handleSignOut()}
              >
                Sign out
              </button>
            </div>
          ) : (
            <Link to="/register" className="btn btn-primary btn-sm">
              Create account
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
