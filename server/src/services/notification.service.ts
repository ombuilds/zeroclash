import { env } from '../config/env';
import { logger } from '../config/logger';
import { sendMail } from './email.service';
import { formatMoment, formatTimeRange } from './time.service';

export interface AppointmentEmailData {
  bookingId: string;
  customerName: string;
  customerEmail: string;
  providerName: string;
  providerEmail: string;
  providerSpecialty: string;
  providerTimezone: string;
  startsAt: Date;
  endsAt: Date;
  cancellationReason?: string | null;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function appLink(path: string): string {
  return `${env.PUBLIC_APP_URL.replace(/\/+$/, '')}${path}`;
}

interface EmailContent {
  kicker: string;
  heading: string;
  intro: string;
  partyLabel: string;
  partyName: string;
  partyDetail?: string;
  when: ReturnType<typeof formatTimeRange>;
  footnote: string;
  linkPath: string;
  linkLabel: string;
  reason?: string | null;
}

function renderEmail(content: EmailContent): { html: string; text: string } {
  const href = appLink(content.linkPath);
  const when = content.when;
  const reasonHtml = content.reason
    ? `<div style="border-left:3px solid #d9f26b;padding:2px 0 2px 14px;margin:0 0 22px;font-size:15px;line-height:1.55;color:#334c43;"><strong style="color:#123229;">Reason shared:</strong> ${escapeHtml(content.reason)}</div>`
    : '';

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(content.kicker)}</title>
  </head>
  <body style="margin:0;padding:32px 16px;background:#f1f4ee;color:#123229;font-family:Arial,Helvetica,sans-serif;">
    <div style="max-width:560px;margin:0 auto;">
      <div style="font-size:22px;font-weight:800;letter-spacing:-0.02em;padding:0 4px 18px;">ZeroClash</div>
      <div style="background:#fbfcf8;border:1px solid #d5ded5;border-radius:18px;overflow:hidden;">
        <div style="height:8px;background:#d9f26b;"></div>
        <div style="padding:32px 32px 28px;">
          <p style="font-size:13px;font-weight:700;color:#5f746a;margin:0 0 8px;">${escapeHtml(content.kicker)}</p>
          <h1 style="font-size:28px;line-height:1.15;margin:0 0 14px;font-weight:800;letter-spacing:-0.02em;color:#123229;">${escapeHtml(content.heading)}</h1>
          <p style="font-size:16px;line-height:1.6;margin:0 0 22px;color:#334c43;">${escapeHtml(content.intro)}</p>
          <div style="background:#123229;color:#fbfcf8;border-radius:14px;padding:20px 22px;margin:0 0 22px;">
            <div style="font-size:13px;color:#b9c9c0;margin-bottom:6px;">${escapeHtml(when.date)}</div>
            <div style="font-size:24px;font-weight:700;margin-bottom:6px;letter-spacing:-0.01em;">${escapeHtml(when.time)}</div>
            <div style="font-size:13px;color:#d9f26b;">${escapeHtml(when.zoneLabel)}</div>
            <div style="border-top:1px solid #365247;margin:16px 0 12px;"></div>
            <div style="font-size:12px;color:#b9c9c0;margin-bottom:3px;">${escapeHtml(content.partyLabel)}</div>
            <div style="font-size:16px;font-weight:700;">${escapeHtml(content.partyName)}</div>
            ${content.partyDetail ? `<div style="font-size:13px;color:#b9c9c0;margin-top:2px;">${escapeHtml(content.partyDetail)}</div>` : ''}
          </div>
          ${reasonHtml}
          <p style="font-size:14px;line-height:1.6;color:#5f746a;margin:0 0 16px;">${escapeHtml(content.footnote)}</p>
          <a href="${escapeHtml(href)}" style="display:inline-block;background:#123229;color:#fbfcf8;text-decoration:none;font-size:14px;font-weight:700;padding:12px 18px;border-radius:10px;">${escapeHtml(content.linkLabel)}</a>
        </div>
      </div>
      <p style="font-size:12px;line-height:1.5;color:#5f746a;text-align:center;margin:18px 0 0;">ZeroClash · appointments that hold their place.<br />This is an automated message.</p>
    </div>
  </body>
</html>`;

  const lines = [
    'ZeroClash',
    '',
    content.heading,
    '',
    content.intro,
    '',
    `${when.date} · ${when.time}`,
    when.zoneLabel,
    `${content.partyLabel}: ${content.partyName}${content.partyDetail ? ` (${content.partyDetail})` : ''}`,
  ];

  if (content.reason) {
    lines.push('', `Reason shared: ${content.reason}`);
  }

  lines.push('', content.footnote, '', `${content.linkLabel}: ${href}`, '', 'This is an automated message.');

  return { html, text: lines.join('\n') };
}

async function deliver(
  to: string,
  subject: string,
  rendered: { html: string; text: string },
): Promise<boolean> {
  try {
    await sendMail({ to, subject, html: rendered.html, text: rendered.text });
    return true;
  } catch (error) {
    logger.error('Email delivery failed', {
      to,
      subject,
      error: error instanceof Error ? error.message : String(error),
    });
    return false;
  }
}

function baseContent(data: AppointmentEmailData) {
  return {
    when: formatTimeRange(data.startsAt, data.endsAt, data.providerTimezone),
    startsAt: formatMoment(data.startsAt, data.providerTimezone),
  };
}

export async function sendCustomerBookingConfirmation(data: AppointmentEmailData): Promise<boolean> {
  const { when, startsAt } = baseContent(data);
  const subject = `Appointment confirmed: ${data.providerName} on ${when.dateShort} at ${startsAt.time}`;
  const rendered = renderEmail({
    kicker: 'Appointment confirmed',
    heading: 'Your time is held.',
    intro: `Hi ${data.customerName}, your appointment with ${data.providerName} is confirmed. No one else can take this slot.`,
    partyLabel: 'With',
    partyName: data.providerName,
    partyDetail: data.providerSpecialty,
    when,
    footnote: 'Need a different time? You can reschedule or cancel from your appointments page. We will send a reminder 24 hours before.',
    linkPath: '/appointments',
    linkLabel: 'View my appointments',
  });
  return deliver(data.customerEmail, subject, rendered);
}

export async function sendProviderNewBooking(data: AppointmentEmailData): Promise<boolean> {
  const { when, startsAt } = baseContent(data);
  const subject = `New appointment: ${data.customerName} on ${when.dateShort} at ${startsAt.time}`;
  const rendered = renderEmail({
    kicker: 'New appointment',
    heading: 'A new time is on your calendar.',
    intro: `${data.customerName} booked an appointment with you. Their email is ${data.customerEmail}.`,
    partyLabel: 'Client',
    partyName: data.customerName,
    partyDetail: data.customerEmail,
    when,
    footnote: 'The slot is locked to this client. If they reschedule or cancel, we will let you know by email.',
    linkPath: '/provider',
    linkLabel: 'Open your workspace',
  });
  return deliver(data.providerEmail, subject, rendered);
}

export async function sendCustomerReschedule(data: AppointmentEmailData): Promise<boolean> {
  const { when, startsAt } = baseContent(data);
  const subject = `Appointment rescheduled: ${data.providerName} on ${when.dateShort} at ${startsAt.time}`;
  const rendered = renderEmail({
    kicker: 'Appointment rescheduled',
    heading: 'Your new time is confirmed.',
    intro: `Hi ${data.customerName}, your appointment with ${data.providerName} has been moved. Your earlier slot has been released.`,
    partyLabel: 'With',
    partyName: data.providerName,
    partyDetail: data.providerSpecialty,
    when,
    footnote: 'The details above replace your previous confirmation. You can change plans again from your appointments page.',
    linkPath: '/appointments',
    linkLabel: 'View my appointments',
  });
  return deliver(data.customerEmail, subject, rendered);
}

export async function sendProviderReschedule(data: AppointmentEmailData): Promise<boolean> {
  const { when, startsAt } = baseContent(data);
  const subject = `Appointment moved: ${data.customerName} on ${when.dateShort} at ${startsAt.time}`;
  const rendered = renderEmail({
    kicker: 'Appointment rescheduled',
    heading: 'A client moved their appointment.',
    intro: `${data.customerName} rescheduled their appointment with you. The earlier slot is now open again.`,
    partyLabel: 'Client',
    partyName: data.customerName,
    partyDetail: data.customerEmail,
    when,
    footnote: 'No action is needed. This email reflects the updated time on your calendar.',
    linkPath: '/provider',
    linkLabel: 'Open your workspace',
  });
  return deliver(data.providerEmail, subject, rendered);
}

export async function sendCustomerCancellation(data: AppointmentEmailData): Promise<boolean> {
  const { when } = baseContent(data);
  const subject = `Appointment cancelled: ${data.providerName} on ${when.dateShort}`;
  const rendered = renderEmail({
    kicker: 'Appointment cancelled',
    heading: 'Your appointment is cancelled.',
    intro: `Hi ${data.customerName}, your appointment with ${data.providerName} has been cancelled and the slot has been released.`,
    partyLabel: 'With',
    partyName: data.providerName,
    partyDetail: data.providerSpecialty,
    when,
    reason: data.cancellationReason,
    footnote: 'If you still need time with this provider, you can book a new slot whenever it suits you.',
    linkPath: '/',
    linkLabel: 'Find a provider',
  });
  return deliver(data.customerEmail, subject, rendered);
}

export async function sendProviderCancellation(data: AppointmentEmailData): Promise<boolean> {
  const { when } = baseContent(data);
  const subject = `Appointment cancelled: ${data.customerName} on ${when.dateShort}`;
  const rendered = renderEmail({
    kicker: 'Appointment cancelled',
    heading: 'A client cancelled their appointment.',
    intro: `${data.customerName} cancelled their appointment with you. The slot is open for other clients again.`,
    partyLabel: 'Client',
    partyName: data.customerName,
    partyDetail: data.customerEmail,
    when,
    reason: data.cancellationReason,
    footnote: 'No action is needed. Your availability rules will offer this time to others.',
    linkPath: '/provider',
    linkLabel: 'Open your workspace',
  });
  return deliver(data.providerEmail, subject, rendered);
}

export async function sendCustomerReminder(data: AppointmentEmailData): Promise<boolean> {
  const { when, startsAt } = baseContent(data);
  const subject = `Reminder: ${data.providerName} on ${when.dateShort} at ${startsAt.time}`;
  const rendered = renderEmail({
    kicker: 'Appointment reminder',
    heading: 'Your appointment is coming up.',
    intro: `Hi ${data.customerName}, this is a reminder for your appointment with ${data.providerName}.`,
    partyLabel: 'With',
    partyName: data.providerName,
    partyDetail: data.providerSpecialty,
    when,
    footnote: 'Need to change plans? You can reschedule or cancel from your appointments page before the start time.',
    linkPath: '/appointments',
    linkLabel: 'View my appointments',
  });
  return deliver(data.customerEmail, subject, rendered);
}
