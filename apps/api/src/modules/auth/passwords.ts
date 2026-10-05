import { randomBytes } from 'node:crypto';
import argon2 from 'argon2';
import { AppError } from '../../shared/errors.js';

export class PasswordService {
  private active = 0;
  private dummyHash = '';
  static async create(): Promise<PasswordService> {
    const service = new PasswordService();
    service.dummyHash = await service.hash(randomBytes(32).toString('hex'));
    return service;
  }
  private async bounded<T>(operation: () => Promise<T>): Promise<T> {
    if (this.active >= 4) throw new AppError('RATE_LIMITED',429);
    this.active++;
    try { return await operation(); } finally { this.active--; }
  }
  hash(password: string): Promise<string> {
    return this.bounded(() => argon2.hash(password, { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 }));
  }
  verify(hash: string | undefined, password: string): Promise<boolean> {
    // Unknown accounts still pay for Argon2 verification, without user-specific output.
    return this.bounded(async () => {
      const matched = await argon2.verify(hash ?? this.dummyHash, password);
      return hash !== undefined && matched;
    });
  }
}
