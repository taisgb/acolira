import { ApiError } from "@/lib/api";

export function ErrorText(e: unknown) {
  if (e instanceof ApiError) return e.message;
  return "Não foi possível concluir esta ação. Tente novamente.";
}
