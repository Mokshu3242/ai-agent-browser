import type { ReactNode } from "react";
import { Icon } from "../../icons";

export function Problem({ text }: { text: string }) {
  return text ? (
    <p className="ask-text gap8" role="alert">
      {text}
    </p>
  ) : null;
}

export function Fold({ title, side, className = "", children }: { title: ReactNode; side: string; className?: string; children: ReactNode }) {
  return (
    <details className={`about-fold ${className}`}>
      <summary>
        <span className="f">{title}</span>
        <span className="sm mute">{side}</span>
        <Icon name="chevron-down" size={16} />
      </summary>
      {children}
    </details>
  );
}
