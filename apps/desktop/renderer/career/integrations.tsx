import { useEffect, useState } from "react";
import { CalendarClock, Mail } from "lucide-react";
import { applicationStatuses } from "../../../../packages/career/src/records.js";
import type {
  GoogleKind,
  MailCandidate,
  Slot,
} from "../../../../packages/career/src/integrations/google.js";
import { Panel, dateLabel, split, submit, value, type Send } from "./forms.js";

export function Integrations({ send }: { send: Send }) {
  const [google, setGoogle] = useState<{ gmail: boolean; calendar: boolean }>();
  const [publisher, setPublisher] = useState(false);
  useEffect(() => {
    void send({ type: "googleStatus" }).then((reply) => {
      setGoogle(reply?.google);
      setPublisher(Boolean(reply?.publisherGoogle));
    });
  }, []);
  return (
    <div className="columns career-columns">
      <div className="stack">
        <Panel title="Gmail">
          <GoogleConnection
            kind="gmail"
            connected={google?.gmail}
            publisher={publisher}
            send={send}
            update={setGoogle}
          />
          {google?.gmail && <Gmail send={send} />}
        </Panel>
      </div>
      <div className="stack">
        <Panel title="Google Calendar">
          <GoogleConnection
            kind="calendar"
            connected={google?.calendar}
            publisher={publisher}
            send={send}
            update={setGoogle}
          />
          {google?.calendar && <Calendar send={send} />}
        </Panel>
      </div>
    </div>
  );
}

function GoogleConnection({
  kind,
  connected,
  publisher,
  send,
  update,
}: {
  kind: GoogleKind;
  connected?: boolean;
  publisher: boolean;
  send: Send;
  update: (value: { gmail: boolean; calendar: boolean }) => void;
}) {
  async function connectFrom(
    type: "connectPublisherGoogle" | "connectGoogleFile",
  ) {
    const reply = await send({ type, kind });
    if (reply?.google) update(reply.google);
  }
  return (
    <div>
      <p className="small">
        {kind === "gmail"
          ? "Review application emails and optionally learn your writing style from sent mail."
          : "Find interview times using your free/busy availability."}
      </p>
      <div className="inline-actions">
        <button
          className="button primary"
          onClick={() =>
            void connectFrom(
              publisher ? "connectPublisherGoogle" : "connectGoogleFile",
            )
          }
        >
          {publisher
            ? connected
              ? "Reconnect Google"
              : "Connect Google"
            : "Choose OAuth client file"}
        </button>
        {connected && (
          <button
            className="button secondary"
            onClick={async () => {
              const response = await send({ type: "googleDisconnect", kind });
              if (response?.google) update(response.google);
            }}
          >
            Disconnect locally
          </button>
        )}
      </div>
      {!publisher && (
        <p className="small">
          Use a Desktop app client from your Google Cloud project.
        </p>
      )}
      <details className="separated">
        <summary>
          {publisher
            ? "Use your own OAuth client"
            : "Enter OAuth details manually"}
        </summary>
        {publisher && (
          <button
            className="button secondary"
            onClick={() => void connectFrom("connectGoogleFile")}
          >
            Choose OAuth client file
          </button>
        )}
        <form
          onSubmit={submit(async (data) => {
            const result = await send({
              type: "googleConnect",
              kind,
              client: {
                id: value(data, "clientId"),
                secret: value(data, "secret"),
              },
            });
            if (result?.google) update(result.google);
          })}
        >
          <label>
            Desktop OAuth client ID
            <input
              name="clientId"
              required
              maxLength={200}
              autoComplete="off"
            />
          </label>
          <label>
            Desktop OAuth client secret
            <input
              name="secret"
              type="password"
              required
              maxLength={300}
              autoComplete="off"
            />
          </label>
          <p className="small">
            Sign in through your system browser. Unchud stores the authorized
            refresh token encrypted using your operating system’s secure
            storage.
          </p>
          <button className="button primary">Continue to Google</button>
        </form>
      </details>
      {connected && <p className="small">Connection saved on this computer.</p>}
    </div>
  );
}

