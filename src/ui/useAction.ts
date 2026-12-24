import { useEffect, useRef, useState } from "preact/hooks";
import { problemWords } from "../app/messages.ts";

interface Action {
  busy: boolean;
  problem: string;
  run: (what: () => Promise<unknown>) => void;
}

/** Runs one request at a time, and says what went wrong. */
export function useAction(action?: string): Action {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const shown = useRef(true);
  useEffect(() => () => void (shown.current = false), []);
  return {
    busy,
    problem,
    run: (what) => {
      if (busy) return;
      setBusy(true);
      setProblem("");
      what()
        .catch((error: unknown) => shown.current && setProblem(problemWords(error, action)))
        .finally(() => shown.current && setBusy(false));
    },
  };
}
