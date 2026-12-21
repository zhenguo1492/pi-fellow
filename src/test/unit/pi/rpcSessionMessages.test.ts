import type * as vscode from 'vscode';
import { describe, expect, it, vi } from 'vitest';

vi.mock('vscode', () => ({
    workspace: {
        getConfiguration: () => ({
            get: (_key: string, def: unknown) => def,
            inspect: () => undefined,
        }),
    },
}));

import { PiRpcSessionManager, RpcSessionShim } from '../../../pi/rpcSession';

interface RefreshInternals {
    _bridge: {
        getMessages: () => Promise<unknown[]>;
        getForkMessages: () => Promise<never[]>;
    };
    _shim: RpcSessionShim;
    _refreshMessages: () => Promise<void>;
}

function makeManager() {
    const manager = new PiRpcSessionManager({
        appendLine: vi.fn(),
    } as unknown as vscode.OutputChannel);
    const internals = manager as unknown as RefreshInternals;
    internals._shim = new RpcSessionShim('/tmp');
    return { manager, internals };
}

describe('PiRpcSessionManager message refreshes', () => {
    it('coalesces overlapping refreshes and bumps the revision only when history changes', async () => {
        const { manager, internals } = makeManager();
        const first = [{ role: 'user', content: 'hello', timestamp: 1 }];
        const requests: Array<PromiseWithResolvers<unknown[]>> = [];
        internals._bridge = {
            getMessages: () => {
                const request = Promise.withResolvers<unknown[]>();
                requests.push(request);
                return request.promise;
            },
            getForkMessages: async () => [],
        };

        const one = internals._refreshMessages();
        // A second refresh while the first is in flight shares the run and queues one rerun.
        const two = internals._refreshMessages();
        expect(requests).toHaveLength(1);
        requests[0].resolve(first);
        await vi.waitFor(() => expect(requests).toHaveLength(2));
        requests[1].resolve(first);
        await Promise.all([one, two]);
        expect(manager.messagesRevision).toBe(1);

        // Unchanged history keeps its revision.
        const third = internals._refreshMessages();
        requests[2].resolve(first);
        await third;
        expect(manager.messagesRevision).toBe(1);

        // Changed history bumps the revision.
        const changed = [...first, { role: 'assistant', content: 'hi', timestamp: 2 }];
        const fourth = internals._refreshMessages();
        requests[3].resolve(changed);
        await fourth;
        expect(manager.messagesRevision).toBe(2);
    });

    it('serializeState omits history when asked and keeps the revision', () => {
        const { manager, internals } = makeManager();
        internals._bridge = {
            getMessages: async () => [],
            getForkMessages: async () => [],
        };
        const full = manager.serializeState();
        const light = manager.serializeState(false);
        expect(full.messages).toEqual([]);
        expect(light.messages).toBeUndefined();
        expect(light.messagesRevision).toBe(full.messagesRevision);
    });
});
