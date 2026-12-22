import { useState, type FormEvent } from 'react';
import { api, getErrorMessage, getFieldErrors } from '../../api/client';
import type { ProviderProfile } from '../../api/types';
import { useToast } from '../../context/ToastContext';
import {
  formatDuration,
  formatNotice,
  formatZoneDisplay,
  formatZoneOffset,
} from '../../lib/format';
import { getTimezoneOptions } from '../../lib/timezones';

interface ProfileFormState {
  specialty: string;
  bio: string;
  timezone: string;
  slotDurationMinutes: string;
  bufferMinutes: string;
  minNoticeMinutes: string;
}

function toFormState(profile: ProviderProfile): ProfileFormState {
  return {
    specialty: profile.specialty,
    bio: profile.bio,
    timezone: profile.timezone,
    slotDurationMinutes: String(profile.slotDurationMinutes),
    bufferMinutes: String(profile.bufferMinutes),
    minNoticeMinutes: String(profile.minNoticeMinutes),
  };
}

const NOTICE_PRESETS = [
  { label: 'No notice', minutes: 0 },
  { label: '30 min', minutes: 30 },
  { label: '1 hour', minutes: 60 },
  { label: '2 hours', minutes: 120 },
  { label: '12 hours', minutes: 720 },
  { label: '24 hours', minutes: 1440 },
];

interface ProviderProfileTabProps {
  profile: ProviderProfile;
  onProfileChange: (profile: ProviderProfile) => void;
}

