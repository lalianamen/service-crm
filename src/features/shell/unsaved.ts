/**
 * Knows whether something typed on the page is not saved yet. Forms are looked at in the page itself, so a new
 * form with a server action is covered without a word in it.
 * - A form sent by its own code carries `data-guard`; one that knows its state says so in `data-dirty`.
 * - Searches and filters have no server action and are left alone.
 */
const typed = new Map<HTMLFormElement, "typed" | "sent">();

const guarded = (form: HTMLFormElement) =>
  form.role !== "search" && !form.hasAttribute("data-dirty") && (form.hasAttribute("action") || form.hasAttribute("data-guard"));

function formOf(event: Event) {
  const target = event.target as (HTMLElement & { form?: HTMLFormElement | null }) | null;
  return target instanceof HTMLFormElement ? target : target?.form;
}

export function noteTyping(event: Event) {
  const form = formOf(event);
  if (form && guarded(form)) typed.set(form, "typed");
}

export function noteSending(event: Event) {
  const form = formOf(event);
  if (form && typed.has(form)) typed.set(form, "sent");
}

export function forgetTyping() {
  typed.clear();
}

export function hasUnsaved() {
  for (const [form, state] of typed) {
    if (!form.isConnected) typed.delete(form);
    // a form that was sent is saved, unless it shows a refusal
    else if (state === "typed" || form.querySelector("[role=alert]")) return true;
  }
  return document.querySelector("form[data-dirty=true]") !== null;
}
