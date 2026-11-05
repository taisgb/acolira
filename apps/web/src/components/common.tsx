"use client";
import { Loading, type LoadingVariant } from "../shared/ui/Loading";
import { ErrorState } from "../shared/ui/ErrorState";
import { Header } from "../shared/ui/Header";
import { Card } from "../shared/ui/Card";
import { Pager } from "../shared/ui/Pager";
import { Status } from "../shared/ui/Status";

export { Message } from "../shared/ui/Message";
export { Empty } from "../shared/ui/Empty";
export { Loading, ErrorState, Header, Card, Pager, Status };
export type { LoadingVariant };
export { ErrorText } from "../shared/lib/error-text";
export { useResource } from "../shared/hooks/useResource";
export { useConfirmDialog } from "../shared/hooks/useConfirmDialog";
export type { ConfirmDialogOptions } from "../shared/hooks/useConfirmDialog";
export { useInputDialog } from "../shared/hooks/useInputDialog";
export type { InputDialogOptions } from "../shared/hooks/useInputDialog";

export { Resource } from "@/shared/feedback/Resource";
