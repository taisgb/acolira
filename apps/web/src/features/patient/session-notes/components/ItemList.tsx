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
}: {
  offset: number;
  setOffset: (n: number) => void;
}) {
  const data = useResource<SessionItem[]>(`/session-items?limit=20&offset=${offset}`);
  return (
    <Resource {...data} loadingVariant="list">
      {data.data?.length ? (
        data.data.map((item) => (
          <Item
            key={item.id}
            item={item}
            own
            onChange={data.reload}
          />
        ))
      ) : (
        <Empty title="Nada anotado para a próxima sessão">
          Quando você guardar um assunto, texto ou áudio para conversar depois, ele aparecerá aqui.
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
