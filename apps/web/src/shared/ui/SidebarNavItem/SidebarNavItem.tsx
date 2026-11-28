"use client";

import Link from "next/link";
import { useRef, type ComponentType, type RefObject } from "react";
import type { IconHandle } from "@animateicons/react";
import type { LucideIcon } from "lucide-react";

export type AnimatedSidebarIcon = ComponentType<{
  ref?: RefObject<IconHandle | null>;
  size?: number;
  color?: string;
  duration?: number;
}>;

type Props = {
  href: string;
  label: string;
  icon: LucideIcon;
  animatedIcon?: AnimatedSidebarIcon;
  active: boolean;
  compact: boolean;
  onNavigate: () => void;
};

export function SidebarNavItem({
  href,
  label,
  icon: StaticIcon,
  animatedIcon: AnimatedIcon,
  active,
  compact,
  onNavigate,
}: Props) {
  const iconRef = useRef<IconHandle>(null);

  const start = () => iconRef.current?.startAnimation();
  const stop = () => iconRef.current?.stopAnimation();

  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={active ? "active" : ""}
      title={compact ? label : undefined}
      onMouseEnter={start}
      onMouseLeave={stop}
      onFocus={start}
      onBlur={stop}
      onClick={onNavigate}
    >
      {AnimatedIcon ? (
        <AnimatedIcon
          ref={iconRef}
          size={19}
          color="currentColor"
          duration={1}
        />
      ) : (
        <StaticIcon size={19} aria-hidden="true" />
      )}
      <span>{label}</span>
    </Link>
  );
}
