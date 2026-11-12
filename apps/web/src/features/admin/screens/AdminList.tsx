"use client";
import { useState } from "react";
import { Header } from "@/shared/ui/Header";
import { titles } from "@/features/admin/model/presentation";
import { descriptions } from "@/features/admin/model/presentation";
import { AdminPage } from "@/features/admin/components/AdminPage";
import { BetaInvitationForm } from "@/features/admin/invitations/components/BetaInvitationForm";
export function AdminList({ resource }: { resource: string }) {
  const [offset, setOffset] = useState(0);
  const [revision, setRevision] = useState(0);
  return (
    <>
      <Header
        eyebrow="ADMINISTRAÇÃO"
        title={titles[resource] || "Administração"}
        description={descriptions[resource] || "Informações operacionais. Ações relevantes são auditadas."}
      />
      {resource === "invitations" && <BetaInvitationForm onCreated={() => { setOffset(0); setRevision((value) => value + 1); }} />}
      <AdminPage
        key={`${resource}-${offset}-${revision}`}
        resource={resource}
        offset={offset}
        setOffset={setOffset}
      />
    </>
  );
}
