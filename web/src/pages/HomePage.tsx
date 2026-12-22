import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, getErrorMessage } from '../api/client';
import type { ProviderPublic, ProvidersListResponse } from '../api/types';
import { ProviderMark } from '../components/ProviderMark';
import { formatDuration, formatZoneDisplay } from '../lib/format';
import { useDocumentTitle } from '../lib/useDocumentTitle';

const PAGE_SIZE = 8;

const BOARD_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const BOARD_TIMES = ['09:00', '10:00', '11:00', '12:00', '13:00', '14:00'];
// Rows are hours, columns are weekdays. "open" = free, "taken" = booked, "mine" = the slot on the slip.
const BOARD_CELLS: string[][] = [
  ['open', 'open', 'open', 'open', 'open'],
  ['open', 'taken', 'open', 'open', 'taken'],
  ['taken', 'taken', 'open', 'taken', 'open'],
  ['open', 'open', 'open', 'open', 'open'],
  ['open', 'taken', 'mine', 'taken', 'open'],
  ['open', 'open', 'open', 'open', 'open'],
];

const PRINCIPLES = [
  {
    number: '01',
    title: 'Double-booking is impossible by construction',
    text: 'A partial unique database index allows exactly one confirmed booking per provider and start time. Two people tapping the same slot at the same moment still produce one winner.',
  },
  {
    number: '02',
    title: 'The grid holds still while bookings are live',
    text: 'Timezones, appointment length, and buffers lock automatically whenever upcoming bookings exist, so nobody’s confirmed time quietly moves underneath them.',
  },
  {
    number: '03',
    title: 'One reminder, sent once',
    text: 'Each customer gets a single email reminder in the 24 hours before their visit. The claim is atomic, so overlapping jobs can never send the same reminder twice.',
  },
];

const STEPS = [
  {
    number: '1',
    title: 'Choose a provider',
    text: 'Browse the directory and open a provider’s ledger. Every time you see is already converted to their local timezone.',
  },
  {
    number: '2',
    title: 'Claim an open time',
    text: 'Pick a lime slot and confirm. The slot leaves the board the moment you book it and returns only if you cancel.',
  },
  {
    number: '3',
    title: 'Move it or leave it',
    text: 'Reschedule to another open time or cancel with a note from My appointments. Both sides get an email either way.',
  },
];

