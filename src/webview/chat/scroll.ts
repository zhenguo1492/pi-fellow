let userHasScrolled = false;
let isProgrammaticScroll = false;
let scrollFollowPending = false;
/** Bumped on any explicit user navigation; pending programmatic scroll corrections stop when it changes. */
let scrollIntentEpoch = 0;

function noteUserScrollIntent(): void {
    scrollIntentEpoch++;
}

/** Version of explicit user scroll input; async scroll restorers abort if the user took over. */
export function getScrollIntentEpoch(): number {
    return scrollIntentEpoch;
}
/**
 * Set by the transcript while its newest turns are not rendered (the user paged far up), else null.
 * The transcript's end is then not the latest message: following the bottom stops, and a forced
 * scroll to the bottom first renders the newest turns through it.
 */
let showLatestTurns: (() => void) | null = null;

export function setDetachedHistory(showLatest: (() => void) | null): void {
    showLatestTurns = showLatest;
    updateScrollButton();
}

/** True while the user has scrolled away from the bottom of the transcript, or paged away from its newest turns. */
export function hasUserScrolled(): boolean {
    return userHasScrolled || showLatestTurns !== null;
}

/** Resume following the bottom of the transcript. */
export function resetUserScroll(): void {
    userHasScrolled = false;
}

export function scrollToBottom(force = false): void {
    if (hasUserScrolled() && !force) return;
    if (showLatestTurns) {
        const showLatest = showLatestTurns;
        showLatestTurns = null;
        showLatest();
    }
    const messages = document.getElementById('messages');
    if (messages) {
        pinMessagesToBottom(messages, force);
    }
}

let bottomPinFrame: number | undefined;
let bottomPinElement: HTMLElement | null = null;
let bottomPinForce = false;
let bottomPinEpoch = 0;
/** A jump can make content-visibility lay out turns after this frame's rAF; check again next frame. */
let bottomPinNeedsOneMore = false;

function jumpMessagesToBottom(messages: HTMLElement): boolean {
    const target = Math.max(0, messages.scrollHeight - messages.clientHeight);
    if (Math.abs(messages.scrollTop - target) < 1) {
        return false;
    }
    isProgrammaticScroll = true;
    messages.scrollTo({ top: target, behavior: 'instant' });
    return true;
}

function stepBottomPin(): void {
    bottomPinFrame = undefined;
    const messages = bottomPinElement;
    if (!messages || !messages.isConnected) {
        return;
    }
    if (bottomPinEpoch !== scrollIntentEpoch) {
        return;
    }
    if (!bottomPinForce && hasUserScrolled()) {
        return;
    }
    const moved = jumpMessagesToBottom(messages);
    const checkAfterLayout = bottomPinNeedsOneMore;
    bottomPinNeedsOneMore = false;
    if (moved || checkAfterLayout) {
        bottomPinFrame = requestAnimationFrame(stepBottomPin);
    }
}

/**
 * Scroll to the real end, and check again next frame: `content-visibility: auto` turns that a
 * jump brings into view lay out their real height only on the next rendering update, so a
 * single jump uses pre-layout scrollHeight and stops short of the bottom.
 */
export function pinMessagesToBottom(messages: HTMLElement, force = false): void {
    bottomPinElement = messages;
    bottomPinForce = force;
    bottomPinEpoch = scrollIntentEpoch;
    bottomPinNeedsOneMore = true;
    jumpMessagesToBottom(messages);
    if (bottomPinFrame === undefined) {
        bottomPinFrame = requestAnimationFrame(stepBottomPin);
    }
}

/** Instant scroll (bypasses `.messages { scroll-behavior: smooth }`) for restoring after DOM rebuilds. */
export function jumpMessagesScroll(messages: HTMLElement, top: number): void {
    const target = Math.max(0, Math.min(top, messages.scrollHeight - messages.clientHeight));
    if (Math.abs(messages.scrollTop - target) < 1) {
        return;
    }
    isProgrammaticScroll = true;
    messages.scrollTo({ top: target, behavior: 'instant' });
}

export function isNearBottom(): boolean {
    const messages = document.getElementById('messages');
    if (!messages) return true;
    // The newest turns are not rendered: the end of what is shown is not the bottom.
    if (showLatestTurns) return false;
    return messages.scrollHeight - messages.scrollTop - messages.clientHeight < 50;
}

export function updateScrollButton(): void {
    const btn = document.getElementById('btn-scroll-bottom');
    if (!btn) return;
    btn.classList.toggle('visible', hasUserScrolled());
}

export function bindScrollListener(): void {
    const messages = document.getElementById('messages');
    if (!messages) return;

    let scrollbarDrag = false;

    // Detect user-initiated scroll intent immediately
    messages.addEventListener('wheel', (e) => {
        noteUserScrollIntent();
        if (e.deltaY < 0) {
            userHasScrolled = true;
            updateScrollButton();
        }
    }, { passive: true });

    messages.addEventListener('touchstart', () => {
        noteUserScrollIntent();
        userHasScrolled = true;
        updateScrollButton();
    }, { passive: true });

    // The overlay scrollbar is only a few pixels wide; grabbing it fires pointer events on the
    // scroll container, not wheel/touch. Keyboard scrolling uses the same scroll container path.
    messages.addEventListener('pointerdown', (e) => {
        if (e.button !== 0) return;
        if (e.clientX >= messages.getBoundingClientRect().right - 12) {
            noteUserScrollIntent();
            scrollbarDrag = true;
            userHasScrolled = true;
            updateScrollButton();
        }
    });
    window.addEventListener('pointerup', () => {
        if (!scrollbarDrag) return;
        scrollbarDrag = false;
        if (isNearBottom()) {
            userHasScrolled = false;
            updateScrollButton();
        }
    });
    window.addEventListener('keydown', (e) => {
        if (e.target instanceof HTMLElement && e.target.closest('input, textarea, [contenteditable="true"]')) {
            return;
        }
        if (e.key === 'ArrowUp' || e.key === 'PageUp' || e.key === 'Home') {
            noteUserScrollIntent();
            userHasScrolled = true;
            updateScrollButton();
        }
    });

    // The scroll event handles resetting when user reaches bottom, and marks scrollbar drags
    // that moved away from the bottom (content/layout growth also fires scroll, but not a drag).
    messages.addEventListener('scroll', () => {
        if (isProgrammaticScroll) {
            isProgrammaticScroll = false;
            return;
        }
        if (isNearBottom()) {
            userHasScrolled = false;
        } else if (scrollbarDrag) {
            userHasScrolled = true;
        }
        updateScrollButton();
    });
}

/** Scroll only when the user is already following the stream (avoids layout jump spam). */
export function scrollIfFollowing(): void {
    if (hasUserScrolled()) {
        return;
    }
    if (scrollFollowPending) {
        return;
    }
    scrollFollowPending = true;
    requestAnimationFrame(() => {
        scrollFollowPending = false;
        if (hasUserScrolled()) {
            return;
        }
        // Follow intent is sticky: a tool card or markdown block can grow the transcript by
        // more than the "near bottom" threshold in one frame; that must not stop following.
        scrollToBottom();
    });
}
