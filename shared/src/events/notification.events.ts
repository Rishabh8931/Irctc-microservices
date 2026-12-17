export interface OtpEmailEvent {
  email: string;
  otp: string;
  ttlMinutes?: number;
}

export interface WelcomeEmailEvent {
  email: string;
  firstName?: string;
  name?: string;
}

export interface BookingEmailEvent {
  email: string;
  bookingId?: string;
  pnr?: string;
  status?: string;
  trainName?: string;
  trainNumber?: string;
  travelDate?: string;
  totalAmount?: number | string;
  subject?: string;
  html?: string;
  text?: string;
}

export interface PaymentEmailEvent {
  email: string;
  paymentId?: string;
  bookingId?: string;
  amount?: number | string;
  currency?: string;
  status?: string;
  subject?: string;
  html?: string;
  text?: string;
}

export interface DlqEnvelope {
  originalTopic: string;
  partition: number;
  offset: string;
  key: string | null;
  attempts: number;
  error: string;
  failedAt: string;
  payload: string | null;
}

