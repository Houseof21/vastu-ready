/**
 * Transaction checklist — milestones and tasks with dates the AGENT enters from the
 * actual contract/lender documents. We never compute or assume legal deadlines,
 * draft binding forms, or submit anything.
 */

export type DateSource = "contract" | "lender" | "attorney" | "agent" | "other";
export type TxItem = {
  id: string;
  title: string;
  due: string | null; // ISO date (YYYY-MM-DD) entered by a person
  dueSource: DateSource | null;
  owner: "agent" | "buyer" | "lender" | "attorney" | "inspector" | "other";
  done: boolean;
  doneAt: number | null;
  note?: string;
};
export type Transaction = {
  propertyId: string | null;
  status: "offer_prep" | "offer_submitted" | "under_contract" | "closed" | "terminated";
  items: TxItem[];
  history: { at: number; text: string }[];
};

/** Starter checklist WITHOUT dates — dates come only from real documents. */
export const TX_TEMPLATE: Omit<TxItem, "id">[] = [
  { title: "Offer terms reviewed with buyer", due: null, dueSource: null, owner: "agent", done: false, doneAt: null },
  { title: "Earnest money delivered", due: null, dueSource: null, owner: "buyer", done: false, doneAt: null },
  { title: "Due-diligence / option fee delivered (if applicable)", due: null, dueSource: null, owner: "buyer", done: false, doneAt: null },
  { title: "Home inspection", due: null, dueSource: null, owner: "inspector", done: false, doneAt: null },
  { title: "Repair requests negotiated", due: null, dueSource: null, owner: "agent", done: false, doneAt: null },
  { title: "Appraisal", due: null, dueSource: null, owner: "lender", done: false, doneAt: null },
  { title: "Loan approval", due: null, dueSource: null, owner: "lender", done: false, doneAt: null },
  { title: "Final walkthrough", due: null, dueSource: null, owner: "agent", done: false, doneAt: null },
  { title: "Closing", due: null, dueSource: null, owner: "attorney", done: false, doneAt: null },
];

export function newTransaction(propertyId: string | null, at: number): Transaction {
  return {
    propertyId,
    status: "offer_prep",
    items: TX_TEMPLATE.map((t, i) => ({ ...t, id: `tx-${i}` })),
    history: [{ at, text: "Checklist started" }],
  };
}

export type ItemState = "done" | "overdue" | "due_soon" | "scheduled" | "no_date";

/** Status from the entered date only (dates compared as calendar days in ET). */
export function itemState(it: TxItem, todayYmd: string, soonDays = 3): ItemState {
  if (it.done) return "done";
  if (!it.due) return "no_date";
  if (it.due < todayYmd) return "overdue";
  const diff = (Date.parse(`${it.due}T12:00:00Z`) - Date.parse(`${todayYmd}T12:00:00Z`)) / 86_400_000;
  return diff <= soonDays ? "due_soon" : "scheduled";
}

export function setDue(tx: Transaction, id: string, due: string | null, source: DateSource | null, at: number): Transaction {
  if (due && !/^\d{4}-\d{2}-\d{2}$/.test(due)) return tx;
  if (due && !source) return tx; // a date must say where it came from
  const it = tx.items.find((x) => x.id === id);
  if (!it) return tx;
  return {
    ...tx,
    items: tx.items.map((x) => (x.id === id ? { ...x, due, dueSource: due ? source : null } : x)),
    history: [...tx.history, { at, text: due ? `“${it.title}” date set to ${due} (from ${source})` : `“${it.title}” date cleared` }],
  };
}

export function toggleDone(tx: Transaction, id: string, at: number): Transaction {
  const it = tx.items.find((x) => x.id === id);
  if (!it) return tx;
  return {
    ...tx,
    items: tx.items.map((x) => (x.id === id ? { ...x, done: !x.done, doneAt: x.done ? null : at } : x)),
    history: [...tx.history, { at, text: `“${it.title}” ${it.done ? "reopened" : "completed"}` }],
  };
}

export const todayInET = (ms: number) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
