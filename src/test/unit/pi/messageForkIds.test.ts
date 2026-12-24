import { describe, expect, it } from 'vitest';
import {
    enrichUserMessagesWithForkEntryIds,
    findPrecedingUserMessageIndex,
    userMessagePlainText,
} from '../../../pi/messageForkIds';

interface TestMessage {
    role: string;
    content: unknown;
    _forkEntryId?: string;
}

describe('messageForkIds', () => {
    it('enriches user messages with fork entry ids', () => {
        const messages: TestMessage[] = [
            { role: 'user', content: 'hello' },
            { role: 'assistant', content: 'hi' },
            { role: 'user', content: 'again' },
        ];
        enrichUserMessagesWithForkEntryIds(messages, [
            { entryId: 'e1', text: 'hello' },
            { entryId: 'e2', text: 'again' },
        ]);
        expect(messages[0]._forkEntryId).toBe('e1');
        expect(messages[2]._forkEntryId).toBe('e2');
    });

    it('aligns compacted histories to the retained user messages, not the earliest ones', () => {
        const messages: TestMessage[] = [
            { role: 'assistant', content: 'summary of earlier work' },
            { role: 'user', content: 'retained prompt one' },
            { role: 'assistant', content: 'reply one' },
            { role: 'user', content: [{ type: 'text', text: 'retained prompt two' }] },
        ];
        enrichUserMessagesWithForkEntryIds(messages, [
            { entryId: 'old-1', text: 'first prompt' },
            { entryId: 'old-2', text: 'second prompt' },
            { entryId: 'kept-1', text: 'retained prompt one' },
            { entryId: 'kept-2', text: 'retained prompt two' },
        ]);
        expect(messages[1]._forkEntryId).toBe('kept-1');
        expect(messages[3]._forkEntryId).toBe('kept-2');
    });

    it('picks the latest matching entry when prompts repeat before a compaction', () => {
        const messages: TestMessage[] = [
            { role: 'user', content: 'continue' },
            { role: 'user', content: 'next step' },
        ];
        enrichUserMessagesWithForkEntryIds(messages, [
            { entryId: 'old-continue', text: 'continue' },
            { entryId: 'old-other', text: 'other' },
            { entryId: 'kept-continue', text: 'continue' },
            { entryId: 'kept-next', text: 'next step' },
        ]);
        expect(messages[0]._forkEntryId).toBe('kept-continue');
        expect(messages[1]._forkEntryId).toBe('kept-next');
    });

    it('keeps alignment across skipped entries and synthetic user messages', () => {
        const messages: TestMessage[] = [
            { role: 'user', content: 'synthetic summary with no entry' },
            { role: 'user', content: 'prompt A' },
            { role: 'user', content: 'prompt C' },
            { role: 'user', content: [{ type: 'image', data: 'x' }] },
        ];
        enrichUserMessagesWithForkEntryIds(messages, [
            { entryId: 'a', text: 'prompt A' },
            { entryId: 'b', text: 'pruned prompt B' },
            { entryId: 'c', text: 'prompt C' },
        ]);
        expect(messages[0]._forkEntryId).toBeUndefined();
        expect(messages[1]._forkEntryId).toBe('a');
        expect(messages[2]._forkEntryId).toBe('c');
        expect(messages[3]._forkEntryId).toBeUndefined();
    });

    it('finds preceding user message index', () => {
        const messages: TestMessage[] = [
            { role: 'user', content: 'a' },
            { role: 'assistant', content: 'b' },
            { role: 'user', content: 'c' },
            { role: 'assistant', content: 'd' },
        ];
        expect(findPrecedingUserMessageIndex(messages, 3)).toBe(2);
        expect(findPrecedingUserMessageIndex(messages, 1)).toBe(0);
    });

    it('extracts plain user text', () => {
        expect(userMessagePlainText({ role: 'user', content: '  hi  ' })).toBe('hi');
        expect(
            userMessagePlainText({
                role: 'user',
                content: [{ type: 'text', text: 'line' }],
            }),
        ).toBe('line');
    });
});
