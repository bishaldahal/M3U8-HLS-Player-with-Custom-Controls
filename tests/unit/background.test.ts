import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const session: Record<string, unknown> = {};
  const event = () => ({ addListener: vi.fn(), hasListener: vi.fn(() => false) });
  return {
    session,
    settings: {
      saveHistory: true,
      saveHistoryInIncognito: false,
      detectStreams: true,
      openStreamLinks: true,
      inspectHlsPlaylists: false,
      rememberLinkSiteHeaders: false,
    },
    ext: {
      extension: { inIncognitoContext: false },
      runtime: {
        getURL: (path: string) => `chrome-extension://test/${path}`,
        onMessage: event(),
        onInstalled: event(),
        getManifest: () => ({ version: '2.2.0' }),
        setUninstallURL: vi.fn(async () => {}),
      },
      storage: {
        local: { set: vi.fn(async () => {}) },
        session: {
          get: vi.fn(async (key: string | null) =>
            structuredClone(key === null ? session : { [key]: session[key] }),
          ),
          set: vi.fn(async (items: Record<string, unknown>) => {
            Object.assign(session, structuredClone(items));
          }),
          remove: vi.fn(async (key: string) => {
            delete session[key];
          }),
        },
        onChanged: event(),
      },
      action: {
        setBadgeText: vi.fn(async () => {}),
        setBadgeTextColor: vi.fn(async () => {}),
        setBadgeBackgroundColor: vi.fn(async () => {}),
      },
      declarativeNetRequest: {
        getDynamicRules: vi.fn(async () => []),
        getSessionRules: vi.fn(async () => []),
        updateDynamicRules: vi.fn(async (_: { addRules?: { id: number }[] }) => {}),
        updateSessionRules: vi.fn(async () => {}),
      },
      webRequest: { onBeforeSendHeaders: event() },
      webNavigation: { onCommitted: event(), onBeforeNavigate: event() },
      tabs: {
        onRemoved: event(),
        get: vi.fn(async (id: number) => ({ id, index: 2, windowId: 9, incognito: id === 10 })),
        create: vi.fn(async () => ({ id: 100 })),
        update: vi.fn(async () => ({})),
      },
    },
  };
});

vi.mock('../../src/lib/browser', () => ({ ext: mocks.ext }));
vi.mock('../../src/lib/settings', () => ({
  SETTINGS_KEY: 'playerSettings',
  loadSettings: async () => ({ ...mocks.settings }),
}));

let getDetected: typeof import('../../src/background/detect').getDetected;

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  for (const key of Object.keys(mocks.session)) delete mocks.session[key];
  mocks.settings.saveHistory = true;
  mocks.settings.saveHistoryInIncognito = false;
  mocks.settings.detectStreams = true;
  mocks.settings.openStreamLinks = true;
  mocks.settings.inspectHlsPlaylists = false;
  mocks.ext.extension.inIncognitoContext = false;
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));
  await import('../../src/background/index');
  ({ getDetected } = await import('../../src/background/detect'));
});

afterEach(() => vi.unstubAllGlobals());

async function detect(tabId: number, incognito: boolean, url = 'https://video.test/live.m3u8') {
  const onRequest = mocks.ext.webRequest.onBeforeSendHeaders.addListener.mock.calls[0][0];
  onRequest({
    tabId,
    incognito,
    url,
    initiator: 'https://site.test',
    requestHeaders: [{ name: 'Referer', value: 'https://site.test/' }],
  });
  await vi.waitFor(async () => expect(await getDetected(tabId)).toHaveLength(1));
}

function message(command: Record<string, unknown>): Promise<unknown> {
  const listener = mocks.ext.runtime.onMessage.addListener.mock.calls[0][0];
  return new Promise((resolve) => listener(command, {}, resolve));
}

it('uses a contrasting toolbar badge and clears the count when detection stops', async () => {
  const { action, storage } = mocks.ext;
  expect(action.setBadgeBackgroundColor).toHaveBeenCalledWith({ color: '#1557b0' });
  expect(action.setBadgeTextColor).toHaveBeenCalledWith({ color: '#ffffff' });
  await detect(20, false);
  const onChanged = storage.onChanged.addListener.mock.calls[0][0];
  onChanged({ playerSettings: { newValue: { ...mocks.settings, detectStreams: false } } }, 'local');
  await vi.waitFor(() =>
    expect(action.setBadgeText).toHaveBeenLastCalledWith({ tabId: 20, text: '' }),
  );
});

