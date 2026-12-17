import { describe, expect, it } from "vitest";
import { DISMISS_DAYS, detectInstallPlatform, shouldShowInstall } from "@/lib/pwa/install";

const IPHONE_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";
const IPHONE_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1";
const IPHONE_INSTAGRAM =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0";
const IPAD_AS_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 15; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

const env = (userAgent: string, o: Partial<Parameters<typeof detectInstallPlatform>[0]> = {}) => ({
  userAgent,
  standalone: false,
  hasPrompt: false,
  ...o,
});

describe("instalação na tela de início", () => {
  it("detecta cada plataforma", () => {
    expect(detectInstallPlatform(env(IPHONE_SAFARI))).toBe("ios-safari");
    expect(detectInstallPlatform(env(IPHONE_CHROME))).toBe("ios-outro");
    expect(detectInstallPlatform(env(IPHONE_INSTAGRAM))).toBe("ios-outro");
    expect(detectInstallPlatform(env(IPAD_AS_MAC, { maxTouchPoints: 5 }))).toBe("ios-safari");
    expect(detectInstallPlatform(env(IPAD_AS_MAC, { maxTouchPoints: 0 }))).toBe("indisponivel");
    expect(detectInstallPlatform(env(ANDROID_CHROME, { hasPrompt: true }))).toBe("prompt");
    expect(detectInstallPlatform(env(ANDROID_CHROME))).toBe("indisponivel");
  });

  it("não oferece instalação quando já está instalado", () => {
    expect(detectInstallPlatform(env(IPHONE_SAFARI, { iosStandalone: true }))).toBe("instalado");
    expect(detectInstallPlatform(env(ANDROID_CHROME, { standalone: true, hasPrompt: true }))).toBe("instalado");
    expect(shouldShowInstall("instalado", null)).toBe(false);
  });

  it("respeita o 'Agora não' por alguns dias", () => {
    const now = new Date("2026-12-17T12:00:00Z");
    expect(shouldShowInstall("ios-safari", null, now)).toBe(true);
    expect(shouldShowInstall("ios-safari", "2026-12-16T12:00:00Z", now)).toBe(false);
    const old = new Date(now.getTime() - (DISMISS_DAYS + 1) * 86_400_000).toISOString();
    expect(shouldShowInstall("prompt", old, now)).toBe(true);
    expect(shouldShowInstall("indisponivel", null, now)).toBe(false);
  });
});
