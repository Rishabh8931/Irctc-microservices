import type { PrismaClient, User } from '../generated/prisma/client.ts';
import type { GoogleUser } from '../types/auth.ts';
import {
  ConflictError,
  UnauthorizedError,
  ValidationError,
} from '../../../shared/dist/http/errors.js';
import type { UpdateProfileData, UserType } from '../utils/validations/user.validation.ts';

export type CreateUserData = Omit<UserType, 'password'> & {
  passwordHash: string;
  emailVerified?: boolean;
};

export type AuthProviderResult = {
  user: User;
  isNewUser: boolean;
};

export interface UserRepository {
  create(data: CreateUserData): Promise<User>;
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  updateProfile(id: string, data: UpdateProfileData): Promise<User | null>;
  deleteById(id: string): Promise<boolean>;
  updatePassword(id: string, passwordHash: string): Promise<User>;
  markEmailVerified(id: string): Promise<User>;
  authProviderRepo(googleUser: GoogleUser): Promise<AuthProviderResult>;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hasPrismaErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === code
  );
}

function isUniqueConstraintViolation(error: unknown): boolean {
  return hasPrismaErrorCode(error, 'P2002');
}

function isRecordNotFound(error: unknown): boolean {
  return hasPrismaErrorCode(error, 'P2025');
}

export class PrismaUserRepository implements UserRepository {
  private readonly prisma: PrismaClient;

  constructor(prisma: PrismaClient) {
    this.prisma = prisma;
  }

  create(data: CreateUserData): Promise<User> {
    const { passwordHash, ...userData } = data;

    return this.prisma.user
      .create({
        data: {
          ...userData,
          email: normalizeEmail(userData.email),
          password: passwordHash,
        },
      })
      .catch((error: unknown) => {
        if (isUniqueConstraintViolation(error)) {
          throw new ConflictError(
            'A user with this email already exists',
            'USER_ALREADY_EXISTS',
            { cause: error },
          );
        }
        throw error;
      });
  }

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  async findByEmail(email: string): Promise<User | null> {
    const users = await this.prisma.user.findMany({
      where: { email: { equals: normalizeEmail(email), mode: 'insensitive' } },
      take: 2,
    });

    if (users.length > 1) {
      throw new ConflictError(
        'More than one account matches this email',
        'AMBIGUOUS_EMAIL',
      );
    }

    return users[0] ?? null;
  }

  updateProfile(id: string, data: UpdateProfileData): Promise<User | null> {
    const updateData: UpdateProfileData = {};
    if (data.firstName !== undefined) {
      updateData.firstName = data.firstName;
    }
    if (data.lastName !== undefined) {
      updateData.lastName = data.lastName;
    }

    return this.prisma.user
      .update({
        where: { id },
        data: updateData,
      })
      .catch((error: unknown) => {
        if (isRecordNotFound(error)) {
          return null;
        }
        throw error;
      });
  }

  deleteById(id: string): Promise<boolean> {
    return this.prisma.user
      .delete({
        where: { id },
      })
      .then(() => true)
      .catch((error: unknown) => {
        if (isRecordNotFound(error)) {
          return false;
        }
        throw error;
      });
  }

  updatePassword(id: string, passwordHash: string): Promise<User> {
    return this.prisma.user.update({
      where: { id },
      data: { password: passwordHash },
    });
  }

  markEmailVerified(id: string): Promise<User> {
    return this.prisma.user.update({
      where: { id },
      data: { emailVerified: true },
    });
  }

