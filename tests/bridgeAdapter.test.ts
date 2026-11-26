import { describe, expect, it, vi } from 'vitest';
import {
  DeviceConnectType,
  DeviceInfo,
  DeviceModel,
  DeviceStatus,
  EventSourceType,
  ImageRawDataUpdateResult,
  MenuItemClickEvent,
  OsEventTypeList,
  StartUpPageCreateResult,
  Sys_ItemEvent,
  validateEvenHubPageContainer,
  type EvenHubEvent,
} from '@evenrealities/even_hub_sdk';
import { getFallbackSnapshot } from '../src/data/fallbackSnapshot';
import { buildDefaultActions } from '../src/state/actionLedger';
import { buildG2PagePayload } from '../src/even/pageBuilder';
import {
  EvenBridgeAdapter,
  mapEvenHubEventToGesture,
  type EvenBridgeLike,
} from '../src/even/bridgeAdapter';
import type { GestureEvent, PulseGlassState } from '../src/types/domain';

function makeState(): PulseGlassState {
  const snap = getFallbackSnapshot();
  return {
    screen: 'perp',
    selectedPerpIndex: 0,
    selectedMarketIndex: 0,
    selectedActionIndex: 0,
    selectedTelegramTemplate: 'digest',
    perps: snap.perps,
    markets: snap.markets,
    pinnedMarketIds: [],
    actions: buildDefaultActions(snap.perps, snap.markets),
    receipts: [],
    telegramHistory: [],
    feedStatus: 'live',
    feedUpdatedAt: snap.capturedAt,
    pendingConfirm: null,
    hudToast: null,
    lastGestureLabel: 'INIT',
    batteryPct: 90,
    inputOrigin: 'RING',
  };
}

describe('Even Hub SDK pageBuilder & bridgeAdapter', () => {
  it('builds a container layout that passes official validateEvenHubPageContainer()', () => {
    const payload = buildG2PagePayload(makeState());
    expect(payload.validation.valid).toBe(true);
    expect(validateEvenHubPageContainer(payload.startup).valid).toBe(true);
    expect(validateEvenHubPageContainer(payload.rebuild).valid).toBe(true);
    expect(payload.startup.containerTotalNum).toBe(4);
    expect(payload.startup.menuObject?.menuItems).toHaveLength(4);
    expect(Array.isArray(payload.imageUpdate.imageData)).toBe(true);
    expect((payload.imageUpdate.imageData as number[]).length).toBe(240 * 80);
  });

  it('calls real SDK bridge methods and maps onEvenHubEvent to gestures', async () => {
    let hubCallback: ((ev: EvenHubEvent) => void) | null = null;
    const mockBridge: EvenBridgeLike = {
      createStartUpPageContainer: vi.fn(async () => StartUpPageCreateResult.success),
      rebuildPageContainer: vi.fn(async () => true),
      textContainerUpgrade: vi.fn(async () => true),
      updateImageRawData: vi.fn(async () => ImageRawDataUpdateResult.success),
      onEvenHubEvent: vi.fn((cb) => {
        hubCallback = cb;
        return () => {};
      }),
      onDeviceStatusChanged: vi.fn(() => () => {}),
      onLaunchSource: vi.fn(() => () => {}),
      getDeviceInfo: vi.fn(async () =>
        new DeviceInfo({
          model: DeviceModel.G2,
          sn: 'G2-DEMO-01',
          status: new DeviceStatus({
            sn: 'G2-DEMO-01',
            connectType: DeviceConnectType.Connected,
            batteryLevel: 88,
          }),
        }),
      ),
    };

    const adapter = new EvenBridgeAdapter(mockBridge);
    const received: GestureEvent[] = [];
    adapter.onGesture((g) => received.push(g));

    const state = makeState();
    const snap = await adapter.init(state);

    expect(snap.mode).toBe('sdk');
    expect(snap.statusLabel).toBe('Even Hub SDK Bridge');
    expect(snap.batteryLevel).toBe(88);
    expect(mockBridge.createStartUpPageContainer).toHaveBeenCalledTimes(1);
    expect(mockBridge.updateImageRawData).toHaveBeenCalledTimes(1);

    await adapter.syncState({ ...state, selectedPerpIndex: 1 }, false);
    expect(mockBridge.textContainerUpgrade).toHaveBeenCalledTimes(3);

    await adapter.syncState({ ...state, screen: 'odds' }, true);
    expect(mockBridge.rebuildPageContainer).toHaveBeenCalledTimes(1);

    // Emit native Ring double-click & contextual menu click
    expect(hubCallback).not.toBeNull();
    hubCallback!({
      sysEvent: new Sys_ItemEvent({
        eventType: OsEventTypeList.DOUBLE_CLICK_EVENT,
        eventSource: EventSourceType.TOUCH_EVENT_FROM_RING,
      }),
    });
    hubCallback!({
      menuItemClickEvent: new MenuItemClickEvent({ itemID: 3 }),
    });

    expect(received).toHaveLength(2);
    expect(received[0].kind).toBe('DOUBLE_TAP');
    expect(received[0].origin).toBe('RING');
    expect(received[1].kind).toBe('MENU_ACTION');
    expect(received[1].menuItemId).toBe(3);

    adapter.dispose();
  });

  it('falls back honestly to Web G2 Emulator mode outside Even App WebView', async () => {
    const adapter = new EvenBridgeAdapter();
    const snap = await adapter.init(makeState());
    expect(snap.mode).toBe('emulator');
    expect(snap.statusLabel).toBe('Web G2 576×288 Emulator Mode');
    expect(snap.startupCreated).toBe(true);
    expect(snap.telemetry.length).toBeGreaterThanOrEqual(2);
  });

  it('maps OsEventTypeList scroll and long-press events accurately', () => {
    const up = mapEvenHubEventToGesture({
      sysEvent: new Sys_ItemEvent({
        eventType: OsEventTypeList.SCROLL_TOP_EVENT,
        eventSource: EventSourceType.TOUCH_EVENT_FROM_GLASSES_L,
      }),
    });
    expect(up?.kind).toBe('SWIPE_UP');
    expect(up?.origin).toBe('GLASSES_L');

    const hold = mapEvenHubEventToGesture({
      sysEvent: new Sys_ItemEvent({
        eventType: OsEventTypeList.LONG_PRESS_EVENT,
        eventSource: EventSourceType.TOUCH_EVENT_FROM_GLASSES_R,
      }),
    });
    expect(hold?.kind).toBe('LONG_PRESS');
    expect(hold?.origin).toBe('GLASSES_R');
  });
});
