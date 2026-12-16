import { createStudioScene } from './scene.js';
import { mountStudioUI } from './ui.js';

function bootStudio() {
  const container = document.getElementById('studioViewport');
  const fallbackEl = document.getElementById('studioWebglFallback');
  const fallbackReasonEl = document.getElementById('studioFallbackReason');
  const viewButtons = document.querySelectorAll('[data-view]');
  const activeViewLabelEl = document.getElementById('studioActiveViewLabel');

  const panelEls = {
    heightSlider: document.getElementById('studioHeightSlider'),
    heightValueEl: document.getElementById('studioHeightValue'),
    shoulderSlider: document.getElementById('studioShoulderSlider'),
    shoulderValueEl: document.getElementById('studioShoulderValue'),
    thicknessSlider: document.getElementById('studioThicknessSlider'),
    thicknessValueEl: document.getElementById('studioThicknessValue'),
    armSlider: document.getElementById('studioArmSlider'),
    armValueEl: document.getElementById('studioArmValue'),
    legSlider: document.getElementById('studioLegSlider'),
    legValueEl: document.getElementById('studioLegValue'),
    skeletonToggleBtn: document.getElementById('studioSkeletonToggle'),
    heightMarkerToggleBtn: document.getElementById('studioHeightMarkerToggle'),
    jointSelect: document.getElementById('studioJointSelect'),
    rotXSlider: document.getElementById('studioRotXSlider'),
    rotXValueEl: document.getElementById('studioRotXValue'),
    rotYSlider: document.getElementById('studioRotYSlider'),
    rotYValueEl: document.getElementById('studioRotYValue'),
    rotZSlider: document.getElementById('studioRotZSlider'),
    rotZValueEl: document.getElementById('studioRotZValue'),
    resetPoseBtn: document.getElementById('studioResetPoseBtn'),
    resetPropsBtn: document.getElementById('studioResetPropsBtn'),
    outfitPresetListEl: document.getElementById('studioOutfitPresetList'),
    hairStyleListEl: document.getElementById('studioHairStyleList'),
    colorSkinInput: document.getElementById('studioColorSkin'),
    colorHairInput: document.getElementById('studioColorHair'),
    colorShirtInput: document.getElementById('studioColorShirt'),
    colorWaistcoatInput: document.getElementById('studioColorWaistcoat'),
    colorBowTieInput: document.getElementById('studioColorBowTie'),
    colorTrousersInput: document.getElementById('studioColorTrousers'),
    colorShoesInput: document.getElementById('studioColorShoes'),
    resetAppearanceBtn: document.getElementById('studioResetAppearanceBtn'),
    hudStatsEl: document.getElementById('studioHudStats'),
    viewportEl: container,
    glbFileInput: document.getElementById('studioGlbFileInput'),
    glbPickBtn: document.getElementById('studioGlbPickBtn'),
    glbErrorEl: document.getElementById('studioGlbError'),
    glbReportCard: document.getElementById('studioGlbReportCard'),
    glbFileNameEl: document.getElementById('studioGlbFileName'),
    glbFileSizeEl: document.getElementById('studioGlbFileSize'),
    glbBudgetBadgeEl: document.getElementById('studioGlbBudgetBadge'),
    glbRigStatusEl: document.getElementById('studioGlbRigStatus'),
    glbTrisEl: document.getElementById('studioGlbTris'),
    glbRawHeightEl: document.getElementById('studioGlbRawHeight'),
    glbMeshMatEl: document.getElementById('studioGlbMeshMat'),
    glbTexBoneEl: document.getElementById('studioGlbTexBone'),
    glbAutoScaleToggle: document.getElementById('studioGlbAutoScaleToggle'),
    glbAnimRow: document.getElementById('studioGlbAnimRow'),
    glbAnimSelect: document.getElementById('studioGlbAnimSelect'),
    glbAnimPlayBtn: document.getElementById('studioGlbAnimPlayBtn'),
    glbBoneListEl: document.getElementById('studioGlbBoneList'),
    clearGlbBtn: document.getElementById('studioClearGlbBtn'),
  };

  let uiController = null;
  let sceneApi = null;

  try {
    sceneApi = createStudioScene({
      container,
      onPresetChange(presetKey) {
        uiController?.syncButtons(presetKey);
      },
    });
    uiController = mountStudioUI({
      sceneApi,
      viewButtons,
      activeViewLabelEl,
      panelEls,
    });
  } catch (err) {
    if (fallbackEl) {
      fallbackEl.hidden = false;
    }
    if (fallbackReasonEl) {
      fallbackReasonEl.textContent =
        err instanceof Error ? err.message : 'ไม่สามารถเปิดการแสดงผล WebGL 3 มิติได้';
    }
  }

  window.addEventListener('beforeunload', () => {
    uiController?.dispose();
    sceneApi?.dispose();
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootStudio, { once: true });
} else {
  bootStudio();
}