  async authProviderRepo(googleUser: GoogleUser): Promise<AuthProviderResult> {
    // Only a verified provider email is safe to use when linking accounts.
    if (!googleUser.emailIsVerified) {
      throw new UnauthorizedError(
        'A verified Google email is required',
        'GOOGLE_EMAIL_NOT_VERIFIED',
      );
    }

    // Normalize email so differently-cased addresses use the same lookup and lock key.
    const email = normalizeEmail(googleUser.email);
    if (!email || !googleUser.provider || !googleUser.providerId) {
      throw new ValidationError(
        'Google account details are incomplete',
        'GOOGLE_ACCOUNT_DETAILS_INCOMPLETE',
      );
    }

    // Lock both account keys. Sorting gives every request the same lock order,
    // and advisory locks work even when the user row has not been created yet.
    const lockKeys = [
      `auth-email:${email}`,
      `auth-provider:${googleUser.provider}:${googleUser.providerId}`,
    ].sort();

    // Retry once if another writer wins a database unique-key race.
    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          // Transaction-scoped locks are released automatically on commit or rollback.
          for (const lockKey of lockKeys) {
            await tx.$executeRaw`
              SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))
            `;
          }

          // A repeat sign-in for an already-linked identity returns the same user.
          const existingIdentity = await tx.authProvider.findUnique({
            where: {
              provider_providerId: {
                provider: googleUser.provider,
                providerId: googleUser.providerId,
              },
            },
            include: { user: true },
          });
          if (existingIdentity) {
            return { user: existingIdentity.user, isNewUser: false };
          }

          // Match email without case sensitivity; fetch two rows to detect
          // ambiguous legacy data instead of linking to an arbitrary account.
          const matchingUsers = await tx.user.findMany({
            where: {
              email: { equals: email, mode: 'insensitive' },
            },
            include: {
              authProviders: {
                where: { provider: googleUser.provider },
              },
            },
            take: 2,
          });

          if (matchingUsers.length > 1) {
            throw new ConflictError(
              'More than one account matches this Google email',
              'AMBIGUOUS_GOOGLE_EMAIL',
            );
          }

          const existingUser = matchingUsers[0];
          if (existingUser) {
            // Do not silently replace a different Google identity already linked
            // to this local account.
            const existingProvider = existingUser.authProviders[0];
            if (existingProvider) {
              throw new ConflictError(
                'This user is already linked to a different Google account',
                'GOOGLE_ACCOUNT_ALREADY_LINKED',
              );
            }

            const updatedUser = await tx.user.update({
              where: { id: existingUser.id },
              data: {
                emailVerified: true,
                // Nested create keeps verification and provider linking atomic.
                authProviders: {
                  create: {
                    provider: googleUser.provider,
                    providerId: googleUser.providerId,
                  },
                },
              },
            });
            return { user: updatedUser, isNewUser: false };
          }

          const firstName = googleUser.firstName?.trim();
          const lastName = googleUser.lastName?.trim();
          if (!firstName || !lastName) {
            throw new ValidationError(
              'Google profile must include first and last names to create an account',
              'GOOGLE_PROFILE_NAME_REQUIRED',
            );
          }

          // Both records are created together so a failure cannot leave an
          // unlinked user or a provider row without its user.
          const createdUser = await tx.user.create({
            data: {
              email,
              firstName,
              lastName,
              emailVerified: true,
              authProviders: {
                create: {
                  provider: googleUser.provider,
                  providerId: googleUser.providerId,
                },
              },
            },
          });
          return { user: createdUser, isNewUser: true };
        });
      } catch (error) {
        // Advisory locks coordinate Google sign-ins; this handles competing
        // writers that rely only on the database's unique constraints.
        if (!isUniqueConstraintViolation(error)) {
          throw error;
        }

        // A concurrent request may already have linked this exact identity.
        const winner = await this.prisma.authProvider.findUnique({
          where: {
            provider_providerId: {
              provider: googleUser.provider,
              providerId: googleUser.providerId,
            },
          },
          include: { user: true },
        });
        if (winner) {
          return { user: winner.user, isNewUser: false };
        }

        if (attempt === 1) {
          throw new ConflictError(
            'Google account could not be linked because of a concurrent account update',
            'GOOGLE_ACCOUNT_LINK_CONFLICT',
            { cause: error },
          );
        }
      }
    }

    throw new ConflictError(
      'Google account could not be linked',
      'GOOGLE_ACCOUNT_LINK_CONFLICT',
    );
  }
}
