import { Resend } from 'resend';
import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { config } from '../config/config.ts';

export interface SendEmailOptions {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
}

let resendClient: Resend | undefined;
let smtpTransporter: Transporter | undefined;

function escapeHtml(value: string): string {
  const entities: Record<string, string> = {
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  };

  return value.replace(/[&<>"']/g, (character) => entities[character]);
}

export async function sendEmail({ to, subject, html, text }: SendEmailOptions) {
  if (config.email.provider === 'smtp') {
    const {
      smtpHost: host,
      smtpPort: port,
      smtpSecure: secure,
      smtpUser: user,
      smtpPassword: pass,
      smtpFrom: from,
    } = config.email;

    if (!host || !user || !pass || !from) {
      throw new Error(
        'SMTP_HOST, SMTP_USER, SMTP_PASSWORD, and SMTP_FROM are required when EMAIL_PROVIDER=smtp',
      );
    }

    smtpTransporter ??= nodemailer.createTransport({
      host,
      port,
      secure,
      auth: { user, pass },
    });

    return smtpTransporter.sendMail({
      from,
      to,
      subject,
      html,
      text,
    });
  }

  const { resendApiKey: apiKey, resendFromAddress: from } = config.email;

  if (!apiKey) {
    throw new Error('RESEND_API_KEY is required when EMAIL_PROVIDER=resend');
  }
  if (!from) {
    throw new Error('RESEND_FROM_EMAIL is required when EMAIL_PROVIDER=resend');
  }

  resendClient ??= new Resend(apiKey);

  const { data, error } = await resendClient.emails.send({
    from,
    to,
    subject,
    html,
    text,
  });

  if (error) {
    throw new Error(`Failed to send email: ${error.message}`);
  }

  return data;
}

export function createOtpVerificationEmail(
  otp: string,
): Pick<SendEmailOptions, 'subject' | 'html' | 'text'> {
  return {
    subject: 'Verify your email address',
    html: `
      <div style="font-family: Arial, sans-serif; color: #1f2937; line-height: 1.5; max-width: 480px; margin: 0 auto; padding: 24px;">
        <h1 style="font-size: 22px; margin-bottom: 16px;">Verify your email address</h1>
        <p>Use the verification code below to continue:</p>
        <p style="font-size: 32px; font-weight: 700; letter-spacing: 8px; margin: 24px 0;">${escapeHtml(otp)}</p>
        <p>Please don't share this code with anyone.</p>
        <p>If you didn't request this code, you can ignore this email.</p>
      </div>
    `,
    text: `Use this verification code to continue: ${otp}\n\nPlease don't share this code with anyone. If you didn't request this code, you can ignore this email.`,
  };
}

export function createWelcomeEmail(
  name?: string,
): Pick<SendEmailOptions, 'subject' | 'html' | 'text'> {
  const greeting = name ? `Welcome, ${name}!` : 'Welcome!';
  const htmlGreeting = name ? `Welcome, ${escapeHtml(name)}!` : 'Welcome!';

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

export function sendOtpEmail(email: string, otp: string) {
  return sendEmail({
    to: email,
    ...createOtpVerificationEmail(otp),
  });
}

export function sendWelcomeEmail(email: string, name: string) {
  return sendEmail({
    to: email,
    ...createWelcomeEmail(name),
  });
}

