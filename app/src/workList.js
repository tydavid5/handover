// Pure work-list logic for the handover pack, kept apart from the Forge
// calls so it can be tested directly. The rule running through all of it:
// a handover pack must never omit work silently. Every cut list says so,
// and an item with no status is unknown, never quietly counted as done.

export const isDoneStatus = (status) => /^(done|closed|resolved)$/i.test(status || "");
export const isBlockedStatus = (status) => /blocked/i.test(status || "");
export const isHighPriority = (priority) => /^(highest|high)$/i.test(priority || "");

// Split assigned work into open, done and unknown. Done is counted only
// from done statuses. A missing or empty status is unknown: it is neither
// open nor done, and it must be reported as its own group.
export function summarizeWorkItems(workItems) {
  const open = [];
  const done = [];
  const unknown = [];
  for (const item of workItems || []) {
    const status = typeof item?.status === "string" ? item.status.trim() : "";
    if (!status) unknown.push(item);
    else if (isDoneStatus(status)) done.push(item);
    else open.push(item);
  }
  return {
    open,
    done,
    unknown,
    openCount: open.length,
    doneCount: done.length,
    unknownCount: unknown.length,
  };
}

// Cut a list to a cap, and when anything is cut, leave a plain note saying
// how much is shown out of how much there is. Exactly at the cap is not a
// cut, so it earns no note. Empty lists earn no note either.
export function cappedList(label, list, cap, notes) {
  const items = list || [];
  if (items.length > cap) {
    notes.push(`showing ${cap} of ${items.length} ${label}; ${items.length - cap} more are not listed`);
  }
  return items.slice(0, cap);
}

// Follow a token-paged API to the end, up to a page cap. fetchPage(token)
// answers { items, nextPageToken, isLast } and throws on failure. The
// answer says whether the list is complete; when it is not, the items
// gathered so far are still returned with the reason, so the caller can
// warn instead of presenting a partial list as the whole thing. A token
// that repeats stops the walk rather than looping forever.
export async function collectPages(fetchPage, maxPages = 10) {
  const items = [];
  const seenTokens = new Set();
  let token = null;

  for (let page = 0; page < maxPages; page++) {
    let result;
    try {
      result = await fetchPage(token);
    } catch (e) {
      return { items, complete: false, reason: "error", error: e, pages: page };
    }
    items.push(...(result?.items || []));
    const next = result?.nextPageToken || null;
    if (result?.isLast || !next) return { items, complete: true, reason: null, error: null, pages: page + 1 };
    if (seenTokens.has(next)) {
      return { items, complete: false, reason: "repeated-token", error: null, pages: page + 1 };
    }
    seenTokens.add(next);
    token = next;
  }

  return { items, complete: false, reason: "max-pages", error: null, pages: maxPages };
}
