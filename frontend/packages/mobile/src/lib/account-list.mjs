// A filter in a pinned rail can be used several screens into the old list.
export function revealAccountList(doc = globalThis.document) {
  for (const page of doc?.querySelectorAll('.account-index') || []) {
    const {top, height} = page.getBoundingClientRect();
    if (height && top < 0) {
      page.scrollIntoView({block:'start'});
      break;
    }
  }
}
