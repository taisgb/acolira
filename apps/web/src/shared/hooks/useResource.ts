"use client";
import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import { ErrorText } from "@/shared/lib/error-text";

export function useResource<T>(path: string | null) {
  const [state, setState] = useState<{
    path: string | null;
    data: T | null;
    error: string;
    errorCode?: string;
    loading: boolean;
  }>({ path, data: null, error: "", loading: true });
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    if (!path) return;
    api<T>(path)
      .then((data) => {
        if (active) setState({ path, data, error: "", loading: false });
      })
      .catch((e) => {
        if (active)
          setState({
            path,
            data: null,
            error: ErrorText(e),
            errorCode: e instanceof ApiError ? e.code : undefined,
            loading: false,
          });
      });
    return () => {
      active = false;
    };
  }, [path, revision]);
  const reload = useCallback(() => {
    setState({ path, data: null, error: "", loading: true });
    setRevision((x) => x + 1);
  }, [path]);
  // Never render a previous resource while a different identity/resource loads.
  const visible = path === null
    ? { data: null, error: "", loading: false }
    : state.path === path ? state : { data: null, error: "", loading: true };
  return { ...visible, reload, replace: (data: T) => setState({ path, data, error: "", loading: false }) };
}
