import { randomInt } from 'node:crypto';

export class OtpGenerator {
  private readonly length = 6;

  generate(): string {
    const range = 10 ** this.length;
    return randomInt(range).toString().padStart(this.length, '0');
  }
}
