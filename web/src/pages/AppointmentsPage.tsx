import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, api, getErrorMessage } from '../api/client';
import type { Booking, BookingScope, BookingsListResponse, Slot } from '../api/types';
import { BookingSlip } from '../components/BookingSlip';
import { Modal } from '../components/Modal';
import { SlotPicker } from '../components/SlotPicker';
import { useToast } from '../context/ToastContext';
import { formatRange, formatTime } from '../lib/format';
import { useDocumentTitle } from '../lib/useDocumentTitle';

type TabScope = Extract<BookingScope, 'upcoming' | 'past' | 'cancelled'>;

const TABS: Array<{ value: TabScope; label: string }> = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
  { value: 'cancelled', label: 'Cancelled' },
];

const EMPTY_COPY: Record<TabScope, { title: string; text: string }> = {
  upcoming: {
    title: 'Nothing on the books yet',
    text: 'Find a provider in the directory and claim an open time. It will appear here with everything you need.',
  },
  past: {
    title: 'No past visits yet',
    text: 'Completed appointments will collect here once their end time has passed.',
  },
  cancelled: {
    title: 'No cancelled appointments',
    text: 'If you cancel a booking, it stays here with the reason you gave so both sides have a record.',
  },
};

const PAGE_SIZE = 20;

export function AppointmentsPage() {
  useDocumentTitle('My appointments');
  const { pushToast } = useToast();

  const [scope, setScope] = useState<TabScope>('upcoming');
  const [items, setItems] = useState<Booking[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [attempt, setAttempt] = useState(0);

  const [rescheduleTarget, setRescheduleTarget] = useState<Booking | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<Slot | null>(null);
  const [pickerKey, setPickerKey] = useState(0);
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [modalBusy, setModalBusy] = useState(false);
  const [modalError, setModalError] = useState('');

  const refresh = useCallback(() => setRefreshKey((key) => key + 1), []);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    api
      .get<BookingsListResponse>(`/bookings?scope=${scope}&page=1&limit=${PAGE_SIZE}`)
      .then((data) => {
        if (cancelled) return;
        setItems(data.items);
        setPage(1);
        setTotalPages(Math.max(1, data.pagination.totalPages));
        setTotal(data.pagination.total);
        setLoading(false);
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(getErrorMessage(caught));
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [scope, refreshKey, attempt]);

  const loadMore = async () => {
    if (loadingMore || page >= totalPages) return;
    setLoadingMore(true);
    try {
      const nextPage = page + 1;
      const data = await api.get<BookingsListResponse>(
        `/bookings?scope=${scope}&page=${nextPage}&limit=${PAGE_SIZE}`,
      );
      setItems((current) => [...current, ...data.items]);
      setPage(nextPage);
      setTotalPages(Math.max(1, data.pagination.totalPages));
      setTotal(data.pagination.total);
    } catch (caught) {
      pushToast(getErrorMessage(caught), 'error');
    } finally {
      setLoadingMore(false);
    }
  };

  const openReschedule = (booking: Booking) => {
    setRescheduleTarget(booking);
    setSelectedSlot(null);
    setModalError('');
    setPickerKey((key) => key + 1);
  };

  const closeReschedule = () => {
    if (modalBusy) return;
    setRescheduleTarget(null);
    setModalError('');
  };

  const handleReschedule = async () => {
    if (!rescheduleTarget || !selectedSlot) return;
    setModalBusy(true);
    setModalError('');

    try {
      const data = await api.patch<{ booking: Booking }>(
        `/bookings/${rescheduleTarget.id}/reschedule`,
        { startsAt: selectedSlot.startsAt },
      );
      const range = formatRange(
        data.booking.startsAt,
        data.booking.endsAt,
        data.booking.providerTimezone,
      );
      pushToast(`Appointment moved to ${range.dateShort} at ${range.startTime}.`, 'success');
      setRescheduleTarget(null);
      refresh();
    } catch (caught) {
      const message = getErrorMessage(caught);
      setModalError(message);
      if (
        caught instanceof ApiError &&
        (caught.code === 'SLOT_UNAVAILABLE' || caught.code === 'SLOT_NOT_AVAILABLE')
      ) {
        setSelectedSlot(null);
        setPickerKey((key) => key + 1);
        if (caught.code === 'SLOT_UNAVAILABLE') {
          pushToast('That time was just taken. Pick another open slot.', 'error');
        }
      }
    } finally {
      setModalBusy(false);
    }
  };

  const openCancel = (booking: Booking) => {
    setCancelTarget(booking);
    setCancelReason('');
    setModalError('');
  };

  const closeCancel = () => {
    if (modalBusy) return;
    setCancelTarget(null);
    setModalError('');
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setModalBusy(true);
    setModalError('');
    const trimmed = cancelReason.trim();

    try {
      await api.patch<{ booking: Booking }>(`/bookings/${cancelTarget.id}/cancel`, {
        ...(trimmed ? { reason: trimmed } : {}),
      });
      pushToast('Appointment cancelled. The slot is open again.', 'success');
      setCancelTarget(null);
      refresh();
    } catch (caught) {
      setModalError(getErrorMessage(caught));
      if (
        caught instanceof ApiError &&
        (caught.code === 'BOOKING_ALREADY_CANCELLED' || caught.code === 'BOOKING_NOT_MODIFIABLE')
      ) {
        setCancelTarget(null);
        refresh();
      }
    } finally {
      setModalBusy(false);
    }
  };

  const featured = scope === 'upcoming' ? (items[0] ?? null) : null;
  const rest = featured ? items.slice(1) : items;
  const emptyCopy = EMPTY_COPY[scope];

  const renderActions = (booking: Booking) =>
    booking.canModify ? (
      <>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => openReschedule(booking)}
        >
          Reschedule
        </button>
        <button
          type="button"
          className="btn btn-danger-ghost btn-sm"
          onClick={() => openCancel(booking)}
        >
          Cancel
        </button>
      </>
    ) : null;

  return (
    <div className="container appointments-page">
      <header className="page-head">
        <div>
          <p className="eyebrow">My appointments</p>
          <h1>Your appointment ledger.</h1>
          <p className="page-lede">
            Everything you’ve booked, shown in each provider’s local time. Move a time or cancel
            with a note — both sides get an email either way.
          </p>
        </div>
      </header>

      <div className="tabs-row">
        <div className="tabs" role="tablist" aria-label="Appointment status">
          {TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={scope === tab.value}
              className={`tab${scope === tab.value ? ' is-active' : ''}`}
              onClick={() => setScope(tab.value)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <Link to="/" className="btn btn-ghost btn-sm">
          + Book a new appointment
        </Link>
      </div>

      {loading && (
        <div className="booking-list" aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading your appointments…</span>
          <div className="slip slip--featured slip--skeleton">
            <span className="skeleton skeleton-stub" />
            <div className="skeleton-lines">
              <span className="skeleton skeleton-line skeleton-line--title" />
              <span className="skeleton skeleton-line" />
              <span className="skeleton skeleton-line skeleton-line--short" />
            </div>
          </div>
          <div className="slip slip--compact slip--skeleton">
            <span className="skeleton skeleton-mark" />
            <div className="skeleton-lines">
              <span className="skeleton skeleton-line skeleton-line--title" />
              <span className="skeleton skeleton-line" />
            </div>
          </div>
        </div>
      )}

      {!loading && error && (
        <div className="state-card" role="alert">
          <h3>We couldn’t load your appointments</h3>
          <p>{error}</p>
          <button type="button" className="btn btn-ghost" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <div className="state-card state-card--empty">
          <div className="state-card-mark" aria-hidden="true">
            ◌
          </div>
          <h2>{emptyCopy.title}</h2>
          <p>{emptyCopy.text}</p>
          <div className="state-card-actions">
            <Link to="/" className="btn btn-primary">
              Browse providers
            </Link>
          </div>
        </div>
      )}

      {!loading && !error && items.length > 0 && (
        <>
          {featured && (
            <section className="featured-booking" aria-label="Next appointment">
              <p className="featured-label">Next up</p>
              <BookingSlip booking={featured} variant="featured">
                {renderActions(featured)}
              </BookingSlip>
            </section>
          )}

          {rest.length > 0 && (
            <section className="booking-list" aria-label={`${scope} appointments`}>
              {scope === 'upcoming' && rest.length > 0 && <h2 className="list-heading">Also coming up</h2>}
              {rest.map((booking) => (
                <BookingSlip key={booking.id} booking={booking} variant="compact">
                  {renderActions(booking)}
                </BookingSlip>
              ))}
            </section>
          )}

          <div className="list-foot">
            <span>
              Showing {items.length} of {total} {scope === 'upcoming' ? 'upcoming' : scope} appointment
              {total === 1 ? '' : 's'}
            </span>
            {page < totalPages && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                disabled={loadingMore}
                onClick={() => void loadMore()}
              >
                {loadingMore ? 'Loading…' : 'Load more'}
              </button>
            )}
          </div>
        </>
      )}

      <Modal
        open={Boolean(rescheduleTarget)}
        onClose={closeReschedule}
        eyebrow="Reschedule"
        title="Move this appointment"
        size="lg"
      >
        {rescheduleTarget && (
          <div className="modal-stack">
            <div className="modal-current">
              <span className="modal-current-label">Currently booked</span>
              <strong>
                {formatRange(
                  rescheduleTarget.startsAt,
                  rescheduleTarget.endsAt,
                  rescheduleTarget.providerTimezone,
                ).dateLong}{' '}
                ·{' '}
                {formatRange(
                  rescheduleTarget.startsAt,
                  rescheduleTarget.endsAt,
                  rescheduleTarget.providerTimezone,
                ).timeRange}
              </strong>
              <span>
                {rescheduleTarget.provider.name} · times in {rescheduleTarget.providerTimezone}
              </span>
            </div>

            <SlotPicker
              providerId={rescheduleTarget.provider.id}
              timezone={rescheduleTarget.provider.timezone}
              durationMinutes={rescheduleTarget.provider.slotDurationMinutes}
              selectedStartsAt={selectedSlot?.startsAt ?? null}
              reloadKey={pickerKey}
              onSelect={(slot) => {
                setSelectedSlot(slot);
                setModalError('');
              }}
            />

            {modalError && (
              <div className="form-error" role="alert">
                {modalError}
              </div>
            )}

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={closeReschedule} disabled={modalBusy}>
                Keep current time
              </button>
              <button
                type="button"
                className="btn btn-primary"
                disabled={!selectedSlot || modalBusy}
                onClick={() => void handleReschedule()}
              >
                {modalBusy
                  ? 'Moving…'
                  : selectedSlot
                    ? `Move to ${formatTime(selectedSlot.time)}`
                    : 'Choose a new time'}
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(cancelTarget)}
        onClose={closeCancel}
        eyebrow="Cancel booking"
        title="Cancel this appointment?"
        size="sm"
      >
        {cancelTarget && (
          <div className="modal-stack">
            <p className="modal-text">
              {formatRange(
                cancelTarget.startsAt,
                cancelTarget.endsAt,
                cancelTarget.providerTimezone,
              ).dateLong}{' '}
              at{' '}
              {formatRange(
                cancelTarget.startsAt,
                cancelTarget.endsAt,
                cancelTarget.providerTimezone,
              ).timeRange}{' '}
              with {cancelTarget.provider.name}. This frees the slot for someone else and can’t be
              undone.
            </p>

            <div className="field">
              <label htmlFor="cancel-reason">
                Reason for cancelling <span className="optional">optional</span>
              </label>
              <textarea
                id="cancel-reason"
                rows={3}
                maxLength={300}
                placeholder="A work trip came up…"
                value={cancelReason}
                onChange={(event) => setCancelReason(event.target.value)}
              />
              <p className="field-hint">
                {cancelReason.length}/300 · shared with the provider in the email
              </p>
            </div>

            {modalError && (
              <div className="form-error" role="alert">
                {modalError}
              </div>
            )}

            <div className="modal-actions">
              <button type="button" className="btn btn-ghost" onClick={closeCancel} disabled={modalBusy}>
                Keep appointment
              </button>
              <button
                type="button"
                className="btn btn-danger"
                disabled={modalBusy}
                onClick={() => void handleCancel()}
              >
                {modalBusy ? 'Cancelling…' : 'Cancel appointment'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
