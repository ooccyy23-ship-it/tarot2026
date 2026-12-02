import type { ReactNode } from "react";

type StatCardProps = {
  label: string;
  value: string | number;
  hint?: ReactNode;
  tone?: "gold" | "cyan" | "violet";
  icon?: string;
};

export function StatCard({ label, value, hint, tone, icon }: StatCardProps) {
  const toneClass = tone ? ` is-tone-${tone}` : "";
  if (tone || icon) {
    return (
      <article className={`ui-stat-card is-accented${toneClass}`}>
        <div className="ui-stat-card-body">
          <span>{label}</span>
          <strong>{value}</strong>
          {hint ? <small>{hint}</small> : null}
        </div>
        {icon ? <div className="ui-stat-card-orb" aria-hidden="true">{icon}</div> : null}
      </article>
    );
  }
  return (
    <article className="ui-stat-card">
      <span>{label}</span>
      <strong>{value}</strong>
      {hint ? <small>{hint}</small> : null}
    </article>
  );
}
