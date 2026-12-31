import type { UserRole } from '../../../shared/dist/messaging/request-context.js';

export interface PendingRegistrationMetadata {
  firstName: string;
  lastName: string;
  email: string;
  passwordHash: string;
}

export type VerifiedUser = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  emailVerified: boolean;
  role: UserRole;
  createdAt: Date;
};

export type LoginCredentials = {
  email: string;
  password: string;
  deviceId: string;
};

export type LoggedInUserType = {
  accessToken: string;
  refreshToken: string;
  loggedInUser: VerifiedUser;
};

export type GoogleUser = {
  email: string;
  firstName: string | undefined;
  lastName: string | undefined;
  provider: string;
  emailIsVerified: boolean;
  providerId: string;
};
