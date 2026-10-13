import { Loading } from "@/components/common";
import { Workspace } from "@/components/workspace";
import { Suspense } from "react";

export default function Page() {
  return (
    <Suspense
      fallback={
        <main className="workspace-bootstrap-state">
          <Loading variant="content" />
        </main>
      }
    >
      <Workspace />
    </Suspense>
  );
}
