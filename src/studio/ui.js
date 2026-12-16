import {
  CHARACTER_APPEARANCE_DEFAULTS,
  HAIR_STYLES,
  MANNEQUIN_DEFAULTS,
  MANNEQUIN_JOINTS,
  OUTFIT_PRESETS,
} from './character.js';

const SETTINGS_STORAGE_KEY = 'studio_mannequin_settings';
const APPEARANCE_STORAGE_KEY = 'studio_character_appearance';

const VIEW_LABELS = Object.freeze({
  front: 'ด้านหน้า',
  back: 'ด้านหลัง',
  left: 'ด้านซ้าย',
  right: 'ด้านขวา',
  top: 'มุมบน',
  reset: 'รีเซ็ต',
});

function loadJsonStorage(key) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function saveJsonStorage(key, value) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage errors
  }
}

function loadSavedSettings() {
  return loadJsonStorage(SETTINGS_STORAGE_KEY);
}

function saveSettings(state) {
  saveJsonStorage(SETTINGS_STORAGE_KEY, state);
}

export function mountStudioUI({ sceneApi, viewButtons, activeViewLabelEl, panelEls }) {
  const buttons = Array.from(viewButtons || []);
  const cleanups = [];

  const syncButtons = (activePreset) => {
    for (const btn of buttons) {
      const view = btn.dataset.view || '';
      const isActive = view === activePreset;
      btn.classList.toggle('is-active', isActive);
      btn.setAttribute('aria-pressed', String(isActive));
    }
    if (activeViewLabelEl) {
      activeViewLabelEl.textContent = VIEW_LABELS[activePreset] || VIEW_LABELS.reset;
    }
  };

  const handleViewClick = (event) => {
    const btn = event.currentTarget;
    const view = btn?.dataset?.view;
    if (!view) return;
    sceneApi.setCameraPreset(view);
    syncButtons(view);
  };

  for (const btn of buttons) {
    btn.addEventListener('click', handleViewClick);
    cleanups.push(() => btn.removeEventListener('click', handleViewClick));
  }

  const handleKeyDown = (event) => {
    const tag = event.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (event.metaKey || event.ctrlKey || event.altKey) return;

    const keyMap = {
      1: 'front',
      2: 'back',
      3: 'left',
      4: 'right',
      5: 'top',
      0: 'reset',
      r: 'reset',
      R: 'reset',
    };
    const preset = keyMap[event.key];
    if (!preset) return;
    event.preventDefault();
    sceneApi.setCameraPreset(preset);
    syncButtons(preset);
  };

  window.addEventListener('keydown', handleKeyDown);
  cleanups.push(() => window.removeEventListener('keydown', handleKeyDown));
  syncButtons(sceneApi.getCurrentPreset?.() || 'reset');

  // Side Panel: proportions, skeleton, height marker, joint bend tester
  const {
    heightSlider,
    heightValueEl,
    shoulderSlider,
    shoulderValueEl,
    thicknessSlider,
    thicknessValueEl,
    armSlider,
    armValueEl,
    legSlider,
    legValueEl,
    skeletonToggleBtn,
    heightMarkerToggleBtn,
    jointSelect,
    rotXSlider,
    rotXValueEl,
    rotYSlider,
    rotYValueEl,
    rotZSlider,
    rotZValueEl,
    resetPoseBtn,
    resetPropsBtn,
    outfitPresetListEl,
    hairStyleListEl,
    colorSkinInput,
    colorHairInput,
    colorShirtInput,
    colorWaistcoatInput,
    colorBowTieInput,
    colorTrousersInput,
    colorShoesInput,
    resetAppearanceBtn,
    hudStatsEl,
    viewportEl,
    glbFileInput,
    glbPickBtn,
    glbErrorEl,
    glbReportCard,
    glbFileNameEl,
    glbFileSizeEl,
    glbBudgetBadgeEl,
    glbRigStatusEl,
    glbTrisEl,
    glbRawHeightEl,
    glbMeshMatEl,
    glbTexBoneEl,
    glbAutoScaleToggle,
    glbAnimRow,
    glbAnimSelect,
    glbAnimPlayBtn,
    glbBoneListEl,
    clearGlbBtn,
  } = panelEls || {};

  const savedAppearance = loadJsonStorage(APPEARANCE_STORAGE_KEY);
  let appearance = {
    ...CHARACTER_APPEARANCE_DEFAULTS,
    ...(savedAppearance || {}),
  };

  const presetButtons = [];
  const hairButtons = [];
  const colorInputs = [
    [colorSkinInput, 'skinColor'],
    [colorHairInput, 'hairColor'],
    [colorShirtInput, 'shirtColor'],
    [colorWaistcoatInput, 'waistcoatColor'],
    [colorBowTieInput, 'bowTieColor'],
    [colorTrousersInput, 'trousersColor'],
    [colorShoesInput, 'shoesColor'],
  ];

  const persistAppearance = () => {
    saveJsonStorage(APPEARANCE_STORAGE_KEY, sceneApi.mannequin.getAppearance());
  };

  const syncAppearanceUI = () => {
    const cur = sceneApi.mannequin.getAppearance();
    for (const btn of presetButtons) {
      const active = btn.dataset.preset === cur.preset;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const btn of hairButtons) {
      const active = btn.dataset.hairStyle === cur.hairStyle;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
    for (const [inputEl, key] of colorInputs) {
      if (inputEl && typeof cur[key] === 'string') {
        inputEl.value = cur[key];
      }
    }
  };

  if (outfitPresetListEl) {
    outfitPresetListEl.innerHTML = '';
    for (const preset of OUTFIT_PRESETS) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'studio-choice-btn';
      btn.dataset.preset = preset.id;
      btn.setAttribute('aria-pressed', 'false');

      const swatches = document.createElement('span');
      swatches.className = 'studio-preset-swatches';
      for (const hex of [preset.colors.waistcoatColor, preset.colors.shirtColor, preset.colors.bowTieColor]) {
        const sw = document.createElement('span');
        sw.className = 'studio-preset-swatch';
        sw.style.backgroundColor = hex;
        swatches.appendChild(sw);
      }

      const labelSpan = document.createElement('span');
      labelSpan.textContent = preset.label;
      btn.append(swatches, labelSpan);

      const onPresetClick = () => {
        appearance = sceneApi.mannequin.setAppearance({
          preset: preset.id,
          ...preset.colors,
        });
        syncAppearanceUI();
        persistAppearance();
      };
      btn.addEventListener('click', onPresetClick);
      cleanups.push(() => btn.removeEventListener('click', onPresetClick));
      outfitPresetListEl.appendChild(btn);
      presetButtons.push(btn);
    }
  }

  if (hairStyleListEl) {
    hairStyleListEl.innerHTML = '';
    for (const style of HAIR_STYLES) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'studio-choice-btn';
      btn.dataset.hairStyle = style.id;
      btn.textContent = style.label;
      btn.setAttribute('aria-pressed', 'false');

      const onHairClick = () => {
        appearance = sceneApi.mannequin.setAppearance({ hairStyle: style.id });
        syncAppearanceUI();
        persistAppearance();
      };
      btn.addEventListener('click', onHairClick);
      cleanups.push(() => btn.removeEventListener('click', onHairClick));
      hairStyleListEl.appendChild(btn);
      hairButtons.push(btn);
    }
  }

  for (const [inputEl, key] of colorInputs) {
    if (!inputEl) continue;
    const onColorInput = () => {
      const patch = { [key]: inputEl.value };
      if (key !== 'skinColor' && key !== 'hairColor') {
        patch.preset = '';
      }
      appearance = sceneApi.mannequin.setAppearance(patch);
      syncAppearanceUI();
      persistAppearance();
    };
    inputEl.addEventListener('input', onColorInput);
    cleanups.push(() => inputEl.removeEventListener('input', onColorInput));
  }

  if (resetAppearanceBtn) {
    const onResetAppearance = () => {
      appearance = sceneApi.mannequin.resetAppearance();
      syncAppearanceUI();
      persistAppearance();
    };
    resetAppearanceBtn.addEventListener('click', onResetAppearance);
    cleanups.push(() => resetAppearanceBtn.removeEventListener('click', onResetAppearance));
  }

  const saved = loadSavedSettings();
  let proportions = {
    ...MANNEQUIN_DEFAULTS,
    ...(saved?.proportions || {}),
  };
  let showSkeleton = Boolean(saved?.showSkeleton);
  let selectedJoint =
    saved?.selectedJoint && MANNEQUIN_JOINTS.some((j) => j.name === saved.selectedJoint)
      ? saved.selectedJoint
      : 'LeftForeArm';

  // Height marker always starts hidden by default
  sceneApi.setHeightMarkerVisible(false);

  const persistAll = () => {
    saveSettings({
      proportions: sceneApi.mannequin.getProportions(),
      showSkeleton: sceneApi.mannequin.isSkeletonVisible(),
      selectedJoint,
      pose: sceneApi.mannequin.getPoseMap(),
    });
  };

  const syncProportionInputs = (metrics) => {
    const p = sceneApi.mannequin.getProportions();
    if (heightSlider) heightSlider.value = String(p.heightCm);
    if (heightValueEl) heightValueEl.textContent = `${Math.round(p.heightCm)} ซม.`;

    if (shoulderSlider) shoulderSlider.value = String(Math.round(p.shoulderWidth * 100));
    if (shoulderValueEl) shoulderValueEl.textContent = `${Math.round(p.shoulderWidth * 100)}%`;

    if (thicknessSlider) thicknessSlider.value = String(Math.round(p.bodyThickness * 100));
    if (thicknessValueEl) thicknessValueEl.textContent = `${Math.round(p.bodyThickness * 100)}%`;

    if (armSlider) armSlider.value = String(Math.round(p.armLength * 100));
    if (armValueEl) armValueEl.textContent = `${Math.round(p.armLength * 100)}%`;

    if (legSlider) legSlider.value = String(Math.round(p.legLength * 100));
    if (legValueEl) legValueEl.textContent = `${Math.round(p.legLength * 100)}%`;

    if (hudStatsEl && metrics && !sceneApi.glb?.hasCustomModel()) {
      hudStatsEl.textContent = `สูง ${metrics.totalHeightUnits.toFixed(2)} หน่วย (${metrics.totalHeightCm} ซม.) · พื้น y = -4.85 · A-Pose`;
    }
  };

  const syncToggleButtons = () => {
    const skelOn = sceneApi.mannequin.isSkeletonVisible();
    if (skeletonToggleBtn) {
      skeletonToggleBtn.classList.toggle('is-active', skelOn);
      skeletonToggleBtn.setAttribute('aria-pressed', String(skelOn));
      skeletonToggleBtn.textContent = skelOn ? 'ซ่อนโครงกระดูก (Skeleton)' : 'แสดงโครงกระดูก (Skeleton)';
    }

    const markerOn = sceneApi.isHeightMarkerVisible();
    if (heightMarkerToggleBtn) {
      heightMarkerToggleBtn.classList.toggle('is-active', markerOn);
      heightMarkerToggleBtn.setAttribute('aria-pressed', String(markerOn));
      heightMarkerToggleBtn.textContent = markerOn
        ? 'ซ่อนหลักวัดความสูง 175 ซม.'
        : 'แสดงหลักวัดความสูง 175 ซม.';
    }
  };

  const syncJointSliders = () => {
    const rot = sceneApi.mannequin.getJointRotation(selectedJoint);
    if (rotXSlider) rotXSlider.value = String(Math.round(rot.xDeg));
    if (rotXValueEl) rotXValueEl.textContent = `${Math.round(rot.xDeg)}°`;
    if (rotYSlider) rotYSlider.value = String(Math.round(rot.yDeg));
    if (rotYValueEl) rotYValueEl.textContent = `${Math.round(rot.yDeg)}°`;
    if (rotZSlider) rotZSlider.value = String(Math.round(rot.zDeg));
    if (rotZValueEl) rotZValueEl.textContent = `${Math.round(rot.zDeg)}°`;
  };

  if (jointSelect) {
    jointSelect.innerHTML = '';
    for (const joint of MANNEQUIN_JOINTS) {
      const opt = document.createElement('option');
      opt.value = joint.name;
      opt.textContent = joint.label;
      jointSelect.appendChild(opt);
    }
    jointSelect.value = selectedJoint;
    const onJointChange = () => {
      selectedJoint = jointSelect.value;
      syncJointSliders();
      persistAll();
    };
    jointSelect.addEventListener('change', onJointChange);
    cleanups.push(() => jointSelect.removeEventListener('change', onJointChange));
  }

  const bindProportionSlider = (slider, key, transformFn) => {
    if (!slider) return;
    const onInput = () => {
      proportions = {
        ...sceneApi.mannequin.getProportions(),
        [key]: transformFn(Number(slider.value)),
      };
      const metrics = sceneApi.mannequin.setProportions(proportions);
      syncProportionInputs(metrics);
      persistAll();
    };
    slider.addEventListener('input', onInput);
    cleanups.push(() => slider.removeEventListener('input', onInput));
  };

  bindProportionSlider(heightSlider, 'heightCm', (v) => v);
  bindProportionSlider(shoulderSlider, 'shoulderWidth', (v) => v / 100);
  bindProportionSlider(thicknessSlider, 'bodyThickness', (v) => v / 100);
  bindProportionSlider(armSlider, 'armLength', (v) => v / 100);
  bindProportionSlider(legSlider, 'legLength', (v) => v / 100);

  const onRotInput = () => {
    sceneApi.mannequin.setJointRotation(selectedJoint, {
      xDeg: Number(rotXSlider?.value || 0),
      yDeg: Number(rotYSlider?.value || 0),
      zDeg: Number(rotZSlider?.value || 0),
    });
    syncJointSliders();
    persistAll();
  };

  for (const s of [rotXSlider, rotYSlider, rotZSlider]) {
    if (!s) continue;
    s.addEventListener('input', onRotInput);
    cleanups.push(() => s.removeEventListener('input', onRotInput));
  }

  if (skeletonToggleBtn) {
    const onToggleSkeleton = () => {
      sceneApi.mannequin.setSkeletonVisible(!sceneApi.mannequin.isSkeletonVisible());
      syncToggleButtons();
      persistAll();
    };
    skeletonToggleBtn.addEventListener('click', onToggleSkeleton);
    cleanups.push(() => skeletonToggleBtn.removeEventListener('click', onToggleSkeleton));
  }

  if (heightMarkerToggleBtn) {
    const onToggleMarker = () => {
      sceneApi.setHeightMarkerVisible(!sceneApi.isHeightMarkerVisible());
      syncToggleButtons();
    };
    heightMarkerToggleBtn.addEventListener('click', onToggleMarker);
    cleanups.push(() => heightMarkerToggleBtn.removeEventListener('click', onToggleMarker));
  }

  if (resetPoseBtn) {
    const onResetPose = () => {
      sceneApi.mannequin.resetPose();
      syncJointSliders();
      persistAll();
    };
    resetPoseBtn.addEventListener('click', onResetPose);
    cleanups.push(() => resetPoseBtn.removeEventListener('click', onResetPose));
  }

  if (resetPropsBtn) {
    const onResetProps = () => {
      const metrics = sceneApi.mannequin.resetProportions();
      proportions = sceneApi.mannequin.getProportions();
      syncProportionInputs(metrics);
      persistAll();
    };
    resetPropsBtn.addEventListener('click', onResetProps);
    cleanups.push(() => resetPropsBtn.removeEventListener('click', onResetProps));
  }

  // GLB upload & inspector controls
  const renderGlbReport = (report) => {
    if (!glbReportCard) return;
    if (!report) {
      glbReportCard.hidden = true;
      const p = sceneApi.mannequin.getProportions();
      const hUnits = (p.heightCm / 175) * 9.8;
      if (hudStatsEl) {
        hudStatsEl.textContent = `สูง ${hUnits.toFixed(2)} หน่วย (${Math.round(p.heightCm)} ซม.) · พื้น y = -4.85 · A-Pose`;
      }
      return;
    }

    glbReportCard.hidden = false;
    if (glbFileNameEl) glbFileNameEl.textContent = report.fileName;
    if (glbFileSizeEl) glbFileSizeEl.textContent = report.fileSizeLabel;

    if (glbBudgetBadgeEl) {
      glbBudgetBadgeEl.className = `studio-glb-badge is-${report.budget.level}`;
      glbBudgetBadgeEl.textContent = report.budget.label;
    }
    if (glbRigStatusEl) {
      glbRigStatusEl.className = `studio-glb-badge ${report.hasMixamoRig ? 'is-good' : report.hasBones ? 'is-warn' : 'is-heavy'}`;
      glbRigStatusEl.textContent = report.rigStatusLabel;
    }
    if (glbTrisEl) glbTrisEl.textContent = report.triangleCount.toLocaleString('en-US');
    if (glbRawHeightEl) {
      glbRawHeightEl.textContent = `${report.rawSize.y.toFixed(2)}u (×${report.recommendedScaleTo175Cm.toFixed(2)})`;
    }
    if (glbMeshMatEl) glbMeshMatEl.textContent = `${report.meshCount} / ${report.materialCount}`;
    if (glbTexBoneEl) {
      const texInfo = report.maxTexturePx > 0 ? `${report.textureCount} (${report.maxTexturePx}px)` : `${report.textureCount}`;
      glbTexBoneEl.textContent = `${texInfo} / ${report.boneCount} ข้อ`;
    }

    if (glbAutoScaleToggle) {
      glbAutoScaleToggle.checked = sceneApi.glb.isAutoScale();
    }

    if (glbAnimRow && glbAnimSelect && glbAnimPlayBtn) {
      if (report.animationCount > 0) {
        glbAnimRow.hidden = false;
        glbAnimSelect.innerHTML = '';
        report.animationNames.forEach((name, idx) => {
          const opt = document.createElement('option');
          opt.value = String(idx);
          opt.textContent = name;
          glbAnimSelect.appendChild(opt);
        });
        glbAnimSelect.value = String(sceneApi.glb.getAnimationIndex());
        glbAnimPlayBtn.textContent = sceneApi.glb.isAnimationPlaying() ? 'หยุด' : 'เล่น';
      } else {
        glbAnimRow.hidden = true;
      }
    }

    if (glbBoneListEl) {
      if (report.boneCount > 0) {
        glbBoneListEl.hidden = false;
        const preview = report.boneNames.slice(0, 24).join(', ');
        const suffix = report.boneNames.length > 24 ? ` ... (+${report.boneNames.length - 24})` : '';
        glbBoneListEl.textContent = `รายชื่อกระดูก: ${preview}${suffix}`;
      } else {
        glbBoneListEl.hidden = true;
      }
    }

    if (hudStatsEl) {
      const shownHeight = sceneApi.glb.isAutoScale() ? 9.8 : report.rawSize.y;
      hudStatsEl.textContent = `GLB: ${report.fileName} · ${report.triangleCount.toLocaleString('en-US')} tris · สูง ${shownHeight.toFixed(2)}u`;
    }
  };

  const handleGlbFile = async (file) => {
    if (!file || !sceneApi.glb) return;
    if (glbErrorEl) {
      glbErrorEl.hidden = true;
      glbErrorEl.textContent = '';
    }
    if (glbPickBtn) {
      glbPickBtn.querySelector('strong').textContent = 'กำลังโหลดไฟล์...';
    }
    try {
      const report = await sceneApi.glb.loadFile(file);
      renderGlbReport(report);
    } catch (err) {
      if (glbErrorEl) {
        glbErrorEl.hidden = false;
        glbErrorEl.textContent =
          err instanceof Error
            ? `เปิดไฟล์ไม่สำเร็จ: ${err.message}`
            : 'เปิดไฟล์ไม่สำเร็จ กรุณาตรวจสอบว่าเป็นไฟล์ .glb หรือ .gltf แบบฝังข้อมูลครบถ้วน';
      }
    } finally {
      if (glbPickBtn) {
        glbPickBtn.querySelector('strong').textContent = 'เลือกไฟล์ .GLB / .GLTF จากเครื่อง';
      }
      if (glbFileInput) {
        glbFileInput.value = '';
      }
    }
  };

  if (glbPickBtn && glbFileInput) {
    const onPickClick = () => glbFileInput.click();
    const onFileChange = () => {
      const file = glbFileInput.files?.[0];
      if (file) void handleGlbFile(file);
    };
    glbPickBtn.addEventListener('click', onPickClick);
    glbFileInput.addEventListener('change', onFileChange);
    cleanups.push(() => {
      glbPickBtn.removeEventListener('click', onPickClick);
      glbFileInput.removeEventListener('change', onFileChange);
    });
  }

  for (const dropTarget of [glbPickBtn, viewportEl].filter(Boolean)) {
    const onDragOver = (e) => {
      e.preventDefault();
      glbPickBtn?.classList.add('is-dragover');
    };
    const onDragLeave = () => {
      glbPickBtn?.classList.remove('is-dragover');
    };
    const onDrop = (e) => {
      e.preventDefault();
      glbPickBtn?.classList.remove('is-dragover');
      const file = e.dataTransfer?.files?.[0];
      if (file) void handleGlbFile(file);
    };
    dropTarget.addEventListener('dragover', onDragOver);
    dropTarget.addEventListener('dragleave', onDragLeave);
    dropTarget.addEventListener('drop', onDrop);
    cleanups.push(() => {
      dropTarget.removeEventListener('dragover', onDragOver);
      dropTarget.removeEventListener('dragleave', onDragLeave);
      dropTarget.removeEventListener('drop', onDrop);
    });
  }

  if (glbAutoScaleToggle) {
    const onAutoScaleChange = () => {
      sceneApi.glb?.setAutoScale(glbAutoScaleToggle.checked);
      renderGlbReport(sceneApi.glb?.getReport());
    };
    glbAutoScaleToggle.addEventListener('change', onAutoScaleChange);
    cleanups.push(() => glbAutoScaleToggle.removeEventListener('change', onAutoScaleChange));
  }

  if (glbAnimSelect) {
    const onAnimSelect = () => {
      sceneApi.glb?.setAnimationIndex(Number(glbAnimSelect.value));
    };
    glbAnimSelect.addEventListener('change', onAnimSelect);
    cleanups.push(() => glbAnimSelect.removeEventListener('change', onAnimSelect));
  }

  if (glbAnimPlayBtn) {
    const onAnimToggle = () => {
      const nextPlaying = !sceneApi.glb?.isAnimationPlaying();
      sceneApi.glb?.setAnimationPlaying(nextPlaying);
      glbAnimPlayBtn.textContent = nextPlaying ? 'หยุด' : 'เล่น';
    };
    glbAnimPlayBtn.addEventListener('click', onAnimToggle);
    cleanups.push(() => glbAnimPlayBtn.removeEventListener('click', onAnimToggle));
  }

  if (clearGlbBtn) {
    const onClearGlb = () => {
      sceneApi.glb?.clear();
      if (glbErrorEl) glbErrorEl.hidden = true;
      renderGlbReport(null);
    };
    clearGlbBtn.addEventListener('click', onClearGlb);
    cleanups.push(() => clearGlbBtn.removeEventListener('click', onClearGlb));
  }

  // Apply initial restored state
  sceneApi.mannequin.setAppearance(appearance);
  const initMetrics = sceneApi.mannequin.setProportions(proportions);
  if (saved?.pose) {
    sceneApi.mannequin.setPoseMap(saved.pose);
  }
  sceneApi.mannequin.setSkeletonVisible(showSkeleton);
  syncAppearanceUI();
  syncProportionInputs(initMetrics);
  syncToggleButtons();
  syncJointSliders();

  return {
    syncButtons,
    dispose() {
      cleanups.forEach((fn) => fn());
    },
  };
}
