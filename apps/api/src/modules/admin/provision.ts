
import type pg from "pg";
import { v7 } from "uuid";
import { z } from "zod";

import type { CryptoService } from "../../infrastructure/crypto/service.js";
import { PasswordService } from "../auth/passwords.js";
import { emailSchema, passwordSchema } from "../auth/contracts.js";
import { newTotpSecret } from "./totp.js";

export const provisionSchema = z.strictObject({
  mode: z.enum([
    "create",
    "reset-mfa",
    "reset-password",
  ]),
  email: emailSchema,
  password: passwordSchema,
  displayName: z.string().trim().min(1).max(100),
});

type ProvisionInput = z.infer<typeof provisionSchema>;

type MfaProvisionInput = ProvisionInput & {
  mode: "create" | "reset-mfa";
};

type PasswordResetInput = ProvisionInput & {
  mode: "reset-password";
};

type MfaProvisionResult = {
  userId: string;
  otpauthUri: string;
};

type PasswordResetResult = {
  userId: string;
};

/**
 * Trusted operator only.
 *
 * Never expose through HTTP.
 * Requires the acolira_migrator database role.
 */

// Create and reset-mfa always return an MFA enrollment URI.
export function provisionAdmin(
  pool: pg.Pool,
  crypto: CryptoService,
  input: MfaProvisionInput,
): Promise<MfaProvisionResult>;

// Password-only reset preserves MFA and does not return a URI.
export function provisionAdmin(
  pool: pg.Pool,
  crypto: CryptoService,
  input: PasswordResetInput,
): Promise<PasswordResetResult>;

// Supports callers passing a validated union of modes.
export function provisionAdmin(
  pool: pg.Pool,
  crypto: CryptoService,
  input: ProvisionInput,
): Promise<MfaProvisionResult | PasswordResetResult>;

export async function provisionAdmin(
  pool: pg.Pool,
  crypto: CryptoService,
  input: ProvisionInput,
): Promise<MfaProvisionResult | PasswordResetResult> {
  const data = provisionSchema.parse(input);
  const client = await pool.connect();

  try {
    const role = (
      await client.query<{ role: string }>(
        "SELECT current_user AS role",
      )
    ).rows[0]?.role;

    if (role !== "acolira_migrator") {
      throw new Error("Migration role required");
    }

    const passwords = await PasswordService.create();
    const hash = await passwords.hash(data.password);

    await client.query("BEGIN");

    let userId: string;

    if (data.mode === "create") {
      userId = v7();

      await client.query(
        `INSERT INTO app.users
          (id, email, role, display_name, email_verified_at)
         VALUES ($1, $2, 'ADMIN', $3, now())`,
        [userId, data.email, data.displayName],
      );

      await client.query(
        `INSERT INTO auth_private.credentials
          (user_id, password_hash)
         VALUES ($1, $2)`,
        [userId, hash],
      );
    } else {
      const user = (
        await client.query<{ id: string }>(
          `SELECT id
           FROM app.users
           WHERE email = $1
             AND role = 'ADMIN'
             AND status = 'ACTIVE'
           FOR UPDATE`,
          [data.email],
        )
      ).rows[0];

      if (!user) {
        throw new Error("Active administrator required");
      }

      userId = user.id;

      const updated = await client.query(
        `UPDATE auth_private.credentials
         SET password_hash = $2,
             failed_attempts = 0,
             locked_until = NULL,
             updated_at = now()
         WHERE user_id = $1`,
        [userId, hash],
      );

      if (updated.rowCount !== 1) {
        throw new Error(
          "Administrator credentials missing",
        );
      }

      await client.query(
        `UPDATE app.sessions
         SET revoked_at = now()
         WHERE user_id = $1
           AND revoked_at IS NULL`,
        [userId],
      );
    }

    let otpauthUri: string | undefined;

    if (data.mode !== "reset-password") {
      const generation = v7();
      const secret = newTotpSecret();

      const encrypted = await crypto.encrypt(secret, {
        resource: "admin-mfa",
        patientId: userId,
        id: generation,
      });

      await client.query(
        `INSERT INTO auth_private.admin_mfa
          (user_id, secret_encrypted, generation)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id)
         DO UPDATE SET
           secret_encrypted = EXCLUDED.secret_encrypted,
           generation = EXCLUDED.generation,
           last_counter = -1,
           confirmed_at = NULL,
           updated_at = now()`,
        [userId, encrypted, generation],
      );

      const query = new URLSearchParams({
        secret,
        issuer: "Acolira Admin",
        algorithm: "SHA1",
        digits: "6",
        period: "30",
      });

      otpauthUri =
        `otpauth://totp/${encodeURIComponent(
          "Acolira Admin:" + data.email,
        )}?${query}`;
    }

    const action =
      data.mode === "create"
        ? "ADMIN_PROVISIONED"
        : data.mode === "reset-mfa"
          ? "ADMIN_MFA_RESET"
          : "PASSWORD_RECOVERED";

    await client.query(
      `INSERT INTO app.audit_logs
        (actor_user_id, action, resource_type, resource_id)
       VALUES (NULL, $1, 'user', $2)`,
      [action, userId],
    );

    await client.query("COMMIT");

    if (data.mode === "reset-password") {
      return { userId };
    }

    if (!otpauthUri) {
      throw new Error("MFA enrollment URI missing");
    }

    return {
      userId,
      otpauthUri,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
