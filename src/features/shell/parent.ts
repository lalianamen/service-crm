/**
 * The page one level up: where "Back" leads, also when this page was opened by a direct link.
 * Null on the home page, which has nothing above it.
 */
export function parentOf(pathname: string, query: URLSearchParams): string | null {
  const [section, id, action] = pathname.split("/").filter(Boolean);
  if (!section) return null;
  if (section === "calls") return "/leads";
  if (!id) return "/";
  const from = (name: string) => {
    const value = query.get(name);
    return value && /^[\w-]+$/.test(value) ? value : null;
  };
  if (section === "settings" && id === "company" && from("id")) return "/settings/companies";
  if (section === "price-book" && from("kind")) return `/price-book?kind=${from("kind")}`;
  if (id === "new" && (section === "jobs" || section === "estimates")) {
    // a new document made from another record goes back to that record
    const source = from("copy") ?? from("callback");
    if (source) return `/${section}/${source}`;
    if (from("lead")) return `/leads/${from("lead")}`;
    if (from("customer")) return `/customers/${from("customer")}`;
  }
  if (section === "jobs" && action === "edit" && from("from")) return `/invoices/${from("from")}`;
  if (action === "merge" && from("with")) return `/customers/${id}/merge`;
  return action ? `/${section}/${id}` : `/${section}`;
}
