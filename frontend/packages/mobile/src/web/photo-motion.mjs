// Keep geometry on stable frames. Only the image layers move, so reversing a
// scroll or jumping to a restored position yields the same frame.
const interiorScenes = {
  accountTitle: '.page-heading.has-edition, .search-page .catalogue-intro, .article-heading, .post-detail .post-heading',
  chapter: [
    '.goods-reading .detail-section:not(.detail-photos)', '.reading-page .document-chunk',
    '.post-detail .post-content', '.post-detail .comments-heading', '.notification-detail-page .notification-article-body',
    '.case-main .case-facts', '.case-main .case-appeal', '.compose-layout .form-field', '.compose-layout .writing-card',
    '.purchase-page .order-card', '.reservation-detail .detail-card', '.profile-edit-page .settings-section',
    '.trust-page :is(.ledger-row, .pending-row, .credit-summary-card)', '.updates-page .notification-card',
    '.aftercare-page .refund-card', '.help-cases-page .card', '.notification-detail-page .article-heading'
  ].join(', '),
  composePhoto: '.image-workspace .query-photo, .image-workspace .image-dropzone, .case-proof .evidence-card, .refund-form .evidence-item, .listing-editor .publish-photo, .story-editor .photo, .listing-editor .photo-add:only-child, .story-editor .unified-media-entry, .auth-page .account-landscape',
  chatRow: '.chat-scroll .chat-row, .assistant-scroll .context-product, .assistant-scroll .greeting-turn, .assistant-scroll .support-message',
  indexRow: '.market-category-list .market-category, .meetups-page .reservation-card, .review-card, .account-sheet .personal-service-links > uni-button, .account-sheet .personal-trade-links > uni-button, .catalogue-categories .catalogue-category, .post-detail .reply, .account-sheet .journal-roles > uni-button, .account-sheet .hub-switch-tabs > uni-button',
  accountRow: '.account-sheet :is(.journal-order, .reservation-card, .conversation-row, .personal-hero)',
};
const openingScenes = {
  cover: '.market-window',
  catalogPhoto: '.search-page .catalogue-picture, .page-heading .task-photo',
  profileCover: '.space-cover',
  profileStill: '.space-still',
  strip: '.market-opening .showcase',
  print: '.life-print',
  panel: '.market-panels > a',
  // The desktop category and appointment grids use different wrappers than the feed.
  tile: '.market-category-list .category-picture, .reservation-card .product-photo',
};
const scenes = {
  ...interiorScenes,
  feature: '.dept-community-photo, .post-card-media',
  banner: '.community-cover-stage',
  article: '.goods-reading .detail-photo, .notification-goods-photo',
  thumb: '.reservation-thumb:not(.account-sheet *), uni-image.journal-order-image:not(.account-sheet *), uni-image.reviews-product-image, .post-goods > uni-image',
  card: '.goods-card .goods-photo-wrap, .mine-product-cover',
  gallery: '.goods-page .photo-stage, .post-detail .post-gallery'
};

const clamp = x => Math.max(0, Math.min(1, x));
const units = { inset: '%', zoom: '', width: '', shift: '%', pin: 'px', dim: '', progress: '' };

// A missing (or unavailable) site preference means scroll effects are on.
export const motionKey = 'campus-web-photo-motion';
export function readPhotoSetting(env) {
  try { return photosEnabled(env.localStorage.getItem(motionKey)); }
  catch { return true; }
}
export function photosEnabled(stored) { return stored !== 'off'; }

