
"use client";

import Link from "next/link";
import Image from "next/image";
import { ChevronDown, Leaf } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import type { Appearance } from "@/shared/hooks/useAppearance";
import { AppearanceToggle } from "@/shared/ui/AppearanceToggle/AppearanceToggle";
import styles from "./AppTopbar.module.css";

type Props = {
  userId: string;
  displayName: string;
  photoUrl?: string | null;
  showTechnologyBranding: boolean;
  appearance: Appearance;
  onAppearanceChange: (value: Appearance) => void;
  onLogout: () => void;
  logoutError?: string;
};

function AccountAvatar({
  displayName,
  photoUrl,
}: {
  displayName: string;
  photoUrl?: string | null;
}) {
  const [photoFailed, setPhotoFailed] = useState(false);

  const initials =
    displayName
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part.charAt(0))
      .join("")
      .toLocaleUpperCase("pt-BR") || "•";

  return (
    <span className={styles.avatar}>
      {photoUrl && !photoFailed ? (
        <Image
          src={photoUrl}
          alt=""
          width={36}
          height={36}
          unoptimized
          onError={() => setPhotoFailed(true)}
        />
      ) : (
        initials
      )}
    </span>
  );
}

export function AppTopbar({
  userId,
  displayName,
  photoUrl,
  showTechnologyBranding,
  appearance,
  onAppearanceChange,
  onLogout,
  logoutError,
}: Props) {
  const accountRef = useRef<HTMLDetailsElement>(null);

  const closeAccountMenu = () => {
    if (accountRef.current) {
      accountRef.current.open = false;
    }
  };

  useEffect(() => {
    function handlePointerDown(event: PointerEvent) {
      if (
        accountRef.current &&
        !accountRef.current.contains(event.target as Node)
      ) {
        accountRef.current.open = false;
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (
        event.key === "Escape" &&
        accountRef.current?.open
      ) {
        accountRef.current.open = false;
        accountRef.current
          .querySelector<HTMLElement>("summary")
          ?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener(
        "pointerdown",
        handlePointerDown
      );
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  return (
    <header className={`topbar ${styles.topbar}`}>
      <div className={styles.left}>
        {showTechnologyBranding && (
          <div
            className={styles.technology}
            aria-label="Tecnologia Acolira"
          >
            <span>Tecnologia</span>

            <strong>
              <Leaf size={16} aria-hidden="true" />
              acolira
            </strong>
          </div>
        )}
      </div>

      <div className={styles.actions}>
        <AppearanceToggle
          className={styles.desktopAppearance}
          appearance={appearance}
          onChange={onAppearanceChange}
        />

        <details ref={accountRef} className={styles.account}>
          <summary
            className={styles.accountTrigger}
            aria-label={`Abrir menu da conta de ${displayName}`}
          >
            <AccountAvatar
              key={`${userId}:${photoUrl ?? ""}`}
              displayName={displayName}
              photoUrl={photoUrl}
            />

            <ChevronDown
              size={16}
              aria-hidden="true"
            />
          </summary>

          <div className={styles.accountMenu}>
            <span className={styles.accountName}>
              {displayName}
            </span>

            <Link
              href="/app/conta"
              onClick={closeAccountMenu}
            >
              Perfil e configurações
            </Link>

            <button
              type="button"
              onClick={() => {
                closeAccountMenu();
                onLogout();
              }}
            >
              Sair da conta
            </button>

            {logoutError && (
              <small role="alert">
                {logoutError}
              </small>
            )}
          </div>
        </details>
      </div>
    </header>
  );
}
