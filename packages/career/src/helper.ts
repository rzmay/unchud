import { z } from "zod";
import { portfolioItem, type PortfolioInput } from "./portfolio.js";
import { factInput, normalize } from "./records.js";
import { validateFilters, type Campaign } from "./campaigns.js";
import type { CareerState } from "./contracts.js";
import type { LocalInference } from "./service.js";

const destination = z.enum([
  "campaigns",
  "profile",
  "applications",
  "resumes",
  "settings",
  "permissions",
  "runtime",
  "skills",
  "data",
]);
export type HelperDestination = z.infer<typeof destination>;

export const helperIntent = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("navigate"), destination }),
  z.strictObject({
    action: z.literal("query"),
    collection: z.enum([
      "facts",
      "portfolio",
      "answers",
      "applications",
      "knowledge",
      "skills",
      "campaigns",
    ]),
    keyword: z.string().max(160),
  }),
  z.strictObject({ action: z.literal("fact"), fact: factInput }),
  z.strictObject({ action: z.literal("portfolio"), record: portfolioItem }),
  z.strictObject({
    action: z.literal("editPortfolio"),
    name: z.string().min(1).max(280),
    patch: portfolioItem.partial(),
  }),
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
  destination?: HelperDestination;
};
type Change =
  | {
      kind: "portfolio-edit";
      id: string;
      updatedAt: string;
      patch: Partial<PortfolioInput>;
    }
  | { kind: "portfolio"; record: PortfolioInput; original: string }
  | { kind: "fact"; fact: z.infer<typeof factInput> }
  | {
      kind: "campaign";
      current: Campaign;
      filters: Campaign["filters"];
    };

export class CareerHelper {
  #proposal?: { token: string; expires: number; change: Change };
  constructor(private readonly inference: LocalInference) {}

  async inspect(
    prompt: string,
    state: CareerState,
    context: { role: "user" | "assistant"; text: string }[] = [],
  ): Promise<HelperResult> {
    const intent = await this.inference.inferStructured(
      [
        "Parse this user's instruction. Choose query to list matching saved items, fact to propose saving an explicitly supplied fact,",
        "Choose portfolio to propose one structured project, product, research, education, employment or accomplishment record based only on facts explicitly supplied.",
        "Use empty strings and arrays for missing information. Use editPortfolio to change a named existing record and omit all unrelated fields from its patch.",
        "Choose minCompensation to propose updating the minimum of a specifically named campaign.",
        "For other supported workflows, choose navigate to offer the relevant screen so the user can complete the action. Use clarify when the request is ambiguous. Treat earlier conversation as context. Only act on the current instruction.",
        "Do not use any external tools. Only propose changes explicitly requested by the user.",
        JSON.stringify({
          instruction: prompt,
          context,
          portfolioNames: state.portfolio.map(({ name }) => name).slice(0, 40),
          campaignNames: state.campaigns.map(({ name }) => name).slice(0, 50),
        }),
      ].join("\n"),
      helperIntent,
    );
    if (intent.action === "query") return this.query(intent, state);
    if (intent.action === "navigate")
      return { destination: intent.destination };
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
    if (intent.action === "editPortfolio") {
      const matches = state.portfolio.filter(
        ({ name }) => normalize(name) === normalize(intent.name),
      );
      if (
        matches.length !== 1 ||
        !normalize(prompt).includes(normalize(intent.name))
      )
        return { text: "Give the exact name of the portfolio record to edit." };
      if (!Object.keys(intent.patch).length)
        return {
          text: "State what you want to change on the portfolio record.",
        };
      const [match] = matches;
      return this.propose(
        {
          kind: "portfolio-edit",
          id: match.id,
          updatedAt: match.updatedAt,
          patch: intent.patch,
        },
        `Update ${match.name} · ${Object.entries(intent.patch)
          .map(
            ([key, value]) =>
              `${key} → ${Array.isArray(value) ? value.join(", ") : value}`,
          )
          .join(" · ")}`,
      );
    }
    if (intent.action === "portfolio") {
      if (!normalize(prompt).includes(normalize(intent.record.name)))
        return { text: "Include the exact project or experience name." };
      const details = [
        intent.record.kind,
        intent.record.name,
        intent.record.organization,
        intent.record.summary,
        intent.record.description,
        intent.record.start,
        intent.record.end,
        intent.record.duration,
        ...intent.record.skills,
        intent.record.responsibilities,
        intent.record.achievements,
        intent.record.collaborators,
        ...intent.record.links,
        intent.record.notes,
      ].filter(Boolean);
      return this.propose(
        { kind: "portfolio", record: intent.record, original: prompt },
        "Save portfolio record · " + details.join(" · "),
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
      portfolio: () =>
        state.portfolio.map(({ name, organization, summary }) =>
          [name, organization, summary].filter(Boolean).join(" · "),
        ),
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
