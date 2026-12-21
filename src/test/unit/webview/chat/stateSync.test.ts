// @vitest-environment jsdom
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { SerializedAgentState } from '../../../../shared/protocol';

vi.hoisted(() => {
    // jsdom has no ResizeObserver; the transcript measures its width with one.
    globalThis.ResizeObserver ??= class {
        observe(): void {}
        unobserve(): void {}
        disconnect(): void {}
    };
    return undefined;
});
vi.mock('../../../../webview/vscodeApi', () => ({ vscode: { postMessage: vi.fn() } }));
// xterm needs a canvas jsdom lacks; with no tab there is no terminal anyway.
vi.mock('../../../../webview/tuiView', () => ({
    getTuiHost: () => document.createElement('div'),
    focusTui: () => {},
    syncTuiView: () => {},
}));

import { applyStateSync } from '../../../../webview/chat/stateSync';
import { state } from '../../../../webview/chat/state';

const tabs = [
    {
        id: 't0',
        name: 'Conversation',
        isActive: true,
        isStreaming: false,
        hasNotification: false,
        tuiMode: false,
        botView: false,
    },
];

const messages = [
    { role: 'user', content: [{ type: 'text', text: 'Hello' }], timestamp: 1 },
    { role: 'assistant', content: [{ type: 'text', text: 'Hi there' }], timestamp: 2 },
];

function syncState(revision: number, includeMessages: boolean, contextTokens: number): SerializedAgentState {
    return {
        ...(includeMessages ? { messages } : {}),
        messagesRevision: revision,
        isStreaming: false,
        tools: [],
        sessionId: 's1',
        activeTabId: 't0',
        tabs,
        contextUsage: { tokens: contextTokens, contextWindow: 1000, percent: contextTokens / 10 },
    };
}

beforeAll(() => {
    document.body.innerHTML = '<div id="app"></div>';
    applyStateSync(syncState(1, true, 10));
});

describe('applyStateSync transcript rebuilds', () => {
    it('keeps the rendered transcript on a metadata-only sync for the same message revision', () => {
        const turn = document.querySelector('#messages .chat-turn');
        expect(turn).not.toBeNull();

        applyStateSync(syncState(1, false, 20));

        expect(document.querySelector('#messages .chat-turn')).toBe(turn);
        expect(state.contextUsage?.tokens).toBe(20);
    });

    it('rebuilds the transcript when the host message revision changes', () => {
        const previous = document.querySelector('#messages .chat-turn');

        applyStateSync(syncState(2, true, 30));

        const next = document.querySelector('#messages .chat-turn');
        expect(next).not.toBeNull();
        expect(next).not.toBe(previous);
        expect(next?.textContent).toContain('Hi there');
    });
});
