import type { Action, Category } from "../types";

export const CategoryBadge = ({ category }: { category: Category | null }) =>
  <span className={`badge cat-${category ?? "other"}`}>{category ?? "unanalyzed"}</span>;

export const ActionBadge = ({ action }: { action: Action }) => <span className={`badge act-${action}`}>{action}</span>;

export const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
