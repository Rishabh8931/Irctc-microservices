import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

export class PasswordService {
  private readonly saltLength = 16;
  private readonly keyLength = 32;
  private readonly scryptOptions = {
    N: 16_384,
    r: 8,
    p: 1,
    maxmem: 64 * 1024 * 1024,
  };

  private deriveKey(password: string, salt: Buffer): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      scrypt(
        password,
        salt,
        this.keyLength,
        this.scryptOptions,
        (error, derivedKey) => {
          if (error) {
            reject(error);
            return;
          }

          resolve(derivedKey);
        },
      );
    });
  }

  async hashPassword(password: string): Promise<string> {
    const salt = randomBytes(this.saltLength);
    const derivedKey = await this.deriveKey(password, salt);

    return `scrypt$v1$${salt.toString('hex')}$${derivedKey.toString('hex')}`;
  }

  async verifyPassword(
    password: string,
    encodedHash: string,
  ): Promise<boolean> {
    const [algorithm, version, saltHex, expectedKeyHex, ...extraParts] =
      encodedHash.split('$');

    if (
      algorithm !== 'scrypt' ||
      version !== 'v1' ||
      extraParts.length > 0 ||
      !saltHex ||
      !expectedKeyHex ||
      !/^[\da-f]{32}$/i.test(saltHex) ||
      !/^[\da-f]{64}$/i.test(expectedKeyHex)
    ) {
      return false;
    }

    const salt = Buffer.from(saltHex, 'hex');
    const expectedKey = Buffer.from(expectedKeyHex, 'hex');
    const actualKey = await this.deriveKey(password, salt);

    return timingSafeEqual(actualKey, expectedKey);
  }
}
