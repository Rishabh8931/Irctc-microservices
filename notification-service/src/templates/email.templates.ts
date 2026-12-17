import type {
  BookingEmailEvent,
  PaymentEmailEvent,
} from '../../../shared/dist/events/notification.events.js';
import type { SendEmailOptions } from '../services/email.service.ts';

export type EmailTemplate = Pick<SendEmailOptions, 'subject' | 'html' | 'text'>;

export type BookingEmailPayload = BookingEmailEvent;
export type PaymentEmailPayload = PaymentEmailEvent;

// Escapes user-supplied strings so dynamic values cannot inject raw HTML into email bodies.
export function escapeHtml(value: string): string {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };

  return value.replace(/[&<>"']/g, (character) => entities[character]);
}

// Builds subject, HTML, and plain-text content for registration OTP emails.
export function createOtpVerificationEmail(otp: string, ttlMinutes = 5): EmailTemplate {
  const expiryLine = `This code expires in ${ttlMinutes} minute${ttlMinutes === 1 ? '' : 's'}.`;

  return {
    subject: 'Verify your email address',
    html: `
      <div style="font-family: Arial, sans-serif; color: #1f2937; line-height: 1.5; max-width: 480px; margin: 0 auto; padding: 24px;">
        <h1 style="font-size: 22px; margin-bottom: 16px;">Verify your email address</h1>
        <p>Use the verification code below to continue:</p>
        <p style="font-size: 32px; font-weight: 700; letter-spacing: 8px; margin: 24px 0;">${escapeHtml(otp)}</p>
        <p>${escapeHtml(expiryLine)}</p>
        <p>Please don't share this code with anyone.</p>
        <p>If you didn't request this code, you can ignore this email.</p>
      </div>
    `,
    text: `Use this verification code to continue: ${otp}\n\n${expiryLine}\n\nPlease don't share this code with anyone. If you didn't request this code, you can ignore this email.`,
  };
}

// Builds subject, HTML, and plain-text content for post-verification welcome emails.
export function createWelcomeEmail(name?: string): EmailTemplate {
  const trimmedName = name?.trim();
  const greeting = trimmedName ? `Welcome, ${trimmedName}!` : 'Welcome!';
  const htmlGreeting = trimmedName ? `Welcome, ${escapeHtml(trimmedName)}!` : 'Welcome!';

  return {
    subject: 'Welcome aboard!',
    html: `
      <div style="font-family: Arial, sans-serif; color: #1f2937; line-height: 1.5; max-width: 480px; margin: 0 auto; padding: 24px;">
        <h1 style="font-size: 22px; margin-bottom: 16px;">${htmlGreeting}</h1>
        <p>Your account is ready to use. We're glad you're here.</p>
        <p>If you didn't sign in or verify your account, please contact support.</p>
      </div>
    `,
    text: `${greeting}\n\nYour account is ready to use. We're glad you're here.\n\nIf you didn't sign in or verify your account, please contact support.`,
  };
}

// Builds booking status/confirmation emails; uses custom subject/body if the producer supplied them.
export function createBookingEmail(payload: BookingEmailPayload): EmailTemplate {
  if (payload.subject && (payload.html || payload.text)) {
    return {
      subject: payload.subject,
      html: payload.html ?? `<p>${escapeHtml(payload.text ?? '')}</p>`,
      text: payload.text,
    };
  }

  const status = payload.status?.trim() || 'UPDATED';
  const ref = payload.pnr ?? payload.bookingId ?? 'N/A';
  const subject = payload.subject ?? `Booking ${status} (Ref: ${ref})`;

  const details: Array<[string, string]> = [];
  if (payload.pnr) details.push(['PNR', payload.pnr]);
  if (payload.bookingId) details.push(['Booking ID', payload.bookingId]);
  if (payload.trainNumber || payload.trainName) {
    details.push([
      'Train',
      [payload.trainNumber, payload.trainName].filter(Boolean).join(' - '),
    ]);
  }
  if (payload.travelDate) details.push(['Travel Date', payload.travelDate]);
  if (payload.totalAmount !== undefined) details.push(['Total Amount', String(payload.totalAmount)]);
  details.push(['Status', status]);

  const htmlRows = details
    .map(([label, val]) => `<li><strong>${escapeHtml(label)}:</strong> ${escapeHtml(val)}</li>`)
    .join('');
  const textRows = details.map(([label, val]) => `${label}: ${val}`).join('\n');

  return {
    subject,
    html: `
      <div style="font-family: Arial, sans-serif; color: #1f2937; line-height: 1.5; max-width: 480px; margin: 0 auto; padding: 24px;">
        <h1 style="font-size: 22px; margin-bottom: 16px;">Booking ${escapeHtml(status)}</h1>
        <ul>${htmlRows}</ul>
      </div>
    `,
    text: `Booking ${status}\n\n${textRows}`,
  };
}

// Builds payment receipt/failure emails; uses custom subject/body if the producer supplied them.
export function createPaymentEmail(payload: PaymentEmailPayload): EmailTemplate {
  if (payload.subject && (payload.html || payload.text)) {
    return {
      subject: payload.subject,
      html: payload.html ?? `<p>${escapeHtml(payload.text ?? '')}</p>`,
      text: payload.text,
    };
  }

  const status = payload.status?.trim() || 'PROCESSED';
  const subject = payload.subject ?? `Payment ${status}`;
  const details: Array<[string, string]> = [];
  if (payload.paymentId) details.push(['Payment ID', payload.paymentId]);
  if (payload.bookingId) details.push(['Booking ID', payload.bookingId]);
  if (payload.amount !== undefined) {
    const formatted = payload.currency ? `${payload.currency} ${payload.amount}` : String(payload.amount);
    details.push(['Amount', formatted]);
  }
  details.push(['Status', status]);

  const htmlRows = details
    .map(([label, val]) => `<li><strong>${escapeHtml(label)}:</strong> ${escapeHtml(val)}</li>`)
    .join('');
  const textRows = details.map(([label, val]) => `${label}: ${val}`).join('\n');

  return {
    subject,
    html: `
      <div style="font-family: Arial, sans-serif; color: #1f2937; line-height: 1.5; max-width: 480px; margin: 0 auto; padding: 24px;">
        <h1 style="font-size: 22px; margin-bottom: 16px;">Payment ${escapeHtml(status)}</h1>
        <ul>${htmlRows}</ul>
      </div>
    `,
    text: `Payment ${status}\n\n${textRows}`,
  };
}

