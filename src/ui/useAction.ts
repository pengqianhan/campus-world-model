import { useEffect, useRef, useState } from "preact/hooks";
import { problemWords } from "../app/messages.ts";

interface Action {
  busy: boolean;
  problem: string;
  /** `over` ends it early: what happens after that is shown somewhere else. */
  run: (what: (over: () => void) => Promise<unknown>) => void;
}

/** Runs one request at a time, and says what went wrong. */
export function useAction(action?: string): Action {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const current = useRef(0);
  useEffect(() => () => void (current.current = -1), []);
  return {
    busy,
    problem,
    run: (what) => {
      if (busy) return;
      setBusy(true);
      setProblem("");
      const mine = ++current.current;
      const end = (words: string) => {
        if (current.current !== mine) return;
        current.current++;
        setBusy(false);
        setProblem(words);
      };
      what(() => end("")).then(
        () => end(""),
        (error: unknown) => end(problemWords(error, action)),
      );
    },
  };
}
