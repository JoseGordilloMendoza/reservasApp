// What the system says back when something is done (D145): a short line at the bottom of the screen. Every change
// goes through a mutation, so the words live with it (`meta.done`) and no screen has to remember to say it.

import { MutationCache } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

type Done = string | ((data: never, variables: never) => string | null);

declare module "@tanstack/react-query" {
  interface Register {
    mutationMeta: {
      /** Said once it worked. Left out where the screen itself already shows it clearly. */
      done?: Done;
    };
  }
}

export interface Notice {
  id: number;
  text: string;
}

const SHOWN_MS = 3500;
let current: Notice | null = null;
let nextId = 1;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function set(notice: Notice | null) {
  current = notice;
  for (const listener of listeners) listener();
}

/** Only the latest is shown: two in a row are read as one list, not as a pile. */
export function notify(text: string) {
  clearTimeout(timer);
  set({ id: nextId++, text });
  timer = setTimeout(() => set(null), SHOWN_MS);
}

export function clearNotice() {
  clearTimeout(timer);
  set(null);
}

export const useNotice = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => current,
  );

/** For the QueryClient: says what each mutation declares when it works. */
export const feedbackCache = () =>
  new MutationCache({
    onSuccess: (data, variables, _context, mutation) => {
      const done = mutation.meta?.done;
      const text = typeof done === "function" ? (done as (data: unknown, variables: unknown) => string | null)(data, variables) : done;
      if (text) notify(text);
    },
  });
