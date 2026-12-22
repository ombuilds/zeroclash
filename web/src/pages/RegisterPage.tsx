import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { getErrorMessage, getFieldErrors } from '../api/client';
import type { Role } from '../api/types';
import { AuthAside } from '../components/AuthAside';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { firstName, roleHome, safeNextPath } from '../lib/format';
import { useDocumentTitle } from '../lib/useDocumentTitle';

const ROLE_OPTIONS: Array<{ value: Role; title: string; text: string }> = [
  {
    value: 'customer',
    title: 'I’m here to book',
    text: 'Pick open times, reschedule, or cancel your own appointments.',
  },
  {
    value: 'provider',
    title: 'I’m here to host',
    text: 'Publish weekly hours, set your grid, and see who booked.',
  },
];

export function RegisterPage() {
  useDocumentTitle('Create account');
  const { user, loading, register } = useAuth();
  const { pushToast } = useToast();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const next = safeNextPath(searchParams.get('next'));
  const initialRole: Role = searchParams.get('role') === 'provider' ? 'provider' : 'customer';

  const [role, setRole] = useState<Role>(initialRole);
  const [name, setName] = useState('');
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
      const created = await register({ name, email, password, role });
      pushToast(
        created.role === 'provider'
          ? `Welcome, ${firstName(created.name)}. Add your specialty and hours to go live.`
          : `Welcome, ${firstName(created.name)}. Your appointment ledger is ready.`,
        'success',
      );
      navigate(next ?? roleHome(created.role), { replace: true });
    } catch (caught) {
      setFieldErrors(getFieldErrors(caught));
      setFormError(getErrorMessage(caught));
    } finally {
      setSubmitting(false);
    }
  };

  const loginHref = next ? `/login?next=${encodeURIComponent(next)}` : '/login';

  return (
    <div className="auth-page">
      <div className="container">
        <div className="auth-shell">
          <AuthAside
            eyebrow="Create your account"
            title="One account, one clear place in the day."
            text="ZeroClash keeps booking and hosting separate on purpose. Customers claim and manage their own times; providers set the rules of the calendar and watch the ledger fill."
            points={[
              'Customer accounts can book, reschedule, and cancel',
              'Provider accounts get a profile, weekly hours, and a bookings view',
              'One appointment length and buffer per provider — no pricing tables',
            ]}
          />

          <div className="auth-form-panel">
            <div className="auth-form-head">
              <p className="eyebrow">Create account</p>
              <h1>Let’s open your ledger.</h1>
              <p>
                Already registered? <Link to={loginHref}>Sign in</Link>
              </p>
            </div>

            {formError && (
              <div className="form-error" role="alert">
                {formError}
              </div>
            )}

            <form className="form-stack" onSubmit={(event) => void handleSubmit(event)} noValidate>
              <fieldset className="role-fieldset">
                <legend>How will you use ZeroClash?</legend>
                <div className="role-grid">
                  {ROLE_OPTIONS.map((option) => (
                    <label
                      key={option.value}
                      className={`role-card${role === option.value ? ' is-active' : ''}`}
                    >
                      <input
                        type="radio"
                        name="role"
                        value={option.value}
                        checked={role === option.value}
                        onChange={() => setRole(option.value)}
                        className="sr-only"
                      />
                      <span className="role-radio" aria-hidden="true" />
                      <span className="role-card-title">{option.title}</span>
                      <span className="role-card-text">{option.text}</span>
                    </label>
                  ))}
                </div>
                {fieldErrors.role && <p className="field-error">{fieldErrors.role}</p>}
              </fieldset>

              <div className="field">
                <label htmlFor="register-name">Full name</label>
                <input
                  id="register-name"
                  name="name"
                  type="text"
                  autoComplete="name"
                  placeholder={role === 'provider' ? 'Dr. Meera Iyer' : 'Riya Sharma'}
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  aria-invalid={Boolean(fieldErrors.name)}
                  required
                />
                {fieldErrors.name && <p className="field-error">{fieldErrors.name}</p>}
              </div>

              <div className="field">
                <label htmlFor="register-email">Email address</label>
                <input
                  id="register-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  placeholder="you@example.com"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  aria-invalid={Boolean(fieldErrors.email)}
                  required
                />
                {fieldErrors.email ? (
                  <p className="field-error">{fieldErrors.email}</p>
                ) : (
                  <p className="field-hint">Confirmation and reminder emails go here.</p>
                )}
              </div>

              <div className="field">
                <label htmlFor="register-password">Password</label>
                <input
                  id="register-password"
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  placeholder="At least 8 characters"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  aria-invalid={Boolean(fieldErrors.password)}
                  minLength={8}
                  required
                />
                {fieldErrors.password ? (
                  <p className="field-error">{fieldErrors.password}</p>
                ) : (
                  <p className="field-hint">Use 8 or more characters.</p>
                )}
              </div>

              <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
                {submitting
                  ? 'Creating your account…'
                  : role === 'provider'
                    ? 'Create provider account'
                    : 'Create customer account'}
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
