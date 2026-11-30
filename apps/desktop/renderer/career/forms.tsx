import type { FormEvent, ReactNode } from "react";
import type {
  CareerReply,
  CareerRequest,
} from "../../../../packages/career/src/contracts.js";
export type Success = Extract<CareerReply, { ok: true }>;
export type Send = (request: CareerRequest) => Promise<Success | undefined>;

export function Panel({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="panel inset">
      <div className="panel-heading compact">
        <h2>{title}</h2>
      </div>
      {children}
    </section>
  );
}
export function submit(handler: (data: FormData) => void | Promise<void>) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void handler(new FormData(event.currentTarget));
  };
}
export const value = (data: FormData, name: string) =>
  String(data.get(name) ?? "");
export const split = (text: string) =>
  text
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
export const dateLabel = (value: string) => new Date(value).toLocaleString();
