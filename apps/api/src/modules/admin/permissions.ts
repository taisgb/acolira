import type pg from "pg";
import { z } from "zod";

import { emailSchema } from "../auth/contracts.js";

export const adminPermissionSchema = z.enum(["PLAN_GRANTS"]);

export const grantPermissionSchema = z.strictObject({
  email: emailSchema,
  permission: adminPermissionSchema,
  action: z.enum(["grant", "revoke"]),
  // Identificador do registro no controle interno (opcional; nunca dado pessoal).
  reference: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9][A-Za-z0-9 _.#/:-]{2,79}$/)
    .optional(),
});

export type GrantPermissionInput = z.infer<typeof grantPermissionSchema>;

export type GrantPermissionResult = {
  userId: string;
  permission: z.infer<typeof adminPermissionSchema>;
  action: "grant" | "revoke";
  changed: boolean;
};

/**
 * Trusted operator only.
 *
 * Never expose through HTTP. Requires the acolira_migrator database role;
 * the database function re-checks the session role and the target
 * (active ADMIN with confirmed MFA) and audits the change.
 */
export async function grantAdminPermission(
  pool: pg.Pool,
  input: GrantPermissionInput,
): Promise<GrantPermissionResult> {
  const data = grantPermissionSchema.parse(input);
  const client = await pool.connect();

  try {
    const role = (
      await client.query<{ role: string }>("SELECT session_user AS role")
    ).rows[0]?.role;

    if (role !== "acolira_migrator") {
      throw new Error("Migration role required");
    }

    await client.query("BEGIN");

    const result = (
      await client.query<{ result: { userId: string; changed: boolean } }>(
        "SELECT auth_private.set_admin_permission($1,$2,$3,$4) AS result",
        [
          data.email,
          data.permission,
          data.action === "grant",
          data.reference ?? null,
        ],
      )
    ).rows[0]?.result;

    if (!result) {
      throw new Error("Permission change failed");
    }

    await client.query("COMMIT");

    return {
      userId: result.userId,
      permission: data.permission,
      action: data.action,
      changed: result.changed,
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
