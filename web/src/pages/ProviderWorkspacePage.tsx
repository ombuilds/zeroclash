import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, getErrorMessage } from '../api/client';
import type { ProviderProfile } from '../api/types';
import { ProviderMark } from '../components/ProviderMark';
import { useDocumentTitle } from '../lib/useDocumentTitle';
import { ProviderAvailabilityTab } from './provider/ProviderAvailabilityTab';
import { ProviderBookingsTab } from './provider/ProviderBookingsTab';
import { ProviderProfileTab } from './provider/ProviderProfileTab';

type TabKey = 'bookings' | 'availability' | 'profile';
type LoadState = 'loading' | 'ready' | 'error';

const TABS: Array<{ value: TabKey; label: string }> = [
  { value: 'bookings', label: 'Bookings' },
  { value: 'availability', label: 'Availability' },
  { value: 'profile', label: 'Profile & grid' },
];

function isTabKey(value: string | null): value is TabKey {
  return value === 'bookings' || value === 'availability' || value === 'profile';
}

export function ProviderWorkspacePage() {
  useDocumentTitle('Provider workspace');
  const [searchParams, setSearchParams] = useSearchParams();
  const [profile, setProfile] = useState<ProviderProfile | null>(null);
  const [state, setState] = useState<LoadState>('loading');
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    setError('');

    api
      .get<{ profile: ProviderProfile }>('/providers/me/profile')
      .then((data) => {
        if (cancelled) return;
        setProfile(data.profile);
        setState('ready');
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(getErrorMessage(caught));
        setState('error');
      });

    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const tabParam = searchParams.get('tab');
  const activeTab: TabKey = isTabKey(tabParam)
    ? tabParam
    : profile && !profile.profileComplete
      ? 'profile'
      : 'bookings';

  const selectTab = (tab: TabKey) => {
    setSearchParams({ tab }, { replace: true });
  };

  if (state === 'loading') {
    return (
      <div className="container workspace-page">
        <div className="workspace-head workspace-head--skeleton" aria-busy="true">
          <span className="skeleton skeleton-mark skeleton-mark--xl" />
          <div className="skeleton-lines">
            <span className="skeleton skeleton-line skeleton-line--title" />
            <span className="skeleton skeleton-line skeleton-line--short" />
          </div>
        </div>
        <div className="panel">
          <div className="booking-list">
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
        </div>
      </div>
    );
  }

  if (state === 'error' || !profile) {
    return (
      <div className="container workspace-page">
        <div className="state-card state-card--empty" role="alert">
          <div className="state-card-mark" aria-hidden="true">
            !
          </div>
          <h1>We couldn’t open your workspace</h1>
          <p>{error}</p>
          <div className="state-card-actions">
            <button type="button" className="btn btn-primary" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
            <Link to="/" className="btn btn-ghost">
              Back to directory
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const specialtyReady = profile.specialty.trim().length >= 2;
  const hoursReady = profile.weeklyAvailability.length > 0;

  return (
    <div className="container workspace-page">
      <header className="workspace-head">
        <ProviderMark name={profile.name} seed={profile.id} size="xl" />
        <div className="workspace-head-text">
          <p className="eyebrow">Provider workspace</p>
          <h1>{profile.name}</h1>
          <p className="workspace-specialty">
            {profile.specialty || 'No specialty yet — add one so customers know what you do.'}
          </p>
        </div>
        <div className="workspace-head-side">
          <span
            className={`status-pill ${
              profile.profileComplete ? 'status-pill--live' : 'status-pill--draft'
            }`}
          >
            {profile.profileComplete ? 'Listed in directory' : 'Hidden — setup unfinished'}
          </span>
          {profile.profileComplete && (
            <Link to={`/providers/${profile.id}`} className="btn btn-ghost btn-sm">
              View public page ↗
            </Link>
          )}
        </div>
      </header>

      {!profile.profileComplete && (
        <section className="onboarding-card" aria-labelledby="onboarding-heading">
          <div className="onboarding-copy">
            <p className="eyebrow">Finish setup</p>
            <h2 id="onboarding-heading">Two steps until customers can book you.</h2>
            <p>
              Your profile stays hidden from the directory until both are done. You can change
              everything later.
            </p>
          </div>
          <ol className="onboarding-steps">
            <li className={specialtyReady ? 'is-done' : ''}>
              <span className="onboarding-check" aria-hidden="true">
                {specialtyReady ? '✓' : '1'}
              </span>
              <div>
                <strong>Add your specialty and booking grid</strong>
                <p>Name what you do, pick your timezone, and choose appointment length and buffer.</p>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => selectTab('profile')}
                >
                  {specialtyReady ? 'Review profile' : 'Set up profile'}
                </button>
              </div>
            </li>
            <li className={hoursReady ? 'is-done' : ''}>
              <span className="onboarding-check" aria-hidden="true">
                {hoursReady ? '✓' : '2'}
              </span>
              <div>
                <strong>Publish at least one weekly window</strong>
                <p>Open times are generated from these hours, anchored to your local midnight.</p>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => selectTab('availability')}
                >
                  {hoursReady ? 'Review hours' : 'Add weekly hours'}
                </button>
              </div>
            </li>
          </ol>
        </section>
      )}

      <div className="tabs-row">
        <div className="tabs" role="tablist" aria-label="Workspace sections">
          {TABS.map((tab) => (
            <button
              key={tab.value}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.value}
              className={`tab${activeTab === tab.value ? ' is-active' : ''}`}
              onClick={() => selectTab(tab.value)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <span className="workspace-grid-chip">
          {profile.slotDurationMinutes} min visit
          {profile.bufferMinutes > 0 ? ` + ${profile.bufferMinutes} min buffer` : ''} · {profile.timezone}
        </span>
      </div>

      {activeTab === 'bookings' && <ProviderBookingsTab providerId={profile.id} />}

      {activeTab === 'availability' && (
        <ProviderAvailabilityTab
          profile={profile}
          onProfileChange={setProfile}
          onGoToProfile={() => selectTab('profile')}
        />
      )}

      {activeTab === 'profile' && (
        <ProviderProfileTab
          key={`${profile.id}-${profile.gridLocked ? 'locked' : 'open'}`}
          profile={profile}
          onProfileChange={setProfile}
        />
      )}
    </div>
  );
}
