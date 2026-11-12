"use client";
import { useState } from "react";
import { api } from "@/lib/api";
import { ErrorText } from "@/shared/lib/error-text";
import { Message } from "@/shared/ui/Message";
import { Button } from "@/shared/ui/Button/Button";
export function BetaInvitationForm({ onCreated }: { onCreated: () => void }) {
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  const [error, setError] = useState("");
  return (
    <section className="admin-beta-invite" aria-labelledby="admin-beta-invite-title">
      <div className="admin-beta-invite-copy">
        <div className="eyebrow">PROGRAMA BETA</div>
        <h2 id="admin-beta-invite-title">Convidar profissional</h2>
        <p>Acesso interno e gratuito, limitado a 4 pacientes durante o Beta.</p>
      </div>
      <form
        className="admin-beta-invite-form"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          setBusy(true);
          setMessage("");
          setError("");
          try {
            await api("/admin/beta/invitations", "POST", {
              email: new FormData(form).get("email"),
            });
            form.reset();
            setMessage("Convite preparado para envio por e-mail.");
            onCreated();
          } catch (e) {
            setError(ErrorText(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        <label>
          E-mail
          <input name="email" type="email" required autoComplete="off" />
        </label>
        <Button disabled={busy}>Enviar convite Beta</Button>
      </form>
      {message && <Message>{message}</Message>}
      {error && <Message error>{error}</Message>}
    </section>
  );
}
