import { useEffect, useRef, useState } from "react";
import { MessageCircle, X } from "lucide-react";
import type { CareerRequest } from "../../../packages/career/src/contracts.js";
import type {
  HelperDestination,
  HelperResult,
} from "../../../packages/career/src/helper.js";
import { submit, value } from "./career/forms.js";

const labels: Record<HelperDestination, string> = {
  campaigns: "Campaigns",
  profile: "Applicant profile",
  applications: "Applications",
  resumes: "Resumes",
  settings: "Settings",
  permissions: "Permissions and accounts",
  runtime: "Local AI settings",
  skills: "Skills settings",
  data: "Local data settings",
};
type Message = { role: "user" | "assistant"; text: string };

export function HelperWidget({
  navigate,
  changed,
}: {
  navigate: (destination: HelperDestination) => void;
  changed: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [suggestion, setSuggestion] = useState<HelperResult>();
  const [busy, setBusy] = useState(false);
  const launcher = useRef<HTMLButtonElement>(null);
  const editor = useRef<HTMLTextAreaElement>(null);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) editor.current?.focus();
  }, [open]);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [messages, open]);

  function close() {
    setOpen(false);
    launcher.current?.focus();
  }
  function answer(text: string) {
    setMessages((current) => [...current, { role: "assistant", text }]);
  }
  async function send(request: CareerRequest) {
    setBusy(true);
    try {
      const reply = await window.unchudCareer.invoke(request);
      if (!reply.ok) {
        answer(reply.message);
        return;
      }
      return reply;
    } catch {
      answer("Could not reach the desktop service.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="helper-widget">
      {open && (
        <section
          className="panel helper-popover"
          role="dialog"
          aria-labelledby="helper-title"
          onKeyDown={(event) => {
            if (event.key === "Escape") close();
          }}
        >
          <header className="panel-heading">
            <h2 id="helper-title">Ask Unchud</h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Close helper"
              onClick={close}
            >
              <X size={18} />
            </button>
          </header>
          <div
            className="helper-messages"
            role="log"
            aria-live="polite"
            ref={log}
          >
            {!messages.length && (
              <p className="small">
                Ask about your records, propose a change, or find the right
                tool.
              </p>
            )}
            {messages.map(({ role, text }, index) => (
              <p
                className={role === "user" ? "helper-user" : "helper-answer"}
                key={index}
              >
                {text}
              </p>
            ))}
          </div>
          {suggestion?.proposal && (
            <div className="inline-actions">
              <button
                className="button primary"
                disabled={busy}
                onClick={async () => {
                  if (
                    await send({
                      type: "applyHelper",
                      token: suggestion.proposal!.token,
                    })
                  ) {
                    answer("Change saved.");
                    changed();
                  }
                  setSuggestion(undefined);
                }}
              >
                Apply change
              </button>
              <button
                className="button secondary"
                disabled={busy}
                onClick={() => setSuggestion(undefined)}
              >
                Discard
              </button>
            </div>
          )}
          {suggestion?.destination && (
            <button
              className="button secondary"
              onClick={() => {
                navigate(suggestion.destination!);
                close();
              }}
            >
              Open {labels[suggestion.destination]}
            </button>
          )}
          {busy && (
            <p className="small" role="status">
              Working locally…
            </p>
          )}
          <form
            onSubmit={submit(async (data) => {
              const prompt = value(data, "message").trim();
              if (busy || prompt.length < 3) return;
              const context = messages
                .slice(-6)
                .map(({ role, text }) => ({ role, text: text.slice(0, 600) }));
              setInput("");
              setSuggestion(undefined);
              setMessages((current) => [
                ...current,
                { role: "user", text: prompt },
              ]);
              const reply = await send({ type: "askHelper", prompt, context });
              if (!reply?.helper) return;
              const result = reply.helper;
              setSuggestion(result);
              answer(
                result.text ??
                  result.proposal?.description ??
                  (result.destination
                    ? "I can take you to " + labels[result.destination] + "."
                    : result.rows?.join("\n") || "No matching records."),
              );
            })}
          >
            <label>
              Message
              <textarea
                ref={editor}
                name="message"
                value={input}
                maxLength={1200}
                rows={2}
                placeholder="What applications are at the interview stage?"
                onChange={(event) => setInput(event.target.value)}
              />
            </label>
            <button
              className="button primary"
              disabled={busy || input.trim().length < 3}
            >
              Send
            </button>
          </form>
        </section>
      )}
      <button
        ref={launcher}
        className="button primary helper-launcher"
        type="button"
        aria-expanded={open}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <MessageCircle size={18} /> Ask Unchud
      </button>
    </div>
  );
}
