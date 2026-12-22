import { useEffect, useState } from 'react';
import { api, getErrorMessage } from '../../api/client';
import type { Booking, BookingScope, BookingsListResponse } from '../../api/types';
import { BookingSlip } from '../../components/BookingSlip';
import { useToast } from '../../context/ToastContext';

type ScopeTab = BookingScope;

const SCOPES: Array<{ value: ScopeTab; label: string }> = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'all', label: 'All' },
];

const EMPTY_COPY: Record<ScopeTab, string> = {
  upcoming: 'No upcoming bookings yet. Share your public page so customers can claim open times.',
  past: 'Completed appointments will appear here once their end time passes.',
  cancelled: 'No customer has cancelled a booking yet.',
  all: 'No bookings yet. Once someone claims an open slot, it shows up here with their details.',
};

const PAGE_SIZE = 20;

export function ProviderBookingsTab({ providerId }: { providerId: string }) {
  const { pushToast } = useToast();
  const [scope, setScope] = useState<ScopeTab>('upcoming');
  const [items, setItems] = useState<Booking[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [attempt, setAttempt] = useState(0);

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
  }, [scope, refreshKey, attempt, providerId]);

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

  return (
    <section aria-label="Bookings">
      <div className="tabs-row tabs-row--inner">
        <div className="tabs tabs--soft" role="tablist" aria-label="Booking status">
          {SCOPES.map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={scope === item.value}
              className={`tab${scope === item.value ? ' is-active' : ''}`}
              onClick={() => setScope(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => setRefreshKey((key) => key + 1)}
          disabled={loading}
        >
          Refresh
        </button>
      </div>

      {loading && (
        <div className="booking-list" aria-busy="true" aria-live="polite">
          <span className="sr-only">Loading bookings…</span>
          {Array.from({ length: 2 }, (_, index) => (
            <div key={index} className="slip slip--compact slip--skeleton">
              <span className="skeleton skeleton-mark" />
              <div className="skeleton-lines">
                <span className="skeleton skeleton-line skeleton-line--title" />
                <span className="skeleton skeleton-line" />
              </div>
            </div>
          ))}
        </div>
      )}

      {!loading && error && (
        <div className="state-card" role="alert">
          <h3>We couldn’t load your bookings</h3>
          <p>{error}</p>
          <button type="button" className="btn btn-ghost" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      )}

      {!loading && !error && items.length === 0 && (
        <div className="state-card state-card--empty state-card--compact">
          <h3>{scope === 'all' ? 'Nothing booked yet' : 'Nothing here yet'}</h3>
          <p>{EMPTY_COPY[scope]}</p>
        </div>
      )}

      {!loading && !error && items.length > 0 && (
        <>
          <div className="booking-list">
            {items.map((booking) => (
              <BookingSlip key={booking.id} booking={booking} variant="compact" showCustomer />
            ))}
          </div>
          <div className="list-foot">
            <span>
              Showing {items.length} of {total} booking{total === 1 ? '' : 's'}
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
    </section>
  );
}
