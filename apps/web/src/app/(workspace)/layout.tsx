import { Loading } from "@/shared/ui/Loading";
import { Workspace } from "@/app/_components/Workspace";
import { Suspense } from "react";

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <Suspense
      fallback={
        <main className="workspace-bootstrap-state">
          <Loading variant="content" />
        </main>
      }
    >
      <Workspace />
      {children}
    </Suspense>
  );
}
