import { useState } from "react";
import type { CareerState } from "../../../../packages/career/src/contracts.js";
import { ArrowDownToLine } from "lucide-react";
import { applicationStatuses } from "../../../../packages/career/src/records.js";
import type { CareerRequest } from "../../../../packages/career/src/contracts.js";
import { Panel, submit, value, type Send, type Success } from "./forms.js";

export function Applications({
  state,
  send,
}: {
  state: CareerState;
  send: Send;
}) {
  const [message, setMessage] = useState("");
  const [query, setQuery] = useState("");
  return (
    <div className="columns career-columns">
      <Panel title="Application history">
        <label>
          Search applications
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        {state.applications
          .filter((record) =>
            `${record.employer} ${record.role}`
              .toLowerCase()
              .includes(query.toLowerCase()),
          )
          .map((record) => (
            <details key={record.id} className="entry">
              <summary>
                {record.employer} · {record.role}
              </summary>
              <small>
                {record.status}
                {record.requisition && ` · requisition ${record.requisition}`}
              </small>
              {record.events.map((event) => (
                <p key={event.id}>
                  {event.date} · {event.status} · {event.source}
                </p>
              ))}
            </details>
          ))}
        {!state.applications.length && (
          <p className="small">Add an event or import historical records.</p>
        )}
      </Panel>
      <div className="stack">
        <Panel title="Add application event">
          <form
            onSubmit={submit(async (data) => {
              const status =
                applicationStatuses.find(
                  (status) => status === value(data, "status"),
                ) ?? "Applied";
              const result = await send({
                type: "importApplications",
                rows: [
                  {
                    employer: value(data, "employer"),
                    role: value(data, "role"),
                    requisition: value(data, "requisition"),
                    date: value(data, "date"),
                    status,
                    source: "Manual",
                    externalId: "",
                  },
                ],
              });
              if (result?.imported) setMessage(importMessage(result.imported));
            })}
          >
            <label>
              Employer
              <input name="employer" required />
            </label>
            <label>
              Role
              <input name="role" required />
            </label>
            <label>
              Requisition ID
              <input name="requisition" />
            </label>
            <label>
              Date
              <input name="date" type="date" required />
            </label>
            <label>
              Status
              <select name="status">
                {applicationStatuses.map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </select>
            </label>
            <button className="button primary">Save event</button>
          </form>
        </Panel>
        <Panel title="Import structured history">
          <form
            onSubmit={submit(async (data) => {
              try {
                const rows: Extract<
                  CareerRequest,
                  { type: "importApplications" }
                >["rows"] = JSON.parse(value(data, "records"));
                const result = await send({ type: "importApplications", rows });
                if (result?.imported)
                  setMessage(importMessage(result.imported));
              } catch {
                setMessage("Enter a valid JSON array of application events.");
              }
            })}
          >
            <label>
              Application history JSON
              <textarea name="records" required maxLength={120000} />
            </label>
            <p className="small">
              Fields: employer, role, requisition, date, status, source,
              externalId.
            </p>
            <button className="button secondary">
              <ArrowDownToLine size={14} /> Import events
            </button>
          </form>
          {message && (
            <p className="small" role="status">
              {message}
            </p>
          )}
        </Panel>
      </div>
    </div>
  );
}
function importMessage({ added, ambiguous }: NonNullable<Success["imported"]>) {
  return `${added} events added.${ambiguous.length ? ` Review required for ${ambiguous.join(", ")}. Those rows were skipped.` : ""}`;
}
