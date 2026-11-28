"use client";

import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { User } from "@/lib/types";
import { ErrorText } from "@/shared/lib/error-text";
import { clearPendingSessionDrafts } from "@/features/patient/tools/pendingDrafts";

/** Browser session state; authentication and authorization remain in the BFF/API. */
export function useWorkspaceSession(onSignedOut: () => void) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const reload = useCallback(async () => {
    try {
      setUser(await api<User>("/me"));
      setError("");
    } catch (failure) {
      setUser(null);
      if (!(failure instanceof ApiError && failure.status === 401)) setError(ErrorText(failure));
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(() => {
    clearPendingSessionDrafts();
    setUser(null);
    onSignedOut();
  }, [onSignedOut]);

  const acceptLogin = useCallback(async () => {
    clearPendingSessionDrafts();
    setUser(await api<User>("/me"));
    setError("");
  }, []);

  useEffect(() => {
    let active = true;
    api<User>("/me").then(value => {
      if (active) {
        setUser(value);
        setLoading(false);
      }
    }).catch(failure => {
      if (active) {
        setUser(null);
        setLoading(false);
        if (!(failure instanceof ApiError && failure.status === 401)) setError(ErrorText(failure));
      }
    });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!user) return;
    window.addEventListener("acolira:signed-out", logout);
    return () => window.removeEventListener("acolira:signed-out", logout);
  }, [user, logout]);

  return { user, setUser, loading, error, reload, logout, acceptLogin };
}