export function photoFrame(kind, top, height, viewport, narrow, scrollY) {
  const entered = viewport - top;
  const travel = clamp(entered / (viewport + height));
  const center = clamp(travel * 2);
  const exit = clamp(-top / height);
  // Use the nearest viewport edge. The middle of the page always shows the
  // complete photo, including in frames taller than the available screen.
  const span = Math.max(1,Math.min(viewport * .36, height * .85));
  const edge = 1 - clamp(Math.min(entered, top + height) / span);
  const inset = (narrow ? 6 : 11) * edge * edge;
  switch (kind) {
    case 'accountTitle': {
      const distance = Math.max(1, top + scrollY + height);
      return { zoom: 1 - (narrow ? .2 : .26) * clamp(scrollY / distance) };
    }
    case 'composePhoto': {
      const opening = clamp(entered / Math.max(1, narrow ? Math.min(viewport * .52, height) : viewport * .75));
      return {inset, zoom: .82 + .18 * opening - .14 * exit, width: 1 + .24 * exit};
    }
    case 'indexRow': {
      const extent = Math.max(1,Math.min(viewport * .32, height * 1.35));
      const progress = clamp(entered / extent);
      const visible = Math.min(progress,clamp((top + height) / extent));
      return {progress, zoom: .76 + .24 * visible};
    }
    case 'chapter': {
      const extent = Math.min(viewport * .42, Math.max(120, height));
      const progress = clamp(entered / extent);
      const visible = Math.min(progress, clamp((top + height) / extent));
      return { progress, zoom: .78 + .22 * visible };
    }
    case 'chatRow':
    case 'accountRow': {
      const span = Math.min(viewport * .32, height * 1.65);
      const reveal = clamp(Math.min(entered, top + height) / Math.max(1, span));
      return { progress: clamp(entered / Math.max(1, span)), zoom: .8 + .2 * reveal };
    }
    case 'catalogPhoto':
      return {zoom:1.03 + .12 * exit, shift:16 * (travel - .5)};
    case 'profileCover': {
      const open = clamp(scrollY / Math.max(1, scrollY + top));
      const rim = clamp(exit * 2);
      return {
        inset: 3.125 * (1 - open + rim * rim * (3 - 2 * rim)),
        zoom: 1 + .09 * open + .1 * exit,
        shift: -10 * open
      };
    }
    case 'cover': {
      const open = clamp(scrollY / Math.max(1, scrollY + top));
      // Restore the paper margin as the photograph gives way to the diagram.
      const rim = clamp(exit * 2);
      return { width: narrow ? 1 : 1 + open * (1 - rim * rim * (3 - 2 * rim)) / 15, zoom: 1 + .045 * open + .055 * exit };
    }
    case 'strip': {
      const p = clamp((.75 * viewport - top) / (.55 * viewport));
      return { shift: 10 - 43 * (.5 - .5 * Math.cos(Math.PI * p)), zoom: 1 + .32 * (1 - center) };
    }
    case 'print':
      return { progress: travel, shift: (1 - travel * 2) * (narrow ? 40 : 60) };
    case 'panel':
      return { zoom: 1 + .8 * (1 - center) };
    case 'feature': {
      const p = clamp(entered / (narrow ? viewport / 2 : Math.min(height, viewport)));
      return { width: .8 + .2 * p, zoom: 1 + .07 * p };
    }
    case 'banner': {
      // Like About: hold the outgoing frame under the incoming content.
      const pin = Math.max(0, Math.min(viewport, viewport / 3 - (top + height)));
      return { zoom: 1 + .34 * (1 - center) + .24 * exit, shift: exit * 10,
        pin, dim: clamp(2.6 * pin / viewport) };
    }
    case 'article':
      return { inset, zoom: .8 + .2 * center };
    case 'thumb':
      return { zoom: .86 + .14 * clamp(entered / Math.min(viewport / 3, height * 1.5)) };
    case 'tile':
    case 'profileStill':
    case 'card':
      return { inset, zoom: 1 + .22 * (1 - clamp(entered / Math.min(height, viewport * .46))) };
    case 'gallery':
      return { inset, width: 1 - (narrow ? .1 : .16) * (1 - center), zoom: 1 + .18 * exit };
  }
}

export function createPhotoMotion(env, schedule, mobile = false) {
  const targets = mobile ? scenes : {...openingScenes, ...scenes};
  const selector = Object.values(targets).join(', ');
  const tracked = new Map();
  const visible = new Set();
  let dirty = true;
  let chat = null;
  // uni-scroll-view scrolls an inner element. Listen only inside the active conversation.
  function bindChat(next) {
    if (chat === next) return;
    chat?.removeEventListener('scroll', schedule, true);
    chat = next;
    chat?.addEventListener('scroll', schedule, {capture: true, passive: true});
  }
  const observer = env.IntersectionObserver && new env.IntersectionObserver(entries => {
    for (const {target, isIntersecting, boundingClientRect} of entries) {
      if (isIntersecting && tracked.has(target)) visible.add(target);
      else {
        visible.delete(target);
        // A jump to the top can skip the final scroll frame.
        if (tracked.get(target) === 'print' && boundingClientRect?.top >= env.innerHeight)
          target.removeAttribute('data-print-shown');
      }
    }
    schedule();
  }, {rootMargin: '200px 0px'});

  function forget(node) {
    observer?.unobserve(node);
    visible.delete(node);
    if (tracked.get(node) === 'print') node.removeAttribute('data-print-shown');
    tracked.delete(node);
    for (const key of Object.keys(units)) node.style.removeProperty('--photo-' + key);
  }
  function sync() {
    const next = new Set(env.document.querySelectorAll(selector));
    for (const node of tracked.keys()) if (!next.has(node)) forget(node);
    for (const node of next) {
      if (tracked.has(node)) continue;
      tracked.set(node, Object.keys(targets).find(kind => node.matches(targets[kind])));
      if (observer) observer.observe(node);
      else visible.add(node);
    }
    bindChat(env.document.querySelector?.('.chat-page .chat-scroll, .assistant-page .assistant-scroll'));
    dirty = false;
  }
  function render(reduced) {
    if (reduced) {
      bindChat(null);
      tracked.forEach((_, node) => forget(node));
      dirty = true;
      return;
    }
    if (dirty) sync();
    const updates = [];
    const chatBounds = chat?.getBoundingClientRect();
    for (const node of visible) {
      const {top, height} = node.getBoundingClientRect();
      if (!height) continue;
      const kind = tracked.get(node);
      const bounds = kind === 'chatRow' && chatBounds;
      const frame = photoFrame(kind, top - (bounds?.top || 0), height, bounds?.height || env.innerHeight, env.innerWidth < 900, env.scrollY);
      updates.push([node, frame]);
    }
    for (const [node, frame] of updates) {
      if (tracked.get(node) === 'print') {
        // Once entered, keep the photo open on the way back until it is below the fold.
        if (frame.progress > .05 || frame.progress === 0)
          node.toggleAttribute('data-print-shown', frame.progress > .05);
      }
      for (const [key, value] of Object.entries(frame)) {
        if (key === 'progress' && tracked.get(node) === 'print') continue;
        const name = '--photo-' + key, text = Number(value.toFixed(5)) + units[key];
        if (node.style.getPropertyValue?.(name) !== text) node.style.setProperty(name, text);
      }
    }
  }
  return {
    render,
    refresh() { dirty = true; },
    dispose() { render(true); observer?.disconnect(); }
  };
}
