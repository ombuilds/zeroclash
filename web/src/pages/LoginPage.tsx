import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ApiError, getErrorMessage, getFieldErrors } from '../api/client';
import { AuthAside } from '../components/AuthAside';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { firstName, roleHome, safeNextPath } from '../lib/format';
import { useDocumentTitle } from '../lib/useDocumentTitle';

const DEMO_ACCOUNTS = [
  { label: 'Customer demo', email: 'customer@zeroclash.dev', name: 'Riya Sharma' },
  { label: 'Provider demo', email: 'meera@zeroclash.dev', name: 'Dr. Meera Iyer' },
];

const DEMO_PASSWORD = 'Password123!';

export function LoginPage() {
  useDocumentTitle('Sign in');
  const { user, loading, login } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const next = safeNextPath(searchParams.get('next'));
  const justRegistered = searchParams.get('registered') === '1';

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!loading && user) {
      navigate(next ?? roleHome(user.role), { replace: true });
    }
  }, [loading, user, next, navigate]);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setFormError('');
    setFieldErrors({});

    try {
      const signedIn = await login({ email, password });
      pushToast(`Welcome back, ${firstName(signedIn.name)}.`, 'success');
      navigate(next ?? roleHome(signedIn.role), { replace: true });
    } catch (caught) {
      setFieldErrors(getFieldErrors(caught));
      setFormError(getErrorMessage(caught));
      if (caught instanceof ApiError && caught.code === 'INVALID_CREDENTIALS') {
        setPassword('');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const fillDemo = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword(DEMO_PASSWORD);
    setFormError('');
    setFieldErrors({});
  };

  const registerHref = next ? `/register?next=${encodeURIComponent(next)}` : '/register';

  return (
    <div className="auth-page">
      <div className="container">
        <div className="auth-shell">
          <AuthAside
            eyebrow="Welcome back"
            title="Your ledger kept your place."
            text="Sign in to see upcoming appointments, move a time, or open your provider workspace. Your session lives in a secure, HttpOnly cookie."
            points={[
              'Customers book, reschedule, and cancel in one place',
              'Providers publish hours and see who booked',
              'Every appointment is shown in the provider’s timezone',
            ]}
          >
            <div className="demo-box">
              <p className="demo-box-title">Exploring the demo data?</p>
              <div className="demo-chips">
                {DEMO_ACCOUNTS.map((account) => (
                  <button
                    key={account.email}
                    type="button"
                    className="demo-chip"
                    onClick={() => fillDemo(account.email)}
                  >
                    <span>{account.label}</span>
                    <small>{account.email}</small>
                  </button>
                ))}
              </div>
              <p className="demo-box-note">Password for both: {DEMO_PASSWORD}</p>
            </div>
          </AuthAside>

          <div className="auth-form-panel">
            <div className="auth-form-head">
              <p className="eyebrow">Sign in</p>
              <h1>Good to see you again.</h1>
              <p>
                New to ZeroClash? <Link to={registerHref}>Create an account</Link>
              </p>
            </div>

            {justRegistered && (
              <div className="notice notice--open" role="status">
                Account created. Sign in to open your ledger.
              </div>
            )}

            {formError && (
              <div className="form-error" role="alert">
                {formError}
              </div>
            )}

            <form className="form-stack" onSubmit={(event) => void handleSubmit(event)} noValidate>
              <div className="field">
                <label htmlFor="login-email">Email address</label>
                <input
                  id="login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  aria-invalid={Boolean(fieldErrors.email)}
                  required
                />
                {fieldErrors.email && <p className="field-error">{fieldErrors.email}</p>}
              </div>

              <div className="field">
                <label htmlFor="login-password">Password</label>
                <input
                  id="login-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  placeholder="Your password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  aria-invalid={Boolean(fieldErrors.password)}
                  required
                />
                {fieldErrors.password && <p className="field-error">{fieldErrors.password}</p>}
              </div>

              <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
                {submitting ? 'Signing in…' : 'Sign in'}
              </button>
            </form>

            <p className="auth-footnote">
              Protected by a rate-limited sign-in. If you forget your password, ask the demo
              administrator to reset it.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