function Gmail({ send }: { send: Send }) {
  const [messages, setMessages] = useState<MailCandidate[]>();
  const [selected, setSelected] = useState<MailCandidate>();
  const [feedback, setFeedback] = useState("");
  return (
    <>
      <form
        className="separated"
        onSubmit={submit(async (data) => {
          setSelected(undefined);
          setFeedback("");
          const reply = await send({
            type: "gmailScan",
            search: {
              from: value(data, "from"),
              through: value(data, "through"),
              employer: value(data, "employer"),
            },
          });
          setMessages(reply?.messages);
        })}
      >
        <div className="input-grid">
          <label>
            From
            <input type="date" name="from" required />
          </label>
          <label>
            Through
            <input type="date" name="through" required />
          </label>
        </div>
        <label>
          Employer search
          <input name="employer" maxLength={100} />
        </label>
        <button className="button secondary">
          <Mail size={15} /> Review application messages
        </button>
      </form>
      {messages?.map((candidate) => (
        <button
          key={candidate.id}
          className="entry link-row"
          aria-pressed={selected?.id === candidate.id}
          onClick={() => {
            setSelected(candidate);
            setFeedback("");
          }}
        >
          <strong>{candidate.subject || "No subject"}</strong>
          <small>
            {candidate.sender} · {candidate.date} · {candidate.status}
          </small>
        </button>
      ))}
      {messages?.length === 0 && (
        <p className="small">No messages matched the search.</p>
      )}
      {selected && (
        <form
          key={selected.id}
          className="separated"
          onSubmit={submit(async (data) => {
            const status =
              applicationStatuses.find(
                (item) => item === value(data, "status"),
              ) ?? "Applied";
            const reply = await send({
              type: "importApplications",
              rows: [
                {
                  employer: value(data, "employer"),
                  role: value(data, "role"),
                  requisition: value(data, "requisition"),
                  date: selected.date,
                  status,
                  source: "Gmail",
                  externalId: selected.id,
                },
              ],
            });
            if (reply?.imported)
              setFeedback(
                reply.imported.ambiguous.length
                  ? "The event is ambiguous. Confirm the requisition in Applications."
                  : reply.imported.added
                    ? "Application event saved."
                    : "This message is already recorded.",
              );
          })}
        >
          <label>
            Confirmed employer
            <input name="employer" required maxLength={160} />
          </label>
          <label>
            Confirmed role
            <input name="role" required maxLength={160} />
          </label>
          <label>
            Requisition ID
            <input name="requisition" maxLength={100} />
          </label>
          <label>
            Event status
            <select
              name="status"
              defaultValue={
                selected.status === "Review" ? "Applied" : selected.status
              }
            >
              {applicationStatuses.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <button className="button primary">Save reviewed event</button>
          {feedback && (
            <p className="small" role="status">
              {feedback}
            </p>
          )}
        </form>
      )}
    </>
  );
}

function Calendar({ send }: { send: Send }) {
  const [slots, setSlots] = useState<Slot[]>();
  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <>
      <form
        className="separated"
        onSubmit={submit(async (data) => {
          const reply = await send({
            type: "calendarAvailability",
            search: {
              calendars: split(value(data, "calendars")),
              start: new Date(value(data, "start")).toISOString(),
              end: new Date(value(data, "end")).toISOString(),
              minutes: Number(value(data, "minutes")),
              buffer: Number(value(data, "buffer")),
            },
          });
          setSlots(reply?.availability);
        })}
      >
        <label>
          Calendar IDs
          <input name="calendars" required defaultValue="primary" />
        </label>
        <p className="small">
          Separate multiple IDs with commas. Times use {timezone}.
        </p>
        <label>
          Available window starts
          <input type="datetime-local" name="start" required />
        </label>
        <label>
          Available window ends
          <input type="datetime-local" name="end" required />
        </label>
        <div className="input-grid">
          <label>
            Interview duration (minutes)
            <input
              type="number"
              name="minutes"
              min={10}
              max={240}
              defaultValue={30}
              required
            />
          </label>
          <label>
            Buffer (minutes)
            <input
              type="number"
              name="buffer"
              min={0}
              max={120}
              defaultValue={10}
              required
            />
          </label>
        </div>
        <button className="button secondary">
          <CalendarClock size={15} /> Find open times
        </button>
      </form>
      {slots?.map((slot) => (
        <p className="entry" key={slot.start}>
          {dateLabel(slot.start)} –{" "}
          {new Date(slot.end).toLocaleTimeString([], {
            hour: "numeric",
            minute: "2-digit",
          })}
        </p>
      ))}
      {slots?.length === 0 && (
        <p className="small">
          No time matched the selected window and buffers.
        </p>
      )}
    </>
  );
}
