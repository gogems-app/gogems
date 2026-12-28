import {
  NATIVE_HOST_NAME,
  PROTOCOL_VERSION,
  WS_PORT_END,
  WS_PORT_START,
  type ClientMessage,
  type ServerMessage,
} from './protocol';
import { extApi, TARGET_BROWSER } from './adapter';

export interface TransportCallbacks {
  onOpen: () => void;
  onMessage: (msg: ServerMessage) => void;
  onClose: (reason: string) => void;
}

/**
 * 统一传输层（FR-02 / 8.2）：
 * - Chromium：WebSocket 探测 127.0.0.1:47321..47330 + 20 秒心跳保活（M0 V07 已验证零断连）
 * - Firefox：Native Messaging (`runtime.connectNative('com.gogems.bridge')`) + 20 秒心跳
 */
export class DesktopTransport {
  private ws: WebSocket | null = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private nativePort: any = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private connected = false;
  private connecting = false;

  constructor(private readonly callbacks: TransportCallbacks) {}

  isConnected(): boolean {
    return this.connected;
  }

  async connect(): Promise<void> {
    if (this.connected || this.connecting) return;
    this.connecting = true;

    try {
      if (TARGET_BROWSER === 'firefox') {
        this.connectNative();
      } else {
        await this.connectWebSocket();
      }
    } finally {
      this.connecting = false;
    }
  }

  disconnect(): void {
    this.stopHeartbeat();
    this.connected = false;
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    if (this.nativePort) {
      try {
        this.nativePort.disconnect();
      } catch {
        // ignore
      }
      this.nativePort = null;
    }
  }

  send(msg: ClientMessage): boolean {
    if (!this.connected) return false;
    try {
      if (TARGET_BROWSER === 'firefox') {
        if (!this.nativePort) return false;
        this.nativePort.postMessage(msg);
        return true;
      }
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
      this.ws.send(JSON.stringify(msg));
      return true;
    } catch {
      return false;
    }
  }

  private connectNative(): void {
    try {
      const port = extApi.runtime.connectNative(NATIVE_HOST_NAME);
      this.nativePort = port;
      this.connected = true;

      port.onMessage.addListener((msg: ServerMessage) => {
        if (this.nativePort !== port) return;
        this.callbacks.onMessage(msg);
      });
      port.onDisconnect.addListener(() => {
        if (this.nativePort !== port) return;
        const err = extApi.runtime.lastError?.message ?? 'Native Messaging 通道已断开';
        this.stopHeartbeat();
        this.connected = false;
        this.nativePort = null;
        this.callbacks.onClose(err);
      });

      this.startHeartbeat();
      this.callbacks.onOpen();
    } catch (e) {
      this.connected = false;
      this.callbacks.onClose(String(e));
    }
  }

  private async connectWebSocket(): Promise<void> {
    for (let port = WS_PORT_START; port <= WS_PORT_END; port++) {
      const ok = await this.tryWsPort(port);
      if (ok) return;
    }
    this.callbacks.onClose('未检测到运行中的 Gogems 桌面端（端口 47321-47330）');
  }

  private tryWsPort(port: number): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false;
      const ws = new WebSocket(`ws://127.0.0.1:${port}`);
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          try {
            ws.close();
          } catch {
            // ignore
          }
          resolve(false);
        }
      }, 1500);

      ws.onopen = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        this.ws = ws;
        this.connected = true;
        this.startHeartbeat();
        this.callbacks.onOpen();
        resolve(true);
      };

      ws.onmessage = (ev) => {
        if (this.ws !== ws) return;
        try {
          const parsed = JSON.parse(String(ev.data)) as ServerMessage;
          this.callbacks.onMessage(parsed);
        } catch {
          // ignore bad frame
        }
      };

      ws.onerror = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(false);
        }
      };

      ws.onclose = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(false);
        } else if (this.ws === ws) {
          this.stopHeartbeat();
          this.connected = false;
          this.ws = null;
          this.callbacks.onClose('与 Gogems 桌面端的连接已断开');
        }
      };
    });
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      this.send({ type: 'ping', v: PROTOCOL_VERSION, ts: Date.now() });
    }, 20_000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }
}
