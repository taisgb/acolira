"use client";

import type { SessionItem } from "@/lib/types";
import { Empty } from "@/shared/ui/Empty";
import { Pager } from "@/shared/ui/Pager";
import { Resource } from "@/shared/feedback/Resource";
import { useResource } from "@/shared/hooks/useResource";
import { Item } from "@/features/patient/session-notes/components/Item";

export function ItemList({
  offset,
  setOffset,
  discussion = "pending",
  canManageDiscussion = false,
  onItemsChanged,
}: {
  offset: number;
  setOffset: (n: number) => void;
  discussion?: "pending" | "done";
  canManageDiscussion?: boolean;
  /** Chamado após excluir ou marcar um item, para quem depende do total (ex.: limite diário de áudio). */
  onItemsChanged?: () => void;
}) {
  const data = useResource<SessionItem[]>(`/session-items?limit=20&offset=${offset}${canManageDiscussion ? `&discussion=${discussion}` : ""}`);
  return (
    <Resource {...data} loadingVariant="list">
      {data.data?.length ? (
        data.data.map((item) => (
          <Item
            key={item.id}
            item={item}
            own
            canManageDiscussion={canManageDiscussion}
            onChange={() => { data.reload(); onItemsChanged?.(); }}
          />
        ))
      ) : (
        <Empty title={discussion === "done" ? "Nenhum assunto conversado" : "Nenhum assunto pendente"}>
          {discussion === "done" ? "Ao marcar um assunto como conversado, ele aparecerá aqui." : "Escreva ou grave um assunto para conversar na terapia."}
        </Empty>
      )}
      {Boolean(data.data?.length) && (
        <Pager
          offset={offset}
          count={data.data?.length || 0}
          onChange={setOffset}
        />
      )}
    </Resource>
  );
}
