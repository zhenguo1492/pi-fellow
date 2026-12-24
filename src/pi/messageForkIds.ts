/** Plain text from a Pi agent user message (for fork entry matching). */
export function userMessagePlainText(msg: unknown): string {
    if (!msg || typeof msg !== 'object') {
        return '';
    }
    const m = msg as Record<string, unknown>;
    if (typeof m.content === 'string') {
        return m.content.trim();
    }
    if (Array.isArray(m.content)) {
        return (m.content as Array<{ type?: string; text?: string }>)
            .filter((c) => c.type === 'text')
            .map((c) => c.text ?? '')
            .join('')
            .trim();
    }
    return typeof m.text === 'string' ? m.text.trim() : '';
}

/** Largest index in `indices` at or below `max`, or -1. */
function lastIndexAtOrBelow(indices: number[], max: number): number {
    let lo = 0;
    let hi = indices.length - 1;
    let found = -1;
    while (lo <= hi) {
        const mid = (lo + hi) >> 1;
        if (indices[mid] <= max) {
            found = indices[mid];
            lo = mid + 1;
        } else {
            hi = mid - 1;
        }
    }
    return found;
}

/**
 * Attach `_forkEntryId` to user-role messages by matching their text against the session entries.
 *
 * `get_fork_messages` / `get_branch_messages` lists every user entry in the session file, while
 * `get_messages` only returns the messages still in the model context: after compaction (or a
 * branch) the displayed history starts partway through that list. Matching by ordinal shifts every
 * id to an earlier message, so fork from a recent message would fork near the start of the
 * session. Match from the newest message backwards instead; skipped entries (compacted history,
 * pruned entries, synthetic user-role messages) then leave the remaining matches aligned.
 */
export function enrichUserMessagesWithForkEntryIds(
    messages: unknown[],
    forkMessages: Array<{ entryId: string; text: string }>,
): void {
    const indicesByText = new Map<string, number[]>();
    for (let i = 0; i < forkMessages.length; i++) {
        const key = forkMessages[i].text.trim();
        if (!key) {
            continue;
        }
        const indices = indicesByText.get(key);
        if (indices) {
            indices.push(i);
        } else {
            indicesByText.set(key, [i]);
        }
    }

    let cursor = forkMessages.length - 1;
    for (let i = messages.length - 1; i >= 0; i--) {
        const msg = messages[i];
        if (!msg || typeof msg !== 'object') {
            continue;
        }
        const m = msg as Record<string, unknown>;
        if (m.role !== 'user') {
            continue;
        }
        delete m._forkEntryId;
        const text = userMessagePlainText(m);
        if (!text) {
            continue;
        }
        const match = lastIndexAtOrBelow(indicesByText.get(text) ?? [], cursor);
        if (match < 0) {
            continue;
        }
        m._forkEntryId = forkMessages[match].entryId;
        cursor = match - 1;
    }
}

/** Index in `messages` of the user message before assistant at `assistantIndex`. */
export function findPrecedingUserMessageIndex(messages: unknown[], assistantIndex: number): number {
    for (let i = Math.min(assistantIndex, messages.length - 1); i >= 0; i--) {
        const m = messages[i] as { role?: string } | undefined;
        if (m?.role === 'user') {
            return i;
        }
    }
    return -1;
}
