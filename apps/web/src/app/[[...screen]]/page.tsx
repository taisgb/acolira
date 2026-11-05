import { Loading } from "@/shared/ui/Loading";
import { Workspace } from "@/app/_components/Workspace";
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
