import { z } from "zod";
import { factInput, normalize } from "./records.js";
import { validateFilters, type Campaign } from "./campaigns.js";
import type { CareerState } from "./contracts.js";
import type { LocalInference } from "./service.js";

export const helperIntent = z.discriminatedUnion("action", [
  z.strictObject({
    action: z.literal("query"),
    collection: z.enum([
      "facts",
      "answers",
      "applications",
      "knowledge",
      "skills",
      "campaigns",
    ]),
    keyword: z.string().max(160),
  }),
  z.strictObject({ action: z.literal("fact"), fact: factInput }),
  z.strictObject({
    action: z.literal("minCompensation"),
    campaign: z.string().min(1).max(160),
    amount: z.number().nonnegative().max(100_000_000),
    unit: z.enum(["hour", "month", "year", "project"]),
  }),
  z.strictObject({
    action: z.literal("clarify"),
    question: z.string().min(1).max(220),
  }),
]);

type Intent = z.infer<typeof helperIntent>;
export type HelperResult = {
  text?: string;
  rows?: string[];
  proposal?: { description: string; token: string };
};
type Change =
  | { kind: "fact"; fact: z.infer<typeof factInput> }
  | {
      kind: "campaign";
      current: Campaign;
      filters: Campaign["filters"];
    };

export class CareerHelper {
  #proposal?: { token: string; expires: number; change: Change };
  constructor(private readonly inference: LocalInference) {}

  async inspect(prompt: string, state: CareerState): Promise<HelperResult> {
    const intent = await this.inference.inferStructured(
      [
        "Parse this user's instruction. Choose query to list matching saved items, fact to propose saving an explicitly supplied fact,",
        "or minCompensation to propose updating the minimum of a specifically named campaign. If the request is ambiguous, use clarify.",
        "Do not use any external tools. Only propose changes explicitly requested by the user.",
        JSON.stringify({
          instruction: prompt,
          campaignNames: state.campaigns.map(({ name }) => name).slice(0, 50),
        }),
      ].join("\n"),
      helperIntent,
    );
    if (intent.action === "query") return this.query(intent, state);
    if (intent.action === "clarify") return { text: intent.question };
    if (intent.action === "fact") {
      if (
        !normalize(prompt).includes(normalize(intent.fact.value)) ||
        !normalize(intent.fact.value)
      ) {
        return { text: "State the exact fact value you want to save." };
      }
      return this.propose(
        { kind: "fact", fact: intent.fact },
        `Save ${intent.fact.label}: ${intent.fact.value}`,
      );
    }
    const matches = state.campaigns.filter(
      ({ name }) => normalize(name) === normalize(intent.campaign),
    );
    if (matches.length !== 1)
      return { text: "Name exactly one saved campaign to change." };
    const [current] = matches;
    const hasAmounts = [
      current.filters.minCompensation,
      current.filters.preferredCompensation,
      current.filters.maxCompensation,
    ].some((amount) => amount !== null);
    if (hasAmounts && intent.unit !== current.filters.compensationUnit)
      return {
        text: "Review the compensation unit and existing limits in the campaign editor first.",
      };
    const filters = validateFilters({
      ...current.filters,
      minCompensation: intent.amount,
      compensationUnit: intent.unit,
    });
    return this.propose(
      { kind: "campaign", current, filters },
      `Set ${current.name} minimum compensation to ${current.filters.currency} ${intent.amount} per ${intent.unit}.`,
    );
  }

  private query(
    intent: Extract<Intent, { action: "query" }>,
    state: CareerState,
  ): HelperResult {
    const rowsByCollection = {
      facts: () =>
        state.facts
          .filter((fact) => fact.verified)
          .map(({ label, value }) => `${label}: ${value}`),
      answers: () =>
        state.answers.map(
          ({ question, answer, scope }) =>
            `${question}: ${answer}${scope ? ` (${scope})` : ""}`,
        ),
      applications: () =>
        state.applications.map(
          ({ employer, role, status }) => `${employer} · ${role} · ${status}`,
        ),
      knowledge: () =>
        state.knowledge.map(({ subject, note }) => `${subject}: ${note}`),
      skills: () =>
        state.skills.map(({ name, preference }) => `${name} · ${preference}`),
      campaigns: () =>
        state.campaigns.map(
          ({ name, filters }) =>
            `${name} · ${filters.roles.join(", ") || "All roles"}`,
        ),
    };
    const lookup = normalize(intent.keyword);
    return {
      rows: rowsByCollection[intent.collection]()
        .filter((line) => normalize(line).includes(lookup))
        .slice(0, 20),
    };
  }

  private propose(change: Change, description: string): HelperResult {
    const token = crypto.randomUUID();
    this.#proposal = { token, expires: Date.now() + 300_000, change };
    return { proposal: { description, token } };
  }

  accept(token: string) {
    const proposal = this.#proposal;
    if (!proposal || proposal.token !== token || proposal.expires < Date.now())
      throw new Error("This proposed change has expired.");
    this.#proposal = undefined;
    return proposal.change;
  }
}
