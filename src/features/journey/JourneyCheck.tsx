"use client";
import { useState } from "react";
import { saveJourneyTask } from "./task-action";

export function JourneyCheck({
  id,
  done,
  label,
  en,
}: {
  id: string;
  done: boolean;
  label: string;
  en: boolean;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState(false);
  return (
    <div>
      <label className="journey-check">
        <input
          type="checkbox"
          checked={done}
          disabled={pending}
          onChange={async (event) => {
            const checked = event.currentTarget.checked;
            setPending(true);
            setError(false);
            try {
              if (!(await saveJourneyTask(id, checked))) setError(true);
            } catch {
              setError(true);
            } finally {
              setPending(false);
            }
          }}
        />
        {label}
      </label>
      {error && (
        <span role="alert">
          {en ? "Could not save. Please try again." : "未能儲存，請再試一次。"}
        </span>
      )}
    </div>
  );
}
