export interface OrientationGuardInput {
  width: number;
  height: number;
  isCoarsePointer: boolean;
  isFullscreen?: boolean;
}

/**
 * Determines whether to show the "Please rotate to landscape" blocker overlay.
 * Enforced ONLY on touch/coarse-pointer devices held in portrait orientation.
 * Desktop browsers (fine pointer) and any landscape viewport stay unobstructed.
 */
export function shouldShowLandscapeRotateGuard(input: OrientationGuardInput): boolean {
  if (!input.isCoarsePointer) return false;
  const w = Number.isFinite(input.width) ? input.width : 0;
  const h = Number.isFinite(input.height) ? input.height : 0;
  if (w <= 0 || h <= 0) return false;
  return h > w;
}

/**
 * Detects compact mobile/handheld landscape viewports (e.g. 844x390, 915x412, 667x375)
 * where vertical height is tight and the 2-column split + compact modals apply.
 */
export function isCompactLandscapeViewport(width: number, height: number): boolean {
  const w = Number.isFinite(width) ? width : 0;
  const h = Number.isFinite(height) ? height : 0;
  if (w <= 0 || h <= 0) return false;
  return w > h && h <= 540;
}

export interface FullscreenOrientationState {
  isFullscreen: boolean;
  label: string;
  ariaLabel: string;
}

export function getFullscreenButtonState(isFullscreen: boolean): FullscreenOrientationState {
  return isFullscreen
    ? {
        isFullscreen: true,
        label: 'ออกเต็มจอ',
        ariaLabel: 'ออกจากโหมดเต็มจอแนวนอน',
      }
    : {
        isFullscreen: false,
        label: 'เต็มจอ',
        ariaLabel: 'เข้าสู่โหมดเต็มจอแนวนอน',
      };
}

export interface PortraitGuardMessage {
  headline: string;
  body: string;
  actionLabel: string;
  fallbackHint: string;
}

export function getPortraitGuardCopy(lockFailed = false): PortraitGuardMessage {
  return {
    headline: 'กรุณาหมุนเครื่องเป็นแนวนอน',
    body: 'Royal Snooker 3D ออกแบบให้เล่นในแนวนอนเท่านั้น เพื่อมุมมองโต๊ะ 3 มิติและการควบคุมด้วยนิ้วโป้งที่ถนัดที่สุด',
    actionLabel: 'เข้าสู่โหมดเต็มจอแนวนอน',
    fallbackHint: lockFailed
      ? 'เบราว์เซอร์รุ่นนี้ไม่อนุญาตให้หมุนจออัตโนมัติ กรุณาเปิดการหมุนจอแล้วตะแคงเครื่องเป็นแนวนอน'
      : 'แตะปุ่มด้านบน หรือหมุนโทรศัพท์เป็นแนวนอนเพื่อเริ่มเล่นทันที',
  };
}