export function ProviderProfileTab({ profile, onProfileChange }: ProviderProfileTabProps) {
  const { pushToast } = useToast();
  const [form, setForm] = useState<ProfileFormState>(() => toFormState(profile));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const gridLocked = profile.gridLocked;
  const timezoneOptions = getTimezoneOptions(profile.timezone);
  const durationNumber = Number.parseInt(form.slotDurationMinutes, 10);
  const bufferNumber = Number.parseInt(form.bufferMinutes, 10);
  const step =
    Number.isFinite(durationNumber) && Number.isFinite(bufferNumber)
      ? durationNumber + bufferNumber
      : null;

  const update = (field: keyof ProfileFormState, value: string) => {
    setForm((current) => ({ ...current, [field]: value }));
    setFieldErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    setFormError('');
    setFieldErrors({});

    const wasComplete = profile.profileComplete;
    try {
      const data = await api.put<{ profile: ProviderProfile }>('/providers/me/profile', {
        specialty: form.specialty,
        bio: form.bio,
        timezone: form.timezone,
        slotDurationMinutes: Number.parseInt(form.slotDurationMinutes, 10),
        bufferMinutes: Number.parseInt(form.bufferMinutes, 10),
        minNoticeMinutes: Number.parseInt(form.minNoticeMinutes, 10),
      });
      onProfileChange(data.profile);
      setForm(toFormState(data.profile));
      if (!wasComplete && data.profile.profileComplete) {
        pushToast('Profile saved. You’re now listed in the directory.', 'success');
      } else {
        pushToast('Profile saved.', 'success');
      }
    } catch (caught) {
      setFieldErrors(getFieldErrors(caught));
      setFormError(getErrorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="profile-layout" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <section className="panel" aria-labelledby="profile-heading">
        <div className="panel-head">
          <div>
            <h2 id="profile-heading">Public profile &amp; booking grid</h2>
            <p className="panel-sub">
              This is what customers see, plus the rules that shape your open times.
            </p>
          </div>
        </div>

        {gridLocked && (
          <div className="callout callout--lock" role="status">
            <strong>Grid locked while bookings are live</strong>
            <p>
              You have upcoming confirmed appointments, so timezone, appointment length, and buffer
              are locked to keep those bookings exactly where they were promised. Cancel or finish
              those bookings to unlock them. Specialty, bio, and notice can still change.
            </p>
          </div>
        )}

        {formError && (
          <div className="form-error" role="alert">
            {formError}
          </div>
        )}

        <div className="form-grid">
          <div className="field field--full">
            <label htmlFor="profile-specialty">Specialty or practice</label>
            <input
              id="profile-specialty"
              type="text"
              placeholder="Cardiologist, Career coach, Physiotherapist…"
              value={form.specialty}
              maxLength={80}
              onChange={(event) => update('specialty', event.target.value)}
              aria-invalid={Boolean(fieldErrors.specialty)}
            />
            {fieldErrors.specialty ? (
              <p className="field-error">{fieldErrors.specialty}</p>
            ) : (
              <p className="field-hint">Shown next to your name in the directory. At least 2 characters.</p>
            )}
          </div>

          <div className="field field--full">
            <label htmlFor="profile-bio">
              Short bio <span className="optional">optional</span>
            </label>
            <textarea
              id="profile-bio"
              rows={4}
              placeholder="What clients should know before they book: how you work, who you help, what to bring."
              value={form.bio}
              maxLength={600}
              onChange={(event) => update('bio', event.target.value)}
              aria-invalid={Boolean(fieldErrors.bio)}
            />
            {fieldErrors.bio ? (
              <p className="field-error">{fieldErrors.bio}</p>
            ) : (
              <p className="field-hint">{form.bio.length}/600 characters</p>
            )}
          </div>

          <div className="field field--full">
            <label htmlFor="profile-timezone">Timezone</label>
            <select
              id="profile-timezone"
              value={form.timezone}
              disabled={gridLocked}
              onChange={(event) => update('timezone', event.target.value)}
              aria-invalid={Boolean(fieldErrors.timezone)}
            >
              {timezoneOptions.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
            {fieldErrors.timezone ? (
              <p className="field-error">{fieldErrors.timezone}</p>
            ) : (
              <p className="field-hint">
                {gridLocked
                  ? 'Locked while upcoming bookings exist.'
                  : `All hours, slots, and emails use this timezone — currently ${formatZoneOffset(
                      form.timezone,
                    )}.`}
              </p>
            )}
          </div>

          <div className="field">
            <label htmlFor="profile-duration">Appointment length (minutes)</label>
            <input
              id="profile-duration"
              type="number"
              inputMode="numeric"
              min={5}
              max={240}
              step={5}
              value={form.slotDurationMinutes}
              disabled={gridLocked}
              onChange={(event) => update('slotDurationMinutes', event.target.value)}
              aria-invalid={Boolean(fieldErrors.slotDurationMinutes)}
            />
            {fieldErrors.slotDurationMinutes ? (
              <p className="field-error">{fieldErrors.slotDurationMinutes}</p>
            ) : (
              <p className="field-hint">5 to 240 minutes. One length for every visit.</p>
            )}
          </div>

          <div className="field">
            <label htmlFor="profile-buffer">Buffer after each visit (minutes)</label>
            <input
              id="profile-buffer"
              type="number"
              inputMode="numeric"
              min={0}
              max={120}
              step={5}
              value={form.bufferMinutes}
              disabled={gridLocked}
              onChange={(event) => update('bufferMinutes', event.target.value)}
              aria-invalid={Boolean(fieldErrors.bufferMinutes)}
            />
            {fieldErrors.bufferMinutes ? (
              <p className="field-error">{fieldErrors.bufferMinutes}</p>
            ) : (
              <p className="field-hint">
                Breathing room that pushes the next start time back. 0 to 120 minutes.
              </p>
            )}
          </div>

          <div className="field field--full">
            <label htmlFor="profile-notice">Minimum notice (minutes)</label>
            <input
              id="profile-notice"
              type="number"
              inputMode="numeric"
              min={0}
              max={10080}
              step={15}
              value={form.minNoticeMinutes}
              onChange={(event) => update('minNoticeMinutes', event.target.value)}
              aria-invalid={Boolean(fieldErrors.minNoticeMinutes)}
            />
            {fieldErrors.minNoticeMinutes ? (
              <p className="field-error">{fieldErrors.minNoticeMinutes}</p>
            ) : (
              <p className="field-hint">
                How far ahead a customer must book. 0 allows instant booking, 120 means two hours.
              </p>
            )}
            <div className="preset-chips" role="group" aria-label="Quick minimum notice choices">
              {NOTICE_PRESETS.map((preset) => (
                <button
                  key={preset.minutes}
                  type="button"
                  className={`preset-chip${
                    Number.parseInt(form.minNoticeMinutes, 10) === preset.minutes ? ' is-active' : ''
                  }`}
                  onClick={() => update('minNoticeMinutes', String(preset.minutes))}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="save-bar">
          <span className="save-bar-note">
            {gridLocked
              ? 'Grid fields are locked; copy and notice changes save normally.'
              : 'Saving updates what customers see straight away.'}
          </span>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving profile…' : 'Save profile'}
          </button>
        </div>
      </section>

      <aside className="panel profile-aside" aria-labelledby="glance-heading">
        <div className="panel-head">
          <h2 id="glance-heading">At a glance</h2>
        </div>
        <dl className="summary-list">
          <div>
            <dt>Directory status</dt>
            <dd>
              <span
                className={`status-pill ${
                  profile.profileComplete ? 'status-pill--live' : 'status-pill--draft'
                }`}
              >
                {profile.profileComplete ? 'Listed' : 'Hidden'}
              </span>
            </dd>
          </div>
          <div>
            <dt>Timezone</dt>
            <dd>{formatZoneDisplay(form.timezone)}</dd>
          </div>
          <div>
            <dt>Appointment</dt>
            <dd>{formatDuration(profile.slotDurationMinutes)}</dd>
          </div>
          <div>
            <dt>Buffer</dt>
            <dd>{profile.bufferMinutes > 0 ? `${profile.bufferMinutes} min` : 'None'}</dd>
          </div>
          <div>
            <dt>Start times step</dt>
            <dd>{step !== null && step > 0 ? `every ${step} min` : '—'}</dd>
          </div>
          <div>
            <dt>Minimum notice</dt>
            <dd>{formatNotice(profile.minNoticeMinutes)}</dd>
          </div>
          <div>
            <dt>Weekly windows</dt>
            <dd>{profile.weeklyAvailability.length}</dd>
          </div>
        </dl>
        {!profile.profileComplete && (
          <p className="aside-note">
            You stay hidden from the directory until your specialty and at least one availability
            window are saved.
          </p>
        )}
        <p className="aside-note">
          Signed in as <strong>{profile.email}</strong>
        </p>
      </aside>
    </form>
  );
}
