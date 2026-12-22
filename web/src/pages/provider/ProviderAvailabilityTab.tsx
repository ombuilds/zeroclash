import { useState, type FormEvent } from 'react';
import { api, getErrorMessage, isApiError } from '../../api/client';
import type { AvailabilityWindow, ProviderProfile } from '../../api/types';
import { useToast } from '../../context/ToastContext';
import {
  DAY_NAMES,
  formatDuration,
  formatZoneDisplay,
  minutesToTimeInput,
  timeInputToMinutes,
} from '../../lib/format';

interface DraftWindow {
  key: string;
  start: string;
  end: string;
}

type Draft = Record<number, DraftWindow[]>;

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DEFAULT_START = '09:00';
const DEFAULT_END = '17:00';

let draftSequence = 0;
function nextKey(): string {
  draftSequence += 1;
  return `window-${draftSequence}`;
}

function endToInput(minutes: number): string {
  return minutes >= 1440 ? '00:00' : minutesToTimeInput(minutes);
}

function parseStart(value: string): number | null {
  return timeInputToMinutes(value);
}

function parseEnd(value: string): number | null {
  if (value === '00:00') return 1440;
  return timeInputToMinutes(value);
}

function emptyDraft(): Draft {
  return { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
}

function buildDraft(windows: AvailabilityWindow[]): Draft {
  const draft = emptyDraft();
  for (const window of windows) {
    const bucket = draft[window.dayOfWeek] ?? [];
    bucket.push({
      key: nextKey(),
      start: minutesToTimeInput(window.startMinute),
      end: endToInput(window.endMinute),
    });
    draft[window.dayOfWeek] = bucket;
  }
  return draft;
}

function draftToWindows(draft: Draft): { windows: AvailabilityWindow[]; error: string | null } {
  const windows: AvailabilityWindow[] = [];

  for (const day of DAY_ORDER) {
    const rows = (draft[day] ?? [])
      .map((row, index) => ({
        index,
        start: parseStart(row.start),
        end: parseEnd(row.end),
      }))
      .sort((a, b) => (a.start ?? 0) - (b.start ?? 0));

    let previousEnd = -1;
    for (const row of rows) {
      if (row.start === null || row.end === null) {
        return { windows: [], error: `Enter valid start and end times for ${DAY_NAMES[day]}.` };
      }
      if (row.end <= row.start) {
        return {
          windows: [],
          error: `${DAY_NAMES[day]}: end time must be after the start time. Use 00:00 for midnight at the end of the day.`,
        };
      }
      if (row.start < previousEnd) {
        return {
          windows: [],
          error: `${DAY_NAMES[day]}: windows overlap. Leave a gap or merge them into one window.`,
        };
      }
      previousEnd = row.end;
      windows.push({ dayOfWeek: day, startMinute: row.start, endMinute: row.end });
    }
  }

  return { windows, error: null };
}

function daySummary(rows: DraftWindow[]): string {
  if (rows.length === 0) return 'Closed';
  let minutes = 0;
  for (const row of rows) {
    const start = parseStart(row.start);
    const end = parseEnd(row.end);
    if (start !== null && end !== null && end > start) minutes += end - start;
  }
  return minutes > 0 ? `${formatDuration(minutes)} open` : 'Closed';
}

interface ProviderAvailabilityTabProps {
  profile: ProviderProfile;
  onProfileChange: (profile: ProviderProfile) => void;
  onGoToProfile: () => void;
}

export function ProviderAvailabilityTab({
  profile,
  onProfileChange,
  onGoToProfile,
}: ProviderAvailabilityTabProps) {
  const { pushToast } = useToast();
  const [draft, setDraft] = useState<Draft>(() => buildDraft(profile.weeklyAvailability));
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [detailErrors, setDetailErrors] = useState<string[]>([]);

  const step = profile.slotDurationMinutes + profile.bufferMinutes;
  const openDays = DAY_ORDER.filter((day) => (draft[day] ?? []).length > 0).length;
  const totalWindows = DAY_ORDER.reduce((sum, day) => sum + (draft[day] ?? []).length, 0);

  const addWindow = (day: number) => {
    setDraft((current) => {
      const rows = current[day] ?? [];
      const last = rows[rows.length - 1];
      let start = DEFAULT_START;
      let end = DEFAULT_END;
      if (last) {
        const lastEnd = parseEnd(last.end);
        if (lastEnd !== null && lastEnd < 1440) {
          start = minutesToTimeInput(lastEnd);
          end = lastEnd + 120 <= 1440 ? endToInput(lastEnd + 120) : '00:00';
        }
      }
      return {
        ...current,
        [day]: [...rows, { key: nextKey(), start, end }],
      };
    });
    setFormError('');
  };

  const updateWindow = (day: number, key: string, field: 'start' | 'end', value: string) => {
    setDraft((current) => ({
      ...current,
      [day]: (current[day] ?? []).map((row) => (row.key === key ? { ...row, [field]: value } : row)),
    }));
    setFormError('');
  };

  const removeWindow = (day: number, key: string) => {
    setDraft((current) => ({
      ...current,
      [day]: (current[day] ?? []).filter((row) => row.key !== key),
    }));
    setFormError('');
  };

  const applyPreset = (preset: 'weekdays' | 'clear') => {
    setFormError('');
    if (preset === 'clear') {
      setDraft(emptyDraft());
      return;
    }
    const next = emptyDraft();
    for (const day of [1, 2, 3, 4, 5]) {
      next[day] = [{ key: nextKey(), start: '09:00', end: '17:00' }];
    }
    setDraft(next);
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError('');
    setDetailErrors([]);

    const { windows, error: localError } = draftToWindows(draft);
    if (localError) {
      setFormError(localError);
      return;
    }

    const wasComplete = profile.profileComplete;
    setSaving(true);
    try {
      const data = await api.put<{ profile: ProviderProfile }>('/providers/me/availability', {
        weeklyAvailability: windows,
      });
      onProfileChange(data.profile);
      setDraft(buildDraft(data.profile.weeklyAvailability));
      if (!wasComplete && data.profile.profileComplete) {
        pushToast('Weekly hours saved. You’re now listed in the directory.', 'success');
      } else if (data.profile.weeklyAvailability.length === 0) {
        pushToast('Weekly hours cleared. You’re hidden from the directory until hours are added.', 'info');
      } else {
        pushToast('Weekly hours saved.', 'success');
      }
    } catch (caught) {
      setFormError(getErrorMessage(caught));
      if (isApiError(caught) && caught.details.length > 0) {
        setDetailErrors(caught.details.map((detail) => detail.message));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="availability-layout" onSubmit={(event) => void handleSubmit(event)} noValidate>
      <section className="panel" aria-labelledby="weekly-hours-heading">
        <div className="panel-head panel-head--wrap">
          <div>
            <h2 id="weekly-hours-heading">Weekly hours</h2>
            <p className="panel-sub">
              Hours are read on the wall clock in <strong>{profile.timezone}</strong>. Each day can
              hold several windows; they may touch but not overlap.
            </p>
          </div>
          <div className="preset-buttons">
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => applyPreset('weekdays')}>
              Weekdays 9–5
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => applyPreset('clear')}>
              Clear week
            </button>
          </div>
        </div>

        <div className="day-editor">
          {DAY_ORDER.map((day) => {
            const rows = draft[day] ?? [];
            const name = DAY_NAMES[day] ?? 'Day';
            return (
              <div key={day} className={`day-row${rows.length === 0 ? ' is-closed' : ''}`}>
                <div className="day-row-name">
                  <strong>{name}</strong>
                  <span>{daySummary(rows)}</span>
                </div>
                <div className="day-row-windows">
                  {rows.length === 0 && <p className="day-closed">No hours published</p>}
                  {rows.map((row, index) => (
                    <div key={row.key} className="window-row">
                      <input
                        type="time"
                        aria-label={`${name} window ${index + 1} start time`}
                        value={row.start}
                        onChange={(event) => updateWindow(day, row.key, 'start', event.target.value)}
                      />
                      <span className="window-sep" aria-hidden="true">
                        to
                      </span>
                      <input
                        type="time"
                        aria-label={`${name} window ${index + 1} end time`}
                        value={row.end}
                        onChange={(event) => updateWindow(day, row.key, 'end', event.target.value)}
                      />
                      <button
                        type="button"
                        className="icon-btn icon-btn--sm"
                        onClick={() => removeWindow(day, row.key)}
                        aria-label={`Remove ${name} window ${index + 1}`}
                        title="Remove window"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    className="add-window"
                    onClick={() => addWindow(day)}
                    aria-label={`Add a window on ${name}`}
                  >
                    + Add window
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <p className="field-hint day-editor-hint">
          Tip: an end time of <strong>00:00</strong> means midnight at the end of that day.
        </p>

        {formError && (
          <div className="form-error" role="alert">
            <p>{formError}</p>
            {detailErrors.length > 0 && (
              <ul className="form-error-list">
                {detailErrors.map((detail) => (
                  <li key={detail}>{detail}</li>
                ))}
              </ul>
            )}
          </div>
        )}

        <div className="save-bar">
          <span className="save-bar-note">
            {totalWindows} window{totalWindows === 1 ? '' : 's'} across {openDays} day
            {openDays === 1 ? '' : 's'}
            {profile.profileComplete ? '' : ' · add at least one window to be listed'}
          </span>
          <button type="submit" className="btn btn-primary" disabled={saving}>
            {saving ? 'Saving hours…' : 'Save weekly hours'}
          </button>
        </div>
      </section>

      <aside className="panel availability-aside" aria-labelledby="grid-summary-heading">
        <div className="panel-head">
          <h2 id="grid-summary-heading">Your grid</h2>
        </div>
        <dl className="summary-list">
          <div>
            <dt>Appointment length</dt>
            <dd>{formatDuration(profile.slotDurationMinutes)}</dd>
          </div>
          <div>
            <dt>Buffer after each visit</dt>
            <dd>{profile.bufferMinutes > 0 ? `${profile.bufferMinutes} min` : 'None'}</dd>
          </div>
          <div>
            <dt>Start times step every</dt>
            <dd>{step} min</dd>
          </div>
          <div>
            <dt>Timezone</dt>
            <dd>{formatZoneDisplay(profile.timezone)}</dd>
          </div>
        </dl>
        <p className="aside-note">
          Start times are anchored to local midnight in {profile.timezone}. The first open time in a
          window is its start, then every {step} minutes while the appointment still fits.
        </p>
        <p className="aside-note">
          Changing hours applies immediately and never moves existing bookings.
        </p>
        {profile.gridLocked && (
          <div className="callout callout--lock">
            <strong>Grid locked</strong>
            <p>
              Upcoming bookings are on the calendar, so appointment length, buffer, and timezone
              can’t change right now. Hours can.
            </p>
          </div>
        )}
        <button type="button" className="btn btn-ghost btn-block btn-sm" onClick={onGoToProfile}>
          Edit appointment grid
        </button>
      </aside>
    </form>
  );
}
