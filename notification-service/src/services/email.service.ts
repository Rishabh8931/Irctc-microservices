import nodemailer from 'nodemailer';
import type { Transporter } from 'nodemailer';
import { Resend } from 'resend';
import { config } from '../config/config.ts';
import logger from '../config/logger.ts';

export interface SendEmailOptions {
  to: string | string[];
  subject: string;
  html: string;
  text?: string;
}

let resendClient: Resend | undefined;
let smtpTransporter: Transporter | undefined;

export async function sendEmail({ to, subject, html, text }: SendEmailOptions): Promise<unknown> {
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

    const info = await smtpTransporter.sendMail({
      from,
      to,
      subject,
      html,
      text,
    });

    logger.info('Email delivered via SMTP', {
      to,
      subject,
      messageId: info.messageId,
    });

    return info;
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

  logger.info('Email delivered via Resend', {
    to,
    subject,
    id: data?.id,
  });

  return data;
}

