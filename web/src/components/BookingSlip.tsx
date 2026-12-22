import type { ReactNode } from 'react';
import type { Booking, BookingStatus } from '../api/types';
import {
  bookingRef,
  formatMoment,
  formatRange,
  formatZoneOffset,
  initials,
} from '../lib/format';
import { ProviderMark } from './ProviderMark';

const STATUS_LABEL: Record<BookingStatus, string> = {
  confirmed: 'Confirmed',
  completed: 'Completed',
  cancelled: 'Cancelled',
};

export function StatusTag({ status }: { status: BookingStatus }) {
  return <span className={`status-tag status-tag--${status}`}>{STATUS_LABEL[status]}</span>;
}

interface BookingSlipProps {
  booking: Booking;
  variant?: 'featured' | 'compact';
  /** Providers see who booked; customers never receive customer details. */
  showCustomer?: boolean;
  highlight?: boolean;
  children?: ReactNode;
}

/**
 * An appointment rendered as a ledger slip: a dated stub, the time range read
 * in the provider's timezone, and whoever is involved.
 */
export function BookingSlip({
  booking,
  variant = 'compact',
  showCustomer = false,
  highlight = false,
  children,
}: BookingSlipProps) {
  const range = formatRange(booking.startsAt, booking.endsAt, booking.providerTimezone);
  const offset = formatZoneOffset(booking.providerTimezone, new Date(booking.startsAt));
  const reference = bookingRef(booking.id);
  const customer = showCustomer ? booking.customer : undefined;
  const reminderMoment = booking.reminderSentAt
    ? formatMoment(booking.reminderSentAt, booking.providerTimezone)
    : undefined;

  if (variant === 'featured') {
    return (
      <article
        className={`slip slip--featured slip--${booking.status}${highlight ? ' is-highlight' : ''}`}
        aria-label={`${STATUS_LABEL[booking.status]} appointment with ${booking.provider.name}`}
      >
        <div className="slip-stub" aria-hidden="true">
          <span className="slip-stub-weekday">{range.weekdayShort}</span>
          <strong className="slip-stub-day">{range.dayNumber}</strong>
          <span className="slip-stub-month">{range.monthShort}</span>
        </div>
        <div className="slip-main">
          <div className="slip-top">
            <StatusTag status={booking.status} />
            <span className="slip-ref">{reference}</span>
          </div>

          <p className="slip-time">{range.timeRange}</p>
          <p className="slip-date">{range.dateLong}</p>
          <p className="slip-zone">
            {booking.providerTimezone} · {offset}
            <span className="slip-dot" aria-hidden="true">
              ·
            </span>
            {booking.provider.slotDurationMinutes} min appointment
          </p>

          <div className="slip-party">
            <ProviderMark name={booking.provider.name} seed={booking.provider.id} size="md" />
            <div className="slip-party-text">
              <p className="slip-name">{booking.provider.name}</p>
              <p className="slip-specialty">{booking.provider.specialty}</p>
            </div>
          </div>

          {customer && (
            <div className="slip-customer">
              <span className="slip-customer-avatar" aria-hidden="true">
                {initials(customer.name)}
              </span>
              <div>
                <p className="slip-customer-name">{customer.name}</p>
                <p className="slip-customer-email">{customer.email}</p>
              </div>
            </div>
          )}

          {booking.status === 'cancelled' && booking.cancellationReason && (
            <p className="slip-reason">
              <span>Reason</span> {booking.cancellationReason}
            </p>
          )}

          {booking.status === 'confirmed' && reminderMoment && (
            <p className="slip-footnote">
              Reminder sent {reminderMoment.dateShort} at {reminderMoment.time} ({booking.providerTimezone})
            </p>
          )}

          {children && <div className="slip-actions">{children}</div>}
        </div>
      </article>
    );
  }

  return (
    <article
      className={`slip slip--compact slip--${booking.status}${highlight ? ' is-highlight' : ''}`}
      aria-label={`${STATUS_LABEL[booking.status]} appointment with ${booking.provider.name}`}
    >
      <div className="slip-badge" aria-hidden="true">
        <span>{range.weekdayShort}</span>
        <strong>{range.dayNumber}</strong>
        <span>{range.monthShort}</span>
      </div>

      <div className="slip-body">
        <div className="slip-line">
          <p className="slip-compact-time">{range.timeRange}</p>
          <StatusTag status={booking.status} />
        </div>
        <p className="slip-compact-date">
          {range.dateLong} <span aria-hidden="true">·</span> {booking.providerTimezone} ({offset})
        </p>
        <div className="slip-compact-party">
          <ProviderMark name={booking.provider.name} seed={booking.provider.id} size="sm" />
          <span>
            <strong>{booking.provider.name}</strong> · {booking.provider.specialty}
          </span>
        </div>
        {customer && (
          <p className="slip-compact-customer">
            Booked by <strong>{customer.name}</strong> · {customer.email}
          </p>
        )}
        {booking.status === 'cancelled' && booking.cancellationReason && (
          <p className="slip-reason slip-reason--compact">
            <span>Reason</span> {booking.cancellationReason}
          </p>
        )}
        <p className="slip-ref slip-ref--compact">{reference}</p>
      </div>

      {children && <div className="slip-compact-actions">{children}</div>}
    </article>
  );
}
