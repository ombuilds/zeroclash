import { useEffect, useRef, useState } from 'react';
import { api, getErrorMessage } from '../api/client';
import type { Slot, SlotDay, SlotsResponse } from '../api/types';
import { dayParts, formatTime, formatZoneDisplay } from '../lib/format';

interface SlotPickerProps {
  providerId: string;
  timezone: string;
  durationMinutes?: number;
  selectedStartsAt?: string | null;
  /** When present, the matching offered slot is selected automatically once. */
  initialStartsAt?: string | null;
  /** Change this value to refetch after a conflict. */
  reloadKey?: number;
  onSelect: (slot: Slot, meta?: { auto?: boolean }) => void;
}

type LoadState = 'loading' | 'ready' | 'error';

export function SlotPicker({
  providerId,
  timezone,
  durationMinutes,
  selectedStartsAt,
  initialStartsAt,
  reloadKey = 0,
  onSelect,
}: SlotPickerProps) {
  const [days, setDays] = useState<SlotDay[]>([]);
  const [state, setState] = useState<LoadState>('loading');
  const [error, setError] = useState('');
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const onSelectRef = useRef(onSelect);
  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  const autoKeyRef = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setState('loading');
    setError('');

    api
      .get<SlotsResponse>(`/providers/${providerId}/slots`)
      .then((data) => {
        if (cancelled) return;
        setDays(data.days);
        setSelectedDate((current) => {
          if (current && data.days.some((day) => day.date === current)) return current;
          return data.days[0]?.date ?? null;
        });
        setState('ready');

        if (initialStartsAt) {
          const key = `${reloadKey}:${initialStartsAt}`;
          if (autoKeyRef.current !== key) {
            for (const day of data.days) {
              const match = day.slots.find((slot) => slot.startsAt === initialStartsAt);
              if (match) {
                autoKeyRef.current = key;
                setSelectedDate(day.date);
                onSelectRef.current(match, { auto: true });
                break;
              }
            }
          }
        }
      })
      .catch((caught: unknown) => {
        if (cancelled) return;
        setError(getErrorMessage(caught));
        setState('error');
      });

    return () => {
      cancelled = true;
    };
  }, [providerId, reloadKey, initialStartsAt, attempt]);

  if (state === 'loading') {
    return (
      <div className="slot-picker" aria-busy="true" aria-live="polite">
        <span className="sr-only">Loading open times…</span>
        <div className="slot-days slot-days--skeleton">
          {Array.from({ length: 5 }, (_, index) => (
            <span key={index} className="skeleton skeleton-day" />
          ))}
        </div>
        <div className="slot-times slot-times--skeleton">
          {Array.from({ length: 8 }, (_, index) => (
            <span key={index} className="skeleton skeleton-slot" />
          ))}
        </div>
      </div>
    );
  }

  if (state === 'error') {
    return (
      <div className="slot-picker">
        <div className="inline-error" role="alert">
          <p>{error || 'Could not load open times.'}</p>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => setAttempt((n) => n + 1)}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (days.length === 0) {
    return (
      <div className="slot-picker">
        <div className="empty-inline">
          <span className="empty-inline-mark" aria-hidden="true">
            ◌
          </span>
          <h3>No open times in the next two weeks</h3>
          <p>
            This provider’s ledger is full or their hours are not set for the coming fortnight. Check
            back soon.
          </p>
        </div>
      </div>
    );
  }

  const activeDay = days.find((day) => day.date === selectedDate) ?? days[0];
  if (!activeDay) return null;
  const activeParts = dayParts(activeDay.date);

  return (
    <div className="slot-picker">
      <div className="slot-picker-head">
        <span className="slot-picker-label">Pick a day</span>
        <span className="zone-chip">{formatZoneDisplay(timezone)}</span>
      </div>

      <div className="slot-days" role="tablist" aria-label="Choose a day">
        {days.map((day) => {
          const parts = dayParts(day.date);
          const isActive = day.date === activeDay.date;
          return (
            <button
              key={day.date}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`day-tab${isActive ? ' is-active' : ''}`}
              onClick={() => setSelectedDate(day.date)}
            >
              <span className="day-tab-weekday">{parts.weekdayShort}</span>
              <span className="day-tab-day">{parts.dayNumber}</span>
              <span className="day-tab-month">{parts.monthShort}</span>
              <span className="day-tab-count">
                {day.slots.length} {day.slots.length === 1 ? 'time' : 'times'}
              </span>
            </button>
          );
        })}
      </div>

      <div className="slot-day-heading">
        <h3>{activeParts.full}</h3>
        <span>
          {durationMinutes ? `${durationMinutes} min appointments · ` : ''}
          times in {timezone}
        </span>
      </div>

      <div className="slot-times" role="group" aria-label={`Open times on ${activeParts.full}`}>
        {activeDay.slots.map((slot) => {
          const isSelected = selectedStartsAt === slot.startsAt;
          return (
            <button
              key={slot.startsAt}
              type="button"
              aria-pressed={isSelected}
              className={`slot-btn${isSelected ? ' is-selected' : ''}`}
              onClick={() => onSelect(slot)}
            >
              <span className="slot-btn-time">{formatTime(slot.time)}</span>
              <span className="slot-btn-end">until {formatTime(slot.endTime)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
