import { useState } from "react";
import type { CareerState } from "../../../../packages/career/src/contracts.js";
import type { Source } from "../../../../packages/career/src/sources.js";
import type { WritingProfile } from "../../../../packages/career/src/portfolio.js";
import { Panel, submit, value, type Send, type Success } from "./forms.js";

const platforms: Record<Source["platform"], string> = {
  github: "GitHub",
  linkedin: "LinkedIn",
  handshake: "Handshake",
  website: "Website",
};
const profilePrefix = {
  github: "https://github.com/",
  linkedin: "https://www.linkedin.com/in/",
  handshake: "https://joinhandshake.com/",
  website: "",
};
export function ProfileCreation({
  state,
  send,
}: {
  state: CareerState;
  send: Send;
}) {
  const [platform, setPlatform] = useState<Source["platform"]>("github");
  const [mode, setMode] = useState("link");
  const [draft, setDraft] = useState<Success["profileDraft"]>();
  const [picture, setPicture] = useState("");
  return (
    <>
      <Panel title="Connect a professional platform">
        <div
          className="inline-actions"
          role="group"
          aria-label="Connection method"
        >
          <button
            className="button secondary"
            aria-pressed={mode === "link"}
            onClick={() => setMode("link")}
          >
            Link existing account
          </button>
          <button
            className="button secondary"
            aria-pressed={mode === "create"}
            onClick={() => setMode("create")}
          >
            Create new account
          </button>
        </div>
        <label>
          Platform
          <select
            value={platform}
            onChange={(event) => {
              setPlatform(event.target.value as Source["platform"]);
              setDraft(undefined);
            }}
          >
            {Object.entries(platforms).map(([id, name]) => (
              <option value={id} key={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        {mode === "create" && (
          <form
            className="separated"
            onSubmit={submit(async (data) => {
              const response = await send({
                type: "draftProfile",
                options: {
                  platform,
                  objective: value(data, "objective"),
                  useStyle: data.has("style"),
                },
              });
              if (response?.profileDraft) setDraft(response.profileDraft);
            })}
          >
            <label>
              Profile goal
              <textarea
                name="objective"
                maxLength={600}
                placeholder="What should people know about your work?"
              />
            </label>
            <label className="check-label">
              <input
                type="checkbox"
                name="style"
                defaultChecked={!!state.writing}
                disabled={!state.writing}
              />{" "}
              Use my saved writing style
            </label>
            <button className="button primary">Draft profile locally</button>
          </form>
        )}
        {mode === "create" && draft && (
          <div className="separated">
            <label>
              Headline
              <input
                value={draft.headline}
                maxLength={160}
                onChange={(event) =>
                  setDraft({ ...draft, headline: event.target.value })
                }
              />
            </label>
            <label>
              Short bio
              <textarea
                value={draft.shortBio}
                maxLength={150}
                onChange={(event) =>
                  setDraft({ ...draft, shortBio: event.target.value })
                }
              />
            </label>
            <label>
              Full bio
              <textarea
                value={draft.bio}
                maxLength={1800}
                onChange={(event) =>
                  setDraft({ ...draft, bio: event.target.value })
                }
              />
            </label>
            <button
              className="button secondary"
              onClick={() =>
                void send({ type: "attachCareerMedia", recordId: null })
              }
            >
              Import profile picture
            </button>
            <label>
              Picture to review
              <select
                onChange={async (event) => {
                  const id = event.target.value;
                  if (!id) return setPicture("");
                  const reply = await send({ type: "viewCareerMedia", id });
                  setPicture(reply?.mediaPreview ?? "");
                }}
              >
                <option value="">Choose a saved picture</option>
                {state.media
                  .filter(({ kind }) => kind.startsWith("image/"))
                  .map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
              </select>
            </label>
            {picture && (
              <img
                className="career-media"
                src={picture}
                alt="Selected local profile picture"
              />
            )}
            {platform !== "website" && (
              <button
                className="button primary"
                onClick={() =>
                  void send({ type: "openProfileSignup", platform })
                }
              >
                Continue to {platforms[platform]}
              </button>
            )}
            <p className="small">
              Review your draft, then complete signup and copy approved text or
              media in your browser. Enter the resulting profile URL below to
              link it.
            </p>
          </div>
        )}
        {(mode === "link" || draft) && (
          <form
            className="separated"
            onSubmit={submit(async (data) => {
              const raw = value(data, "url").trim();
              await send({
                type: "queueSource",
                url: raw.startsWith("https://")
                  ? raw
                  : profilePrefix[platform] + raw,
              });
            })}
          >
            <label>
              Profile URL or identifier
              <input name="url" required maxLength={500} />
            </label>
            <button className="button secondary">
              Add to connection queue
            </button>
          </form>
        )}
      </Panel>
      <WritingStyle saved={state.writing} send={send} />
    </>
  );
}

const traits = ["tone", "rhythm", "vocabulary", "structure", "avoid"] as const;
function WritingStyle({
  saved,
  send,
}: {
  saved: WritingProfile | null;
  send: Send;
}) {
  const [preview, setPreview] = useState<WritingProfile>();
  const current = preview ?? saved;
  return (
    <Panel title="Writing style">
      <form
        onSubmit={submit(async (data) => {
          const posts = value(data, "posts")
            .split(/\n\s*\n/)
            .map((post) => post.trim().slice(0, 3000))
            .filter(Boolean)
            .slice(0, 8);
          const response = await send({
            type: "learnWriting",
            posts,
            sentSample: value(data, "sentSample").trim() || undefined,
            useSent: data.has("sent"),
          });
          if (response?.writingPreview) setPreview(response.writingPreview);
        })}
      >
        <label>
          Your professional posts
          <textarea
            name="posts"
            maxLength={14000}
            placeholder="Paste posts you wrote. Separate them with a blank line."
          />
        </label>
        <details className="form-group">
          <summary>Add a sent email sample</summary>
          <label>
            Email you wrote
            <textarea name="sentSample" maxLength={3000} />
          </label>
          <label className="check-label">
            <input name="sent" type="checkbox" /> Also analyze up to eight
            recent sent Gmail messages
          </label>
        </details>
        <p className="small">
          Analysis happens on this computer. Only the traits you choose to save
          are retained.
        </p>
        <button className="button secondary">
          Learn writing style locally
        </button>
      </form>
      {current && (
        <form
          className="separated"
          key={current.updatedAt}
          onSubmit={submit(async (data) => {
            const style = {
              tone: value(data, "tone"),
              rhythm: value(data, "rhythm"),
              vocabulary: value(data, "vocabulary"),
              structure: value(data, "structure"),
              avoid: value(data, "avoid"),
            };
            if (
              await send({
                type: "saveWriting",
                style,
                emailCount: current.emailCount,
                postCount: current.postCount,
              })
            )
              setPreview(undefined);
          })}
        >
          <p className="small">
            {preview
              ? "Review proposed writing traits"
              : "Saved writing traits"}{" "}
            · {current.emailCount} emails · {current.postCount} posts
          </p>
          {traits.map((field) => (
            <label key={field} className="capitalize">
              {field}
              <input
                required={field === "tone"}
                name={field}
                defaultValue={current[field]}
                maxLength={280}
              />
            </label>
          ))}
          <div className="inline-actions">
            <button className="button primary">Save writing style</button>
            {preview ? (
              <button
                type="button"
                className="button secondary"
                onClick={() => setPreview(undefined)}
              >
                Discard preview
              </button>
            ) : (
              <button
                type="button"
                className="button secondary"
                onClick={() => void send({ type: "clearWriting" })}
              >
                Clear saved style
              </button>
            )}
          </div>
        </form>
      )}
    </Panel>
  );
}
