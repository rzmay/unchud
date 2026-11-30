import { z } from "zod";
import {
  portfolioItem,
  writingProfile,
  type Media,
  type PortfolioItem,
  type WritingProfile,
} from "./portfolio.js";
import { profileInput, profileDraft } from "./profile-builder.js";
import { resumeRequest, type Variant } from "./resume-render.js";
import { platformId } from "./sources.js";
import {
  freeBusyInput,
  gmailSearch,
  googleClient,
  googleKind,
  type MailCandidate,
  type Slot,
} from "./integrations/google.js";
import {
  campaignDraft,
  filters,
  phrase,
  researchPrompt,
  type Campaign,
  type Filters,
  type Run,
} from "./campaigns.js";
import {
  answerInput,
  applicationInput,
  factInput,
  knowledgeInput,
  type Answer,
  type Application,
  type Fact,
  type Knowledge,
} from "./records.js";
import { githubSource, stage, type Skill } from "./skills.js";
import type { Source, SourceSnapshot } from "./sources.js";
import { boardToken } from "./jobs.js";
import type { HelperResult } from "./helper.js";
import type { Resume } from "./resumes.js";
import type { skillPreview } from "./skill-service.js";

const id = z.uuid();
const skill = z.string().min(1).max(400);
const url = z.string().trim().min(1).max(500);
export const careerRequest = z.discriminatedUnion("type", [
  z.object({ type: z.literal("connectGoogleFile"), kind: googleKind }),
  z.object({ type: z.literal("connectPublisherGoogle"), kind: googleKind }),
  z.object({
    type: z.literal("savePortfolio"),
    id: z.uuid().optional(),
    record: portfolioItem,
    original: z.string().max(8000),
  }),
  z.object({
    type: z.literal("structurePortfolio"),
    original: z.string().trim().min(5).max(8000),
  }),
  z.object({
    type: z.literal("attachCareerMedia"),
    recordId: z.uuid().nullable(),
  }),
  z.object({ type: z.literal("viewCareerMedia"), id: z.uuid() }),
  z.object({ type: z.literal("exportMaster") }),
  z.object({
    type: z.literal("learnWriting"),
    posts: z.array(z.string().trim().min(1).max(3000)).max(8),
    sentSample: z.string().trim().min(1).max(3000).optional(),
    useSent: z.boolean(),
  }),
  z.object({
    type: z.literal("saveWriting"),
    style: writingProfile,
    emailCount: z.number().int().min(0).max(8),
    postCount: z.number().int().min(0).max(8),
  }),
  z.object({ type: z.literal("clearWriting") }),
  z.object({ type: z.literal("draftProfile"), options: profileInput }),
  z.object({ type: z.literal("openProfileSignup"), platform: platformId }),
  z.object({ type: z.literal("installResumeRenderer") }),
  z.object({
    type: z.literal("prepareCampaignResume"),
    runId: z.uuid(),
    jobId: z.string().min(1).max(120),
  }),
  z.object({
    type: z.literal("generateResume"),
    options: resumeRequest,
    preview: z.boolean(),
  }),
  z.object({ type: z.literal("viewVariant"), id: z.uuid() }),
  z.object({
    type: z.literal("exportVariant"),
    id: z.uuid(),
    format: z.enum(["pdf", "yaml"]),
  }),
  z.object({ type: z.literal("list") }),
  z.object({ type: z.literal("googleStatus") }),
  z.object({
    type: z.literal("googleConnect"),
    kind: googleKind,
    client: googleClient,
  }),
  z.object({ type: z.literal("googleDisconnect"), kind: googleKind }),
  z.object({ type: z.literal("gmailScan"), search: gmailSearch }),
  z.object({ type: z.literal("calendarAvailability"), search: freeBusyInput }),
  z.object({ type: z.literal("exportCareer") }),
  z.strictObject({ type: z.literal("revealCareerData") }),
  z.object({ type: z.literal("openSkillSource"), id: skill }),
  z.object({
    type: z.literal("openJobSource"),
    id: z.string().min(1).max(120),
  }),
  z.object({ type: z.literal("removeResume"), id }),
  z.object({ type: z.literal("extractResume"), id }),
  z.object({
    type: z.literal("askHelper"),
    prompt: z.string().trim().min(3).max(1200),
    context: z
      .array(
        z.object({
          role: z.enum(["user", "assistant"]),
          text: z.string().max(600),
        }),
      )
      .max(6)
      .optional(),
  }),
  z.object({ type: z.literal("applyHelper"), token: id }),
  z.object({ type: z.literal("importResume") }),
  z.object({
    type: z.literal("resumeNotes"),
    id,
    notes: z.string().max(16_000),
  }),
  z.object({
    type: z.literal("saveCampaign"),
    id: id.optional(),
    campaign: campaignDraft,
    preserve: z.array(filters.keyof()).max(40).optional(),
  }),
  z
    .object({
      type: z.literal("startCampaign"),
      campaign: campaignDraft,
      board: boardToken.optional(),
      urls: z.array(url).min(1).max(8).optional(),
      preserve: z.array(filters.keyof()).max(40).optional(),
    })
    .refine(({ board, urls }) => !(board && urls)),
  z.object({
    type: z.literal("interpretCampaign"),
    prompt: z.string().trim().min(1).max(1600),
    filters,
    preserve: z.array(filters.keyof()).max(40).optional(),
  }),
  z.object({
    type: z.literal("createRun"),
    id,
    filters,
    researchPrompt: researchPrompt.optional(),
  }),
  z.object({
    type: z.literal("searchGreenhouse"),
    id,
    filters,
    board: boardToken,
    researchPrompt: researchPrompt.optional(),
    preserve: z.array(filters.keyof()).max(40).optional(),
  }),
  z.object({
    type: z.literal("searchPublicListings"),
    id,
    filters,
    urls: z.array(url).min(1).max(8),
    researchPrompt: researchPrompt.optional(),
    preserve: z.array(filters.keyof()).max(40).optional(),
  }),
  z.object({
    type: z.literal("extractProfileText"),
    text: z.string().trim().min(1).max(7000),
  }),
  z.object({
    type: z.literal("extractProfileSnapshot"),
    url,
    digest: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  z.object({ type: z.literal("queueSource"), url }),
  z.object({
    type: z.literal("discoverSources"),
    text: z.string().trim().min(1).max(65_000),
  }),
  z.object({
    type: z.literal("sourceState"),
    url,
    status: z.enum(["pending", "connected", "deferred", "dismissed"]),
  }),
  z.object({ type: z.literal("refreshSource"), url }),
  z.object({
    type: z.literal("saveFact"),
    id: id.optional(),
    fact: factInput,
    source: phrase.optional(),
  }),
  z.object({ type: z.literal("verifyFact"), id }),
  z.object({
    type: z.literal("saveAnswer"),
    id: id.optional(),
    answer: answerInput,
  }),
  z.object({ type: z.literal("saveKnowledge"), note: knowledgeInput }),
  z.object({
    type: z.literal("importApplications"),
    rows: z.array(applicationInput).min(1).max(200),
  }),
  z.object({
    type: z.literal("deleteRecord"),
    collection: z.enum(["facts", "answers", "knowledge"]),
    id,
  }),
  z.object({ type: z.literal("browseSkills"), url }),
  z.object({
    type: z.literal("previewGithubSkill"),
    source: githubSource,
    commit: z.string().regex(/^[a-f\d]{40}$/),
    stage,
  }),
  z.object({ type: z.literal("previewLocalSkill"), stage }),
  z.object({ type: z.literal("installSkill"), token: id }),
  z.object({
    type: z.literal("skillPreference"),
    id: skill,
    preference: z.enum(["default", "enabled", "disabled"]),
  }),
  z.object({ type: z.literal("automaticSkillUpdates"), enabled: z.boolean() }),
  z.object({
    type: z.literal("skillAutomaticUpdate"),
    id: skill,
    enabled: z.boolean(),
  }),
  z.object({ type: z.literal("skillPin"), id: skill, pinned: z.boolean() }),
  z.object({ type: z.literal("removeSkill"), id: skill }),
  z.object({ type: z.literal("rollBackSkill"), id: skill }),
  z.object({ type: z.literal("checkSkill"), id: skill }),
  z.object({ type: z.literal("previewSkillUpdate"), id: skill }),
  z.object({
    type: z.literal("draftCorrespondence"),
    situation: z.string().trim().min(3).max(1800),
    useFacts: z.boolean(),
    kind: z
      .enum(["email", "cover-letter", "application-answer"])
      .default("email"),
  }),
]);

export type CareerRequest = z.infer<typeof careerRequest>;
export type CareerState = {
  portfolio: PortfolioItem[];
  media: Media[];
  variants: Variant[];
  writing: WritingProfile | null;
  resumes: Resume[];
  campaigns: Campaign[];
  runs: Run[];
  sources: Source[];
  facts: Fact[];
  answers: Answer[];
  knowledge: Knowledge[];
  snapshots: Omit<SourceSnapshot, "text">[];
  applications: Application[];
  skills: Skill[];
  recommendations: { id: string; reason: string }[];
  automaticSkillUpdates: boolean;
};
export type CareerReply =
  | { ok: false; message: string }
  | {
      ok: true;
      google?: { gmail: boolean; calendar: boolean };
      publisherGoogle?: boolean;
      run?: Run;
      campaign?: Campaign;
      messages?: MailCandidate[];
      portfolioDraft?: z.infer<typeof portfolioItem>;
      writingPreview?: WritingProfile;
      profileDraft?: z.infer<typeof profileDraft>;
      variant?: Variant;
      recommendedOriginal?: { name: string; id: string };
      mediaPreview?: string;
      availability?: Slot[];
      helper?: HelperResult;
      state?: CareerState;
      proposal?: Filters;
      imported?: { added: number; ambiguous: string[] };
      skillPreview?: z.infer<typeof skillPreview>;
      skillOptions?: {
        source: z.infer<typeof githubSource>;
        commit: string;
        paths: string[];
      };
      draft?: { subject: string; body: string; skillDigest: string | null };
    };
export type CareerBridge = {
  invoke: (request: CareerRequest) => Promise<CareerReply>;
};
