import type { PrismaClient, User } from '../generated/prisma/client.ts';
import type { UserType} from '../utils/validations/user.validation.ts';

export type CreateUserData = Omit<UserType, 'password'> & {
  passwordHash: string;
  emailVerified?: boolean;
};

export interface UserRepository {
  create(data: CreateUserData): Promise<User>;
  findById(id: string): Promise<User | null>;
  findByEmail(email: string): Promise<User | null>;
  updatePassword(id: string, passwordHash: string): Promise<User>;
  markEmailVerified(id: string): Promise<User>;
}

export class PrismaUserRepository implements UserRepository {
  private readonly prisma: PrismaClient;

  constructor(prisma: PrismaClient) {
    this.prisma = prisma;
  }

  create(data: CreateUserData): Promise<User> {
    const { passwordHash, ...userData } = data;

    return this.prisma.user.create({
      data: { ...userData, password: passwordHash },
    });
  }

  findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { id } });
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.user.findUnique({ where: { email } });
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
}
