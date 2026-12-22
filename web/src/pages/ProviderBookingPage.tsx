import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ApiError, api, getErrorMessage, isApiError } from '../api/client';
import type { Booking, ProviderPublic, Slot } from '../api/types';
import { BookingSlip } from '../components/BookingSlip';
import { ProviderMark } from '../components/ProviderMark';
import { SlotPicker } from '../components/SlotPicker';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatDuration, formatRange, formatZoneDisplay } from '../lib/format';
import { useDocumentTitle } from '../lib/useDocumentTitle';

type PageState = 'loading' | 'ready' | 'error';

export function ProviderBookingPage() {
  const { id = '' } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { pushToast } = useToast();
  const initialSlot = searchParams.get('slot');

  const [provider, setProvider] = useState<ProviderPublic | null>(null);
  const [state, setState] = useState<PageState>('loading');
  const [loadError, setLoadError] = useState('');
  const [notFound, setNotFound] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [booking, setBooking] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [confirmed, setConfirmed] = useState<Booking | null>(null);

  useDocumentTitle(provider ? `Book with ${provider.name}` : 'Book an appointment');

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    setLoadError('');
    setNotFound(false);
    setSelectedSlot(null);
    setConfirmed(null);
    setBookingError('');

    api
      .get<{ provider: ProviderPublic }>(`/providers/${id}`)
      .then((data) => {
        if (cancelled) return;
        setProvider(data.provider);
        setState('ready');
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setNotFound(isApiError(caught) && caught.status === 404);
        setLoadError(getErrorMessage(caught));
        setState('error');
      });

    return () => {
      cancelled = true;
    };
  }, [id, attempt]);

  const handleSelect = useCallback(
    (slot: Slot, meta?: { auto?: boolean }) => {
      setBookingError('');
      if (!user) {
        if (meta?.auto) {
          setSelectedSlot(slot);
          return;
        }
        // Guests pick a time first; signing in brings them straight back to it.
        const next = `/providers/${id}?slot=${encodeURIComponent(slot.startsAt)}`;
        navigate(`/login?next=${encodeURIComponent(next)}`);
        return;
      }
      setSelectedSlot(slot);
    },
    [user, id, navigate],
  );

  const goToLoginWithSelection = () => {
    const slotQuery = selectedSlot ? `?slot=${encodeURIComponent(selectedSlot.startsAt)}` : '';
    const next = `/providers/${id}${slotQuery}`;
    navigate(`/login?next=${encodeURIComponent(next)}`);
  };

  const handleConfirm = async () => {
    if (!provider || !selectedSlot) return;
    setBooking(true);
    setBookingError('');

    try {
      const data = await api.post<{ booking: Booking }>('/bookings', {
        providerId: provider.id,
        startsAt: selectedSlot.startsAt,
      });
      setConfirmed(data.booking);
      setSelectedSlot(null);
      pushToast('Appointment confirmed. A confirmation email is on its way.', 'success');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (caught) {
      const message = getErrorMessage(caught);
      setBookingError(message);

      if (caught instanceof ApiError && caught.status === 401) {
        goToLoginWithSelection();
        return;
      }
      if (
        caught instanceof ApiError &&
        (caught.code === 'SLOT_UNAVAILABLE' || caught.code === 'SLOT_NOT_AVAILABLE')
      ) {
        setSelectedSlot(null);
        setReloadKey((key) => key + 1);
        pushToast(message, 'error');
      }
    } finally {
      setBooking(false);
    }
  };

  if (state === 'loading') {
    return (
      <div className="container booking-page">
        <div className="provider-hero provider-hero--skeleton" aria-busy="true">
          <span className="skeleton skeleton-mark skeleton-mark--xl" />
          <div className="skeleton-lines">
            <span className="skeleton skeleton-line skeleton-line--title" />
            <span className="skeleton skeleton-line" />
            <span className="skeleton skeleton-line skeleton-line--short" />
          </div>
        </div>
        <div className="booking-grid">
          <div className="panel">
            <div className="slot-days slot-days--skeleton">
              {Array.from({ length: 5 }, (_, index) => (
                <span key={index} className="skeleton skeleton-day" />
              ))}
            </div>
          </div>
          <div className="panel">
            <span className="skeleton skeleton-line skeleton-line--title" />
            <span className="skeleton skeleton-line" />
          </div>
        </div>
      </div>
    );
  }

  if (state === 'error' || !provider) {
    return (
      <div className="container booking-page">
        <div className="state-card state-card--empty" role={notFound ? undefined : 'alert'}>
          <div className="state-card-mark" aria-hidden="true">
            {notFound ? '?' : '!'}
          </div>
          <h1>{notFound ? 'This provider isn’t in the directory' : 'We couldn’t open this ledger'}</h1>
          <p>
            {notFound
              ? 'The link may be out of date, or the provider has not published their specialty and hours yet.'
              : loadError}
          </p>
          <div className="state-card-actions">
            {!notFound && (
              <button type="button" className="btn btn-primary" onClick={() => setAttempt((n) => n + 1)}>
                Try again
              </button>
            )}
            <Link to="/" className="btn btn-ghost">
              Back to the directory
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (confirmed) {
    const range = formatRange(confirmed.startsAt, confirmed.endsAt, confirmed.providerTimezone);
    return (
      <div className="container booking-page booking-confirmed">
        <div className="confirmed-head">
          <p className="eyebrow">You’re on the ledger</p>
          <h1>Appointment confirmed.</h1>
          <p>
            {range.dateLong} at {range.startTime} ({confirmed.providerTimezone}). We’ve emailed the
            details to you and to {confirmed.provider.name}.
          </p>
        </div>
        <BookingSlip booking={confirmed} variant="featured">
          <Link to="/appointments" className="btn btn-primary">
            View my appointments
          </Link>
          <button
            type="button"
            className="btn btn-ghost"
            onClick={() => {
              setConfirmed(null);
              setReloadKey((key) => key + 1);
            }}
          >
            Book another time
          </button>
        </BookingSlip>
        <p className="confirmed-note">
          Need to change plans? You can reschedule or cancel from <Link to="/appointments">My appointments</Link>.
          A single reminder will be sent 24 hours before your visit.
        </p>
      </div>
    );
  }

  const isProviderAccount = user?.role === 'provider';
  const selectedRange = selectedSlot
    ? formatRange(selectedSlot.startsAt, selectedSlot.endsAt, provider.timezone)
    : null;

  return (
    <div className="container booking-page">
      <nav className="breadcrumb" aria-label="Breadcrumb">
        <Link to="/">Directory</Link>
        <span aria-hidden="true">/</span>
        <span aria-current="page">{provider.name}</span>
      </nav>

      <header className="provider-hero">
        <ProviderMark name={provider.name} seed={provider.id} size="xl" />
        <div className="provider-hero-text">
          <p className="eyebrow">Open ledger</p>
          <h1>{provider.name}</h1>
          <p className="provider-specialty">{provider.specialty}</p>
          {provider.bio && <p className="provider-bio">{provider.bio}</p>}
          <ul className="provider-meta" aria-label="Appointment details">
            <li className="meta-chip">{formatDuration(provider.slotDurationMinutes)} appointment</li>
            <li className="meta-chip">
              {provider.bufferMinutes > 0
                ? `${provider.bufferMinutes} min buffer after`
                : 'No buffer between visits'}
            </li>
            <li className="meta-chip meta-chip--zone">{formatZoneDisplay(provider.timezone)}</li>
            <li className="meta-chip">Times shown in provider timezone</li>
          </ul>
        </div>
      </header>

      <div className="booking-grid">
        <section className="panel slot-panel" aria-labelledby="open-times-heading">
          <div className="panel-head">
            <h2 id="open-times-heading">Open times</h2>
            <span className="panel-head-note">Next 14 days</span>
          </div>
          <SlotPicker
            providerId={provider.id}
            timezone={provider.timezone}
            durationMinutes={provider.slotDurationMinutes}
            selectedStartsAt={selectedSlot?.startsAt ?? null}
            initialStartsAt={initialSlot}
            reloadKey={reloadKey}
            onSelect={handleSelect}
          />
        </section>

        <aside className="panel booking-summary" aria-labelledby="selection-heading">
          <div className="panel-head">
            <h2 id="selection-heading">Your selection</h2>
          </div>

          {selectedSlot && selectedRange ? (
            <div className="summary-slip">
              <p className="summary-date">{selectedRange.dateLong}</p>
              <p className="summary-time">{selectedRange.timeRange}</p>
              <p className="summary-zone">
                {provider.timezone} · {formatZoneDisplay(provider.timezone, new Date(selectedSlot.startsAt))}
              </p>
              <dl className="summary-list">
                <div>
                  <dt>Provider</dt>
                  <dd>{provider.name}</dd>
                </div>
                <div>
                  <dt>Appointment</dt>
                  <dd>{formatDuration(provider.slotDurationMinutes)}</dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="summary-empty">
              <span className="summary-empty-mark" aria-hidden="true">
                ⌖
              </span>
              <p>Pick a lime-highlighted time to preview your appointment slip here.</p>
            </div>
          )}

          {bookingError && (
            <div className="form-error" role="alert">
              {bookingError}
            </div>
          )}

          {isProviderAccount ? (
            <div className="notice notice--warn">
              You’re signed in as a provider. Provider accounts manage hours in the workspace — switch
              to a customer account to book. <Link to="/provider">Open workspace</Link>
            </div>
          ) : user ? (
            <>
              <button
                type="button"
                className="btn btn-primary btn-block"
                disabled={!selectedSlot || booking}
                onClick={() => void handleConfirm()}
              >
                {booking ? 'Holding your slot…' : 'Confirm booking'}
              </button>
              <p className="summary-note">
                One slot, one confirmed booking. You can reschedule or cancel from My appointments.
              </p>
            </>
          ) : (
            <>
              <button type="button" className="btn btn-primary btn-block" onClick={goToLoginWithSelection}>
                {selectedSlot ? 'Sign in to book this time' : 'Sign in to book'}
              </button>
              <p className="summary-note">
                {selectedSlot
                  ? 'Your chosen time is saved in the link and will be waiting after you sign in or create a customer account.'
                  : 'Guests can browse times freely. Sign in or create a customer account when you’re ready to claim one.'}
              </p>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