export function HomePage() {
  useDocumentTitle('Every time slot, accounted for');
  const [providers, setProviders] = useState<ProviderPublic[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');

    api
      .get<ProvidersListResponse>(`/providers?page=${page}&limit=${PAGE_SIZE}`)
      .then((data) => {
        if (cancelled) return;
        setProviders(data.items);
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
  }, [page, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const goToDirectory = useCallback(() => {
    document.getElementById('directory')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  return (
    <>
      <section className="hero">
        <div className="container hero-grid">
          <div className="hero-copy">
            <p className="eyebrow">The day ledger</p>
            <h1 className="hero-title">
              Every time slot, <span className="marker">accounted for.</span>
            </h1>
            <p className="hero-lede">
              ZeroClash is one tidy ledger for independent providers and the people who book them.
              Publish your week once, let clients claim open times, and let the database make sure
              nobody takes the same slot twice.
            </p>
            <div className="hero-actions">
              <button type="button" className="btn btn-primary" onClick={goToDirectory}>
                Find a provider
              </button>
              <Link to="/register?role=provider" className="btn btn-ghost">
                Open your ledger
              </Link>
            </div>
            <ul className="hero-points" aria-label="How ZeroClash works">
              <li>One slot, one confirmed booking</li>
              <li>Times in the provider’s timezone</li>
              <li>A single reminder, 24 hours before</li>
            </ul>
          </div>

          <div className="hero-art" aria-hidden="true">
            <div className="board">
              <div className="board-head">
                <div>
                  <p className="board-kicker">Week of 12 January</p>
                  <p className="board-title">Meera’s ledger</p>
                </div>
                <span className="board-chip">
                  <i className="board-chip-dot" /> Open
                </span>
              </div>
              <div className="board-grid">
                <span className="board-corner" />
                {BOARD_DAYS.map((day) => (
                  <span key={day} className="board-day">
                    {day}
                  </span>
                ))}
                {BOARD_TIMES.map((time, rowIndex) => (
                  <div key={time} className="board-row">
                    <span className="board-time">{time}</span>
                    {(BOARD_CELLS[rowIndex] ?? []).map((state, columnIndex) => (
                      <span
                        key={`${time}-${BOARD_DAYS[columnIndex] ?? columnIndex}`}
                        className={`board-cell board-cell--${state}${
                          state === 'mine' ? ' board-cell--pulse' : ''
                        }`}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>

            <div className="hero-slip">
              <div className="hero-slip-top">
                <span className="hero-slip-tag">Confirmed</span>
                <span className="hero-slip-ref">ZC-8F2K1A</span>
              </div>
              <p className="hero-slip-time">10:00 – 10:30 am</p>
              <p className="hero-slip-date">Monday, 12 January · Asia/Kolkata</p>
              <div className="hero-slip-party">
                <span className="hero-slip-avatar">MI</span>
                <div>
                  <p className="hero-slip-name">Dr. Meera Iyer</p>
                  <p className="hero-slip-role">Cardiologist · 30 min</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="principles" aria-label="Why ZeroClash">
        <div className="container principles-grid">
          {PRINCIPLES.map((principle) => (
            <article key={principle.number} className="principle">
              <span className="principle-number">{principle.number}</span>
              <h2>{principle.title}</h2>
              <p>{principle.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="directory" className="section directory-section">
        <div className="container">
          <header className="section-head">
            <div>
              <p className="eyebrow">Provider directory</p>
              <h2>Find someone good, then pick your time.</h2>
            </div>
            <p className="section-head-aside">
              {loading
                ? 'Opening the ledger…'
                : total > 0
                  ? `${total} provider${total === 1 ? '' : 's'} with published hours.`
                  : 'No published hours yet.'}
            </p>
          </header>

          {loading && (
            <div className="ledger" aria-busy="true" aria-live="polite">
              <span className="sr-only">Loading providers…</span>
              {Array.from({ length: 3 }, (_, index) => (
                <div key={index} className="ledger-row ledger-row--skeleton">
                  <span className="skeleton skeleton-mark" />
                  <div className="skeleton-lines">
                    <span className="skeleton skeleton-line skeleton-line--title" />
                    <span className="skeleton skeleton-line" />
                  </div>
                  <span className="skeleton skeleton-pill" />
                </div>
              ))}
            </div>
          )}

          {!loading && error && (
            <div className="state-card" role="alert">
              <h3>The directory didn’t load</h3>
              <p>{error}</p>
              <button type="button" className="btn btn-ghost" onClick={retry}>
                Try again
              </button>
            </div>
          )}

          {!loading && !error && providers.length === 0 && (
            <div className="state-card state-card--empty">
              <div className="state-card-mark" aria-hidden="true">
                Z
              </div>
              <h3>The ledger is empty for now</h3>
              <p>
                Providers appear here as soon as they publish a specialty and at least one hour of
                availability. Be the first to open a ledger.
              </p>
              <div className="state-card-actions">
                <Link to="/register?role=provider" className="btn btn-primary">
                  Create a provider account
                </Link>
                <Link to="/login" className="btn btn-ghost">
                  Sign in
                </Link>
              </div>
            </div>
          )}

          {!loading && !error && providers.length > 0 && (
            <>
              <div className="ledger">
                {providers.map((provider, index) => (
                  <Link
                    key={provider.id}
                    to={`/providers/${provider.id}`}
                    className="ledger-row"
                    aria-label={`View open times with ${provider.name}`}
                  >
                    <span className="ledger-index" aria-hidden="true">
                      {String((page - 1) * PAGE_SIZE + index + 1).padStart(2, '0')}
                    </span>
                    <ProviderMark name={provider.name} seed={provider.id} size="lg" />
                    <div className="ledger-identity">
                      <div className="ledger-name-line">
                        <h3>{provider.name}</h3>
                        <span className="ledger-specialty">{provider.specialty}</span>
                      </div>
                      {provider.bio && <p className="ledger-bio">{provider.bio}</p>}
                    </div>
                    <div className="ledger-meta">
                      <span className="meta-chip">{formatDuration(provider.slotDurationMinutes)} visit</span>
                      {provider.bufferMinutes > 0 && (
                        <span className="meta-chip">{provider.bufferMinutes} min buffer</span>
                      )}
                      <span className="meta-chip meta-chip--zone">
                        {formatZoneDisplay(provider.timezone)}
                      </span>
                    </div>
                    <span className="ledger-cta">
                      View times <span aria-hidden="true">→</span>
                    </span>
                  </Link>
                ))}
              </div>

              {totalPages > 1 && (
                <nav className="pagination" aria-label="Directory pages">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={page <= 1}
                    onClick={() => setPage((current) => Math.max(1, current - 1))}
                  >
                    ← Previous
                  </button>
                  <span className="pagination-label">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={page >= totalPages}
                    onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                  >
                    Next →
                  </button>
                </nav>
              )}
            </>
          )}
        </div>
      </section>

      <section className="section steps-section" aria-labelledby="steps-heading">
        <div className="container">
          <header className="section-head">
            <div>
              <p className="eyebrow">How it works</p>
              <h2 id="steps-heading">Three steps, no back-and-forth.</h2>
            </div>
          </header>
          <div className="steps">
            {STEPS.map((step) => (
              <article key={step.number} className="step-card">
                <span className="step-number" aria-hidden="true">
                  {step.number}
                </span>
                <h3>{step.title}</h3>
                <p>{step.text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="section cta-section">
        <div className="container">
          <div className="cta-band">
            <div className="cta-copy">
              <p className="eyebrow eyebrow--light">For providers</p>
              <h2>Your week, written down once.</h2>
              <p>
                Set your timezone, appointment length, buffer, and weekly hours. Share one link.
                ZeroClash keeps the rest of the ledger honest — including the reminder email the
                day before.
              </p>
              <div className="cta-actions">
                <Link to="/register?role=provider" className="btn btn-open">
                  Create a provider account
                </Link>
                <Link to="/login" className="btn btn-outline-light">
                  I already have one
                </Link>
              </div>
            </div>
            <ul className="cta-list">
              <li>Publish a weekly schedule with multiple windows per day</li>
              <li>Appointments step by duration + buffer, anchored to your local midnight</li>
              <li>See every booking and who made it in one workspace</li>
              <li>Free to run: one Node service, one MongoDB database</li>
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}
