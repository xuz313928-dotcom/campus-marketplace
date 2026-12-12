// Allow a short diagonal crossing between the trigger and the full-width panel.
export function createCategoryMenu(open) {
  let closing;
  let preview = false;

  function close() {
    clearTimeout(closing);
    preview = false;
    open.value = false;
  }

  function enter(pointerType) {
    if (pointerType !== 'mouse') return;
    clearTimeout(closing);
    if (!open.value) preview = true;
    open.value = true;
  }

  function leave(pointerType) {
    if (pointerType !== 'mouse' || !open.value) return;
    clearTimeout(closing);
    closing = setTimeout(close, 170);
  }

  function activate() {
    clearTimeout(closing);
    open.value = preview || !open.value;
    preview = false;
  }

  return {enter, leave, activate, close};
}
