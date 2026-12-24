// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pinMessagesToBottom, scrollIfFollowing } from '../../../../webview/chat/scroll';

afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
});

describe('pinMessagesToBottom', () => {
    it('re-pins across frames while content-visibility turns reveal their laid-out height', () => {
        const frames: FrameRequestCallback[] = [];
        vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback): number => {
            frames.push(cb);
            return frames.length;
        });

        const messages = document.createElement('div');
        document.body.appendChild(messages);
        let scrollTop = 0;
        let scrollHeight = 1000;
        let scrolls = 0;
        const clamp = (value: number): number =>
            Math.max(0, Math.min(value, scrollHeight - messages.clientHeight));
        Object.defineProperty(messages, 'clientHeight', { get: () => 100 });
        Object.defineProperty(messages, 'scrollHeight', { get: () => scrollHeight });
        Object.defineProperty(messages, 'scrollTop', {
            get: () => scrollTop,
            set: (value: number) => {
                scrollTop = clamp(value);
            },
        });
        messages.scrollTo = ((options: ScrollToOptions | number) => {
            scrolls++;
            scrollTop = clamp(typeof options === 'number' ? options : (options.top ?? scrollTop));
        }) as typeof messages.scrollTo;

        const nextFrame = (): void => {
            const cb = frames.shift();
            if (!cb) throw new Error('no animation frame scheduled');
            cb(0);
        };

        pinMessagesToBottom(messages, true);
        expect(scrollTop).toBe(900);
        expect(frames).toHaveLength(1);

        // rAF runs before layout; the jump's newly visible turns expand after this frame.
        nextFrame();
        scrollHeight = 1600;
        scrollTop = 950; // scroll anchoring keeps part of the growth
        expect(frames).toHaveLength(1);

        nextFrame();
        expect(scrollTop).toBe(1500);
        expect(frames).toHaveLength(1);

        // The new bottom reveals another turn after this frame.
        scrollHeight = 1800;
        nextFrame();
        expect(scrollTop).toBe(1700);
        expect(frames).toHaveLength(1);

        nextFrame();
        expect(scrollTop).toBe(1700);
        expect(frames).toHaveLength(0);
        expect(scrolls).toBe(3);
    });

    it('keeps following after a tool card grows the transcript past the near-bottom threshold', () => {
        const frames: FrameRequestCallback[] = [];
        vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback): number => {
            frames.push(cb);
            return frames.length;
        });

        const messages = document.createElement('div');
        messages.id = 'messages';
        document.body.appendChild(messages);
        let scrollTop = 0;
        const scrollHeight = 1000;
        const clamp = (value: number): number => Math.max(0, Math.min(value, scrollHeight - 100));
        Object.defineProperty(messages, 'clientHeight', { get: () => 100 });
        Object.defineProperty(messages, 'scrollHeight', { get: () => scrollHeight });
        Object.defineProperty(messages, 'scrollTop', {
            get: () => scrollTop,
            set: (value: number) => {
                scrollTop = clamp(value);
            },
        });
        messages.scrollTo = ((options: ScrollToOptions | number) => {
            scrollTop = clamp(typeof options === 'number' ? options : (options.top ?? scrollTop));
        }) as typeof messages.scrollTo;

        // The new tool card made the gap 900px in one frame, far past the old 50px check.
        scrollIfFollowing();
        expect(frames).toHaveLength(1);
        while (frames.length > 0) {
            frames.shift()?.(0);
        }
        expect(scrollTop).toBe(900);
    });
});
