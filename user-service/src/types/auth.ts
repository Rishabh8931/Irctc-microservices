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
  createdAt: Date;
};