describe('private stream detection', () => {
  it.each([false, true])(
    'detects private streams with history off, split context %s',
    async (split) => {
      mocks.settings.saveHistory = false;
      mocks.ext.extension.inIncognitoContext = split;
      await detect(10, true);
      expect(await message({ command: 'GET_DETECTED', tabId: 10 })).toMatchObject([
        { url: 'https://video.test/live.m3u8', type: 'hls' },
      ]);
      const onChanged = mocks.ext.storage.onChanged.addListener.mock.calls[0][0];
      onChanged({ playerSettings: { newValue: { ...mocks.settings } } }, 'local');
      expect(await getDetected(10)).toHaveLength(1);
      await detect(30, true, 'https://video.test/next.mpd');
      expect(await getDetected(30)).toMatchObject([{ type: 'dash' }]);
    },
  );

  it.each([false, true])('detects private requests with split context %s', async (split) => {
    mocks.ext.extension.inIncognitoContext = split;
    await detect(10, true);
    await detect(20, false, 'https://video.test/regular.mpd');
    expect(await message({ command: 'GET_DETECTED', tabId: 10 })).toMatchObject([
      { url: 'https://video.test/live.m3u8', type: 'hls' },
    ]);
    expect(await getDetected(20)).toMatchObject([
      { url: 'https://video.test/regular.mpd', type: 'dash' },
    ]);
    expect(mocks.ext.action.setBadgeText).toHaveBeenCalledWith({ tabId: 10, text: '1' });
  });

  it('counts a master and its detected rendition as one toolbar item', async () => {
    const url = 'https://video.test/live.m3u8';
    const track = 'https://video.test/audio.m3u8';
    mocks.session['detected:20'] = [
      {
        url,
        type: 'hls',
        headers: {},
        seenAt: 1,
        playlist: { kind: 'master', renditions: [{ key: track, kind: 'audio', label: 'English' }] },
      },
    ];
    const onRequest = mocks.ext.webRequest.onBeforeSendHeaders.addListener.mock.calls[0][0];
    onRequest({ tabId: 20, url: track, initiator: 'https://site.test' });
    await vi.waitFor(async () => expect(await getDetected(20)).toHaveLength(2));
    expect(mocks.ext.action.setBadgeText).toHaveBeenLastCalledWith({ tabId: 20, text: '1' });
  });

  it('clears private detections on navigation and tab closure', async () => {
    await detect(10, true);
    const onCommitted = mocks.ext.webNavigation.onCommitted.addListener.mock.calls[0][0];
    onCommitted({ tabId: 10, frameId: 0 });
    expect(await getDetected(10)).toEqual([]);
    await detect(10, true);
    const onRemoved = mocks.ext.tabs.onRemoved.addListener.mock.calls[0][0];
    onRemoved(10);
    expect(await getDetected(10)).toEqual([]);
    expect(mocks.session['detected:10']).toBeUndefined();
  });

  it('does not probe private playlists from a shared regular background', async () => {
    mocks.settings.inspectHlsPlaylists = true;
    await detect(10, true);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('can inspect private playlists from an isolated private background', async () => {
    mocks.settings.inspectHlsPlaylists = true;
    mocks.ext.extension.inIncognitoContext = true;
    await detect(10, true);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  });

  it('still inspects regular playlists in spanning mode', async () => {
    mocks.settings.inspectHlsPlaylists = true;
    await detect(20, false);
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  });

  it.each([false, true])(
    'opens detected streams in their private window, fallback %s',
    async (fallback) => {
      await detect(10, true);
      if (fallback)
        mocks.ext.tabs.create.mockRejectedValueOnce(new Error('Unsupported openerTabId'));
      expect(
        await message({ command: 'PLAY_STREAM', tabId: 10, url: 'https://video.test/live.m3u8' }),
      ).toEqual({ success: true });
      expect(mocks.ext.tabs.create).toHaveBeenLastCalledWith({
        url: 'about:blank',
        index: 3,
        windowId: 9,
        ...(fallback ? {} : { openerTabId: 10 }),
      });
      expect(mocks.ext.tabs.update).toHaveBeenCalledWith(100, {
        url: 'chrome-extension://test/player.html#https://video.test/live.m3u8',
      });
    },
  );
});

it('lists direct media once, ignores fetched segments and opens the signed file URL', async () => {
  mocks.settings.inspectHlsPlaylists = true;
  const [onRequest] = mocks.ext.webRequest.onBeforeSendHeaders.addListener.mock.calls[0];
  const url = 'https://video.test/movie.mp4?signature=a%20b';
  const request = { tabId: 20, initiator: 'https://site.test', type: 'media', url };
  onRequest({ ...request, type: 'xmlhttprequest', url: 'https://video.test/init.mp4' });
  onRequest(request);
  onRequest(request);
  await vi.waitFor(async () => expect(await getDetected(20)).toMatchObject([{ type: 'mp4', url }]));
  expect(fetch).not.toHaveBeenCalled();
  expect(await message({ command: 'PLAY_STREAM', tabId: 20, url })).toEqual({ success: true });
  expect(mocks.ext.tabs.update).toHaveBeenCalledWith(100, {
    url: `chrome-extension://test/player.html#${url}`,
  });
});

it('starts the first review waiting period on install and leaves it alone on update', () => {
  const [onInstalled] = mocks.ext.runtime.onInstalled.addListener.mock.calls[0];
  onInstalled({ reason: 'install' });
  expect(mocks.ext.storage.local.set).toHaveBeenCalledWith({ firstReviewAt: expect.any(Number) });
  onInstalled({ reason: 'update', previousVersion: '2.1.0' });
  expect(mocks.ext.storage.local.set).toHaveBeenCalledTimes(1);
});

it('opens feature updates in a background tab and stays quiet for patches', () => {
  const [onInstalled] = mocks.ext.runtime.onInstalled.addListener.mock.calls[0];
  onInstalled({ reason: 'update', previousVersion: '2.2.0' });
  expect(mocks.ext.tabs.create).not.toHaveBeenCalled();
  onInstalled({ reason: 'update', previousVersion: '2.1.3' });
  expect(mocks.ext.tabs.create).toHaveBeenCalledExactlyOnceWith({
    url: 'https://extension.bishalbabudahal.com.np/?from=2.1.3#whats-new',
    active: false,
  });
});

it('opens the quick start with the version after installation', () => {
  const [onInstalled] = mocks.ext.runtime.onInstalled.addListener.mock.calls[0];
  onInstalled({ reason: 'install' });
  expect(mocks.ext.tabs.create).toHaveBeenCalledExactlyOnceWith({
    url: 'https://extension.bishalbabudahal.com.np/docs?installed=2.2.0',
  });
});

describe('opening stream links', () => {
  const { updateDynamicRules } = mocks.ext.declarativeNetRequest;
  const redirectRule = expect.objectContaining({ id: 1 });

  it('turns the redirect off and on with the setting', async () => {
    const [onChanged] = mocks.ext.storage.onChanged.addListener.mock.calls.at(-1)!;
    const expectRedirect = (addRules: unknown[]) =>
      vi.waitFor(() =>
        expect(updateDynamicRules).toHaveBeenCalledWith({ removeRuleIds: [1], addRules }),
      );
    await expectRedirect([redirectRule]);

    for (const enabled of [false, true]) {
      updateDynamicRules.mockClear();
      mocks.settings.openStreamLinks = enabled;
      onChanged({ playerSettings: {} }, 'local');
      await expectRedirect(enabled ? [redirectRule] : []);
    }
  });

  it('follows the setting when redirect rules are unavailable', async () => {
    vi.resetModules();
    updateDynamicRules.mockRejectedValueOnce(new Error('No rules'));
    await import('../../src/background/index');
    const { addListener } = mocks.ext.webNavigation.onBeforeNavigate;
    await vi.waitFor(() => expect(addListener).toHaveBeenCalledOnce());
    const [onBeforeNavigate] = addListener.mock.calls[0];
    const navigation = { frameId: 0, tabId: 5, url: 'https://video.test/a.m3u8' };

    mocks.settings.openStreamLinks = false;
    await onBeforeNavigate(navigation);
    expect(mocks.ext.tabs.update).not.toHaveBeenCalled();

    mocks.settings.openStreamLinks = true;
    await onBeforeNavigate(navigation);
    expect(mocks.ext.tabs.update).toHaveBeenCalledExactlyOnceWith(5, {
      url: 'chrome-extension://test/player.html#https://video.test/a.m3u8',
    });
  });
});

it('sets an uninstall page that receives only the version', () => {
  expect(mocks.ext.runtime.setUninstallURL).toHaveBeenCalledExactlyOnceWith(
    'https://extension.bishalbabudahal.com.np/uninstalled?v=2.2.0',
  );
});
