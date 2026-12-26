import type { SnookerAudioEngine } from './snookerAudio';

interface SoundTestAction {
  label: string;
  trigger: (audio: SnookerAudioEngine) => void;
}

const SOUND_TEST_ACTIONS: SoundTestAction[] = [
  { label: 'ลูกชนเบา', trigger: (audio) => audio.playBallHit(1.5) },
  { label: 'ลูกชนกลาง', trigger: (audio) => audio.playBallHit(9) },
  { label: 'ลูกชนแรง', trigger: (audio) => audio.playBallHit(18) },
  {
    label: 'เบรกเปิดลูก (ชนแรง 8 ลูกใน 120 ms)',
    trigger: (audio) => {
      const count = 8;
      // 7 intervals across 120 ms -> ~17 ms apart (>= BALL_HIT_MIN_INTERVAL_MS = 16 ms)
      const stepMs = 120 / (count - 1);
      for (let i = 0; i < count; i++) {
        window.setTimeout(() => {
          audio.playBallHit(18);
        }, Math.round(i * stepMs));
      }
    },
  },
  { label: 'ชิ่งเบา', trigger: (audio) => audio.playCushionHit(2.2) },
  { label: 'ชิ่งแรง', trigger: (audio) => audio.playCushionHit(16) },
  { label: 'ไม้แทงเบา', trigger: (audio) => audio.playCueStrike(0.2) },
  { label: 'ไม้แทงแรง', trigger: (audio) => audio.playCueStrike(1.0) },
  { label: 'ลูกตกหลุมช้า', trigger: (audio) => audio.playPocketCapture(2.5) },
  { label: 'ลูกตกหลุมเร็ว', trigger: (audio) => audio.playPocketCapture(14) },
  { label: 'ฟาวล์', trigger: (audio) => audio.playFoulAlert() },
  { label: 'จบเฟรม', trigger: (audio) => audio.playFrameWin(false) },
  { label: 'ปรบมือ (คนดู)', trigger: (audio) => audio.playCrowdApplause(0.75) },
  { label: 'หือ / เกือบลงหลุม', trigger: (audio) => audio.playCrowdOoh(0.8) },
];

export function mountDevSoundPanel(audio: SnookerAudioEngine): void {
  if (typeof document === 'undefined') return;
  if (document.getElementById('devSoundPanelRoot')) return;

  const root = document.createElement('div');
  root.id = 'devSoundPanelRoot';
  root.style.position = 'fixed';
  root.style.right = '14px';
  root.style.bottom = '14px';
  root.style.zIndex = '9999';
  root.style.display = 'flex';
  root.style.flexDirection = 'column';
  root.style.alignItems = 'flex-end';
  root.style.gap = '8px';
  root.style.fontFamily = 'inherit';

  const panel = document.createElement('div');
  panel.id = 'devSoundPanel';
  panel.hidden = true;
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'แผงทดสอบเสียง (Dev)');
  panel.style.display = 'none';
  panel.style.flexDirection = 'column';
  panel.style.gap = '8px';
  panel.style.width = 'min(340px, calc(100vw - 28px))';
  panel.style.padding = '12px';
  panel.style.borderRadius = '12px';
  panel.style.background = 'rgba(22, 7, 10, 0.96)';
  panel.style.border = '1px solid rgba(212, 168, 79, 0.5)';
  panel.style.boxShadow = '0 14px 36px rgba(0, 0, 0, 0.65)';
  panel.style.color = '#f5ebd6';

  const header = document.createElement('div');
  header.style.display = 'flex';
  header.style.alignItems = 'center';
  header.style.justifyContent = 'space-between';
  header.style.gap = '8px';

  const title = document.createElement('strong');
  title.textContent = 'ทดสอบเสียง (Dev)';
  title.style.fontSize = '13px';
  title.style.color = '#fde68a';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.textContent = 'ปิด';
  closeBtn.style.padding = '3px 8px';
  closeBtn.style.borderRadius = '6px';
  closeBtn.style.border = '1px solid rgba(237, 227, 210, 0.28)';
  closeBtn.style.background = 'rgba(255, 255, 255, 0.08)';
  closeBtn.style.color = '#f5ebd6';
  closeBtn.style.fontSize = '11px';
  closeBtn.style.cursor = 'pointer';

  header.appendChild(title);
  header.appendChild(closeBtn);
  panel.appendChild(header);

  const grid = document.createElement('div');
  grid.style.display = 'grid';
  grid.style.gridTemplateColumns = 'repeat(2, minmax(0, 1fr))';
  grid.style.gap = '6px';

  for (const item of SOUND_TEST_ACTIONS) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = item.label;
    btn.style.padding = '8px 8px';
    btn.style.borderRadius = '8px';
    btn.style.border = '1px solid rgba(212, 168, 79, 0.34)';
    btn.style.background = 'rgba(255, 255, 255, 0.07)';
    btn.style.color = '#faf7f2';
    btn.style.fontSize = '12px';
    btn.style.fontWeight = '600';
    btn.style.lineHeight = '1.25';
    btn.style.textAlign = 'left';
    btn.style.cursor = 'pointer';
    if (item.label.includes('เบรกเปิดลูก')) {
      btn.style.gridColumn = '1 / -1';
    }
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      audio.unlock();
      item.trigger(audio);
    });
    grid.appendChild(btn);
  }
  panel.appendChild(grid);

  const toggleBtn = document.createElement('button');
  toggleBtn.type = 'button';
  toggleBtn.id = 'devSoundPanelToggle';
  toggleBtn.textContent = 'ทดสอบเสียง (Dev)';
  toggleBtn.setAttribute('aria-expanded', 'false');
  toggleBtn.style.padding = '7px 12px';
  toggleBtn.style.borderRadius = '999px';
  toggleBtn.style.border = '1px solid rgba(212, 168, 79, 0.58)';
  toggleBtn.style.background = 'rgba(38, 12, 16, 0.94)';
  toggleBtn.style.color = '#fde68a';
  toggleBtn.style.fontSize = '12px';
  toggleBtn.style.fontWeight = '700';
  toggleBtn.style.cursor = 'pointer';
  toggleBtn.style.boxShadow = '0 6px 20px rgba(0, 0, 0, 0.45)';

  const setOpen = (open: boolean) => {
    panel.hidden = !open;
    panel.style.display = open ? 'flex' : 'none';
    toggleBtn.setAttribute('aria-expanded', String(open));
  };

  toggleBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    audio.unlock();
    setOpen(Boolean(panel.hidden));
  });

  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    setOpen(false);
  });

  root.appendChild(panel);
  root.appendChild(toggleBtn);
  document.body.appendChild(root);
}
