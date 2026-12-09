# Physics & Multiplayer Context Bundle (`Snooker-God`)

> เอกสารนี้รวบรวมโค้ดจริงจากโปรเจกต์โดยไม่ย่อและไม่ตัดทอน สำหรับรีวิวปัญหา Multiplayer Physics Divergence

# ระดับ 1 (จำเป็น)

## 1.1 Game loop, WebGL flag, เวลา และ requestRender()
- ไฟล์: `index.html`
- บรรทัด: 4745-4805

```html
          { id: 'bottom-right', x: 5.2, z: 10.2, radius: 0.28, type: 'corner' },
        ],
        ballRadius: 0.1476,
      };

      // =========================================================================
      // 2. SOFTWARE WEBGL DETECTION & RENDERER SETUP
      // =========================================================================
      const container = document.getElementById('viewport');
      const fallbackEl = document.getElementById('webglFallback');
      const fallbackReasonEl = document.getElementById('fallbackReason');

      const isSoftwareGl = (() => {
        try {
          const probeCanvas = document.createElement('canvas');
          const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
          if (!gl) return true;
          const ext = gl.getExtension('WEBGL_debug_renderer_info');
          const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
          const gpu = String(gl.getParameter(param) || '');
          gl.getExtension('WEBGL_lose_context')?.loseContext();
          return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
        } catch {
          return true;
        }
      })();

      const isCompactViewport = () =>
        Math.min(window.innerWidth, window.innerHeight) < 768 ||
        (navigator.maxTouchPoints > 0 && window.innerWidth < 1024);

      function getTargetPixelRatio() {
        if (isSoftwareGl) return 1;
        return Math.min(window.devicePixelRatio || 1, isCompactViewport() ? 1.5 : 2);
      }

      let renderer;
      try {
        renderer = new THREE.WebGLRenderer({
          antialias: !isSoftwareGl,
          powerPreference: 'high-performance',
        });
      } catch (err) {
        fallbackReasonEl.textContent = String(err?.message || err);
        fallbackEl.classList.add('is-visible');
        throw err;
      }

      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.04;
      renderer.setPixelRatio(getTargetPixelRatio());
      renderer.shadowMap.enabled = !isSoftwareGl;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.setSize(
        container.clientWidth || window.innerWidth,
        container.clientHeight || window.innerHeight,
      );
      container.appendChild(renderer.domElement);

      renderer.domElement.addEventListener('webglcontextlost', (e) => {
```

## 1.1 (ต่อ) requestRender(), Fixed Timestep, Slow-Mo, Rolling Loop, Post-Shot Evaluation & state_sync
- ไฟล์: `index.html`
- บรรทัด: 10520-11180

```html
      const prevStepBallPos = new Map();
      let lastPhysicsAnyMoving = false;
      let frameId = 0;
      let renderBusy = false;
      let renderDirty = false;
      let renderTick = 0;
      let lastTime = performance.now();

      function afterDraw(cb) {
        const gl = renderer.getContext();
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
          if (state === gl.UNSIGNALED) {
            frameId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            const activeShot =
              potDemoActive ||
              draggingCueInD ||
              playPhase === 'shooting' ||
              playPhase === 'rolling' ||
              (isBotTurnActive() && botChoreo.phase !== 'idle');
            frameId = window.setTimeout(cb, activeShot ? 12 : 80);
          }
        };
        frameId = window.setTimeout(poll, 5);
      }

      function requestRender() {
        if (renderBusy) {
          renderDirty = true;
          return;
        }
        renderBusy = true;
        frameId = requestAnimationFrame((now) => {
          renderDirty = false;
          const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
          lastTime = now;

          // Pot Demo cue pullback choreography before strike
          if (potDemoActive && potDemoPhase === 'pullback') {
            potDemoTimer += dt;
            const t = Math.min(1, potDemoTimer / 0.48);
            const easePull = 1 - Math.pow(1 - t, 2);
            updateCueRigVisual(easePull * 0.92);
            if (t >= 1) {
              potDemoPhase = 'watch';
              document.body.dataset.potDemo = 'watch';
              pendingShotSpeed = 4.6;
              strikeStartOffset = 0.92;
              strikeTimer = 0;
              setPlayPhase('shooting');
            }
            renderDirty = true;
          }

          // Smooth AI aiming & cue stick pullback choreography
          if (
            isBotTurnActive() &&
            playPhase === 'aiming' &&
            botChoreo.phase !== 'idle' &&
            !profilePopoverOpen &&
            !spinOverlayOpen
          ) {
            if (botChoreo.phase === 'aiming') {
              botChoreo.timer += dt;
              const t = Math.min(1, botChoreo.timer / Math.max(0.08, botChoreo.aimDuration));
              const ease = 1 - Math.pow(1 - t, 3);
              aimAngle =
                botChoreo.startAngle +
                shortestAngleDelta(botChoreo.startAngle, botChoreo.targetAngle) * ease;
              updateCueRigVisual(0);
              syncPlayCameraTarget(true);
              if (t >= 1) {
                aimAngle = botChoreo.targetAngle;
                botChoreo.phase = 'pullback';
                botChoreo.timer = 0;
                document.body.dataset.botPhase = 'pullback';
              }
              renderDirty = true;
            } else if (botChoreo.phase === 'pullback') {
              botChoreo.timer += dt;
              const t = Math.min(1, botChoreo.timer / Math.max(0.08, botChoreo.pullDuration));
              const easePull = 1 - Math.pow(1 - t, 2);
              const curPower = botChoreo.targetPower * easePull;
              updatePullBarUI(curPower);
              updateCueRigVisual(curPower * 2.2);
              if (t >= 1) {
                const finalPower = botChoreo.targetPower;
                botChoreo.phase = 'idle';
                botChoreo.timer = 0;
                document.body.dataset.botPhase = 'idle';
                strikePowerRatio = finalPower;
                pendingShotSpeed = computeShotSpeed(finalPower);
                strikeStartOffset = finalPower * 2.2;
                strikeTimer = 0;
                setPlayPhase('shooting');
                updatePullBarUI(0);
              }
              renderDirty = true;
            }
          }

          // Keyboard continuous aiming & vertical peek pitch in Play Mode
          if (appMode === 'play' && playPhase === 'aiming') {
            if (remoteTargetAimAngle !== null && isRemoteTurnBlocked()) {
              const delta = shortestAngleDelta(aimAngle, remoteTargetAimAngle);
              if (Math.abs(delta) > 1e-4) {
                aimAngle += delta * (1 - Math.exp(-16 * dt));
                updateCueRigVisual(0);
                syncPlayCameraTarget(false);
                renderDirty = true;
              } else {
                aimAngle = remoteTargetAimAngle;
                remoteTargetAimAngle = null;
                updateCueRigVisual(0);
                syncPlayCameraTarget(false);
                renderDirty = true;
              }
            }

            let rot = 0;
            if (heldKeys.has('ArrowLeft')) rot += 1;
            if (heldKeys.has('ArrowRight')) rot -= 1;
            let pitchDir = 0;
            if (heldKeys.has('ArrowUp')) pitchDir += 1;
            if (heldKeys.has('ArrowDown')) pitchDir -= 1;
            if (rot !== 0 || pitchDir !== 0) {
              const fine = isFineAimActive();
              if (rot !== 0) {
                aimAngle += computeArrowAimStep(rot > 0 ? 1 : -1, fine, dt);
              }
              if (pitchDir !== 0) {
                playZoom = clampPlayZoom(playZoom + pitchDir * ((fineAimPinned || shiftHeld) ? 0.6 : 1.1) * dt);
              }
              updateCueRigVisual(0);
              syncPlayCameraTarget(true);
              renderDirty = true;
            }
          }

          // Cue strike lunge animation before ball impact
          if (playPhase === 'shooting') {
            strikeTimer += dt;
            const strikeDuration = 0.11;
            const progress = Math.min(1, strikeTimer / strikeDuration);
            const easeIn = progress * progress;
            const curOffset = THREE.MathUtils.lerp(strikeStartOffset, -0.055, easeIn);
            updateCueRigVisual(curOffset);

            if (progress >= 1) {
              if (appMode === 'play' && !potDemoActive && !isSpectatorRollingMode()) {
                capturePreShotSnapshot();
              }
              if (cueBallState) {
                if (appMode === 'play') {
                  applyCueSpin(cueBallState, aimAngle, pendingShotSpeed, cueSpin.y, cueSpin.x);
                  cueBallInHand = false;
                } else {
                  cueBallState.vx = Math.sin(aimAngle) * pendingShotSpeed;
                  cueBallState.vz = Math.cos(aimAngle) * pendingShotSpeed;
                }
              }
              snookerAudio.playCueStrike(potDemoActive ? 0.35 : strikePowerRatio || 0.5);
              physicsAccumulator = 0;
              lastPhysicsAnyMoving = true;
              for (const b of simBalls) {
                prevStepBallPos.set(b.id, { x: b.x, y: b.y, z: b.z });
              }
              setPlayPhase('rolling');
              pullRatio = 0;
              strikePowerRatio = 0;
              if (appMode === 'play' && !potDemoActive && !isSpectatorRollingMode()) {
                frameHasStarted = true;
                const shooterSeat = matchState.players[matchState.activePlayerIndex];
                shotTelemetry = {
                  active: true,
                  firstContactBallId: null,
                  pocketedIds: [],
                  cueScratched: false,
                  shooterIndex: matchState.activePlayerIndex,
                  shooterName: shooterSeat?.name ?? 'Player 1',
                  shooterRole: shooterSeat?.role ?? 'human',
                  preShotBreak: shooterSeat?.currentBreak ?? 0,
                };
                hideRuleToast();
                resetCueSpin();
              }
              updateCueRigVisual(0);
              updatePullBarUI(0);
              if (appMode === 'play') {
                postShotCam = onShotFiredCameraState(simBalls);
                syncPlayCameraTarget(true); // instant broadcast cut to OVERHEAD on strike
              }
            }
            renderDirty = true;
          }

          // Multi-ball 4-cushion felt friction + pocket drop + 3-rail runner physics step
          if (playPhase === 'rolling') {
            const nowMs = performance.now();
            const isSpectatorMode = isSpectatorRollingMode();
            let anyMoving = lastPhysicsAnyMoving;

            if (isSpectatorMode) {
              if (
                spectatorShotBuffer &&
                nowMs - spectatorShotBuffer.lastRecvMs > SPECTATOR_INTERP_CONFIG.staleTimeoutMs
              ) {
                if (spectatorShotBuffer.finalReceived) {
                  // Final tick received but state_sync lost: settle locally
                  anyMoving = false;
                } else {
                  // Shooter disconnected mid-shot: fall back to local physics from last known state
                  spectatorFallbackPhysics = true;
                }
              }

              if (!spectatorFallbackPhysics && spectatorShotBuffer) {
                const sampled = sampleInterpolatedBalls(spectatorShotBuffer, nowMs);
                if (sampled) {
                  for (const [id, sb] of sampled.entries()) {
                    const target = simBalls.find((b) => b.id === id);
                    if (!target) continue;
                    const prev = prevBallPos.get(id);
                    const dx = sb.x - prev.x;
                    const dy = sb.y - prev.y;
                    const dz = sb.z - prev.z;
                    const movedXZ = Math.hypot(dx, dz);

                    target.x = sb.x;
                    target.y = sb.y;
                    target.z = sb.z;
                    target.vx = sb.vx;
                    target.vz = sb.vz;
                    target.pocketedId = sb.pocketedId ?? null;
                    target.pocketStage = sb.pocketStage ?? (sb.pocketedId ? 'rest' : 'on_table');

                    const mesh = ballMeshes.get(id);
                    if (mesh) {
                      mesh.position.set(sb.x, sb.y, sb.z);
                      if (movedXZ > 1e-6) {
                        const rollScale = target.pocketedId && target.pocketStage === 'drop' ? 1.4 : 1.0;
                        rollAxis.set(dz, 0, -dx).normalize();
                        rollQuat.setFromAxisAngle(rollAxis, movedXZ / (TABLE.ballRadius * rollScale));
                        mesh.quaternion.premultiply(rollQuat).normalize();
                      }
                    }
                    const shadow = ballShadows.get(id);
                    if (shadow) {
                      shadow.visible = !target.pocketedId && sb.y >= 0;
                      shadow.position.set(sb.x + 0.016, 0.006, sb.z + 0.018);
                    }
                    prev.x = sb.x;
                    prev.y = sb.y;
                    prev.z = sb.z;
                  }
                }
                anyMoving = !(
                  spectatorShotBuffer.finalReceived &&
                  nowMs - spectatorShotBuffer.lastRecvMs >= SPECTATOR_INTERP_CONFIG.delayMs
                );
              }
            }

            if (!isSpectatorMode || spectatorFallbackPhysics) {
              const usePocketSlowMo =
                appMode === 'play' && postShotCam.mode === 'POCKET' && !isSoftwareGl;
              const simTimeScale = usePocketSlowMo ? 0.76 : 1.0;
              physicsAccumulator += dt * simTimeScale;

              let steps = 0;
              while (physicsAccumulator >= FIXED_PHYSICS_DT && steps < MAX_PHYSICS_STEPS_PER_FRAME) {
                for (const b of simBalls) {
                  const slot = prevStepBallPos.get(b.id);
                  if (slot) {
                    slot.x = b.x;
                    slot.y = b.y;
                    slot.z = b.z;
                  } else {
                    prevStepBallPos.set(b.id, { x: b.x, y: b.y, z: b.z });
                  }
                }
                anyMoving = stepTablePhysics(
                  simBalls,
                  FIXED_PHYSICS_DT,
                  TABLE.ballRadius,
                  undefined,
                  physicsCallbacks,
                );
                shotSimTime += FIXED_PHYSICS_DT;
                lastPhysicsAnyMoving = anyMoving;
                physicsAccumulator -= FIXED_PHYSICS_DT;
                steps += 1;

                for (const b of simBalls) {
                  const prev = prevBallPos.get(b.id);
                  const dx = b.x - prev.x;
                  const dy = b.y - prev.y;
                  const dz = b.z - prev.z;
                  const movedXZ = Math.hypot(dx, dz);
                  const omega = computeBallAngularVelocity(b, TABLE.ballRadius);
                  const omegaMag = Math.hypot(omega.x, omega.y, omega.z);
                  const mesh = ballMeshes.get(b.id);
                  if (mesh) {
                    if (!b.pocketedId && b.y >= 0 && omegaMag > 1e-4) {
                      rollAxis.set(omega.x, omega.y, omega.z).divideScalar(omegaMag);
                      rollQuat.setFromAxisAngle(rollAxis, omegaMag * FIXED_PHYSICS_DT);
                      mesh.quaternion.premultiply(rollQuat).normalize();
                    } else if (b.pocketedId && b.pocketStage !== 'rest' && movedXZ > 1e-6) {
                      const rollScale = b.pocketStage === 'drop' ? 1.4 : 1.0;
                      rollAxis.set(dz, 0, -dx).normalize();
                      rollQuat.setFromAxisAngle(rollAxis, movedXZ / (TABLE.ballRadius * rollScale));
                      mesh.quaternion.premultiply(rollQuat).normalize();
                    }
                  }
                  prev.x = b.x;
                  prev.y = b.y;
                  prev.z = b.z;
                }
                if (!anyMoving) {
                  physicsAccumulator = 0;
                  break;
                }
              }
              if (steps >= MAX_PHYSICS_STEPS_PER_FRAME && physicsAccumulator >= FIXED_PHYSICS_DT) {
                physicsAccumulator = 0;
              }

              const renderAlpha = anyMoving
                ? Math.min(1, Math.max(0, physicsAccumulator / FIXED_PHYSICS_DT))
                : 1;

              for (const b of simBalls) {
                const prevStep = prevStepBallPos.get(b.id);
                const rx = prevStep && anyMoving ? prevStep.x + (b.x - prevStep.x) * renderAlpha : b.x;
                const ry = prevStep && anyMoving ? prevStep.y + (b.y - prevStep.y) * renderAlpha : b.y;
                const rz = prevStep && anyMoving ? prevStep.z + (b.z - prevStep.z) * renderAlpha : b.z;
                const mesh = ballMeshes.get(b.id);
                if (mesh) {
                  mesh.position.set(rx, ry, rz);
                }
                const shadow = ballShadows.get(b.id);
                if (shadow) {
                  shadow.visible = !b.pocketedId && ry >= 0;
                  shadow.position.set(rx + 0.016, 0.006, rz + 0.018);
                }
              }

              if (isAuthoritativeOnlineShooter()) {
                if (!anyMoving && !shooterFinalTickSent) {
                  shooterFinalTickSent = true;
                  emitShooterBallsTick(true);
                } else if (
                  anyMoving &&
                  (shooterImmediateTick || nowMs - shooterLastTickSentMs >= 33)
                ) {
                  emitShooterBallsTick(false);
                }
              }
            }

            let shotInProgress = anyMoving;

            if (potDemoActive && potDemoPhase === 'watch') {
              // Glide smoothly to the signature side-front pocket + under-table 3-rail runner view once red_1 is rolling toward the pocket
              const redMoving =
                redDemoBallState &&
                (Math.hypot(redDemoBallState.vx, redDemoBallState.vz) > 0.1 || redDemoBallState.pocketedId);
              if (redMoving) {
                desiredCamPos.set(-7.65, 0.88, 11.45);
                desiredTarget.set(-5.25, -0.45, 9.45);
                if (isSoftwareGl && !potDemoCamSwitched) {
                  camera.position.copy(desiredCamPos);
                  controls.target.copy(desiredTarget);
                  potDemoCamSwitched = true;
                } else {
                  playCamTransition = true;
                }
              }
            } else if (appMode === 'play') {
              const camStep = stepPostShotCameraState(postShotCam, simBalls, dt, anyMoving);
              postShotCam = camStep.state;
              document.body.dataset.playCamera = postShotCam.mode;
              shotInProgress = anyMoving || postShotCam.mode !== 'AIM';
              if (shotInProgress) {
                const immediateCut =
                  camStep.modeChanged && camStep.event !== 'return_to_aim';
                syncPlayCameraTarget(immediateCut);
              }
            }

            if (shotInProgress) {
              renderDirty = true;
            } else {
              // Evaluate official snooker rules, match turn, and respot any colour balls BEFORE D-Zone cue respot
              let shotEvType = null;
              if (appMode === 'play' && !potDemoActive && shotTelemetry.active) {
                const shooterRole = shotTelemetry.shooterRole;
                const shooterName = shotTelemetry.shooterName;
                const shooterIdx = shotTelemetry.shooterIndex;
                const preBreak = shotTelemetry.preShotBreak;
                const matchRes = applyShotToMatchState(matchState, shotTelemetry, simBalls);
                shotTelemetry.active = false;
                let respotted = [];
                if (matchRes.coloursToRespot.length > 0) {
                  respotted = respotColourBallsInOrder(
                    matchRes.coloursToRespot,
                    simBalls,
                    SNOOKER_TABLE_SPEC,
                    TABLE.ballRadius,
                  );
                  for (const rec of respotted) {
                    const mesh = ballMeshes.get(rec.ballId);
                    if (mesh) mesh.quaternion.identity();
                  }
                  syncAllBallVisuals();
                  snookerAudio.playBallHit(0.6);
                }

                matchState = matchRes.nextMatch;
                if (matchState.frame.lastEvent) {
                  matchState.frame.lastEvent.respotted = respotted;
                }

                const ev = matchState.frame.lastEvent;
                shotEvType = ev?.type ?? null;
                let newHighRecordMsg = '';

                if (shooterRole === 'human') {
                  const shooterAfter = matchState.players[shooterIdx];
                  if (ev?.type === 'pot' && shooterAfter && shooterAfter.currentBreak > preBreak) {
                    const prevBest = careerStats.allTimeHighBreak;
                    const peakRes = recordLiveBreakPeak(
                      careerStats,
                      shooterName,
                      shooterAfter.currentBreak,
                    );
                    careerStats = peakRes.nextStats;
                    saveCareerStats();
                    syncTitleStatsSummary();
                    if (peakRes.isNewAllTimeRecord && prevBest > 0 && shooterAfter.currentBreak >= 15) {
                      newHighRecordMsg = ` · สถิติ High Break ใหม่ ${shooterAfter.currentBreak}!`;
                    }
                  } else if ((ev?.type === 'miss' || ev?.type === 'foul') && preBreak >= 50) {
                    careerStats = recordFinishedBreak(careerStats, shooterName, preBreak);
                    saveCareerStats();
                    syncTitleStatsSummary();
                  }
                }

                lastClockTickMs = performance.now();
                updateScoreUI();

                const activeSeat = matchState.players[matchState.activePlayerIndex];
                if (ev) {
                  if (ev.type === 'foul') {
                    const respotNote =
                      respotted.length > 0
                        ? ` · วาง${respotted.map((r) => getSnookerBallThaiLabel(r.ballId)).join(', ')}กลับจุด`
                        : '';
                    const recName =
                      matchRes.penaltyRecipientIndex !== null
                        ? matchState.players[matchRes.penaltyRecipientIndex]?.name
                        : '';
                    const awardText = recName
                      ? `ฟาวล์ +${ev.foulPenalty} ให้ ${recName}`
                      : `ฟาวล์ +${ev.foulPenalty}`;
                    const turnText =
                      matchRes.turnChanged && activeSeat ? ` · ตา ${activeSeat.name}` : '';
                    const fbText = matchState.frame.freeBallActive ? ' · Free Ball!' : '';
                    showRuleToast(
                      `${awardText} · ${ev.reason || ''}${respotNote}${turnText}${fbText}`,
                      'foul',
                      3600,
                    );
                  } else if (ev.type === 'frame_over') {
                    openFrameSummaryModal();
                  } else if (ev.type === 'pot') {
                    if (respotted.length > 0) {
                      const rec = respotted[0];
                      const spotText =
                        rec.spotUsed === rec.ballId
                          ? 'วางกลับจุดเดิม'
                          : rec.spotUsed === 'top_line'
                            ? 'วางแนวชิ่งบน'
                            : `วางที่จุด${getSnookerBallThaiLabel(rec.spotUsed)}`;
                      showRuleToast(
                        `+${ev.points} ${getSnookerBallThaiLabel(rec.ballId)} · ${spotText}${newHighRecordMsg}`,
                        'respot',
                        2800,
                      );
                    } else if (ev.points > 0) {
                      showRuleToast(
                        `+${ev.points} ${ev.pottedLabels.join(', ')}${newHighRecordMsg}`,
                        'respot',
                        2100,
                      );
                    }
                  } else if (ev.type === 'miss' && matchRes.turnChanged && activeSeat) {
                    showRuleToast(`เปลี่ยนตา · ${activeSeat.name}`, 'respot', 2000);
                  }
                }
              }

              // Respot cue ball inside D-Zone if it scratched into a pocket (after colour respot)
              if (cueBallState && cueBallState.pocketedId) {
                const spot = clampCueBallInDZone(0.45, 6.52, simBalls, TABLE.ballRadius);
                cueBallState.x = spot.x;
                cueBallState.y = TABLE.ballRadius;
                cueBallState.z = spot.z;
                cueBallState.vx = 0;
                cueBallState.vz = 0;
                delete cueBallState.spinVx;
                delete cueBallState.spinVz;
                delete cueBallState.spinSide;
                delete cueBallState.spinSideVel;
                delete cueBallState.pocketedId;
                delete cueBallState.pocketProgress;
                delete cueBallState.pocketStage;
                delete cueBallState.pocketDropVy;
                delete cueBallState.pocketRailDist;
                delete cueBallState.pocketRailVel;
                delete cueBallState.pocketSlot;
                delete cueBallState.pocketEntryX;
                delete cueBallState.pocketEntryZ;
                delete cueBallState.pocketEntrySpeed;
                cueBallInHand = true;
                syncAllBallVisuals();
              }

              if (potDemoActive) {
                potDemoActive = false;
                potDemoPhase = 'idle';
                document.body.dataset.potDemo = 'done';
                potDemoBtnEl?.classList.remove('is-running');
                setPlayPhase('aiming');
                updatePullBarUI(0);
                updateCueRigVisual(0);
                userHasOrbited = true;
                playCamTransition = false;
                camera.position.set(-7.65, 0.88, 11.45);
                controls.target.set(-5.25, -0.45, 9.45);
                controls.enabled = true;
                controls.update();
              } else {
                postShotCam = createInitialPostShotCameraState();
                setPlayPhase('aiming');
                updatePullBarUI(0);
                updateCueRigVisual(0);
                updateConcedeButtonState();
                if (appMode === 'play') {
                  syncPlayCameraTarget(false);
                  if (onlineSession && lastShotInitiatorSlot === onlineSession.mySlotIndex) {
                    lastShotInitiatorSlot = null;
                    broadcastOnlineEvent({
                      type: 'state_sync',
                      snapshot: {
                        balls: simBalls.map((b) => ({
                          id: b.id,
                          x: b.x,
                          y: b.y,
                          z: b.z,
                          pocketedId: b.pocketedId ?? null,
                        })),
                        matchState,
                        cueBallInHand,
                      },
                    });
                  } else {
                    lastShotInitiatorSlot = null;
                  }
                  if (!frameSummaryOpen && shotEvType !== 'frame_over') {
                    const pendingDec = matchState.pendingFoulDecision;
                    const deciderSeat = pendingDec
                      ? matchState.players[pendingDec.deciderIndex]
                      : null;
                    const isLocalDecider =
                      !onlineSession || pendingDec?.deciderIndex === onlineSession.mySlotIndex;
                    if (pendingDec && deciderSeat?.role === 'human' && isLocalDecider) {
                      openFoulOptionModal();
                    } else {
                      scheduleBotTurnIfNeeded();
                    }
                  }
                }
              }
              renderDirty = true;
            }
          }

          document.body.dataset.playPhase = playPhase;

          if ((appMode === 'view' || inGameFreeView) && !potDemoActive) {
            if (transitionActive) {
              const lambda = 7.5;
              camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredCamPos.x, lambda, dt);
              camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredCamPos.y, lambda, dt);
              camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredCamPos.z, lambda, dt);
              controls.target.x = THREE.MathUtils.damp(controls.target.x, desiredTarget.x, lambda, dt);
              controls.target.y = THREE.MathUtils.damp(controls.target.y, desiredTarget.y, lambda, dt);
              controls.target.z = THREE.MathUtils.damp(controls.target.z, desiredTarget.z, lambda, dt);

              if (
                camera.position.distanceTo(desiredCamPos) < 0.02 &&
                controls.target.distanceTo(desiredTarget) < 0.01
              ) {
                camera.position.copy(desiredCamPos);
                controls.target.copy(desiredTarget);
                transitionActive = false;
              } else {
                renderDirty = true;
              }
            }
            const stillDamping = controls.update();
            if (stillDamping) renderDirty = true;
          } else {
            if (playCamTransition && !draggingCueInD) {
              const lambda = potDemoActive ? 4.8 : playPhase === 'rolling' ? 5.5 : 10.5;
              camera.position.x = THREE.MathUtils.damp(camera.position.x, desiredCamPos.x, lambda, dt);
              camera.position.y = THREE.MathUtils.damp(camera.position.y, desiredCamPos.y, lambda, dt);
              camera.position.z = THREE.MathUtils.damp(camera.position.z, desiredCamPos.z, lambda, dt);
              controls.target.x = THREE.MathUtils.damp(controls.target.x, desiredTarget.x, lambda, dt);
              controls.target.y = THREE.MathUtils.damp(controls.target.y, desiredTarget.y, lambda, dt);
              controls.target.z = THREE.MathUtils.damp(controls.target.z, desiredTarget.z, lambda, dt);

              if (
                camera.position.distanceTo(desiredCamPos) < 0.015 &&
                controls.target.distanceTo(desiredTarget) < 0.015
              ) {
                camera.position.copy(desiredCamPos);
                controls.target.copy(desiredTarget);
                playCamTransition = false;
              } else {
                renderDirty = true;
              }
            }
            camera.lookAt(controls.target);
          }

          renderer.render(scene, camera);
          renderTick += 1;
          document.body.dataset.renderTick = String(renderTick);
          document.body.dataset.sceneReady = 'true';

          const done = () => {
            renderBusy = false;
            if (renderDirty) requestRender();
          };
          if (isSoftwareGl) afterDraw(done);
          else done();
        });
      }

      controls.addEventListener('start', () => {
        if (appMode !== 'view') return;
        userHasOrbited = true;
        transitionActive = false;
      });
```

## 1.1 (ต่อ) visibilitychange & window blur
- ไฟล์: `index.html`
- บรรทัด: 12525-12562

```html
      const clearInputHolds = () => {
        heldKeys.clear();
        aimPointerId = null;
        draggingCueInD = false;
        clearHoverCueCursor();
        spinPointerId = null;
        spinGestureMode = 'none';
        closeSpinOverlay();
        delete document.body.dataset.placingCue;
        if (shiftHeld) {
          shiftHeld = false;
          syncFineAimUI();
        }
      };
      window.addEventListener('blur', clearInputHolds);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) clearInputHolds();
      });

      syncFineAimUI();
      closeSpinOverlay();
      closePlayerPopover();
      closeFrameSummaryModal();
      closeFoulOptionModal();
      closeStatsModal();
      syncAppearanceUI();
      syncTitleStatsSummary();
      syncOrientationAndViewportState();
      if (autoStartPlay) {
        enterPlayingState('play');
      } else {
        returnToTitleScreen({ immediate: true });
      }
      requestRender();
    </script>
  </body>
</html>

```

## 1.2 เครื่องฟิสิกส์, ค่าคงที่ WPBSA, หลุม, Spin และ stepTablePhysics()
- ไฟล์: `src/snookerMath.ts`
- บรรทัด: 1-1120

```ts
export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface TableSpec {
  bedWidth: number;
  bedLength: number;
  bedTopY: number;
  cushionHeight: number;
  cushionDepth: number;
  railWidth: number;
  railTopY: number;
  baulkZ: number;
  dRadius: number;
  spots: {
    yellow: Vec3;
    green: Vec3;
    brown: Vec3;
    blue: Vec3;
    pink: Vec3;
    black: Vec3;
  };
  pockets: {
    id: string;
    x: number;
    z: number;
    radius: number;
    type: 'corner' | 'middle';
  }[];
}

export const SNOOKER_TABLE_SPEC: TableSpec = {
  bedWidth: 10,
  bedLength: 20,
  bedTopY: 0,
  cushionHeight: 0.218,
  cushionDepth: 0.44,
  railWidth: 0.5,
  railTopY: 0.235,
  baulkZ: 5.87,
  dRadius: 1.642,
  spots: {
    yellow: { x: 1.642, y: 0.005, z: 5.87 },
    green: { x: -1.642, y: 0.005, z: 5.87 },
    brown: { x: 0, y: 0.005, z: 5.87 },
    blue: { x: 0, y: 0.005, z: 0 },
    pink: { x: 0, y: 0.005, z: -5 },
    black: { x: 0, y: 0.005, z: -8.184 },
  },
  pockets: [
    { id: 'top-left', x: -5.2, z: -10.2, radius: 0.28, type: 'corner' },
    { id: 'top-right', x: 5.2, z: -10.2, radius: 0.28, type: 'corner' },
    { id: 'mid-left', x: -5.22, z: 0, radius: 0.265, type: 'middle' },
    { id: 'mid-right', x: 5.22, z: 0, radius: 0.265, type: 'middle' },
    { id: 'bottom-left', x: -5.2, z: 10.2, radius: 0.28, type: 'corner' },
    { id: 'bottom-right', x: 5.2, z: 10.2, radius: 0.28, type: 'corner' },
  ],
};

export const BALL_RADIUS = 0.1476;

export const YELLOW_IN_POCKET = { x: 5.661, y: -0.690, z: 9.096 };

export interface BallPlacement {
  id: string;
  color: number;
  x: number;
  y: number;
  z: number;
}

export function getStandardSnookerBallPlacements(r = BALL_RADIUS): BallPlacement[] {
  const balls: BallPlacement[] = [
    { id: 'cue', color: 0xf4f0dc, x: 0.45, y: r, z: 6.52 },
    { id: 'yellow', color: 0xe5a400, x: YELLOW_IN_POCKET.x, y: YELLOW_IN_POCKET.y, z: YELLOW_IN_POCKET.z },
    { id: 'green', color: 0x047858, x: SNOOKER_TABLE_SPEC.spots.green.x, y: r, z: SNOOKER_TABLE_SPEC.spots.green.z },
    { id: 'brown', color: 0x7c2d08, x: SNOOKER_TABLE_SPEC.spots.brown.x, y: r, z: SNOOKER_TABLE_SPEC.spots.brown.z },
    { id: 'blue', color: 0x0452cf, x: SNOOKER_TABLE_SPEC.spots.blue.x, y: r, z: SNOOKER_TABLE_SPEC.spots.blue.z },
    { id: 'pink', color: 0xf570a4, x: SNOOKER_TABLE_SPEC.spots.pink.x, y: r, z: SNOOKER_TABLE_SPEC.spots.pink.z },
    { id: 'black', color: 0x050507, x: SNOOKER_TABLE_SPEC.spots.black.x, y: r, z: SNOOKER_TABLE_SPEC.spots.black.z },
  ];

  // 15 Red balls in 5-row equilateral triangle behind the Pink spot (z = -5)
  const spacing = r * 2 + 0.003;
  const rowStepZ = (spacing * Math.sqrt(3)) / 2;
  const apexZ = SNOOKER_TABLE_SPEC.spots.pink.z - (r * 2 + 0.025);
  let redIdx = 1;
  for (let row = 0; row < 5; row++) {
    const z = apexZ - row * rowStepZ;
    for (let col = 0; col <= row; col++) {
      const x = (col - row / 2) * spacing;
      balls.push({ id: `red_${redIdx++}`, color: 0x9e0608, x, y: r, z });
    }
  }
  return balls;
}

export interface FramingResult {
  distance: number;
  position: Vec3;
  target: Vec3;
}

/**
 * Computes the exact camera position and distance from the D-Zone side (+Z)
 * looking straight down the table in a player-style slightly downward pitch
 * so all 8 outer bounding-box corners fit comfortably inside any viewport.
 */
export function computeResponsiveFraming(
  aspect: number,
  fovDeg = 40,
  pitchDeg = 34,
  fillRatio?: number,
): FramingResult {
  const safeAspect = Math.max(0.25, aspect);
  const vFov = (fovDeg * Math.PI) / 180;
  const tanHalfV = Math.tan(vFov / 2);
  const tanHalfH = tanHalfV * safeAspect;
  const pitch = (pitchDeg * Math.PI) / 180;
  const effectiveFill = fillRatio ?? (safeAspect < 1 ? 0.84 : 0.78);

  const target: Vec3 = { x: 0, y: -0.45, z: 1.25 };

  // Unit vector from target toward camera (+Z D-zone side, elevated by pitch)
  const ux = 0;
  const uy = Math.sin(pitch);
  const uz = Math.cos(pitch);

  // Camera right = (1, 0, 0), Camera up = u x right = (0, cos(pitch), -sin(pitch))
  const vx = 0;
  const vy = Math.cos(pitch);
  const vz = -Math.sin(pitch);

  const halfW =
    SNOOKER_TABLE_SPEC.bedWidth / 2 +
    SNOOKER_TABLE_SPEC.cushionDepth +
    SNOOKER_TABLE_SPEC.railWidth;
  const halfL =
    SNOOKER_TABLE_SPEC.bedLength / 2 +
    SNOOKER_TABLE_SPEC.cushionDepth +
    SNOOKER_TABLE_SPEC.railWidth;
  const minY = -0.7;
  const maxY = 0.55;

  let requiredDist = 0;
  for (const sx of [-1, 1]) {
    for (const sy of [minY, maxY]) {
      for (const sz of [-1, 1]) {
        const qx = sx * halfW - target.x;
        const qy = sy - target.y;
        const qz = sz * halfL - target.z;

        const xCam = Math.abs(qx);
        const yCam = Math.abs(qx * vx + qy * vy + qz * vz);
        const zCam = qx * ux + qy * uy + qz * uz;

        const dH = zCam + xCam / (effectiveFill * tanHalfH);
        const dV = zCam + yCam / (effectiveFill * tanHalfV);
        requiredDist = Math.max(requiredDist, dH, dV);
      }
    }
  }

  return {
    distance: requiredDist,
    target,
    position: {
      x: target.x + ux * requiredDist,
      y: target.y + uy * requiredDist,
      z: target.z + uz * requiredDist,
    },
  };
}

/**
 * Checks whether all 8 outer corners of the snooker table project inside
 * normalized device coordinates [-1, 1] x [-1, 1] for a given camera framing.
 */
export function areAllCornersInView(
  framing: FramingResult,
  aspect: number,
  fovDeg = 40,
): boolean {
  const vFov = (fovDeg * Math.PI) / 180;
  const tanHalfV = Math.tan(vFov / 2);
  const tanHalfH = tanHalfV * aspect;

  const fx = framing.target.x - framing.position.x;
  const fy = framing.target.y - framing.position.y;
  const fz = framing.target.z - framing.position.z;
  const fLen = Math.hypot(fx, fy, fz);
  const fwd = { x: fx / fLen, y: fy / fLen, z: fz / fLen };

  const rx = -fwd.z;
  const ry = 0;
  const rz = fwd.x;
  const rLen = Math.hypot(rx, ry, rz) || 1;
  const right = { x: rx / rLen, y: 0, z: rz / rLen };

  const up = {
    x: right.y * fwd.z - right.z * fwd.y,
    y: right.z * fwd.x - right.x * fwd.z,
    z: right.x * fwd.y - right.y * fwd.x,
  };

  const halfW =
    SNOOKER_TABLE_SPEC.bedWidth / 2 +
    SNOOKER_TABLE_SPEC.cushionDepth +
    SNOOKER_TABLE_SPEC.railWidth;
  const halfL =
    SNOOKER_TABLE_SPEC.bedLength / 2 +
    SNOOKER_TABLE_SPEC.cushionDepth +
    SNOOKER_TABLE_SPEC.railWidth;

  for (const sx of [-1, 1]) {
    for (const sy of [-0.7, 0.55]) {
      for (const sz of [-1, 1]) {
        const dx = sx * halfW - framing.position.x;
        const dy = sy - framing.position.y;
        const dz = sz * halfL - framing.position.z;

        const depth = dx * fwd.x + dy * fwd.y + dz * fwd.z;
        if (depth <= 0.1) return false;

        const px = dx * right.x + dy * right.y + dz * right.z;
        const py = dx * up.x + dy * up.y + dz * up.z;

        const ndcX = px / (depth * tanHalfH);
        const ndcY = py / (depth * tanHalfV);

        if (Math.abs(ndcX) > 1 || Math.abs(ndcY) > 1) return false;
      }
    }
  }
  return true;
}

export const WORLD_UNITS_PER_METER = 5.6243; // 10 units / 1.778 m WPBSA bed width
export const GRAVITY_MPS2 = 9.81;
export const GRAVITY_UNITS = GRAVITY_MPS2 * WORLD_UNITS_PER_METER; // 55.174 units/s^2

export const WPBSA_STANDARDS = {
  unitsPerMeter: WORLD_UNITS_PER_METER,
  clothFrictionMu: 0.0175, // standard international match worsted cloth (0.014-0.018)
  clothSlideFrictionMu: 0.20, // WPBSA Strachan 6811 kinetic sliding friction (mu_s ~ 0.20)
  maxTipOffsetRatio: 0.48, // 9.5mm snooker tip miscue-safe offset (~0.48R -> max R*w0 = 1.20*v0)
  swerveAccelUnits: 0.46, // subtle lateral swerve from side English at standard cue elevation
  rollDecelUnits: 0.96, // 0.0175 * 55.174 ~= 0.96 units/s^2 (0.171 m/s^2)
  viscousDragPerSec: 0.095, // nap & aerodynamic micro-drag
  stopSpeedUnits: 0.035, // ~6.2 mm/s final nap capture
  cushionRestitution: 0.77, // L77 rubber soft-touch COR (drops to ~0.64 at smash speed)
  cushionMinRestitution: 0.64, // high-speed rubber hysteresis floor
  cushionTangentDamp: 0.925, // rolling spin & cloth-covered cushion nose tangential loss
  jawRestitution: 0.73, // pocket knuckle compression (velocity-damped)
  ballRestitution: 0.96, // tournament phenolic resin balls (0.94-0.97)
  minShotSpeedUnits: 1.4, // ~0.25 m/s dead-weight touch
  maxShotSpeedUnits: 31.3, // ~5.56 m/s full break/power shot (70% pull == 18.0 units/s)
  pocketNetDragPerSec: 14.5, // woven cotton pocket net chute damping
  runnerSlopeSin: 0.028, // ~1.6 deg inclined brass ball runner
  runnerFrictionMu: 0.0025, // brass-on-phenolic rolling resistance
  runnerStopRestitution: 0.08, // crisp tiny brass T-yoke settle tap (~5 mm)
} as const;

export function computeCushionRestitution(
  normalSpeedUnits: number,
  baseRestitution: number = WPBSA_STANDARDS.cushionRestitution,
  minRestitution: number = WPBSA_STANDARDS.cushionMinRestitution,
): number {
  const vMps = Math.max(0, normalSpeedUnits) / WORLD_UNITS_PER_METER;
  return Math.max(minRestitution, Math.min(baseRestitution, baseRestitution - 0.044 * vMps));
}

export interface PhysicsBall {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  vy?: number;
  spinVx?: number;
  spinVz?: number;
  spinSide?: number;
  spinSideVel?: number;
  pocketedId?: string;
  pocketProgress?: number; // 0..1 drop through net & ring, 1..2 roll along 3-rail runner
  pocketStage?: 'drop' | 'rail' | 'rest';
  pocketDropVy?: number;
  pocketRailDist?: number;
  pocketRailVel?: number;
  pocketSlot?: number;
  pocketEntryX?: number;
  pocketEntryZ?: number;
  pocketEntrySpeed?: number;
}

export interface PhysicsCallbacks {
  onBallHit?: (impactSpeed: number, ballAId: string, ballBId: string) => void;
  onCushionHit?: (impactSpeed: number, ballId: string) => void;
  onPocketCapture?: (pocketId: string, ballId: string, entrySpeed: number) => void;
  onPocketRail?: (pocketId: string, ballId: string) => void;
}

export interface AimPreviewResult {
  dirX: number;
  dirZ: number;
  hitX: number;
  hitZ: number;
  distance: number;
  hitType: 'cushion' | 'ball';
  hitBallId?: string;
  targetBallX?: number;
  targetBallZ?: number;
  objectDirX?: number;
  objectDirZ?: number;
  cueDeflectX?: number;
  cueDeflectZ?: number;
}

export function computeShotSpeed(
  pullRatio: number,
  maxSpeed = WPBSA_STANDARDS.maxShotSpeedUnits,
): number {
  if (!Number.isFinite(pullRatio) || pullRatio < 0.05) return 0;
  const clamped = Math.min(1, Math.max(0.05, pullRatio));
  const minSpeed = WPBSA_STANDARDS.minShotSpeedUnits;
  const t = (clamped - 0.05) / 0.95;
  return minSpeed + Math.pow(t, 1.55) * (maxSpeed - minSpeed);
}

export function computeAimPreview(
  cueBall: Pick<PhysicsBall, 'x' | 'z'>,
  balls: readonly PhysicsBall[],
  aimAngle: number,
  ballRadius = BALL_RADIUS,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
): AimPreviewResult {
  const dirX = Math.sin(aimAngle);
  const dirZ = Math.cos(aimAngle);

  const minX = -spec.bedWidth / 2 + ballRadius;
  const maxX = spec.bedWidth / 2 - ballRadius;
  const minZ = -spec.bedLength / 2 + ballRadius;
  const maxZ = spec.bedLength / 2 - ballRadius;

  let bestT = Infinity;
  let hitType: 'cushion' | 'ball' = 'cushion';
  let hitBallId: string | undefined;

  if (dirX > 1e-7) bestT = Math.min(bestT, Math.max(0, (maxX - cueBall.x) / dirX));
  else if (dirX < -1e-7) bestT = Math.min(bestT, Math.max(0, (minX - cueBall.x) / dirX));

  if (dirZ > 1e-7) bestT = Math.min(bestT, Math.max(0, (maxZ - cueBall.z) / dirZ));
  else if (dirZ < -1e-7) bestT = Math.min(bestT, Math.max(0, (minZ - cueBall.z) / dirZ));

  if (!Number.isFinite(bestT)) bestT = 1;

  const minDistSq = (ballRadius * 2) * (ballRadius * 2);
  let hitTargetBall: PhysicsBall | null = null;
  for (const b of balls) {
    if (b.id === 'cue' || b.y < 0 || b.pocketedId) continue;
    const ocX = b.x - cueBall.x;
    const ocZ = b.z - cueBall.z;
    const proj = ocX * dirX + ocZ * dirZ;
    if (proj <= 0) continue;
    const perpSq = ocX * ocX + ocZ * ocZ - proj * proj;
    if (perpSq >= minDistSq) continue;
    const thc = Math.sqrt(minDistSq - perpSq);
    const tHit = proj - thc;
    if (tHit > 1e-5 && tHit < bestT) {
      bestT = tHit;
      hitType = 'ball';
      hitBallId = b.id;
      hitTargetBall = b;
    }
  }

  const hitX = cueBall.x + dirX * bestT;
  const hitZ = cueBall.z + dirZ * bestT;

  if (hitType === 'ball' && hitTargetBall) {
    const nxRaw = hitTargetBall.x - hitX;
    const nzRaw = hitTargetBall.z - hitZ;
    const nLen = Math.hypot(nxRaw, nzRaw) || 1;
    const objectDirX = nxRaw / nLen;
    const objectDirZ = nzRaw / nLen;

    const projN = dirX * objectDirX + dirZ * objectDirZ;
    const txRaw = dirX - projN * objectDirX;
    const tzRaw = dirZ - projN * objectDirZ;
    const tLen = Math.hypot(txRaw, tzRaw);
    const cueDeflectX = tLen > 1e-3 ? txRaw / tLen : undefined;
    const cueDeflectZ = tLen > 1e-3 ? tzRaw / tLen : undefined;

    return {
      dirX,
      dirZ,
      hitX,
      hitZ,
      distance: bestT,
      hitType,
      hitBallId,
      targetBallX: hitTargetBall.x,
      targetBallZ: hitTargetBall.z,
      objectDirX,
      objectDirZ,
      cueDeflectX,
      cueDeflectZ,
    };
  }

  return {
    dirX,
    dirZ,
    hitX,
    hitZ,
    distance: bestT,
    hitType,
    hitBallId,
  };
}

export function applyCueSpin(
  cueBall: PhysicsBall,
  aimAngle: number,
  shotSpeed: number,
  spinY = 0,
  spinX = 0,
): void {
  const dirX = Math.sin(aimAngle);
  const dirZ = Math.cos(aimAngle);
  const clampedY = Math.max(-1, Math.min(1, Number.isFinite(spinY) ? spinY : 0));
  const clampedX = Math.max(-1, Math.min(1, Number.isFinite(spinX) ? spinX : 0));

  cueBall.vx = dirX * shotSpeed;
  cueBall.vz = dirZ * shotSpeed;

  // Rigid-body solid-sphere impulse: R*w0 / v0 = (5/2) * (h / R), capped at miscue-safe 0.48R
  const tipOffsetY = Math.abs(clampedY) > 0.04 ? clampedY * WPBSA_STANDARDS.maxTipOffsetRatio : 0;
  const surfaceRollSpeed = 2.5 * tipOffsetY * shotSpeed;
  cueBall.spinVx = dirX * surfaceRollSpeed;
  cueBall.spinVz = dirZ * surfaceRollSpeed;
  cueBall.spinSide = Math.abs(clampedX) > 0.04 ? clampedX : 0;
  const tipOffsetX = Math.abs(clampedX) > 0.04 ? clampedX * WPBSA_STANDARDS.maxTipOffsetRatio : 0;
  cueBall.spinSideVel = 2.5 * tipOffsetX * shotSpeed;
}

export function computeBallAngularVelocity(
  ball: Pick<PhysicsBall, 'vx' | 'vz' | 'y' | 'spinVx' | 'spinVz' | 'spinSideVel' | 'pocketedId'>,
  ballRadius = BALL_RADIUS,
): Vec3 {
  if (ball.pocketedId || ball.y < 0 || ballRadius <= 1e-6) {
    return { x: 0, y: 0, z: 0 };
  }
  const sx = ball.spinVx !== undefined ? ball.spinVx : ball.vx;
  const sz = ball.spinVz !== undefined ? ball.spinVz : ball.vz;
  const sSide = ball.spinSideVel ?? 0;
  return {
    x: sz / ballRadius,
    y: sSide / ballRadius,
    z: -sx / ballRadius,
  };
}

export function clampCueBallInDZone(
  desiredX: number,
  desiredZ: number,
  balls: readonly PhysicsBall[],
  ballRadius = BALL_RADIUS,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
): { x: number; z: number } {
  const maxD = spec.dRadius;
  let x = Number.isFinite(desiredX) ? desiredX : 0;
  let z = Math.max(spec.baulkZ, Number.isFinite(desiredZ) ? desiredZ : spec.baulkZ + 0.65);

  const dx = x;
  const dz = z - spec.baulkZ;
  const dist = Math.hypot(dx, dz);
  if (dist > maxD && dist > 1e-6) {
    x = (dx / dist) * maxD;
    z = spec.baulkZ + (dz / dist) * maxD;
  }

  const minClear = ballRadius * 2.08;
  for (let pass = 0; pass < 3; pass++) {
    for (const b of balls) {
      if (b.id === 'cue' || b.pocketedId || b.y < 0) continue;
      const bx = x - b.x;
      const bz = z - b.z;
      const bDist = Math.hypot(bx, bz);
      if (bDist < minClear) {
        const pushX = bDist > 1e-5 ? bx / bDist : 0.707;
        const pushZ = bDist > 1e-5 ? bz / bDist : 0.707;
        x = b.x + pushX * minClear;
        z = Math.max(spec.baulkZ, b.z + pushZ * minClear);
        const rx = x;
        const rz = z - spec.baulkZ;
        const rDist = Math.hypot(rx, rz);
        if (rDist > maxD && rDist > 1e-6) {
          x = (rx / rDist) * maxD;
          z = spec.baulkZ + (rz / rDist) * maxD;
        }
      }
    }
  }

  return { x, z };
}

function smoothstep01(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function getRunnerGeometryForPocket(
  pocketId: string,
  slot: number,
  ballRadius: number,
  spec: TableSpec,
) {
  const p = spec.pockets.find((pk) => pk.id === pocketId) ?? spec.pockets[0];
  const isCorner = p.type === 'corner';
  const nx = Math.sign(p.x);
  const nz = isCorner ? -Math.sign(p.z) : 1;

  const outX = p.x + nx * (isCorner ? 0.075 : 0.095);
  const outZ = p.z + (isCorner ? -nz * 0.075 : 0);
  const ringY = isCorner ? -0.49 : -0.47;

  const wallX = nx * (5.485 - Math.abs(p.x));
  const endXMid = p.x + wallX + nx * 0.176;
  const runZ = p.z + nz * (isCorner ? 1.28 : 1.12);

  // Tangent height (+0.102) on upper guard rails (r=0.1476, tube=0.0145, halfSpan=0.126)
  const cradleOffsetY = 0.102;
  const startY = ringY - 0.28 + cradleOffsetY;
  const endY = ringY - 0.305 + cradleOffsetY;
  const midY = lerpNum(startY, endY, 0.36);

  const stopGap = 0.027 + ballRadius + slot * (ballRadius * 2 + 0.005);
  const endZ = runZ - nz * stopGap;
  const clampedEndZ =
    nz > 0
      ? Math.max(outZ + 0.08, endZ)
      : Math.min(outZ - 0.08, endZ);
  const startZ = outZ + nz * 0.01;
  const midZ = lerpNum(startZ, clampedEndZ, 0.44);
  const totalRunnerDist = Math.hypot(endXMid - outX, endY - startY, clampedEndZ - startZ);

  return {
    p,
    outX,
    outZ,
    startZ,
    midZ,
    endZ: clampedEndZ,
    endXMid,
    startY,
    midY,
    endY,
    totalRunnerDist,
  };
}

export function computePocketedBallPosition(
  pocketId: string,
  progress: number,
  entryX: number,
  entryZ: number,
  slot = 0,
  ballRadius = BALL_RADIUS,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
): Vec3 {
  const g = getRunnerGeometryForPocket(pocketId, slot, ballRadius, spec);

  if (progress <= 1) {
    const u = Math.min(1, Math.max(0, progress));
    const centerT = smoothstep01(u / 0.54);
    const dropT = u * u;
    return {
      x: lerpNum(entryX, g.outX, centerT),
      y: lerpNum(ballRadius, g.startY, dropT),
      z: lerpNum(entryZ, g.startZ, centerT),
    };
  }

  const s = Math.min(1, Math.max(0, progress - 1));
  const xSweep = smoothstep01(Math.min(1, s / 0.55));
  const x = lerpNum(g.outX, g.endXMid, xSweep);
  const y = s < 0.44 ? lerpNum(g.startY, g.midY, s / 0.44) : lerpNum(g.midY, g.endY, (s - 0.44) / 0.56);
  const z = s < 0.44 ? lerpNum(g.startZ, g.midZ, s / 0.44) : lerpNum(g.midZ, g.endZ, (s - 0.44) / 0.56);
  return { x, y, z };
}

interface JawSegment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
}

const POCKET_JAW_SEGMENTS: JawSegment[] = (() => {
  const segs: JawSegment[] = [];
  // Corner cushion curved jaws matching bevelled createCushionsGroup in index.html
  // End nose stays at |z|=10.00 to |x|=4.50 then curves back to (4.88, 10.35)
  // Side nose stays at |x|=5.00 to |z|=9.50 then curves back to (5.35, 9.88)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      segs.push({ ax: sx * 4.50, az: sz * 10.0, bx: sx * 4.72, bz: sz * 10.14 });
      segs.push({ ax: sx * 4.72, az: sz * 10.14, bx: sx * 4.88, bz: sz * 10.35 });
      segs.push({ ax: sx * 5.0, az: sz * 9.50, bx: sx * 5.14, bz: sz * 9.72 });
      segs.push({ ax: sx * 5.14, az: sz * 9.72, bx: sx * 5.35, bz: sz * 9.88 });
    }
  }
  // Middle pocket curved jaws on both sides (|z|=0.48 -> |z|=0.307)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      segs.push({ ax: sx * 5.0, az: sz * 0.48, bx: sx * 5.12, bz: sz * 0.34 });
      segs.push({ ax: sx * 5.12, az: sz * 0.34, bx: sx * 5.22, bz: sz * 0.307 });
    }
  }
  return segs;
})();

function collideWithJawSegments(
  b: PhysicsBall,
  ballRadius: number,
  callbacks?: PhysicsCallbacks,
) {
  for (const seg of POCKET_JAW_SEGMENTS) {
    const abx = seg.bx - seg.ax;
    const abz = seg.bz - seg.az;
    const abLenSq = abx * abx + abz * abz;
    if (abLenSq <= 1e-8) continue;

    const apx = b.x - seg.ax;
    const apz = b.z - seg.az;
    const t = Math.min(1, Math.max(0, (apx * abx + apz * abz) / abLenSq));
    const cx = seg.ax + abx * t;
    const cz = seg.az + abz * t;

    const dx = b.x - cx;
    const dz = b.z - cz;
    const distSq = dx * dx + dz * dz;
    if (distSq >= ballRadius * ballRadius) continue;

    const dist = Math.sqrt(distSq) || 1e-6;
    const nx = dx / dist;
    const nz = dz / dist;
    b.x = cx + nx * ballRadius;
    b.z = cz + nz * ballRadius;

    const vn = b.vx * nx + b.vz * nz;
    if (vn < 0) {
      callbacks?.onCushionHit?.(-vn, b.id);
      const jawCor = computeCushionRestitution(
        -vn,
        WPBSA_STANDARDS.jawRestitution,
        WPBSA_STANDARDS.cushionMinRestitution - 0.03,
      );
      const tx = -nz;
      const tz = nx;
      const vt = (b.vx * tx + b.vz * tz) * WPBSA_STANDARDS.cushionTangentDamp;
      const vnAfter = -vn * jawCor;
      b.vx = nx * vnAfter + tx * vt;
      b.vz = nz * vnAfter + tz * vt;
    }
  }
}

function findPocketMouthCapture(
  x: number,
  z: number,
  ballRadius: number,
  spec: TableSpec,
): TableSpec['pockets'][number] | null {
  for (const p of spec.pockets) {
    const dx = x - p.x;
    const dz = z - p.z;
    const dist = Math.hypot(dx, dz);

    if (p.type === 'corner') {
      if (dist <= p.radius + ballRadius * 0.85) return p;

      const sx = Math.sign(p.x);
      const sz = Math.sign(p.z);
      if (x * sx > 4.55 && z * sz > 9.55) {
        const perp = Math.abs(dx * sz - dz * sx) / Math.SQRT2;
        if (perp <= 0.21 && dist <= 0.56) {
          return p;
        }
      }
    } else {
      if (dist <= p.radius + ballRadius * 0.85) return p;
      const sx = Math.sign(p.x);
      if (x * sx >= spec.bedWidth / 2 - ballRadius * 0.85 && Math.abs(z) <= 0.25) {
        return p;
      }
    }
  }
  return null;
}

export function stepTablePhysics(
  balls: PhysicsBall[],
  totalDt: number,
  ballRadius = BALL_RADIUS,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
  callbacks?: PhysicsCallbacks,
): boolean {
  const safeDt = Math.min(0.05, Math.max(0, totalDt));
  if (safeDt <= 0) {
    return balls.some(
      (b) =>
        (b.pocketedId && (b.pocketStage ? b.pocketStage !== 'rest' : (b.pocketProgress ?? 2) < 2)) ||
        (!b.pocketedId &&
          b.y >= 0 &&
          (b.vx !== 0 ||
            b.vz !== 0 ||
            (b.spinVx !== undefined &&
              b.spinVz !== undefined &&
              Math.hypot(b.vx - b.spinVx, b.vz - b.spinVz) > 0.04))),
    );
  }

  const minX = -spec.bedWidth / 2 + ballRadius;
  const maxX = spec.bedWidth / 2 - ballRadius;
  const minZ = -spec.bedLength / 2 + ballRadius;
  const maxZ = spec.bedLength / 2 - ballRadius;

  const tangentDamp = WPBSA_STANDARDS.cushionTangentDamp;
  const ballRestitution = WPBSA_STANDARDS.ballRestitution;
  const rollDecel = WPBSA_STANDARDS.rollDecelUnits;
  const slideDecel = WPBSA_STANDARDS.clothSlideFrictionMu * GRAVITY_UNITS;
  const stopSpeed = WPBSA_STANDARDS.stopSpeedUnits;
  const minSep = ballRadius * 2;
  const minSepSq = minSep * minSep;

  const maxStep = 1 / 300;
  const steps = Math.max(1, Math.ceil(safeDt / maxStep));
  const dt = safeDt / steps;

  // Advance pocketed balls under real 9.81 m/s^2 gravity drop & inclined 3-rail runner physics
  const runnerSubSteps = 4;
  const rDt = safeDt / runnerSubSteps;
  for (const b of balls) {
    if (!b.pocketedId) continue;
    if (b.pocketStage === 'rest' || (b.pocketStage === undefined && (b.pocketProgress ?? 2) >= 2)) {
      b.pocketStage = 'rest';
      b.pocketProgress = 2;
      continue;
    }

    const gGeom = getRunnerGeometryForPocket(b.pocketedId, b.pocketSlot ?? 0, ballRadius, spec);
    const totalDropH = ballRadius - gGeom.startY;
    const entryX = b.pocketEntryX ?? gGeom.p.x;
    const entryZ = b.pocketEntryZ ?? gGeom.p.z;

    for (let rs = 0; rs < runnerSubSteps; rs++) {
      if (b.pocketStage === 'rest') break;

      if (!b.pocketStage || b.pocketStage === 'drop') {
        b.pocketStage = 'drop';
        const curVy = b.pocketDropVy ?? -0.35;
        // Gravity minus woven diamond pocket net chute damping (~0.32s readable drop)
        b.pocketDropVy = curVy + (-GRAVITY_UNITS - WPBSA_STANDARDS.pocketNetDragPerSec * curVy) * rDt;
        b.y += b.pocketDropVy * rDt;

        const dropFrac = Math.min(1, Math.max(0, (ballRadius - b.y) / totalDropH));
        b.pocketProgress = dropFrac;
        const centerT = smoothstep01(dropFrac / 0.54);
        b.x = lerpNum(entryX, gGeom.outX, centerT);
        b.z = lerpNum(entryZ, gGeom.startZ, centerT);

        if (b.y <= gGeom.startY) {
          b.y = gGeom.startY;
          b.x = gGeom.outX;
          b.z = gGeom.startZ;
          b.pocketStage = 'rail';
          b.pocketProgress = 1;
          b.pocketRailDist = 0;
          // Gentle entry into 3-rail U-cradle after vertical net drop (~0.75-0.95s smooth roll to T-yoke)
          b.pocketRailVel = Math.min(1.65, 0.75 + 0.08 * (b.pocketEntrySpeed ?? 3.5));
          callbacks?.onPocketRail?.(b.pocketedId, b.id);
        }
      } else if (b.pocketStage === 'rail') {
        const railAccel =
          (WPBSA_STANDARDS.runnerSlopeSin - WPBSA_STANDARDS.runnerFrictionMu) * GRAVITY_UNITS;
        let vel = (b.pocketRailVel ?? 2.5) + railAccel * rDt;
        let dist = (b.pocketRailDist ?? 0) + vel * rDt;

        if (dist <= 0) {
          dist = 0;
          if (vel < 0) vel = 0;
        }

        if (dist >= gGeom.totalRunnerDist) {
          dist = gGeom.totalRunnerDist;
          if (vel > 0.35) {
            // Crisp tiny tap settle against the brass T-yoke / parked ball (~4-6 mm rebound)
            vel = -Math.min(0.32, vel * WPBSA_STANDARDS.runnerStopRestitution);
          } else {
            vel = 0;
            b.pocketStage = 'rest';
          }
        }

        b.pocketRailVel = vel;
        b.pocketRailDist = dist;
        const railU = Math.min(1, Math.max(0, dist / gGeom.totalRunnerDist));
        b.pocketProgress = b.pocketStage === 'rest' ? 2 : Math.min(1.999, 1 + railU);
        const pos = computePocketedBallPosition(
          b.pocketedId,
          1 + railU,
          entryX,
          entryZ,
          b.pocketSlot ?? 0,
          ballRadius,
          spec,
        );
        b.x = pos.x;
        b.y = pos.y;
        b.z = pos.z;
        if (b.pocketStage === 'rest') {
          b.vx = 0;
          b.vz = 0;
        }
      }
    }
  }

  for (let s = 0; s < steps; s++) {
    const active = balls.filter((b) => !b.pocketedId && b.y >= 0);

    for (const b of active) {
      const hasSpinVec = b.spinVx !== undefined && b.spinVz !== undefined;
      const slipSpeedInit = hasSpinVec
        ? Math.hypot(b.vx - (b.spinVx as number), b.vz - (b.spinVz as number))
        : 0;
      const speed = Math.hypot(b.vx, b.vz);
      if (speed <= 0 && slipSpeedInit <= 0.04) continue;

      // Subtle side-English lateral swerve while traveling on cloth (zero cue squirt at launch)
      if (b.spinSide && Math.abs(b.spinSide) > 0.01 && speed > stopSpeed) {
        const dirX = b.vx / speed;
        const dirZ = b.vz / speed;
        const rightX = -dirZ;
        const rightZ = dirX;
        const swerveMag =
          b.spinSide * WPBSA_STANDARDS.swerveAccelUnits * Math.min(1, speed / 4.5);
        b.vx += rightX * swerveMag * dt;
        b.vz += rightZ * swerveMag * dt;
        const sideDecay = Math.exp(-0.85 * dt);
        b.spinSide *= sideDecay;
        if (b.spinSideVel !== undefined) b.spinSideVel *= sideDecay;
        if (Math.abs(b.spinSide) < 0.01) {
          b.spinSide = 0;
          b.spinSideVel = 0;
        }
      } else if (b.spinSideVel && Math.abs(b.spinSideVel) > 0.01) {
        b.spinSideVel *= Math.exp(-0.85 * dt);
        if (Math.abs(b.spinSideVel) <= 0.01) b.spinSideVel = 0;
      }

      b.x += b.vx * dt;
      b.z += b.vz * dt;

      // Capture ball entering pocket mouth
      const captured = findPocketMouthCapture(b.x, b.z, ballRadius, spec);
      if (captured) {
        const existingInPocket = balls.filter(
          (other) => other !== b && other.pocketedId === captured.id,
        ).length;
        b.pocketedId = captured.id;
        b.pocketStage = 'drop';
        b.pocketProgress = 0;
        b.pocketDropVy = -0.4;
        b.pocketSlot = Math.min(3, existingInPocket);
        b.pocketEntryX = b.x;
        b.pocketEntryZ = b.z;
        b.pocketEntrySpeed = speed;
        b.vx = 0;
        b.vz = 0;
        delete b.spinVx;
        delete b.spinVz;
        b.spinSide = 0;
        b.spinSideVel = 0;
        callbacks?.onPocketCapture?.(captured.id, b.id, speed);
        continue;
      }

      // Curved / angled pocket jaw knuckle collisions
      if (Math.abs(b.x) > 4.30 || Math.abs(b.z) > 9.30 || (Math.abs(b.x) > 4.75 && Math.abs(b.z) < 0.70)) {
        collideWithJawSegments(b, ballRadius, callbacks);
      }

      // Straight cushion rebounds (only along actual cushion spans outside pocket mouths)
      // Unified CCW (+spinSide) cushion kick along (+nz, -nx) for inward normal (nx, nz)
      const inSideCushionSpan = Math.abs(b.z) >= 0.48 && Math.abs(b.z) <= 9.50;
      const inEndCushionSpan = Math.abs(b.x) <= 4.50;

      if (inSideCushionSpan) {
        if (b.x < minX) {
          const imp = Math.abs(b.vx);
          b.x = minX + (minX - b.x);
          const cor = computeCushionRestitution(imp);
          b.vx = imp * cor;
          b.vz *= tangentDamp;
          if (b.spinSide) {
            // Inward normal (+1, 0): right English (+spinSide) kicks toward -Z (shooter's right)
            b.vz -= b.spinSide * Math.max(imp * 0.24, 0.45 * Math.min(1, imp / 2));
            b.spinSide *= 0.48;
            if (b.spinSideVel !== undefined) b.spinSideVel *= 0.48;
          }
          if (hasSpinVec) {
            b.spinVx = -(b.spinVx as number) * 0.45;
            b.spinVz = (b.spinVz as number) * 0.85;
          }
          callbacks?.onCushionHit?.(imp, b.id);
        } else if (b.x > maxX) {
          const imp = Math.abs(b.vx);
          b.x = maxX - (b.x - maxX);
          const cor = computeCushionRestitution(imp);
          b.vx = -imp * cor;
          b.vz *= tangentDamp;
          if (b.spinSide) {
            // Inward normal (-1, 0): right English (+spinSide) kicks toward +Z (shooter's right)
            b.vz += b.spinSide * Math.max(imp * 0.24, 0.45 * Math.min(1, imp / 2));
            b.spinSide *= 0.48;
            if (b.spinSideVel !== undefined) b.spinSideVel *= 0.48;
          }
          if (hasSpinVec) {
            b.spinVx = -(b.spinVx as number) * 0.45;
            b.spinVz = (b.spinVz as number) * 0.85;
          }
          callbacks?.onCushionHit?.(imp, b.id);
        }
      }

      if (inEndCushionSpan) {
        if (b.z < minZ) {
          const imp = Math.abs(b.vz);
          b.z = minZ + (minZ - b.z);
          const cor = computeCushionRestitution(imp);
          b.vz = imp * cor;
          b.vx *= tangentDamp;
          if (b.spinSide) {
            // Inward normal (0, +1): right English (+spinSide) kicks toward +X (shooter's right)
            b.vx += b.spinSide * Math.max(imp * 0.24, 0.45 * Math.min(1, imp / 2));
            b.spinSide *= 0.48;
            if (b.spinSideVel !== undefined) b.spinSideVel *= 0.48;
          }
          if (hasSpinVec) {
            b.spinVx = (b.spinVx as number) * 0.85;
            b.spinVz = -(b.spinVz as number) * 0.45;
          }
          callbacks?.onCushionHit?.(imp, b.id);
        } else if (b.z > maxZ) {
          const imp = Math.abs(b.vz);
          b.z = maxZ - (b.z - maxZ);
          const cor = computeCushionRestitution(imp);
          b.vz = -imp * cor;
          b.vx *= tangentDamp;
          if (b.spinSide) {
            // Inward normal (0, -1): right English (+spinSide) kicks toward -X (shooter's right)
            b.vx -= b.spinSide * Math.max(imp * 0.24, 0.45 * Math.min(1, imp / 2));
            b.spinSide *= 0.48;
            if (b.spinSideVel !== undefined) b.spinSideVel *= 0.48;
          }
          if (hasSpinVec) {
            b.spinVx = (b.spinVx as number) * 0.85;
            b.spinVz = -(b.spinVz as number) * 0.45;
          }
          callbacks?.onCushionHit?.(imp, b.id);
        }
      }

      // Real WPBSA sliding-to-rolling transition (2/7 momentum rule) -> pure rolling deceleration
      if (hasSpinVec) {
        const ux = b.vx - (b.spinVx as number);
        const uz = b.vz - (b.spinVz as number);
        const uMag = Math.hypot(ux, uz);
        if (uMag > 0.04) {
          const maxSlipStep = 3.5 * slideDecel * dt;
          const slipDrop = Math.min(uMag, maxSlipStep);
          const invU = 1 / uMag;
          const dv = (2 / 7) * slipDrop;
          const ds = (5 / 7) * slipDrop;
          b.vx -= ux * invU * dv;
          b.vz -= uz * invU * dv;
          b.spinVx = (b.spinVx as number) + ux * invU * ds;
          b.spinVz = (b.spinVz as number) + uz * invU * ds;
        } else {
          b.spinVx = b.vx;
          b.spinVz = b.vz;
          const curSpeed = Math.hypot(b.vx, b.vz);
          if (curSpeed <= stopSpeed) {
            b.vx = 0;
            b.vz = 0;
            b.spinVx = 0;
            b.spinVz = 0;
            b.spinSide = 0;
            b.spinSideVel = 0;
          } else {
            const drop = (rollDecel + WPBSA_STANDARDS.viscousDragPerSec * curSpeed) * dt;
            if (drop >= curSpeed || curSpeed - drop <= stopSpeed) {
              b.vx = 0;
              b.vz = 0;
              b.spinVx = 0;
              b.spinVz = 0;
              b.spinSide = 0;
              b.spinSideVel = 0;
            } else {
              const scale = (curSpeed - drop) / curSpeed;
              b.vx *= scale;
              b.vz *= scale;
              b.spinVx = b.vx;
              b.spinVz = b.vz;
            }
          }
        }

        const postSpeed = Math.hypot(b.vx, b.vz);
        const postSlip = Math.hypot(b.vx - (b.spinVx as number), b.vz - (b.spinVz as number));
        if (postSpeed <= stopSpeed && postSlip <= 0.04) {
          b.vx = 0;
          b.vz = 0;
          b.spinVx = 0;
          b.spinVz = 0;
          b.spinSide = 0;
          b.spinSideVel = 0;
        }
      } else {
        const newSpeed = Math.hypot(b.vx, b.vz);
        if (newSpeed <= stopSpeed) {
          b.vx = 0;
          b.vz = 0;
        } else {
          const drop = (rollDecel + WPBSA_STANDARDS.viscousDragPerSec * newSpeed) * dt;
          if (drop >= newSpeed || newSpeed - drop <= stopSpeed) {
            b.vx = 0;
            b.vz = 0;
          } else {
            const scale = (newSpeed - drop) / newSpeed;
            b.vx *= scale;
            b.vz *= scale;
          }
        }
      }
    }

    // Elastic phenolic-resin ball-ball collisions on bed
    const onBed = balls.filter((b) => !b.pocketedId && b.y >= 0);
    for (let i = 0; i < onBed.length; i++) {
      const a = onBed[i];
      for (let j = i + 1; j < onBed.length; j++) {
        const c = onBed[j];
        const dx = c.x - a.x;
        const dz = c.z - a.z;
        const distSq = dx * dx + dz * dz;
        if (distSq >= minSepSq) continue;

        const dist = Math.sqrt(distSq) || 1e-6;
        const nx = dx / dist;
        const nz = dz / dist;

        const overlap = minSep - dist;
        a.x -= nx * overlap * 0.5;
        a.z -= nz * overlap * 0.5;
        c.x += nx * overlap * 0.5;
        c.z += nz * overlap * 0.5;

        const rvx = c.vx - a.vx;
        const rvz = c.vz - a.vz;
        const velAlongNormal = rvx * nx + rvz * nz;
        if (velAlongNormal < 0) {
          const impulse = -((1 + ballRestitution) * velAlongNormal) * 0.5;
          a.vx -= impulse * nx;
          a.vz -= impulse * nz;
          c.vx += impulse * nx;
          c.vz += impulse * nz;

          // Surface spin persists on colliding ball; newly struck resting ball starts sliding (spin=0)
          if (a.spinVx !== undefined && c.spinVx === undefined) {
            c.spinVx = 0;
            c.spinVz = 0;
          } else if (c.spinVx !== undefined && a.spinVx === undefined) {
            a.spinVx = 0;
            a.spinVz = 0;
          }
          if (a.spinSide) a.spinSide *= 0.65;
          if (a.spinSideVel !== undefined) a.spinSideVel *= 0.65;
          if (c.spinSide) c.spinSide *= 0.65;
          if (c.spinSideVel !== undefined) c.spinSideVel *= 0.65;
          callbacks?.onBallHit?.(-velAlongNormal, a.id, c.id);
        }
      }
    }
  }

  return balls.some(
    (b) =>
      (b.pocketedId && (b.pocketStage ? b.pocketStage !== 'rest' : (b.pocketProgress ?? 2) < 2)) ||
      (!b.pocketedId &&
        b.y >= 0 &&
        (b.vx !== 0 ||
          b.vz !== 0 ||
          (b.spinVx !== undefined &&
            b.spinVz !== undefined &&
            Math.hypot(b.vx - b.spinVx, b.vz - b.spinVz) > 0.04))),
  );
}

export const PLAY_CAMERA_PITCH = {
```

## 1.3 โครงสร้าง simBalls, ballMeshes และ ballShadows
- ไฟล์: `index.html`
- บรรทัด: 7295-7350

```html
                clearcoatRoughness: 0.045,
                envMapIntensity: 0.26,
              }),
            );
          }
          return materialCache.get(hex);
        };

        const ballMeshes = new Map();
        const ballShadows = new Map();
        const simBalls = [];

        for (const b of getStandardSnookerBallPlacements(r)) {
          const isInitialPocketed = b.id === 'yellow' && b.y < 0;
          simBalls.push({
            id: b.id,
            x: b.x,
            y: b.y,
            z: b.z,
            vx: 0,
            vz: 0,
            ...(isInitialPocketed
              ? { pocketedId: 'bottom-right', pocketProgress: 2, pocketSlot: 0 }
              : {}),
          });

          const shadow = new THREE.Mesh(shadowGeo, shadowMat);
          shadow.name = `Shadow_${b.id}`;
          shadow.position.set(b.x + 0.016, 0.006, b.z + 0.018);
          shadow.visible = b.y >= 0;
          group.add(shadow);
          ballShadows.set(b.id, shadow);

          const ball = new THREE.Mesh(ballGeo, getBallMaterial(b.id, b.color));
          ball.name = `Ball_${b.id}`;
          ball.position.set(b.x, b.y, b.z);
          ball.castShadow = true;
          ball.receiveShadow = true;
          group.add(ball);
          ballMeshes.set(b.id, ball);
        }

        return { group, ballMeshes, ballShadows, simBalls };
      }

      function createCueShaftTexture(cueSpec) {
        const w = 128;
        const h = 512;
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        const img = ctx.createImageData(w, h);
        const px = img.data;
        const [br, bg, bb] = cueSpec.shaftBaseRgb;
        const [gr, gg, gb] = cueSpec.shaftGrainRgb;
```

## 1.4 State machine (appMode, playPhase, isRemoteTurnBlocked, Spectator/Shooter helpers, Room Sync)
- ไฟล์: `index.html`
- บรรทัด: 7650-8290

```html
      const rimLight = new THREE.DirectionalLight(0xffdfd0, 0.28);
      rimLight.position.set(-9, 7, -12);
      scene.add(rimLight);

      // =========================================================================
      // 7. CAMERA PRESETS, PLAY MODE, SMOOTH TRANSITIONS & PHYSICS RENDER LOOP
      // =========================================================================
      let appMode = 'view'; // 'view' | 'play' (Home 3D Showcase / View mode vs Play mode)
      let inGameFreeView = false; // Independent in-game View toggle; never pauses turns or shooting
      let playPhase = 'aiming'; // 'aiming' | 'pulling' | 'shooting' | 'rolling'
      let aimAngle = Math.PI; // -Z straight down the table
      let playPitch = PLAY_CAMERA_PITCH.defaultRad; // persistent vertical stance pitch (~11-35.5 deg)
      let playZoom = PLAY_CAMERA_ZOOM.defaultScale; // persistent zoom scale (0.55x - 1.55x)
      let cutAnglePeekActive = false;
      let cutPeekOvershootPx = 0;
      let cutPeekHoldTimer = null;
      let postShotCam = createInitialPostShotCameraState(); // 'AIM' | 'POCKET' | 'OVERHEAD'
      let cueBallInHand = true; // allows dragging cue ball inside D-Zone on fresh frame or scratch
      const cueSpin = { x: 0, y: 0 }; // x: side English (-1..1), y: follow(+)/screw(-) (-1..1)
      let pullRatio = 0;
      let strikePowerRatio = 0;
      let strikeTimer = 0;
      let strikeStartOffset = 0;
      let pendingShotSpeed = 0;
      let activePreset = 'dzone';
      let userHasOrbited = false;
      let transitionActive = false;
      let playCamTransition = false;
      let potDemoActive = false;
      let potDemoPhase = 'idle'; // 'idle' | 'pullback' | 'watch'
      let potDemoTimer = 0;
      let potDemoCamSwitched = false;
      const desiredCamPos = new THREE.Vector3();
      const desiredTarget = new THREE.Vector3();
      const heldKeys = new Set();
      const bedRaycaster = new THREE.Raycaster();
      const bedPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -TABLE.ballRadius);
      const bedHitVec = new THREE.Vector3();
      const ndcPointer = new THREE.Vector2();

      function loadMatchConfig() {
        try {
          const raw = window.localStorage.getItem(PLAYER_STORAGE_KEY);
          if (!raw) return createDefaultMatchConfig();
          return normalizeMatchConfig(JSON.parse(raw));
        } catch {
          return createDefaultMatchConfig();
        }
      }

      function saveLocalMatchConfig() {
        try {
          window.localStorage.setItem(PLAYER_STORAGE_KEY, JSON.stringify(localMatchConfig));
        } catch {}
      }

      function loadAiSubState() {
        try {
          const raw = window.localStorage.getItem(AI_CONFIG_STORAGE_KEY);
          if (!raw) return { subMode: 'local', difficulty: null };
          const parsed = JSON.parse(raw);
          return {
            subMode: parsed?.subMode === 'ai' ? 'ai' : 'local',
            difficulty:
              parsed?.difficulty === 'easy' ||
              parsed?.difficulty === 'medium' ||
              parsed?.difficulty === 'hard'
                ? parsed.difficulty
                : null,
          };
        } catch {
          return { subMode: 'local', difficulty: null };
        }
      }

      function saveAiSubState() {
        try {
          window.localStorage.setItem(
            AI_CONFIG_STORAGE_KEY,
            JSON.stringify({
              subMode: playSubMode,
              difficulty: localMatchConfig.aiDifficulty,
            }),
          );
        } catch {}
      }

      const autoStartPlay = new URLSearchParams(window.location.search).get('autostart') === '1';
      let appScreenState = autoStartPlay ? 'playing' : 'title'; // 'title' | 'playing'

      let localMatchConfig = loadMatchConfig();
      const savedAiSubState = loadAiSubState();
      if (savedAiSubState.difficulty) {
        localMatchConfig.aiDifficulty = normalizeAiDifficulty(savedAiSubState.difficulty);
      }
      let playSubMode = savedAiSubState.subMode; // 'local' | 'ai'
      let matchConfig =
        playSubMode === 'ai'
          ? createVsAiMatchConfig(localMatchConfig, localMatchConfig.aiDifficulty)
          : localMatchConfig;

      let scoreState = createInitialScoreState();
      let matchState = createInitialMatchState(matchConfig);
      let frameHasStarted = false;
      let frameStatsRecorded = false;
      let frameSummaryOpen = false;
      let profilePopoverOpen = false;
      let statsModalOpen = false;
      let statsResetArmed = false;
      let foulOptionOpen = false;
      let activePpTab = 'players';
      let editingSeatIdx = 0;
      let lastClockTickMs = performance.now();
      let botThinkTimer = 0;
      let botAimTimer = 0;
      const botChoreo = {
        phase: 'idle', // 'idle' | 'aiming' | 'pullback'
        timer: 0,
        startAngle: Math.PI,
        targetAngle: Math.PI,
        aimDuration: 0.44,
        pullDuration: 0.44,
        targetPower: 0.5,
      };
      let shotTelemetry = {
        active: false,
        firstContactBallId: null,
        pocketedIds: [],
        cueScratched: false,
        shooterIndex: 0,
        shooterName: 'Player 1',
        shooterRole: 'human',
        preShotBreak: 0,
      };
      let ruleToastTimer = 0;

      function loadCareerStats() {
        try {
          const raw = window.localStorage.getItem(CAREER_STATS_STORAGE_KEY);
          if (!raw) return createEmptyCareerStats();
          return normalizeCareerStats(JSON.parse(raw));
        } catch {
          return createEmptyCareerStats();
        }
      }

      function saveCareerStats() {
        try {
          window.localStorage.setItem(CAREER_STATS_STORAGE_KEY, JSON.stringify(careerStats));
        } catch {}
      }

      function saveTableAppearance() {
        try {
          window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(tableAppearance));
        } catch {}
      }

      let careerStats = loadCareerStats();

      const titleScreenEl = document.getElementById('titleScreen');
      const titleGoCreateRoomBtnEl = document.getElementById('titleGoCreateRoomBtn');
      const titleGoBotSetupBtnEl = document.getElementById('titleGoBotSetupBtn');
      const titleHubCreateRoomBtnEl = document.getElementById('titleHubCreateRoomBtn');
      const titleHubJoinRoomBtnEl = document.getElementById('titleHubJoinRoomBtn');
      const roomCodeInputEl = document.getElementById('roomCodeInput');
      const roomJoinSubmitBtnEl = document.getElementById('roomJoinSubmitBtn');
      const roomJoinFeedbackEl = document.getElementById('roomJoinFeedback');
      const titleHomeAiMetaEl = document.getElementById('titleHomeAiMeta');
      const titleSubviewBackBtnEl = document.getElementById('titleSubviewBackBtn');
      const titleSubviewHeadingEl = document.getElementById('titleSubviewHeading');
      const titleSeatCountGroupEl = document.getElementById('titleSeatCountGroup');
      const titleCreateRoomBtnEl = document.getElementById('titleCreateRoomBtn');
      const titleCreateRoomMetaEl = document.getElementById('titleCreateRoomMeta');
      const createRoomFeedbackEl = document.getElementById('createRoomFeedback');
      const roomCodeTextEl = document.getElementById('roomCodeText');
      const roomCopyCodeBtnEl = document.getElementById('roomCopyCodeBtn');
      const roomPlayerSlotsEl = document.getElementById('roomPlayerSlots');
      const roomWaitingNoteEl = document.getElementById('roomWaitingNote');
      const titleStartPlayLabelEl = document.getElementById('titleStartPlayLabel');
      let titleView = 'home'; // 'home' | 'create-room' | 'waiting-room' | 'bot-setup'
      let roomLobbyState = {
        roomCode: '4821',
        maxPlayers: 2,
        bestOf: 3,
        players: [],
      };
      let onlineSession = null; // { room, players, mySlotIndex, isHost }
      let onlineRoomSub = null;
      let onlineAimThrottleMs = 0;
      let onlineAimFlushTimer = null;
      let remoteTargetAimAngle = null;
      let lastShotInitiatorSlot = null;
      let preShotBallsSnapshot = null;
      let preShotCueBallInHand = false;

      // Authoritative Shooter Stream & Spectator Buffer state
      let activeShotId = '';
      let shotSimTime = 0;
      let shooterTickSeq = 0;
      let shooterSoundSeq = 0;
      let shooterLastTickSentMs = 0;
      let shooterImmediateTick = false;
      let shooterFinalTickSent = false;
      const shooterMovedBallIds = new Set();
      let shooterPendingSoundEvents = [];
      let spectatorShotBuffer = null;
      let spectatorFallbackPhysics = false;

      function isAuthoritativeOnlineShooter() {
        return Boolean(
          onlineSession &&
            appScreenState === 'playing' &&
            appMode === 'play' &&
            !potDemoActive &&
            !isRemoteTurnBlocked(),
        );
      }

      function isSpectatorRollingMode() {
        return Boolean(
          onlineSession &&
            appScreenState === 'playing' &&
            appMode === 'play' &&
            !potDemoActive &&
            isRemoteTurnBlocked() &&
            !spectatorFallbackPhysics,
        );
      }

      function resetShooterStreamState(nextShotId = '') {
        activeShotId = nextShotId;
        shotSimTime = 0;
        shooterTickSeq = 0;
        shooterSoundSeq = 0;
        shooterLastTickSentMs = 0;
        shooterImmediateTick = false;
        shooterFinalTickSent = false;
        shooterMovedBallIds.clear();
        shooterPendingSoundEvents = [];
      }

      function queueAuthoritativeSoundEvent(type, ballIds, intensity = 1) {
        if (!isAuthoritativeOnlineShooter() || playPhase !== 'rolling' || !activeShotId) return;
        shooterSoundSeq += 1;
        shooterPendingSoundEvents.push({
          seq: shooterSoundSeq,
          shotId: activeShotId,
          type,
          ballIds,
          intensity,
          t: shotSimTime,
          repeatsLeft: 3,
        });
        if (type === 'hit' || type === 'pot') {
          shooterImmediateTick = true;
        }
      }

      function playSpectatorSoundEvents(events) {
        for (const ev of events) {
          if (ev.type === 'hit') snookerAudio.playBallHit(ev.intensity);
          else if (ev.type === 'cushion') snookerAudio.playCushionHit(ev.intensity);
          else if (ev.type === 'pot') snookerAudio.playPocketCapture();
          else if (ev.type === 'rail') snookerAudio.playPocketRail();
        }
      }

      function emitShooterBallsTick(isFinal = false) {
        if (!isAuthoritativeOnlineShooter() || !activeShotId) return;
        const balls = [];
        for (const b of simBalls) {
          const moving =
            Math.abs(b.vx) > 1e-4 ||
            Math.abs(b.vz) > 1e-4 ||
            Boolean(b.pocketedId && b.pocketStage !== 'rest');
          if (moving || isFinal) {
            if (moving || shooterMovedBallIds.has(b.id)) {
              shooterMovedBallIds.add(b.id);
              balls.push({
                id: b.id,
                x: b.x,
                y: b.y,
                z: b.z,
                vx: b.vx,
                vz: b.vz,
                pocketedId: b.pocketedId ?? null,
                pocketStage: b.pocketStage ?? (b.pocketedId ? 'rest' : 'on_table'),
              });
            }
          }
        }
        if (balls.length === 0 && !isFinal && shooterPendingSoundEvents.length === 0) return;

        shooterTickSeq += 1;
        shooterLastTickSentMs = performance.now();
        shooterImmediateTick = false;

        const soundPayload = shooterPendingSoundEvents.map(({ repeatsLeft: _r, ...ev }) => ev);
        shooterPendingSoundEvents = shooterPendingSoundEvents
          .map((ev) => ({ ...ev, repeatsLeft: ev.repeatsLeft - 1 }))
          .filter((ev) => ev.repeatsLeft > 0);

        broadcastOnlineEvent({
          type: 'balls_tick',
          seq: shooterTickSeq,
          shotId: activeShotId,
          t: shotSimTime,
          final: isFinal,
          balls,
          soundEvents: soundPayload.length > 0 ? soundPayload : undefined,
        });
      }

      function isRemoteTurnBlocked() {
        return Boolean(
          onlineSession &&
            appScreenState === 'playing' &&
            appMode === 'play' &&
            matchState.activePlayerIndex !== onlineSession.mySlotIndex,
        );
      }

      async function cleanupOnlineSession() {
        const sub = onlineRoomSub;
        const sess = onlineSession;
        onlineRoomSub = null;
        onlineSession = null;
        lastShotInitiatorSlot = null;
        remoteTargetAimAngle = null;
        spectatorShotBuffer = null;
        spectatorFallbackPhysics = false;
        resetShooterStreamState('');
        if (onlineAimFlushTimer !== null) {
          window.clearTimeout(onlineAimFlushTimer);
          onlineAimFlushTimer = null;
        }
        if (sub) {
          try {
            await sub.unsubscribe();
          } catch {}
        }
        if (sess?.room?.room_code) {
          try {
            await leaveOnlineRoom(sess.room.room_code, Boolean(sess.isHost));
          } catch {}
        }
      }

      function applyOnlineRoomToLobbyState(room, players) {
        const maxPlayers = Math.max(2, Math.min(4, room.max_players || 2));
        const slots = [];
        for (let i = 0; i < maxPlayers; i++) {
          const joined = players.find((p) => p.slot_index === i);
          if (joined) {
            const isMe = onlineSession && onlineSession.mySlotIndex === i;
            slots.push({
              slot: i + 1,
              name: isMe ? `${joined.player_name} (คุณ)` : joined.player_name,
              rawName: joined.player_name,
              avatarId: joined.avatar_id || 'classic',
              isHost: Boolean(joined.is_host),
              filled: true,
              statusLabel: joined.is_host ? 'Host · พร้อม' : 'เข้าร่วมแล้ว',
            });
          } else {
            slots.push({
              slot: i + 1,
              name: `ช่องผู้เล่น ${i + 1}`,
              rawName: `Player ${i + 1}`,
              avatarId: 'classic',
              isHost: false,
              filled: false,
              statusLabel: 'รอเข้าร่วม...',
            });
          }
        }
        roomLobbyState.roomCode = room.room_code;
        roomLobbyState.maxPlayers = maxPlayers;
        roomLobbyState.bestOf = normalizeBestOfFrames(room.best_of);
        roomLobbyState.players = slots;

        if (onlineSession) {
          onlineSession.room = room;
          onlineSession.players = players;
        }
      }

      function syncMatchConfigFromOnlineRoom() {
        if (!onlineSession) return;
        const maxPlayers = Math.max(2, Math.min(4, onlineSession.room.max_players || 2));
        const bestOf = normalizeBestOfFrames(onlineSession.room.best_of);
        localMatchConfig.seatCount = maxPlayers;
        localMatchConfig.bestOf = bestOf;
        for (let i = 0; i < maxPlayers; i++) {
          const p = onlineSession.players.find((row) => row.slot_index === i);
          if (p && localMatchConfig.profiles?.[i]) {
            localMatchConfig.profiles[i] = {
              ...localMatchConfig.profiles[i],
              name: p.player_name,
              avatarId: p.avatar_id || localMatchConfig.profiles[i].avatarId,
              role: 'human',
            };
          }
        }
        saveLocalMatchConfig();
      }

      function broadcastOnlineEvent(event) {
        if (!onlineSession || !onlineRoomSub) return;
        void onlineRoomSub.sendBroadcast(event).catch(() => {});
      }

      function sendAimPayloadNow() {
        if (!onlineSession || isRemoteTurnBlocked()) return;
        onlineAimThrottleMs = performance.now();
        broadcastOnlineEvent({
          type: 'aim_update',
          slotIndex: onlineSession.mySlotIndex,
          aimAngle,
          cueSpinX: cueSpin.x,
          cueSpinY: cueSpin.y,
        });
      }

      function emitOnlineAimUpdate() {
        if (!onlineSession || isRemoteTurnBlocked()) return;
        const now = performance.now();
        if (onlineAimFlushTimer !== null) {
          window.clearTimeout(onlineAimFlushTimer);
          onlineAimFlushTimer = null;
        }
        if (now - onlineAimThrottleMs >= 35) {
          sendAimPayloadNow();
        } else {
          onlineAimFlushTimer = window.setTimeout(() => {
            onlineAimFlushTimer = null;
            sendAimPayloadNow();
          }, 42);
        }
      }

      function capturePreShotSnapshot() {
        preShotCueBallInHand = Boolean(cueBallInHand);
        preShotBallsSnapshot = simBalls.map((b) => ({
          id: b.id,
          x: b.x,
          y: b.y,
          z: b.z,
          pocketedId: b.pocketedId ?? null,
          pocketStage: b.pocketStage ?? 'on_table',
        }));
      }

      function restorePreShotSnapshot() {
        if (!Array.isArray(preShotBallsSnapshot)) return false;
        for (const snap of preShotBallsSnapshot) {
          const target = simBalls.find((b) => b.id === snap.id);
          if (target) {
            target.x = snap.x;
            target.y = snap.y;
            target.z = snap.z;
            target.vx = 0;
            target.vz = 0;
            target.pocketedId = snap.pocketedId ?? null;
            target.pocketStage = snap.pocketStage ?? 'on_table';
          }
        }
        cueBallInHand = preShotCueBallInHand;
        syncAllBallVisuals();
        return true;
      }
      const titleStartPlayBtnEl = document.getElementById('titleStartPlayBtn');
      const titleStartPlayMetaEl = document.getElementById('titleStartPlayMeta');
      const titleStartAiBtnEl = document.getElementById('titleStartAiBtn');
      const titleStartAiMetaEl = document.getElementById('titleStartAiMeta');
      const titleStartViewBtnEl = document.getElementById('titleStartViewBtn');
      const titleStatsBtnEl = document.getElementById('titleStatsBtn');
      const titleInstallBtnEl = document.getElementById('titleInstallBtn');
      const titleStatsMetaEl = document.getElementById('titleStatsMeta');
      const menuBackBtnEl = document.getElementById('menuBackBtn');
      const concedeFrameBtnEl = document.getElementById('concedeFrameBtn');
      const portraitGuardOverlayEl = document.getElementById('portraitGuardOverlay');
      const rotateLockBtnEl = document.getElementById('rotateLockBtn');
      const rotateGuardHintEl = document.getElementById('rotateGuardHint');
      const modeFullscreenBtnEl = document.getElementById('modeFullscreenBtn');
      const topLeftMenuBtnEl = document.getElementById('topLeftMenuBtn');
      const fineAimToggleBtnEl = document.getElementById('fineAimToggleBtn');
      const viewModeIconBtnEl = document.getElementById('viewModeIconBtn');

      const scoreValueEl = document.getElementById('scoreValue');
      const breakStatEl = document.getElementById('breakStat');
      const breakValueEl = document.getElementById('breakValue');
      const oppScoreWrapEl = document.getElementById('oppScoreWrap');
      const oppScoreValueEl = document.getElementById('oppScoreValue');
      const scoreLastPotEl = document.getElementById('scoreLastPot');
      const targetSwatchEl = document.getElementById('targetSwatch');
      const targetLabelEl = document.getElementById('targetLabel');
      const scoreTargetRowEl = document.getElementById('scoreTargetRow');
      const ruleToastEl = document.getElementById('ruleToast');

      const broadcastStripEl = document.getElementById('broadcastStrip');

      const playerPopoverBackdropEl = document.getElementById('playerPopoverBackdrop');
      const playerPopoverEl = document.getElementById('playerPopover');
      const ppTitleEl = document.getElementById('ppTitle');
      const ppStatsBtnEl = document.getElementById('ppStatsBtn');
      const ppCloseBtnEl = document.getElementById('ppCloseBtn');
      const ppTabsEl = document.getElementById('ppTabs');
      const ppPanelPlayersEl = document.getElementById('ppPanelPlayers');
      const ppPanelAppearanceEl = document.getElementById('ppPanelAppearance');
      const ppCountGroupEl = document.getElementById('ppCountGroup');
      const ppSeatTabsEl = document.getElementById('ppSeatTabs');
      const ppNameInputEl = document.getElementById('ppNameInput');
      const ppRoleGroupEl = document.getElementById('ppRoleGroup');
      const ppAiDiffRowEl = document.getElementById('ppAiDiffRow');
      const ppAiDiffGroupEl = document.getElementById('ppAiDiffGroup');
      const ppAvatarGridEl = document.getElementById('ppAvatarGrid');

      const frameSummaryBackdropEl = document.getElementById('frameSummaryBackdrop');
      const frameSummaryModalEl = document.getElementById('frameSummaryModal');
      const fsCrestEl = document.getElementById('fsCrest');
      const fsKickerEl = document.getElementById('fsKicker');
      const fsTitleEl = document.getElementById('fsTitle');
      const fsReasonEl = document.getElementById('fsReason');
      const fsScorelineEl = document.getElementById('fsScoreline');
      const fsStandingsEl = document.getElementById('fsStandings');
      const fsNextActionBtnEl = document.getElementById('fsNextActionBtn');
      const fsMenuBtnEl = document.getElementById('fsMenuBtn');

      const statsBackdropEl = document.getElementById('statsBackdrop');
      const statsModalEl = document.getElementById('statsModal');
      const statsCloseBtnEl = document.getElementById('statsCloseBtn');
      const statsDoneBtnEl = document.getElementById('statsDoneBtn');
      const statsHighBreakValEl = document.getElementById('statsHighBreakVal');
      const statsHighBreakHolderEl = document.getElementById('statsHighBreakHolder');
      const statsMatchesValEl = document.getElementById('statsMatchesVal');
      const statsFramesSubEl = document.getElementById('statsFramesSub');
      const statsCenturyValEl = document.getElementById('statsCenturyVal');
      const statsAiGridEl = document.getElementById('statsAiGrid');
      const statsLeaderboardEl = document.getElementById('statsLeaderboard');
      const statsResetArmBtnEl = document.getElementById('statsResetArmBtn');
      const statsResetConfirmRowEl = document.getElementById('statsResetConfirmRow');
      const statsResetCancelBtnEl = document.getElementById('statsResetCancelBtn');
      const statsResetConfirmBtnEl = document.getElementById('statsResetConfirmBtn');

      const foulOptionBackdropEl = document.getElementById('foulOptionBackdrop');
      const foulOptionModalEl = document.getElementById('foulOptionModal');
      const foulOptionKickerEl = document.getElementById('foulOptionKicker');
      const foulOptionReasonEl = document.getElementById('foulOptionReason');
      const foulFreeBallCalloutEl = document.getElementById('foulFreeBallCallout');
      const foulPlaySelfBtnEl = document.getElementById('foulPlaySelfBtn');
      const foulPutBackBtnEl = document.getElementById('foulPutBackBtn');

      function isBotTurnActive() {
        if (appScreenState !== 'playing' || appMode !== 'play' || potDemoActive || frameSummaryOpen) return false;
        if (matchState.frame.phase === 'frame_over') return false;
        const activeSeat = matchState.players[matchState.activePlayerIndex];
        return Boolean(activeSeat && activeSeat.role === 'bot');
      }

      function syncBotTurnAttribute() {
        document.body.dataset.botTurn = isBotTurnActive() ? 'true' : 'false';
      }

      function hideRuleToast() {
        if (ruleToastTimer) {
          window.clearTimeout(ruleToastTimer);
          ruleToastTimer = 0;
        }
        if (ruleToastEl) {
          ruleToastEl.classList.remove('is-visible', 'is-foul', 'is-respot', 'is-frame-over');
          ruleToastEl.hidden = true;
          ruleToastEl.textContent = '';
        }
      }

      function showRuleToast(message, variant = 'respot', durationMs = 3400) {
        if (!ruleToastEl || !message) return;
        if (ruleToastTimer) {
          window.clearTimeout(ruleToastTimer);
          ruleToastTimer = 0;
        }
        ruleToastEl.textContent = message;
        ruleToastEl.classList.remove('is-foul', 'is-respot', 'is-frame-over');
        if (variant === 'foul') ruleToastEl.classList.add('is-foul');
        else if (variant === 'frame-over') ruleToastEl.classList.add('is-frame-over');
        else ruleToastEl.classList.add('is-respot');
        ruleToastEl.hidden = false;
        requestAnimationFrame(() => {
          ruleToastEl.classList.add('is-visible');
        });
        if (durationMs > 0) {
          ruleToastTimer = window.setTimeout(() => {
            ruleToastEl.classList.remove('is-visible');
            ruleToastTimer = window.setTimeout(() => {
              ruleToastEl.hidden = true;
            }, 220);
          }, durationMs);
        }
      }

      function formatTargetHudText(state, remainingPoints = null) {
        if (state.phase === 'frame_over' || state.target === 'none') {
          return 'จบเฟรม';
        }
        const remSuffix =
          typeof remainingPoints === 'number' ? ` · บนโต๊ะ ${remainingPoints}` : '';
        if (state.freeBallActive) {
          const fbPts = getFreeBallPointValue(state);
          return `Free Ball · แทงลูกใดก็ได้ (นับ ${fbPts} แต้ม)${remSuffix}`;
        }
        if (state.target === 'red') {
          return `เป้า: ลูกแดง (เหลือ ${state.redsRemaining})${remSuffix}`;
        }
        if (state.target === 'colour') {
          return `เป้า: เลือกลูกสี${remSuffix}`;
        }
        const label = getSnookerBallThaiLabel(state.target);
        const ptsMap = { yellow: 2, green: 3, brown: 4, blue: 5, pink: 6, black: 7 };
        const pts = ptsMap[state.target] ?? 0;
        return `เก็บสี: ${label} (${pts})${remSuffix}`;
      }

      const BREAK_BALL_ORDER = ['red', 'black', 'pink', 'blue', 'brown', 'green', 'yellow'];
      const BREAK_BALL_COLORS = {
        red: '#b91c1c',
        yellow: '#eab308',
        green: '#15803d',
        brown: '#78350f',
        blue: '#1d4ed8',
        pink: '#ec4899',
        black: '#1f2937',
      };

      function createBreakBannerElement(seat) {
        const banner = document.createElement('div');
        banner.className = 'bc-break-banner';

        const textEl = document.createElement('span');
        textEl.className = 'bc-break-text';
```

## 1.4 (ต่อ) physicsCallbacks & การบันทึกผลช็อต
- ไฟล์: `index.html`
- บรรทัด: 8410-8460

```html
      function renderBroadcastBar(remainingPoints = computeRemainingPointsOnTable(matchState.frame, simBalls)) {
        const frame = matchState.frame;
        const players = matchState.players;

        if (scoreTargetRowEl) {
          scoreTargetRowEl.classList.toggle('is-free-ball', Boolean(frame.freeBallActive));
        }
        document.body.dataset.freeBall = frame.freeBallActive ? 'true' : 'false';

        if (broadcastStripEl) {
          const isMulti = players.length > 2;
          broadcastStripEl.classList.toggle('is-multi', isMulti);
          broadcastStripEl.replaceChildren();

          const centerStackEl = document.createElement('div');
          centerStackEl.className = 'bc-center-stack';

          const framesLineEl = document.createElement('div');
          framesLineEl.className = 'bc-frames-line';
          if (players.length === 2) {
            framesLineEl.innerHTML = `<span class="bc-fw-num">${players[0].framesWon}</span><span class="bc-fw-cap">(${matchState.bestOf})</span><span class="bc-fw-num">${players[1].framesWon}</span>`;
          } else {
            framesLineEl.innerHTML = `<span class="bc-fw-num">F${matchState.currentFrameNumber}</span><span class="bc-fw-cap">(${matchState.bestOf})</span>`;
          }

          const clockEl = document.createElement('div');
          clockEl.id = 'bcShotClock';
          clockEl.className = 'bc-clock';
          clockEl.setAttribute('aria-label', 'Shot Clock');
          applyClockClasses(clockEl, matchState.shotClockSec);

          centerStackEl.append(framesLineEl, clockEl);

          const splitIdx = players.length === 1 ? 1 : Math.floor(players.length / 2);
          for (let i = 0; i < splitIdx; i++) {
            broadcastStripEl.appendChild(createBroadcastSeatElement(players[i], i, false, isMulti));
          }
          broadcastStripEl.appendChild(centerStackEl);
          for (let i = splitIdx; i < players.length; i++) {
            broadcastStripEl.appendChild(createBroadcastSeatElement(players[i], i, true, isMulti));
          }
        }

        document.body.dataset.activePlayer = String(matchState.activePlayerIndex);
        document.body.dataset.playerCount = String(players.length);
        document.body.dataset.shotClock = formatShotClock(matchState.shotClockSec);
        document.body.dataset.playerScores = players.map((p) => p.score).join(',');
        document.body.dataset.framesWon = players.map((p) => p.framesWon).join(',');
        document.body.dataset.bestOf = String(matchState.bestOf);
        document.body.dataset.frameNumber = String(matchState.currentFrameNumber);
        document.body.dataset.remainingPoints = String(remainingPoints);
```

## 1.4 (ต่อ) handleHumanFoulOption (Foul put_back / play_self)
- ไฟล์: `index.html`
- บรรทัด: 9540-9620

```html
              nm.className = 'stats-lb-name';
              nm.textContent = p.name;
              const hb = document.createElement('span');
              hb.className = 'stats-lb-num';
              hb.textContent = String(p.highBreak);
              const b50 = document.createElement('span');
              b50.className = 'stats-lb-num';
              b50.textContent = String(p.breaks50Plus);
              const wl = document.createElement('span');
              wl.className = 'stats-lb-num';
              wl.textContent = `${p.framesWon}/${p.framesPlayed}`;
              row.append(nm, hb, b50, wl);
              statsLeaderboardEl.appendChild(row);
            }
          }
        }
        if (statsResetConfirmRowEl) {
          statsResetConfirmRowEl.hidden = !statsResetArmed;
        }
      }

      function openStatsModal() {
        closePlayerPopover();
        closeSpinOverlay();
        statsResetArmed = false;
        statsModalOpen = true;
        document.body.dataset.statsOpen = 'true';
        renderStatsModal();
        if (statsBackdropEl) statsBackdropEl.hidden = false;
        if (statsModalEl) statsModalEl.hidden = false;
      }

      function closeStatsModal() {
        if (!statsModalOpen && statsModalEl?.hidden) return;
        statsModalOpen = false;
        statsResetArmed = false;
        document.body.dataset.statsOpen = 'false';
        if (statsBackdropEl) statsBackdropEl.hidden = true;
        if (statsModalEl) statsModalEl.hidden = true;
        lastClockTickMs = performance.now();
        if (appMode === 'play' && playPhase === 'aiming') {
          scheduleBotTurnIfNeeded();
        }
      }

      function closeFoulOptionModal() {
        if (!foulOptionOpen && foulOptionModalEl?.hidden) return;
        foulOptionOpen = false;
        document.body.dataset.foulOption = 'false';
        if (foulOptionBackdropEl) foulOptionBackdropEl.hidden = true;
        if (foulOptionModalEl) foulOptionModalEl.hidden = true;
        lastClockTickMs = performance.now();
      }

      function openFoulOptionModal() {
        const decision = matchState.pendingFoulDecision;
        if (!decision || frameSummaryOpen) return;
        cancelBotTurn();
        endCuePlacementDrag();
        closeSpinOverlay();
        closePlayerPopover();
        heldKeys.clear();
        foulOptionOpen = true;
        document.body.dataset.foulOption = 'true';

        if (foulOptionKickerEl) {
          foulOptionKickerEl.textContent = `ฟาวล์ +${decision.penaltyPoints} แต้ม · ตา ${decision.deciderName}`;
        }
        if (foulOptionReasonEl) {
          const handText = decision.cueScratched ? ' · วางลูกขาวใน D-Zone' : '';
          foulOptionReasonEl.textContent = `${decision.reason}${handText}`;
        }
        if (foulFreeBallCalloutEl) {
          foulFreeBallCalloutEl.hidden = !decision.snookeredOnTarget;
        }
        if (foulPlaySelfBtnEl) {
          foulPlaySelfBtnEl.textContent = decision.snookeredOnTarget
            ? 'แทงเอง (Free Ball)'
            : 'แทงเอง';
        }
        if (foulPutBackBtnEl) {
```

## 1.4 (ต่อ) applyShotToMatchState & resolveFoulOption
- ไฟล์: `src/playerSystem.ts`
- บรรทัด: 330-680

```ts
  };
}

export type BreakBallKey = 'red' | 'yellow' | 'green' | 'brown' | 'blue' | 'pink' | 'black';
export type BreakBallCounts = Partial<Record<BreakBallKey, number>>;

export interface PlayerSeatState {
  id: string;
  name: string;
  avatarId: string;
  role: PlayerRole;
  score: number;
  currentBreak: number;
  breakBallCounts: BreakBallCounts;
  highBreak: number;
  matchHighBreak: number;
  framesWon: number;
}

export interface SnookerMatchState {
  frame: SnookerFrameState;
  players: PlayerSeatState[];
  activePlayerIndex: number;
  shotClockSec: number;
  lastTurnReason: 'pot' | 'miss' | 'foul' | 'timeout' | 'frame_over' | null;
  lastPenaltyRecipientIndex: number | null;
  bestOf: BestOfFrames;
  winsRequired: number;
  currentFrameNumber: number;
  frameStarterIndex: number;
  frameWinnerIndex: number | null;
  matchWinnerIndex: number | null;
  frameEndReason: 'cleared' | 'conceded' | null;
  pendingFoulDecision: PendingFoulDecision | null;
}

export interface CreateMatchPreserveOptions {
  framesWon?: readonly number[];
  matchHighBreaks?: readonly number[];
  currentFrameNumber?: number;
  frameStarterIndex?: number;
}

export function createInitialMatchState(
  config: MatchConfig,
  preserve?: readonly number[] | CreateMatchPreserveOptions,
): SnookerMatchState {
  const normalized = normalizeMatchConfig(config);
  const preserveOpts: CreateMatchPreserveOptions = Array.isArray(preserve)
    ? { framesWon: preserve as readonly number[] }
    : ((preserve ?? {}) as CreateMatchPreserveOptions);
  const starterIdx = Math.max(
    0,
    Math.min(normalized.seatCount - 1, preserveOpts.frameStarterIndex ?? 0),
  );
  const frameNum = Math.max(1, Math.round(preserveOpts.currentFrameNumber ?? 1));

  const players: PlayerSeatState[] = [];
  for (let i = 0; i < normalized.seatCount; i++) {
    const p = normalized.profiles[i];
    players.push({
      id: p.id,
      name: p.name,
      avatarId: p.avatarId,
      role: p.role,
      score: 0,
      currentBreak: 0,
      breakBallCounts: {},
      highBreak: 0,
      matchHighBreak: preserveOpts.matchHighBreaks?.[i] ?? 0,
      framesWon: preserveOpts.framesWon?.[i] ?? 0,
    });
  }

  return {
    frame: createInitialSnookerFrameState(),
    players,
    activePlayerIndex: starterIdx,
    shotClockSec: SHOT_CLOCK_SECONDS,
    lastTurnReason: null,
    lastPenaltyRecipientIndex: null,
    bestOf: normalized.bestOf,
    winsRequired: getWinsRequiredForBestOf(normalized.bestOf),
    currentFrameNumber: frameNum,
    frameStarterIndex: starterIdx,
    frameWinnerIndex: null,
    matchWinnerIndex: null,
    frameEndReason: null,
    pendingFoulDecision: null,
  };
}

export function syncMatchConfigProfiles(
  match: SnookerMatchState,
  config: MatchConfig,
): SnookerMatchState {
  const normalized = normalizeMatchConfig(config);
  if (normalized.seatCount !== match.players.length) {
    return createInitialMatchState(normalized);
  }
  const nextPlayers = match.players.map((seat, idx) => {
    const prof = normalized.profiles[idx];
    return {
      ...seat,
      name: prof.name,
      avatarId: prof.avatarId,
      role: prof.role,
    };
  });
  const nextWinsReq = getWinsRequiredForBestOf(normalized.bestOf);
  let nextMatchWinner = match.matchWinnerIndex;
  if (nextPlayers.length > 1) {
    const champIdx = nextPlayers.findIndex((p) => p.framesWon >= nextWinsReq);
    nextMatchWinner = champIdx >= 0 ? champIdx : null;
  }
  return {
    ...match,
    players: nextPlayers,
    bestOf: normalized.bestOf,
    winsRequired: nextWinsReq,
    matchWinnerIndex: nextMatchWinner,
  };
}

export function resolveFrameWinnerIndex(
  players: readonly PlayerSeatState[],
  excludeIndex?: number,
): number {
  let bestScore = -Infinity;
  let bestBreak = -Infinity;
  let bestIdx = 0;

  for (let i = 0; i < players.length; i++) {
    if (excludeIndex !== undefined && players.length > 1 && i === excludeIndex) continue;
    const p = players[i];
    if (p.score > bestScore || (p.score === bestScore && p.highBreak > bestBreak)) {
      bestScore = p.score;
      bestBreak = p.highBreak;
      bestIdx = i;
    }
  }
  return bestIdx;
}

export function applyShotToMatchState(
  match: SnookerMatchState,
  telemetry: ShotEvaluationTelemetry,
  ballsAfterShot: readonly PhysicsBall[],
): {
  nextMatch: SnookerMatchState;
  coloursToRespot: SnookerColourId[];
  isFoul: boolean;
  turnChanged: boolean;
  penaltyRecipientIndex: number | null;
  penaltyPoints: number;
} {
  const seatCount = match.players.length;
  const activeIdx = Math.max(0, Math.min(seatCount - 1, match.activePlayerIndex));
  const activeSeat = match.players[activeIdx];

  // Feed current active seat's score & break into pure WPBSA frame evaluator
  const seededFrame: SnookerFrameState = {
    ...match.frame,
    playerScore: activeSeat.score,
    currentBreak: activeSeat.currentBreak,
  };

  const evalRes = evaluateSnookerShotOutcome(seededFrame, telemetry, ballsAfterShot);
  const potDelta = Math.max(0, evalRes.nextState.playerScore - seededFrame.playerScore);
  const foulDelta = Math.max(0, evalRes.nextState.opponentScore - seededFrame.opponentScore);

  const nextPlayers = match.players.map((p) => ({
    ...p,
    breakBallCounts: { ...(p.breakBallCounts ?? {}) },
  }));
  let nextActiveIdx = activeIdx;
  let penaltyRecipientIndex: number | null = null;
  let penaltyPoints = 0;
  let turnChanged = false;
  let lastTurnReason: SnookerMatchState['lastTurnReason'] = 'miss';

  let pendingFoulDecision: PendingFoulDecision | null = null;
  let nextFreeBallActive = false;

  if (evalRes.isFoul) {
    nextPlayers[activeIdx].currentBreak = 0;
    nextPlayers[activeIdx].breakBallCounts = {};
    penaltyPoints = foulDelta;
    const cueAfter = ballsAfterShot.find((b) => b.id === 'cue');
    const snookeredOnTarget =
      evalRes.nextState.phase !== 'frame_over' &&
      !telemetry.cueScratched &&
      isCueBallSnookered(cueAfter, ballsAfterShot, evalRes.nextState.target, BALL_RADIUS);

    if (seatCount > 1) {
      const nextIdx = (activeIdx + 1) % seatCount;
      nextPlayers[nextIdx].score += foulDelta;
      penaltyRecipientIndex = nextIdx;
      if (evalRes.nextState.phase !== 'frame_over') {
        nextActiveIdx = nextIdx;
        turnChanged = true;
        pendingFoulDecision = {
          offenderIndex: activeIdx,
          offenderName: nextPlayers[activeIdx]?.name ?? 'คู่แข่ง',
          deciderIndex: nextIdx,
          deciderName: nextPlayers[nextIdx]?.name ?? 'ผู้เล่น',
          penaltyPoints: foulDelta,
          reason: evalRes.nextState.lastEvent?.reason ?? 'ทำฟาวล์',
          cueScratched: Boolean(telemetry.cueScratched),
          snookeredOnTarget,
        };
      }
    } else if (snookeredOnTarget) {
      // Single-player mode: automatically award Free Ball when snookered after a foul
      nextFreeBallActive = true;
    }
    lastTurnReason = evalRes.nextState.phase === 'frame_over' ? 'frame_over' : 'foul';
  } else if (potDelta > 0) {
    nextPlayers[activeIdx].score += potDelta;
    nextPlayers[activeIdx].currentBreak += potDelta;
    const nextCounts: BreakBallCounts = { ...(nextPlayers[activeIdx].breakBallCounts ?? {}) };
    for (const rawId of telemetry.pocketedIds) {
      if (rawId === 'cue') continue;
      if (isSnookerRedId(rawId)) {
        nextCounts.red = (nextCounts.red ?? 0) + 1;
      } else if (isSnookerColourId(rawId)) {
        nextCounts[rawId] = (nextCounts[rawId] ?? 0) + 1;
      }
    }
    nextPlayers[activeIdx].breakBallCounts = nextCounts;
    nextPlayers[activeIdx].highBreak = Math.max(
      nextPlayers[activeIdx].highBreak,
      nextPlayers[activeIdx].currentBreak,
    );
    nextPlayers[activeIdx].matchHighBreak = Math.max(
      nextPlayers[activeIdx].matchHighBreak,
      nextPlayers[activeIdx].highBreak,
    );
    turnChanged = false;
    lastTurnReason = evalRes.nextState.phase === 'frame_over' ? 'frame_over' : 'pot';
  } else {
    nextPlayers[activeIdx].currentBreak = 0;
    nextPlayers[activeIdx].breakBallCounts = {};
    if (seatCount > 1 && evalRes.nextState.phase !== 'frame_over') {
      nextActiveIdx = (activeIdx + 1) % seatCount;
      turnChanged = true;
    }
    lastTurnReason = evalRes.nextState.phase === 'frame_over' ? 'frame_over' : 'miss';
  }

  let frameWinnerIndex = match.frameWinnerIndex;
  let matchWinnerIndex = match.matchWinnerIndex;
  let frameEndReason = match.frameEndReason;

  if (evalRes.nextState.phase === 'frame_over') {
    const bestIdx = resolveFrameWinnerIndex(nextPlayers);
    nextPlayers[bestIdx].framesWon += 1;
    frameWinnerIndex = bestIdx;
    frameEndReason = 'cleared';
    if (seatCount === 1) {
      if (match.currentFrameNumber >= match.bestOf) {
        matchWinnerIndex = 0;
      }
    } else if (nextPlayers[bestIdx].framesWon >= match.winsRequired) {
      matchWinnerIndex = bestIdx;
    }
  }

  const nextLeaderOppScore =
    seatCount > 1
      ? nextPlayers.reduce(
          (mx, p, idx) => (idx === nextActiveIdx ? mx : Math.max(mx, p.score)),
          0,
        )
      : evalRes.nextState.opponentScore;

  return {
    coloursToRespot: evalRes.coloursToRespot,
    isFoul: evalRes.isFoul,
    turnChanged,
    penaltyRecipientIndex,
    penaltyPoints,
    nextMatch: {
      ...match,
      frame: {
        ...evalRes.nextState,
        freeBallActive: nextFreeBallActive,
        playerScore: nextPlayers[nextActiveIdx].score,
        opponentScore: nextLeaderOppScore,
        currentBreak: nextPlayers[nextActiveIdx].currentBreak,
        highBreak: Math.max(match.frame.highBreak, nextPlayers[activeIdx].highBreak),
      },
      players: nextPlayers,
      activePlayerIndex: nextActiveIdx,
      shotClockSec: SHOT_CLOCK_SECONDS,
      lastTurnReason,
      lastPenaltyRecipientIndex: penaltyRecipientIndex,
      frameWinnerIndex,
      matchWinnerIndex,
      frameEndReason,
      pendingFoulDecision,
    },
  };
}

export function resolveFoulOption(
  match: SnookerMatchState,
  choice: FoulOptionChoice,
): SnookerMatchState {
  const decision = match.pendingFoulDecision;
  if (!decision || match.frame.phase === 'frame_over') {
    return {
      ...match,
      pendingFoulDecision: null,
    };
  }

  const nextActiveIdx =
    choice === 'put_back' ? decision.offenderIndex : decision.deciderIndex;
  // WPBSA Rule 3.12: Free Ball only applies if the non-offending player elects to play;
  // if the offender is put back in to play again, they do NOT receive a Free Ball.
  const freeBallActive = choice === 'play_self' && decision.snookeredOnTarget;
  const nextOppScore =
    match.players.length > 1
      ? match.players.reduce(
          (mx, p, idx) => (idx === nextActiveIdx ? mx : Math.max(mx, p.score)),
          0,
        )
      : match.frame.opponentScore;

  return {
    ...match,
    activePlayerIndex: nextActiveIdx,
    shotClockSec: SHOT_CLOCK_SECONDS,
    pendingFoulDecision: null,
    frame: {
      ...match.frame,
      freeBallActive,
      playerScore: match.players[nextActiveIdx]?.score ?? 0,
      opponentScore: nextOppScore,
      currentBreak: 0,
    },
  };
}

export function canActivePlayerConcede(
  match: SnookerMatchState,
  remainingPointsOnTable: number,
): {
  allowed: boolean;
  deficit: number;
```

## 1.5 src/multiplayerRoom.ts ทั้งไฟล์ (Types, Supabase Room, Interpolation Buffer, Dedupe)
- ไฟล์: `src/multiplayerRoom.ts`
- บรรทัด: 1-591

```ts
import { createClient, type RealtimeChannel, type SupabaseClient } from '@supabase/supabase-js';

export interface OnlineRoomRow {
  room_code: string;
  max_players: number;
  best_of: 1 | 3 | 5;
  host_client_id: string;
  status: 'waiting' | 'playing' | 'finished';
  cloth_theme: string;
}

export interface OnlineRoomPlayerRow {
  id: string;
  room_code: string;
  client_id: string;
  slot_index: number;
  player_name: string;
  avatar_id: string;
  is_host: boolean;
}

export interface OnlineRoomSession {
  room: OnlineRoomRow;
  players: OnlineRoomPlayerRow[];
  mySlotIndex: number;
  isHost: boolean;
}

export interface BallTickItem {
  id: string;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  pocketedId: string | null;
  pocketStage: string;
}

export interface SoundEventItem {
  seq: number;
  shotId: string;
  type: 'hit' | 'cushion' | 'pot' | 'rail';
  ballIds: string[];
  intensity: number;
  t: number;
}

export type OnlineBroadcastEvent =
  | { type: 'lobby_refresh' }
  | { type: 'match_start' }
  | { type: 'aim_update'; slotIndex: number; aimAngle: number; cueSpinX: number; cueSpinY: number }
  | { type: 'd_zone_place'; slotIndex: number; x: number; z: number }
  | {
      type: 'shot_fire';
      shotId: string;
      slotIndex: number;
      aimAngle: number;
      pullRatio: number;
      cueSpinX: number;
      cueSpinY: number;
      cueBallX: number;
      cueBallZ: number;
    }
  | {
      type: 'balls_tick';
      seq: number;
      shotId: string;
      t: number;
      final?: boolean;
      balls: BallTickItem[];
      soundEvents?: SoundEventItem[];
    }
  | { type: 'sound_events'; shotId: string; events: SoundEventItem[] }
  | { type: 'state_sync'; shotId?: string; snapshot: unknown }
  | { type: 'foul_decision'; slotIndex: number; choice: 'play_self' | 'put_back'; snapshot?: unknown }
  | { type: 'next_frame'; slotIndex: number };

const CLIENT_ID_STORAGE_KEY = 'snooker_online_client_id_v1';

let cachedClient: SupabaseClient | null = null;
let inMemoryTabClientId: string | null = null;

const DEFAULT_SUPABASE_URL = 'https://vssajtryojyaaiqxjhrg.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_S_WFCBBs22hlyXJEx7eKEQ_X70K0SY7';

export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient) return cachedClient;
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
  const url =
    env.VITE_SUPABASE_URL ||
    env.NEXT_PUBLIC_SUPABASE_URL ||
    DEFAULT_SUPABASE_URL;
  const key =
    env.VITE_SUPABASE_ANON_KEY ||
    env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    DEFAULT_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) return null;
  cachedClient = createClient(url, key, {
    realtime: {
      params: { eventsPerSecond: 30 },
    },
  });
  return cachedClient;
}

export function isSupabaseConfigured(): boolean {
  return getSupabaseClient() !== null;
}

export function getOrCreateTabClientId(): string {
  if (inMemoryTabClientId) return inMemoryTabClientId;
  inMemoryTabClientId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `tab_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return inMemoryTabClientId;
}

async function fetchRoomAndPlayers(
  supabase: SupabaseClient,
  roomCode: string,
): Promise<{ room: OnlineRoomRow; players: OnlineRoomPlayerRow[] } | null> {
  const { data: room, error: roomErr } = await supabase
    .from('snooker_rooms')
    .select('*')
    .eq('room_code', roomCode)
    .maybeSingle();

  if (roomErr) throw roomErr;
  if (!room) return null;

  const { data: players, error: playersErr } = await supabase
    .from('snooker_room_players')
    .select('*')
    .eq('room_code', roomCode)
    .order('slot_index', { ascending: true });

  if (playersErr) throw playersErr;
  return {
    room: room as OnlineRoomRow,
    players: (players ?? []) as OnlineRoomPlayerRow[],
  };
}

export async function createOnlineRoom(params: {
  maxPlayers: number;
  bestOf: 1 | 3 | 5;
  clothTheme: string;
  playerName: string;
  avatarId: string;
}): Promise<OnlineRoomSession> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('ยังไม่ได้ตั้งค่า Supabase URL / Key');
  }
  const clientId = getOrCreateTabClientId();
  const maxPlayers = Math.max(2, Math.min(4, Math.round(params.maxPlayers)));

  let roomCode = '';
  let createdRoom: OnlineRoomRow | null = null;
  for (let attempt = 0; attempt < 6; attempt++) {
    const candidate = String(Math.floor(1000 + Math.random() * 9000));
    const { data, error } = await supabase
      .from('snooker_rooms')
      .insert({
        room_code: candidate,
        max_players: maxPlayers,
        best_of: params.bestOf,
        host_client_id: clientId,
        status: 'waiting',
        cloth_theme: params.clothTheme,
      })
      .select()
      .single();

    if (!error && data) {
      roomCode = candidate;
      createdRoom = data as OnlineRoomRow;
      break;
    }
  }

  if (!createdRoom || !roomCode) {
    throw new Error('ไม่สามารถสร้างเลขห้องได้ กรุณาลองใหม่อีกครั้ง');
  }

  const { data: playerRow, error: playerErr } = await supabase
    .from('snooker_room_players')
    .insert({
      room_code: roomCode,
      client_id: clientId,
      slot_index: 0,
      player_name: params.playerName.trim() || 'ผู้เล่น 1',
      avatar_id: params.avatarId || 'classic',
      is_host: true,
    })
    .select()
    .single();

  if (playerErr || !playerRow) {
    await supabase.from('snooker_rooms').delete().eq('room_code', roomCode);
    throw new Error(playerErr?.message || 'ไม่สามารถเข้าห้องที่สร้างได้');
  }

  return {
    room: createdRoom,
    players: [playerRow as OnlineRoomPlayerRow],
    mySlotIndex: 0,
    isHost: true,
  };
}

export async function joinOnlineRoom(params: {
  roomCode: string;
  playerName: string;
  avatarId: string;
}): Promise<OnlineRoomSession> {
  const supabase = getSupabaseClient();
  if (!supabase) {
    throw new Error('ยังไม่ได้ตั้งค่า Supabase URL / Key');
  }
  const cleanCode = params.roomCode.replace(/\D+/g, '');
  if (!cleanCode) {
    throw new Error('กรุณากรอกเลขห้องเป็นตัวเลข');
  }
  const clientId = getOrCreateTabClientId();

  const snapshot = await fetchRoomAndPlayers(supabase, cleanCode);
  if (!snapshot) {
    throw new Error(`ไม่พบห้องเลข ${cleanCode}`);
  }
  const { room, players } = snapshot;

  const existing = players.find((p) => p.client_id === clientId);
  if (existing) {
    return {
      room,
      players,
      mySlotIndex: existing.slot_index,
      isHost: existing.is_host,
    };
  }

  if (room.status !== 'waiting') {
    throw new Error(`ห้อง ${cleanCode} เริ่มเกมไปแล้ว`);
  }

  const usedSlots = new Set(players.map((p) => p.slot_index));
  let openSlot = -1;
  for (let i = 0; i < room.max_players; i++) {
    if (!usedSlots.has(i)) {
      openSlot = i;
      break;
    }
  }
  if (openSlot < 0) {
    throw new Error(`ห้อง ${cleanCode} เต็มแล้ว (${players.length}/${room.max_players})`);
  }

  const { error: insertErr } = await supabase.from('snooker_room_players').insert({
    room_code: cleanCode,
    client_id: clientId,
    slot_index: openSlot,
    player_name: params.playerName.trim() || `ผู้เล่น ${openSlot + 1}`,
    avatar_id: params.avatarId || 'classic',
    is_host: false,
  });

  if (insertErr) {
    throw new Error('เข้าห้องไม่สำเร็จ (ช่องอาจถูกแย่งไปพอดี) กรุณาลองใหม่');
  }

  const updated = await fetchRoomAndPlayers(supabase, cleanCode);
  if (!updated) {
    throw new Error('ไม่พบข้อมูลห้องหลังเข้าร่วม');
  }

  return {
    room: updated.room,
    players: updated.players,
    mySlotIndex: openSlot,
    isHost: false,
  };
}

export async function startOnlineRoomMatch(roomCode: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  const { error } = await supabase
    .from('snooker_rooms')
    .update({ status: 'playing' })
    .eq('room_code', roomCode);
  if (error) throw error;
}

export async function leaveOnlineRoom(roomCode: string, isHost: boolean): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase || !roomCode) return;
  const clientId = getOrCreateTabClientId();
  if (isHost) {
    await supabase.from('snooker_rooms').delete().eq('room_code', roomCode);
  } else {
    await supabase
      .from('snooker_room_players')
      .delete()
      .eq('room_code', roomCode)
      .eq('client_id', clientId);
  }
}

export interface RoomSubscriptionHandle {
  sendBroadcast: (event: OnlineBroadcastEvent) => Promise<void>;
  unsubscribe: () => Promise<void>;
}

export function subscribeToOnlineRoom(
  roomCode: string,
  handlers: {
    onRoomStateChange: (room: OnlineRoomRow | null, players: OnlineRoomPlayerRow[]) => void;
    onBroadcast: (event: OnlineBroadcastEvent) => void;
  },
): RoomSubscriptionHandle {
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      sendBroadcast: async () => {},
      unsubscribe: async () => {},
    };
  }

  const refresh = async () => {
    try {
      const data = await fetchRoomAndPlayers(supabase, roomCode);
      if (!data) {
        lastRoomStatus = '';
        handlers.onRoomStateChange(null, []);
      } else {
        lastRoomStatus = data.room.status;
        handlers.onRoomStateChange(data.room, data.players);
      }
    } catch {}
  };

  let stopped = false;
  let lastRoomStatus = '';
  const pollTimer = window.setInterval(() => {
    if (!stopped && lastRoomStatus !== 'playing') {
      void refresh();
    }
  }, 1500);

  const channel: RealtimeChannel = supabase
    .channel(`snooker-room-${roomCode}`, {
      config: { broadcast: { self: false } },
    })
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'snooker_room_players',
        filter: `room_code=eq.${roomCode}`,
      },
      () => {
        void refresh();
      },
    )
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'snooker_rooms',
        filter: `room_code=eq.${roomCode}`,
      },
      () => {
        void refresh();
      },
    )
    .on('broadcast', { event: 'game' }, ({ payload }) => {
      if (payload && typeof payload === 'object') {
        const evt = payload as OnlineBroadcastEvent;
        if (evt.type === 'lobby_refresh') {
          void refresh();
          return;
        }
        handlers.onBroadcast(evt);
      }
    })
    .subscribe((status) => {
      if (status === 'SUBSCRIBED') {
        void refresh();
        void channel.send({
          type: 'broadcast',
          event: 'game',
          payload: { type: 'lobby_refresh' },
        });
      }
    });

  return {
    sendBroadcast: async (event: OnlineBroadcastEvent) => {
      await channel.send({
        type: 'broadcast',
        event: 'game',
        payload: event,
      });
    },
    unsubscribe: async () => {
      stopped = true;
      window.clearInterval(pollTimer);
      await supabase.removeChannel(channel);
    },
  };
}

export const SPECTATOR_INTERP_CONFIG = {
  delayMs: 80,
  maxExtrapolateMs: 100,
  staleTimeoutMs: 1500,
} as const;

export interface BufferedBallTick {
  seq: number;
  shotId: string;
  t: number;
  recvMs: number;
  final: boolean;
  balls: Map<string, BallTickItem>;
}

export interface SpectatorShotBuffer {
  shotId: string;
  highestSeq: number;
  baseLocalMs: number | null;
  lastRecvMs: number;
  finalReceived: boolean;
  ticks: BufferedBallTick[];
  seenSoundSeqs: Set<number>;
}

export function createSpectatorShotBuffer(shotId: string, nowMs: number): SpectatorShotBuffer {
  return {
    shotId,
    highestSeq: 0,
    baseLocalMs: null,
    lastRecvMs: nowMs,
    finalReceived: false,
    ticks: [],
    seenSoundSeqs: new Set<number>(),
  };
}

export function pushBallTickToBuffer(
  buffer: SpectatorShotBuffer,
  packet: {
    seq: number;
    shotId: string;
    t: number;
    final?: boolean;
    balls: readonly BallTickItem[];
  },
  recvMs: number,
): boolean {
  if (!packet || packet.shotId !== buffer.shotId) return false;
  if (packet.seq <= buffer.highestSeq) return false;

  buffer.highestSeq = packet.seq;
  buffer.lastRecvMs = recvMs;
  if (packet.final) buffer.finalReceived = true;

  if (buffer.baseLocalMs === null) {
    buffer.baseLocalMs = recvMs - packet.t * 1000;
  }

  const ballsMap = new Map<string, BallTickItem>();
  for (const b of packet.balls) {
    ballsMap.set(b.id, b);
  }

  buffer.ticks.push({
    seq: packet.seq,
    shotId: packet.shotId,
    t: packet.t,
    recvMs,
    final: Boolean(packet.final),
    balls: ballsMap,
  });

  // Keep buffer bounded (~32 recent ticks) while preserving interpolation window
  if (buffer.ticks.length > 32) {
    buffer.ticks.splice(0, buffer.ticks.length - 32);
  }
  return true;
}

export function extractNewSoundEvents(
  buffer: SpectatorShotBuffer,
  events: readonly SoundEventItem[] | undefined,
): SoundEventItem[] {
  if (!events || events.length === 0) return [];
  const fresh: SoundEventItem[] = [];
  const sorted = [...events].sort((a, b) => a.seq - b.seq);
  for (const ev of sorted) {
    if (ev.shotId !== buffer.shotId) continue;
    if (buffer.seenSoundSeqs.has(ev.seq)) continue;
    buffer.seenSoundSeqs.add(ev.seq);
    fresh.push(ev);
  }
  return fresh;
}

export function sampleInterpolatedBalls(
  buffer: SpectatorShotBuffer,
  nowMs: number,
  delayMs = SPECTATOR_INTERP_CONFIG.delayMs,
  maxExtrapolateMs = SPECTATOR_INTERP_CONFIG.maxExtrapolateMs,
): Map<string, BallTickItem> | null {
  const ticks = buffer.ticks;
  if (ticks.length === 0 || buffer.baseLocalMs === null) return null;

  const latest = ticks[ticks.length - 1];
  if (buffer.finalReceived && nowMs - latest.recvMs >= delayMs) {
    return new Map(latest.balls);
  }

  const targetSimTime = (nowMs - delayMs - buffer.baseLocalMs) / 1000;
  const earliest = ticks[0];

  if (targetSimTime <= earliest.t) {
    return new Map(earliest.balls);
  }

  if (targetSimTime >= latest.t) {
    if (latest.final) {
      return new Map(latest.balls);
    }
    const extraSec = Math.min(maxExtrapolateMs / 1000, Math.max(0, targetSimTime - latest.t));
    const out = new Map<string, BallTickItem>();
    for (const [id, b] of latest.balls.entries()) {
      if (b.pocketedId || extraSec <= 0) {
        out.set(id, b);
      } else {
        out.set(id, {
          ...b,
          x: b.x + b.vx * extraSec,
          z: b.z + b.vz * extraSec,
        });
      }
    }
    return out;
  }

  let tickA = earliest;
  let tickB = latest;
  for (let i = 0; i < ticks.length - 1; i++) {
    if (ticks[i].t <= targetSimTime && ticks[i + 1].t >= targetSimTime) {
      tickA = ticks[i];
      tickB = ticks[i + 1];
      break;
    }
  }

  const span = Math.max(1e-5, tickB.t - tickA.t);
  const alpha = Math.min(1, Math.max(0, (targetSimTime - tickA.t) / span));
  const out = new Map<string, BallTickItem>();

  for (const [id, bB] of tickB.balls.entries()) {
    const bA = tickA.balls.get(id);
    if (!bA || (bA.pocketedId !== bB.pocketedId && bB.pocketedId !== null)) {
      out.set(id, bB);
      continue;
    }
    out.set(id, {
      id,
      x: bA.x + (bB.x - bA.x) * alpha,
      y: bA.y + (bB.y - bA.y) * alpha,
      z: bA.z + (bB.z - bA.z) * alpha,
      vx: bA.vx + (bB.vx - bA.vx) * alpha,
      vz: bA.vz + (bB.vz - bA.vz) * alpha,
      pocketedId: bB.pocketedId,
      pocketStage: bB.pocketStage,
    });
  }
  return out;
}


```

## 1.5 (ต่อ) shot_fire ฝั่งส่ง (releasePullShot)
- ไฟล์: `index.html`
- บรรทัด: 11880-11965

```html

      if (ppNameInputEl) {
        ppNameInputEl.addEventListener('input', () => {
          const fallback = `Player ${editingSeatIdx + 1}`;
          const nextName =
            ppNameInputEl.value.trim().length > 0
              ? ppNameInputEl.value.trim().replace(/\s+/g, ' ').slice(0, 18)
              : fallback;
          matchConfig.profiles[editingSeatIdx].name = nextName;
          if (playSubMode === 'local' || editingSeatIdx === 0) {
            localMatchConfig.profiles[editingSeatIdx].name = nextName;
            saveLocalMatchConfig();
          }
          matchState = syncMatchConfigProfiles(matchState, matchConfig);
          updateScoreUI();
          const activeTab = ppSeatTabsEl?.querySelector(`[data-edit-seat="${editingSeatIdx}"]`);
          if (activeTab) activeTab.textContent = `${editingSeatIdx + 1}. ${nextName}`;
        });
      }

      if (ppRoleGroupEl) {
        for (const btn of ppRoleGroupEl.querySelectorAll('[data-seat-role]')) {
          btn.addEventListener('click', () => {
            const role = btn.getAttribute('data-seat-role');
            if (role !== 'human' && role !== 'bot') return;
            if (playSubMode === 'ai') {
              playSubMode = 'local';
              localMatchConfig.seatCount = 2;
              localMatchConfig.profiles[0] = { ...matchConfig.profiles[0] };
              localMatchConfig.profiles[1] = { ...matchConfig.profiles[1] };
              matchConfig = localMatchConfig;
              saveAiSubState();
            }
            const prof = matchConfig.profiles[editingSeatIdx];
            prof.role = role;
            if (role === 'bot' && prof.avatarId === 'amber-lady') {
              prof.avatarId = 'cyber-bot';
            } else if (role === 'human' && prof.avatarId === 'cyber-bot') {
              prof.avatarId = 'amber-lady';
            }
            saveLocalMatchConfig();
            syncModeButtonsAndBodyAttributes();
            matchState = syncMatchConfigProfiles(matchState, matchConfig);
            if (!isBotTurnActive()) {
              cancelBotTurn();
            }
            updateScoreUI();
            updateCueRigVisual(0);
            updatePullBarUI(pullRatio);
            renderPopoverUI();
            requestRender();
          });
        }
      }

      // 45s Shot Clock Ticker (independent of on-demand Three.js renders)
      window.setInterval(() => {
        const now = performance.now();
        const elapsed = Math.min(1.0, Math.max(0, (now - lastClockTickMs) / 1000));
        lastClockTickMs = now;

        const clockRunning =
          appScreenState === 'playing' &&
          appMode === 'play' &&
          !potDemoActive &&
          !frameSummaryOpen &&
          !foulOptionOpen &&
          !statsModalOpen &&
          (playPhase === 'aiming' || playPhase === 'pulling') &&
          matchState.frame.phase !== 'frame_over' &&
          !spinOverlayOpen &&
          !profilePopoverOpen &&
          !isBotTurnActive();

        if (!clockRunning) return;

        matchState.shotClockSec = Math.max(0, matchState.shotClockSec - elapsed);
        updateClockUI();

        if (matchState.shotClockSec <= 0) {
          endCuePlacementDrag();
          if (playPhase === 'pulling') {
            pullPointerId = null;
            pullRatio = 0;
            setPlayPhase('aiming');
            updatePullBarUI(0);
```

# ระดับ 2 (ควรมี)

## 2.2 กฎสนุกเกอร์: respotColourBallsInOrder & evaluateSnookerShotOutcome
- ไฟล์: `src/snookerMath.ts`
- บรรทัด: 2080-2713

```ts
    const dx = b.x - x;
    const dz = b.z - z;
    if (dx * dx + dz * dz < minSepSq) {
      return false;
    }
  }
  return true;
}

export interface RespotPositionResult {
  x: number;
  z: number;
  spotUsed: SnookerColourId | 'top_line' | 'fallback';
}

export function resolveColourRespotPosition(
  ballId: SnookerColourId,
  balls: readonly PhysicsBall[],
  spec: TableSpec = SNOOKER_TABLE_SPEC,
  ballRadius = BALL_RADIUS,
): RespotPositionResult {
  const ownSpot = spec.spots[ballId];
  if (isSpotPositionClear(ownSpot.x, ownSpot.z, balls, ballId, spec, ballRadius)) {
    return { x: ownSpot.x, z: ownSpot.z, spotUsed: ballId };
  }

  for (const candidate of SNOOKER_SPOT_PRIORITY_ORDER) {
    if (candidate === ballId) continue;
    const spot = spec.spots[candidate];
    if (isSpotPositionClear(spot.x, spot.z, balls, ballId, spec, ballRadius)) {
      return { x: spot.x, z: spot.z, spotUsed: candidate };
    }
  }

  // WPBSA Rule 3.7(c): all 6 spots occupied -> place as near as possible to own spot toward top cushion (-Z)
  const minZ = -(spec.bedLength / 2 - ballRadius - 0.006);
  const maxZ = spec.bedLength / 2 - ballRadius - 0.006;
  const step = 0.01;
  for (let z = ownSpot.z - step; z >= minZ; z -= step) {
    if (isSpotPositionClear(ownSpot.x, z, balls, ballId, spec, ballRadius)) {
      return { x: ownSpot.x, z, spotUsed: 'top_line' };
    }
  }
  for (let z = ownSpot.z + step; z <= maxZ; z += step) {
    if (isSpotPositionClear(ownSpot.x, z, balls, ballId, spec, ballRadius)) {
      return { x: ownSpot.x, z, spotUsed: 'top_line' };
    }
  }

  // Emergency radial spiral if an entire vertical line is packed
  for (let radius = step; radius <= 3.0; radius += 0.04) {
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      const cx = ownSpot.x + Math.cos(ang) * radius;
      const cz = ownSpot.z + Math.sin(ang) * radius;
      if (isSpotPositionClear(cx, cz, balls, ballId, spec, ballRadius)) {
        return { x: cx, z: cz, spotUsed: 'fallback' };
      }
    }
  }

  return { x: ownSpot.x, z: ownSpot.z, spotUsed: ballId };
}

export interface RespottedBallRecord {
  ballId: SnookerColourId;
  x: number;
  z: number;
  spotUsed: RespotPositionResult['spotUsed'];
}

export function respotColourBallsInOrder(
  ballIds: readonly string[],
  balls: PhysicsBall[],
  spec: TableSpec = SNOOKER_TABLE_SPEC,
  ballRadius = BALL_RADIUS,
): RespottedBallRecord[] {
  const uniqueColours = Array.from(new Set(ballIds.filter(isSnookerColourId)));
  uniqueColours.sort((a, b) => getSnookerBallPointValue(b) - getSnookerBallPointValue(a));

  const touchedPockets = new Set<string>();
  const respotted: RespottedBallRecord[] = [];

  for (const colourId of uniqueColours) {
    const ball = balls.find((b) => b.id === colourId);
    if (!ball) continue;
    if (ball.pocketedId) {
      touchedPockets.add(ball.pocketedId);
    }

    const pos = resolveColourRespotPosition(colourId, balls, spec, ballRadius);
    ball.x = pos.x;
    ball.y = ballRadius;
    ball.z = pos.z;
    ball.vx = 0;
    ball.vz = 0;
    delete ball.spinVx;
    delete ball.spinVz;
    delete ball.spinSide;
    delete ball.spinSideVel;
    delete ball.pocketedId;
    delete ball.pocketProgress;
    delete ball.pocketStage;
    delete ball.pocketDropVy;
    delete ball.pocketRailDist;
    delete ball.pocketRailVel;
    delete ball.pocketSlot;
    delete ball.pocketEntryX;
    delete ball.pocketEntryZ;
    delete ball.pocketEntrySpeed;

    respotted.push({
      ballId: colourId,
      x: pos.x,
      z: pos.z,
      spotUsed: pos.spotUsed,
    });
  }

  // Re-compact runner-rail slots in any pocket from which a colour ball was removed
  for (const pocketId of touchedPockets) {
    const remaining = balls
      .filter((b) => b.pocketedId === pocketId)
      .sort((a, b) => (a.pocketSlot ?? 0) - (b.pocketSlot ?? 0));
    remaining.forEach((b, idx) => {
      const slot = Math.min(3, idx);
      b.pocketSlot = slot;
      if (b.pocketStage === 'rest' || (b.pocketProgress ?? 0) >= 2) {
        const restPos = computePocketedBallPosition(
          pocketId,
          2,
          b.pocketEntryX ?? 0,
          b.pocketEntryZ ?? 0,
          slot,
          ballRadius,
          spec,
        );
        b.x = restPos.x;
        b.y = restPos.y;
        b.z = restPos.z;
      }
    });
  }

  return respotted;
}

export interface ShotEvaluationTelemetry {
  firstContactBallId: string | null;
  pocketedIds: readonly string[];
  cueScratched: boolean;
}

export interface SnookerFrameEvent {
  type: 'pot' | 'foul' | 'miss' | 'frame_over';
  points: number;
  foulPenalty: number;
  reason?: string;
  pottedLabels: string[];
  respotted: RespottedBallRecord[];
  wasFreeBall?: boolean;
}

export interface SnookerFrameState {
  phase: SnookerFramePhase;
  target: SnookerTarget;
  playerScore: number;
  opponentScore: number;
  currentBreak: number;
  highBreak: number;
  redsRemaining: number;
  freeBallActive: boolean;
  lastEvent: SnookerFrameEvent | null;
}

export function createInitialSnookerFrameState(): SnookerFrameState {
  return {
    phase: 'reds_cycle',
    target: 'red',
    playerScore: 0,
    opponentScore: 0,
    currentBreak: 0,
    highBreak: 0,
    redsRemaining: 15,
    freeBallActive: false,
    lastEvent: null,
  };
}

export function countRedsOnTable(balls: readonly PhysicsBall[]): number {
  let count = 0;
  for (const b of balls) {
    if (!b.pocketedId && b.y >= 0 && isSnookerRedId(b.id)) {
      count++;
    }
  }
  return count;
}

export function getFreeBallPointValue(
  frame: Pick<SnookerFrameState, 'phase' | 'target'>,
): number {
  if (frame.target === 'red') return SNOOKER_BALL_POINTS.red;
  if (frame.phase === 'clearing' && isSnookerColourId(frame.target)) {
    return getSnookerBallPointValue(frame.target);
  }
  return SNOOKER_BALL_POINTS.red;
}

export function computeRemainingPointsOnTable(
  frame: Pick<SnookerFrameState, 'phase'> &
    Partial<Pick<SnookerFrameState, 'freeBallActive' | 'target'>>,
  balls: readonly PhysicsBall[],
): number {
  if (frame.phase === 'frame_over') return 0;

  const reds = countRedsOnTable(balls);
  const allColoursTotal = 27; // 2 + 3 + 4 + 5 + 6 + 7
  const freeBallBonus = frame.freeBallActive
    ? frame.target === 'red'
      ? 8
      : frame.phase === 'clearing' && frame.target && isSnookerColourId(frame.target)
        ? getSnookerBallPointValue(frame.target)
        : 0
    : 0;

  if (frame.phase === 'post_last_red_colour') {
    return 7 + allColoursTotal;
  }

  if (frame.phase === 'reds_cycle') {
    return reds * 8 + allColoursTotal + freeBallBonus;
  }

  // clearing phase: sum remaining colour balls still on table
  let colourPts = 0;
  for (const cid of SNOOKER_COLOUR_IDS) {
    const b = balls.find((ball) => ball.id === cid);
    if (b && !b.pocketedId && b.y >= 0) {
      colourPts += getSnookerBallPointValue(cid);
    }
  }
  return reds * 8 + colourPts + freeBallBonus;
}

function isRayCorridorBlocked(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  balls: readonly PhysicsBall[],
  ignoreIds: ReadonlySet<string>,
  minClearDist: number,
): boolean {
  const vx = bx - ax;
  const vz = bz - az;
  const lenSq = vx * vx + vz * vz;
  if (lenSq <= 1e-8) return false;
  const minClearSq = minClearDist * minClearDist;
  for (const b of balls) {
    if (b.pocketedId || b.y < 0 || ignoreIds.has(b.id)) continue;
    const t = Math.max(0, Math.min(1, ((b.x - ax) * vx + (b.z - az) * vz) / lenSq));
    const px = ax + vx * t;
    const pz = az + vz * t;
    const dSq = (b.x - px) * (b.x - px) + (b.z - pz) * (b.z - pz);
    if (dSq < minClearSq) return true;
  }
  return false;
}

/**
 * Checks official WPBSA Rule 3.10: a player is snookered when the cue ball
 * cannot strike ANY ball-on directly in a straight line on both extreme edges.
 */
export function isCueBallSnookered(
  cueBall: Pick<PhysicsBall, 'x' | 'z' | 'y' | 'pocketedId'> | null | undefined,
  balls: readonly PhysicsBall[],
  target: SnookerTarget,
  ballRadius = BALL_RADIUS,
): boolean {
  if (!cueBall || cueBall.pocketedId || cueBall.y < 0) return false;
  if (target === 'none') return false;

  const activeBalls = balls.filter((b) => !b.pocketedId && b.y >= 0 && b.id !== 'cue');
  const targets =
    target === 'red'
      ? activeBalls.filter((b) => isSnookerRedId(b.id))
      : target === 'colour'
        ? activeBalls.filter((b) => isSnookerColourId(b.id))
        : isSnookerColourId(target)
          ? activeBalls.filter((b) => b.id === target)
          : [];

  if (targets.length === 0) return false;

  const edgeClearRadius = ballRadius * 1.98;
  const edgeSweepRadius = ballRadius * 1.98;

  for (const tb of targets) {
    const dx = tb.x - cueBall.x;
    const dz = tb.z - cueBall.z;
    const dist = Math.hypot(dx, dz);
    if (dist <= edgeSweepRadius + 1e-4) {
      // Touching or near-touching ball-on: both extreme edges are open
      return false;
    }

    const baseAngle = Math.atan2(dx, dz);
    const sinPhi = Math.min(0.995, edgeSweepRadius / dist);
    const tangentDist = Math.sqrt(Math.max(0, dist * dist - (sinPhi * dist) ** 2));
    const phi = Math.asin(sinPhi);
    const ignore = new Set(['cue', tb.id]);

    let bothEdgesOpen = true;
    for (const side of [-1, 1] as const) {
      const ang = baseAngle + side * phi;
      const gx = cueBall.x + Math.sin(ang) * tangentDist;
      const gz = cueBall.z + Math.cos(ang) * tangentDist;
      if (isRayCorridorBlocked(cueBall.x, cueBall.z, gx, gz, balls, ignore, edgeClearRadius)) {
        bothEdgesOpen = false;
        break;
      }
    }

    if (bothEdgesOpen) {
      return false;
    }
  }

  return true;
}

export function evaluateSnookerShotOutcome(
  state: SnookerFrameState,
  telemetry: ShotEvaluationTelemetry,
  ballsAfterShot: readonly PhysicsBall[],
): {
  nextState: SnookerFrameState;
  coloursToRespot: SnookerColourId[];
  isFoul: boolean;
} {
  const redsLeft = countRedsOnTable(ballsAfterShot);
  const nonCuePocketed = telemetry.pocketedIds.filter((id) => id !== 'cue');
  const pottedReds = nonCuePocketed.filter(isSnookerRedId);
  const pottedColours = Array.from(new Set(nonCuePocketed.filter(isSnookerColourId)));
  const firstContact = telemetry.firstContactBallId;
  const isFreeBallShot = Boolean(state.freeBallActive) && (state.target === 'red' || state.phase === 'clearing');

  const targetValue =
    state.target === 'red' || state.target === 'colour' || state.target === 'none'
      ? 1
      : getSnookerBallPointValue(state.target);
  const firstContactValue = firstContact ? getSnookerBallPointValue(firstContact) : 0;
  const maxPottedValue = nonCuePocketed.reduce(
    (mx, id) => Math.max(mx, getSnookerBallPointValue(id)),
    0,
  );

  let isFoul = false;
  let foulReason = '';
  let freeBallNominatedId: string | null = null;
  let freeBallRespottedColour: SnookerColourId | null = null;

  if (telemetry.cueScratched) {
    isFoul = true;
    foulReason = 'ลูกขาวลงหลุม';
  } else if (!firstContact) {
    isFoul = true;
    foulReason = 'แทงไม่โดนลูกเป้า';
  } else if (isFreeBallShot) {
    freeBallNominatedId = firstContact;
    if (state.target === 'red') {
      if (isSnookerColourId(firstContact)) {
        // Free ball on Reds: nominated a colour as red-equivalent (1 pt)
        if (pottedColours.some((c) => c !== firstContact)) {
          const wrongC = pottedColours.find((c) => c !== firstContact)!;
          isFoul = true;
          foulReason = `ลง${getSnookerBallThaiLabel(wrongC)}ผิดกติกา Free Ball`;
        } else if (pottedColours.includes(firstContact)) {
          freeBallRespottedColour = firstContact;
        }
      } else {
        // Hit a real red during Free Ball on Reds
        if (pottedColours.length > 0) {
          isFoul = true;
          foulReason = `ลง${getSnookerBallThaiLabel(pottedColours[0])}ผิดกติกา`;
        }
      }
    } else if (state.phase === 'clearing' && isSnookerColourId(state.target)) {
      if (firstContact === state.target) {
        if (pottedReds.length > 0 || pottedColours.some((c) => c !== state.target)) {
          const wrongId = pottedColours.find((c) => c !== state.target) ?? pottedReds[0];
          isFoul = true;
          foulReason = `ลง${getSnookerBallThaiLabel(wrongId)}ผิดลำดับ`;
        }
      } else if (isSnookerColourId(firstContact)) {
        // Free ball in clearing phase: nominated another colour worth target's value
        if (pottedReds.length > 0 || pottedColours.some((c) => c !== firstContact && c !== state.target)) {
          const wrongId =
            pottedColours.find((c) => c !== firstContact && c !== state.target) ?? pottedReds[0];
          isFoul = true;
          foulReason = `ลง${getSnookerBallThaiLabel(wrongId)}ผิดกติกา Free Ball`;
        } else if (pottedColours.includes(firstContact)) {
          freeBallRespottedColour = firstContact;
        }
      }
    }
  } else if (state.target === 'red') {
    if (!isSnookerRedId(firstContact)) {
      isFoul = true;
      foulReason = `โดน${getSnookerBallThaiLabel(firstContact)}ก่อนลูกแดง`;
    } else if (pottedColours.length > 0) {
      isFoul = true;
      foulReason = `ลง${getSnookerBallThaiLabel(pottedColours[0])}ผิดกติกา`;
    }
  } else if (state.target === 'colour') {
    if (!isSnookerColourId(firstContact)) {
      isFoul = true;
      foulReason = 'รอบลูกสีแต่โดนลูกแดงก่อน';
    } else if (pottedReds.length > 0) {
      isFoul = true;
      foulReason = 'ลงลูกแดงในรอบลูกสี';
    } else if (pottedColours.length > 1) {
      isFoul = true;
      foulReason = 'ลงลูกสีพร้อมกันหลายลูก';
    } else if (pottedColours.length === 1 && pottedColours[0] !== firstContact) {
      isFoul = true;
      foulReason = `โดน${getSnookerBallThaiLabel(firstContact)}แต่ลง${getSnookerBallThaiLabel(pottedColours[0])}`;
    }
  } else if (state.phase === 'clearing' && isSnookerColourId(state.target)) {
    if (firstContact !== state.target) {
      isFoul = true;
      foulReason = `ต้องโดน${getSnookerBallThaiLabel(state.target)}ก่อน`;
    } else if (pottedReds.length > 0 || pottedColours.some((c) => c !== state.target)) {
      const wrongId = pottedColours.find((c) => c !== state.target) ?? pottedReds[0];
      isFoul = true;
      foulReason = `ลง${getSnookerBallThaiLabel(wrongId)}ผิดลำดับ`;
    }
  }

  // Decide which colours must respot
  let coloursToRespot: SnookerColourId[] = [];
  if (isFoul) {
    coloursToRespot = [...pottedColours];
  } else if (state.phase === 'reds_cycle' || state.phase === 'post_last_red_colour') {
    coloursToRespot = [...pottedColours];
  } else if (freeBallRespottedColour) {
    coloursToRespot = [freeBallRespottedColour];
  }

  // Compute lowest remaining colour on bed (including colours that will respot)
  const respotSet = new Set<string>(coloursToRespot);
  const nextClearingColour =
    SNOOKER_COLOUR_IDS.find((cid) => {
      if (respotSet.has(cid)) return true;
      const b = ballsAfterShot.find((ball) => ball.id === cid);
      return Boolean(b && !b.pocketedId && b.y >= 0);
    }) ?? null;

  if (isFoul) {
    const penalty = Math.max(4, targetValue, firstContactValue, maxPottedValue);
    let nextPhase: SnookerFramePhase = state.phase;
    let nextTarget: SnookerTarget = state.target;

    if (redsLeft > 0) {
      nextPhase = 'reds_cycle';
      nextTarget = 'red';
    } else if (nextClearingColour) {
      nextPhase = 'clearing';
      nextTarget = nextClearingColour;
    } else {
      nextPhase = 'frame_over';
      nextTarget = 'none';
    }

    return {
      isFoul: true,
      coloursToRespot,
      nextState: {
        phase: nextPhase,
        target: nextTarget,
        playerScore: state.playerScore,
        opponentScore: state.opponentScore + penalty,
        currentBreak: 0,
        highBreak: state.highBreak,
        redsRemaining: redsLeft,
        freeBallActive: false,
        lastEvent: {
          type: 'foul',
          points: 0,
          foulPenalty: penalty,
          reason: foulReason,
          pottedLabels: nonCuePocketed.map(getSnookerBallThaiLabel),
          respotted: [],
          wasFreeBall: isFreeBallShot,
        },
      },
    };
  }

  // Legal shot (pot or clean safety/miss)
  let gainedPoints = 0;
  let pottedLabels: string[] = [];
  let pottedAsFreeBallColour = false;

  if (isFreeBallShot) {
    if (state.target === 'red') {
      if (freeBallRespottedColour) {
        gainedPoints = SNOOKER_BALL_POINTS.red + pottedReds.length * SNOOKER_BALL_POINTS.red;
        pottedLabels = [
          pottedReds.length > 0
            ? `Free Ball (${getSnookerBallThaiLabel(freeBallRespottedColour)}) + ลูกแดง ×${pottedReds.length}`
            : `Free Ball (${getSnookerBallThaiLabel(freeBallRespottedColour)})`,
        ];
        pottedAsFreeBallColour = true;
      } else if (pottedReds.length > 0) {
        gainedPoints = pottedReds.length * SNOOKER_BALL_POINTS.red;
        pottedLabels = [pottedReds.length > 1 ? `ลูกแดง ×${pottedReds.length}` : 'ลูกแดง'];
      }
    } else if (state.phase === 'clearing' && isSnookerColourId(state.target)) {
      const targetPts = getSnookerBallPointValue(state.target);
      if (freeBallRespottedColour) {
        gainedPoints = targetPts + (pottedColours.includes(state.target) ? targetPts : 0);
        pottedLabels = [`Free Ball (${getSnookerBallThaiLabel(freeBallRespottedColour)})`];
        pottedAsFreeBallColour = true;
      } else if (pottedColours.includes(state.target)) {
        gainedPoints = targetPts;
        pottedLabels = [getSnookerBallThaiLabel(state.target)];
      }
    }
  } else if (state.target === 'red' && pottedReds.length > 0) {
    gainedPoints = pottedReds.length * SNOOKER_BALL_POINTS.red;
    pottedLabels = [pottedReds.length > 1 ? `ลูกแดง ×${pottedReds.length}` : 'ลูกแดง'];
  } else if (state.target === 'colour' && pottedColours.length === 1) {
    gainedPoints = getSnookerBallPointValue(pottedColours[0]);
    pottedLabels = [getSnookerBallThaiLabel(pottedColours[0])];
  } else if (state.phase === 'clearing' && isSnookerColourId(state.target) && pottedColours.includes(state.target)) {
    gainedPoints = getSnookerBallPointValue(state.target);
    pottedLabels = [getSnookerBallThaiLabel(state.target)];
  }

  let nextPhase: SnookerFramePhase = state.phase;
  let nextTarget: SnookerTarget = state.target;

  if (gainedPoints > 0) {
    if (state.target === 'red') {
      nextTarget = 'colour';
      nextPhase = redsLeft > 0 ? 'reds_cycle' : 'post_last_red_colour';
    } else if (state.target === 'colour') {
      if (redsLeft > 0) {
        nextPhase = 'reds_cycle';
        nextTarget = 'red';
      } else if (nextClearingColour) {
        nextPhase = 'clearing';
        nextTarget = nextClearingColour;
      } else {
        nextPhase = 'frame_over';
        nextTarget = 'none';
      }
    } else if (state.phase === 'clearing') {
      if (pottedAsFreeBallColour && !pottedColours.includes(state.target as SnookerColourId)) {
        // After Free Ball potted in clearing phase, the real ball-on remains next
        nextPhase = 'clearing';
        nextTarget = state.target;
      } else if (nextClearingColour) {
        nextPhase = 'clearing';
        nextTarget = nextClearingColour;
      } else {
        nextPhase = 'frame_over';
        nextTarget = 'none';
      }
    }
  } else {
    // Clean miss / safety
    if (redsLeft > 0) {
      nextPhase = 'reds_cycle';
      nextTarget = 'red';
    } else if (nextClearingColour) {
      nextPhase = 'clearing';
      nextTarget = nextClearingColour;
    } else {
      nextPhase = 'frame_over';
      nextTarget = 'none';
    }
  }

  const nextBreak = gainedPoints > 0 ? state.currentBreak + gainedPoints : 0;
  const nextScore = state.playerScore + gainedPoints;
  const nextHighBreak = Math.max(state.highBreak, nextBreak);

  return {
    isFoul: false,
    coloursToRespot,
    nextState: {
      phase: nextPhase,
      target: nextTarget,
      playerScore: nextScore,
      opponentScore: state.opponentScore,
      currentBreak: nextBreak,
      highBreak: nextHighBreak,
      redsRemaining: redsLeft,
      freeBallActive: false,
      lastEvent:
        nextPhase === 'frame_over'
          ? {
              type: 'frame_over',
              points: gainedPoints,
              foulPenalty: 0,
              pottedLabels,
              respotted: [],
              wasFreeBall: Boolean(freeBallNominatedId && gainedPoints > 0 && pottedAsFreeBallColour),
            }
          : gainedPoints > 0
            ? {
                type: 'pot',
                points: gainedPoints,
                foulPenalty: 0,
                pottedLabels,
                respotted: [],
                wasFreeBall: pottedAsFreeBallColour,
              }
            : {
                type: 'miss',
                points: 0,
                foulPenalty: 0,
                pottedLabels: [],
                respotted: [],
                wasFreeBall: isFreeBallShot,
              },
    },
  };
}


```

## 2.4 ระบบเสียง (src/snookerAudio.ts)
- ไฟล์: `src/snookerAudio.ts`
- บรรทัด: 1-251

```ts
/**
 * Procedural Web Audio synthesizer for snooker table sounds:
 * cue strike, phenolic ball clicks, L77 cushion thumps, and pocket drops.
 * Zero external audio assets; initializes lazily on first user gesture.
 */

export class SnookerAudioEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;
  private lastBallClickMs = 0;
  private lastCushionMs = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public unlock(): void {
    if (typeof window === 'undefined') return;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
      } catch {
        this.ctx = null;
        return;
      }
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private getReadyContext(): AudioContext | null {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 0.2);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  public playCueStrike(powerRatio: number): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const gainNorm = Math.min(1, Math.max(0.15, powerRatio));

    // Leather tip thud
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(195 + gainNorm * 90, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.055);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.26 * gainNorm, now + 0.003);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.075);

    // Chalked tip transient snap
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1400 + gainNorm * 650, now);
    filter.Q.value = 1.6;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.16 * gainNorm, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.035);
  }

  public playBallHit(impactSpeed: number): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const nowMs = performance.now();
    if (nowMs - this.lastBallClickMs < 18) return;
    this.lastBallClickMs = nowMs;

    const now = ctx.currentTime;
    const level = Math.min(1, Math.max(0.06, impactSpeed / 18));

    // Primary phenolic resin high-Q clack (~2.6 kHz)
    const osc1 = ctx.createOscillator();
    const g1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(2480 + Math.random() * 190, now);
    osc1.frequency.exponentialRampToValueAtTime(1650, now + 0.024);
    g1.gain.setValueAtTime(0.32 * level, now);
    g1.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    osc1.connect(g1).connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.03);

    // Secondary bright harmonic transient (~4.9 kHz)
    const osc2 = ctx.createOscillator();
    const g2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(4820 + Math.random() * 260, now);
    g2.gain.setValueAtTime(0.18 * level, now);
    g2.gain.exponentialRampToValueAtTime(0.001, now + 0.015);
    osc2.connect(g2).connect(ctx.destination);
    osc2.start(now);
    osc2.stop(now + 0.018);

    // Subtle body resonance (~540 Hz)
    const osc3 = ctx.createOscillator();
    const g3 = ctx.createGain();
    osc3.type = 'triangle';
    osc3.frequency.setValueAtTime(540, now);
    osc3.frequency.exponentialRampToValueAtTime(280, now + 0.032);
    g3.gain.setValueAtTime(0.12 * level, now);
    g3.gain.exponentialRampToValueAtTime(0.001, now + 0.036);
    osc3.connect(g3).connect(ctx.destination);
    osc3.start(now);
    osc3.stop(now + 0.04);
  }

  public playCushionHit(impactSpeed: number): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const nowMs = performance.now();
    if (nowMs - this.lastCushionMs < 35) return;
    this.lastCushionMs = nowMs;

    const now = ctx.currentTime;
    const level = Math.min(1, Math.max(0.08, impactSpeed / 16));

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(128 + level * 22, now);
    osc.frequency.exponentialRampToValueAtTime(56, now + 0.075);
    gain.gain.setValueAtTime(0.24 * level, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);

    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const lpf = ctx.createBiquadFilter();
    lpf.type = 'lowpass';
    lpf.frequency.setValueAtTime(420, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.11 * level, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    noise.connect(lpf).connect(nGain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.055);
  }

  public playPocketCapture(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Soft leather pocket collar / cotton net drop
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(185, now);
    osc.frequency.exponentialRampToValueAtTime(74, now + 0.14);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.17);

    // Woven net rustle
    const noise = ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(ctx);
    const bpf = ctx.createBiquadFilter();
    bpf.type = 'bandpass';
    bpf.frequency.setValueAtTime(860, now + 0.04);
    bpf.Q.value = 1.2;
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.001, now);
    nGain.gain.linearRampToValueAtTime(0.12, now + 0.05);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    noise.connect(bpf).connect(nGain).connect(ctx.destination);
    noise.start(now);
    noise.stop(now + 0.19);
  }

  public playPocketRail(): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    // Brass 3-rail runner settle tap
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(980, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.06);
    gain.gain.setValueAtTime(0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playFrameWin(isConceded = false): void {
    const ctx = this.getReadyContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    const notes = isConceded ? [440, 554.37] : [523.25, 659.25, 783.99];
    for (let i = 0; i < notes.length; i++) {
      const start = now + i * 0.095;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(notes[i], start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.14, start + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.36);
      osc.connect(gain).connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.38);
    }
  }
}

```

## 2.5 กล้องหลังยิง (postShotCam & stepPostShotCameraState)
- ไฟล์: `src/snookerMath.ts`
- บรรทัด: 1245-1695

```ts
        x: base.target.x + shiftX,
        y: base.target.y + shiftY,
        z: base.target.z - 0.35,
      },
      position: {
        x: base.position.x + shiftX - 1.15,
        y: Math.max(2.6, base.position.y - 0.65),
        z: base.position.z + shiftZ,
      },
    };
  }
  if (safeAspect >= 1.15) {
    const shiftX = -4.2;
    return {
      distance: base.distance,
      target: {
        x: base.target.x + shiftX,
        y: base.target.y,
        z: base.target.z - 0.3,
      },
      position: {
        x: base.position.x + shiftX - 1.1,
        y: base.position.y - 1.2,
        z: base.position.z + 0.8,
      },
    };
  }
  if (safeAspect < 0.85) {
    return {
      distance: base.distance,
      target: {
        x: base.target.x,
        y: base.target.y,
        z: base.target.z + 5.2,
      },
      position: {
        x: base.position.x,
        y: base.position.y + 1.4,
        z: base.position.z + 3.6,
      },
    };
  }
  return base;
}

export type PostShotCameraMode = 'AIM' | 'POCKET' | 'OVERHEAD';

export interface PostShotCameraState {
  mode: PostShotCameraMode;
  targetPocketId: string | null;
  targetBallId: string | null;
  pocketApproachElapsed: number;
  pocketHoldElapsed: number;
  hasUsedPocketCut: boolean;
  settleElapsed: number;
  ignoredPocketedIds: string[];
}

export interface PocketApproachCandidate {
  ballId: string;
  pocketId: string;
  eta: number;
  isCaptured: boolean;
}

export interface PostShotCameraStepResult {
  state: PostShotCameraState;
  modeChanged: boolean;
  event: 'none' | 'enter_pocket' | 'enter_overhead' | 'return_to_aim';
}

export const POST_SHOT_CAMERA_CONFIG = {
  overheadPitchDeg: 30, // low broadcast overview framing all 4 rails & 6 pockets close to eye-level
  overheadFillRatioDesktop: 0.90,
  overheadFillRatioPortrait: 0.90,
  pocketApproachDist: 3.2, // predictive trigger radius near pocket mouth for crisp close-up
  pocketMinSpeed: 0.38, // minimum speed (units/s) to trigger predictive approach
  pocketAlignCos: 0.90, // velocity must aim tightly toward pocket mouth
  pocketMaxPerpErrorFactor: 1.25, // perp miss <= pocket.radius + ballRadius * factor
  pocketMaxEtaSec: 1.15, // avoid locking camera onto very slow distant drifts
  pocketMaxCrowdMoving: 4, // suppress predictive cut on chaotic break scatters
  pocketCrowdOverrideDist: 1.75, // unless a ball is right at the mouth or captured
  pocketCamBackOffset: 2.25, // distance behind pocket center outside rails
  pocketCamSideOffset: 0.78, // lateral offset so pocket jaws & incoming ball stay clear
  pocketCamHeight: 1.40, // low close-up clearing the cream leather pocket rim
  pocketMaxApproachWaitSec: 1.25, // max time waiting for approaching ball to reach pocket mouth
  pocketHoldDuration: 0.55, // hold beat after miss / jaw rattle-out
  pocketCaptureHoldDuration: 0.95, // hold beat after ball is potted to show net drop & runner
  pocketMaxTotalDuration: 2.2, // hard safety cap so POCKET view never lingers too long
  settleReturnDelay: 0.15, // calm pause after all balls stop before returning to AIM
} as const;

export function createInitialPostShotCameraState(): PostShotCameraState {
  return {
    mode: 'AIM',
    targetPocketId: null,
    targetBallId: null,
    pocketApproachElapsed: 0,
    pocketHoldElapsed: 0,
    hasUsedPocketCut: false,
    settleElapsed: 0,
    ignoredPocketedIds: [],
  };
}

export function onShotFiredCameraState(balls?: readonly PhysicsBall[]): PostShotCameraState {
  return {
    mode: 'OVERHEAD',
    targetPocketId: null,
    targetBallId: null,
    pocketApproachElapsed: 0,
    pocketHoldElapsed: 0,
    hasUsedPocketCut: false,
    settleElapsed: 0,
    ignoredPocketedIds: balls ? balls.filter((b) => Boolean(b.pocketedId)).map((b) => b.id) : [],
  };
}

export function computeOverheadCameraPose(
  aspect: number,
  fovDeg = 40,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
): FramingResult {
  const safeAspect = Math.max(0.25, aspect);
  const vFov = (fovDeg * Math.PI) / 180;
  const tanHalfV = Math.tan(vFov / 2);
  const tanHalfH = tanHalfV * safeAspect;
  const pitch = (POST_SHOT_CAMERA_CONFIG.overheadPitchDeg * Math.PI) / 180;
  const effectiveFill =
    safeAspect < 1
      ? POST_SHOT_CAMERA_CONFIG.overheadFillRatioPortrait
      : POST_SHOT_CAMERA_CONFIG.overheadFillRatioDesktop;

  const uy = Math.sin(pitch);
  const uz = Math.cos(pitch);
  const vy = Math.cos(pitch);
  const vz = -Math.sin(pitch);

  const halfW = spec.bedWidth / 2 + spec.cushionDepth + spec.railWidth;
  const halfL = spec.bedLength / 2 + spec.cushionDepth + spec.railWidth;
  const minY = -0.08;
  const maxY = 0.25;

  // Perspective-center look-at along Z so top & bottom table rails fill viewport evenly without excessive height
  let bestTarget: Vec3 = { x: 0, y: 0.08, z: 2.2 };
  let bestDist = Infinity;
  for (let tz = 0.5; tz <= 3.5; tz += 0.1) {
    const candidateTarget: Vec3 = { x: 0, y: 0.08, z: tz };
    let requiredDist = 0;
    for (const sx of [-1, 1]) {
      for (const sy of [minY, maxY]) {
        for (const sz of [-1, 1]) {
          const qx = sx * halfW - candidateTarget.x;
          const qy = sy - candidateTarget.y;
          const qz = sz * halfL - candidateTarget.z;
          const xCam = Math.abs(qx);
          const yCam = Math.abs(qy * vy + qz * vz);
          const zCam = qy * uy + qz * uz;
          const dH = zCam + xCam / (effectiveFill * tanHalfH);
          const dV = zCam + yCam / (effectiveFill * tanHalfV);
          requiredDist = Math.max(requiredDist, dH, dV);
        }
      }
    }
    if (requiredDist < bestDist) {
      bestDist = requiredDist;
      bestTarget = candidateTarget;
    }
  }

  return {
    distance: bestDist,
    target: bestTarget,
    position: {
      x: bestTarget.x,
      y: bestTarget.y + uy * bestDist,
      z: bestTarget.z + uz * bestDist,
    },
  };
}

export function computePocketCameraPose(
  pocketId: string,
  ballPos: Pick<PhysicsBall, 'x' | 'y' | 'z'> | null,
  aspect: number,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
): { position: Vec3; target: Vec3 } {
  const p = spec.pockets.find((pk) => pk.id === pocketId) ?? spec.pockets[0];
  const compact = aspect < 1 ? 1.24 : 1.0;

  let ox = Math.sign(p.x) || 1;
  let oz = p.type === 'corner' ? Math.sign(p.z) || 1 : 0;
  const oLen = Math.hypot(ox, oz) || 1;
  ox /= oLen;
  oz /= oLen;

  const tx = -oz;
  const tz = ox;
  let sideSign = 1;
  if (ballPos) {
    const bx = ballPos.x - p.x;
    const bz = ballPos.z - p.z;
    const lateral = bx * tx + bz * tz;
    if (Math.abs(lateral) > 1e-4) {
      sideSign = lateral > 0 ? -1 : 1;
    }
  }

  const back = POST_SHOT_CAMERA_CONFIG.pocketCamBackOffset * compact;
  const side = POST_SHOT_CAMERA_CONFIG.pocketCamSideOffset * compact * sideSign;
  const height = POST_SHOT_CAMERA_CONFIG.pocketCamHeight * compact;

  const pos: Vec3 = {
    x: p.x + ox * back + tx * side,
    y: height,
    z: p.z + oz * back + tz * side,
  };

  let target: Vec3 = { x: p.x, y: -0.05, z: p.z };
  if (ballPos) {
    if (ballPos.y < 0) {
      target = { x: p.x, y: -0.14, z: p.z };
    } else {
      const dx = ballPos.x - p.x;
      const dz = ballPos.z - p.z;
      const d = Math.hypot(dx, dz) || 1;
      const clamped = Math.min(1.1, d);
      target = {
        x: p.x + (dx / d) * clamped * 0.32,
        y: 0.06,
        z: p.z + (dz / d) * clamped * 0.32,
      };
    }
  }

  return { position: pos, target };
}

export function detectPocketApproach(
  balls: readonly PhysicsBall[],
  spec: TableSpec = SNOOKER_TABLE_SPEC,
  ballRadius = BALL_RADIUS,
  ignoredPocketedIds: readonly string[] = [],
): PocketApproachCandidate | null {
  // 1. Prioritize any ball already newly pocketed and dropping (excluding previously pocketed balls)
  const ignoredSet = ignoredPocketedIds.length > 0 ? new Set(ignoredPocketedIds) : null;
  let capturedCandidate: PocketApproachCandidate | null = null;
  for (const b of balls) {
    if (ignoredSet && ignoredSet.has(b.id)) continue;
    if (b.pocketedId && b.pocketStage && b.pocketStage !== 'rest') {
      if (b.id !== 'cue') {
        return {
          ballId: b.id,
          pocketId: b.pocketedId,
          eta: 0,
          isCaptured: true,
        };
      }
      if (!capturedCandidate) {
        capturedCandidate = {
          ballId: b.id,
          pocketId: b.pocketedId,
          eta: 0,
          isCaptured: true,
        };
      }
    }
  }
  if (capturedCandidate) return capturedCandidate;

  // 2. Predictive scan for active balls heading cleanly toward a pocket mouth
  const active = balls.filter((b) => !b.pocketedId && b.y >= 0);
  let movingCount = 0;
  for (const b of active) {
    if (Math.hypot(b.vx, b.vz) > 0.45) movingCount++;
  }

  let best: { candidate: PocketApproachCandidate; score: number } | null = null;

  for (const b of active) {
    const speed = Math.hypot(b.vx, b.vz);
    if (speed < POST_SHOT_CAMERA_CONFIG.pocketMinSpeed) continue;
    const vxUnit = b.vx / speed;
    const vzUnit = b.vz / speed;

    for (const p of spec.pockets) {
      const toPX = p.x - b.x;
      const toPZ = p.z - b.z;
      const dist = Math.hypot(toPX, toPZ);
      if (dist > POST_SHOT_CAMERA_CONFIG.pocketApproachDist || dist < 1e-4) continue;
      if (
        movingCount > POST_SHOT_CAMERA_CONFIG.pocketMaxCrowdMoving &&
        dist > POST_SHOT_CAMERA_CONFIG.pocketCrowdOverrideDist
      ) {
        continue;
      }

      const alignCos = (vxUnit * toPX + vzUnit * toPZ) / dist;
      if (alignCos < POST_SHOT_CAMERA_CONFIG.pocketAlignCos) continue;

      const perp = Math.abs(vxUnit * toPZ - vzUnit * toPX);
      const maxPerp = p.radius + ballRadius * POST_SHOT_CAMERA_CONFIG.pocketMaxPerpErrorFactor;
      if (perp > maxPerp) continue;

      const eta = dist / speed;
      if (eta > POST_SHOT_CAMERA_CONFIG.pocketMaxEtaSec) continue;

      // Skip if another on-bed ball directly blocks the path to the pocket
      let blocked = false;
      for (const other of active) {
        if (other === b) continue;
        const ox = other.x - b.x;
        const oz = other.z - b.z;
        const proj = ox * vxUnit + oz * vzUnit;
        if (proj <= 0 || proj >= dist - ballRadius * 1.4) continue;
        const cross = Math.abs(vxUnit * oz - vzUnit * ox);
        if (cross < ballRadius * 1.85) {
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      const cuePenalty = b.id === 'cue' ? 10 : 0;
      const score = cuePenalty + eta + perp * 1.5;
      if (!best || score < best.score) {
        best = {
          candidate: {
            ballId: b.id,
            pocketId: p.id,
            eta,
            isCaptured: false,
          },
          score,
        };
      }
    }
  }

  return best ? best.candidate : null;
}

export function stepPostShotCameraState(
  state: PostShotCameraState,
  balls: readonly PhysicsBall[],
  dt: number,
  anyMoving: boolean,
  spec: TableSpec = SNOOKER_TABLE_SPEC,
): PostShotCameraStepResult {
  if (state.mode === 'AIM') {
    return { state, modeChanged: false, event: 'none' };
  }

  const safeDt = Math.max(0, dt);

  if (state.mode === 'POCKET') {
    const settleElapsed = anyMoving ? 0 : state.settleElapsed + safeDt;
    const tracked = balls.find((b) => b.id === state.targetBallId);
    const pocket = spec.pockets.find((p) => p.id === state.targetPocketId);
    const isCaptured = Boolean(tracked && tracked.pocketedId === state.targetPocketId);

    let stillApproaching = false;
    if (
      !isCaptured &&
      tracked &&
      pocket &&
      !tracked.pocketedId &&
      state.pocketApproachElapsed < POST_SHOT_CAMERA_CONFIG.pocketMaxApproachWaitSec
    ) {
      const speed = Math.hypot(tracked.vx, tracked.vz);
      const toPX = pocket.x - tracked.x;
      const toPZ = pocket.z - tracked.z;
      const dist = Math.hypot(toPX, toPZ);
      if (
        speed >= POST_SHOT_CAMERA_CONFIG.pocketMinSpeed &&
        dist > 1e-4 &&
        dist <= POST_SHOT_CAMERA_CONFIG.pocketApproachDist + 0.3
      ) {
        const alignCos = (tracked.vx * toPX + tracked.vz * toPZ) / (speed * dist);
        if (alignCos >= 0.72) {
          stillApproaching = true;
        }
      }
    }

    const pocketApproachElapsed = stillApproaching
      ? state.pocketApproachElapsed + safeDt
      : state.pocketApproachElapsed;
    const pocketHoldElapsed = stillApproaching
      ? state.pocketHoldElapsed
      : state.pocketHoldElapsed + safeDt;
    const maxHold = isCaptured
      ? POST_SHOT_CAMERA_CONFIG.pocketCaptureHoldDuration
      : POST_SHOT_CAMERA_CONFIG.pocketHoldDuration;
    const totalPocketTime = pocketApproachElapsed + pocketHoldElapsed;

    if (
      pocketHoldElapsed >= maxHold ||
      totalPocketTime >= POST_SHOT_CAMERA_CONFIG.pocketMaxTotalDuration
    ) {
      if (!anyMoving && settleElapsed >= POST_SHOT_CAMERA_CONFIG.settleReturnDelay) {
        return {
          state: createInitialPostShotCameraState(),
          modeChanged: true,
          event: 'return_to_aim',
        };
      }
      return {
        state: {
          mode: 'OVERHEAD',
          targetPocketId: null,
          targetBallId: null,
          pocketApproachElapsed: 0,
          pocketHoldElapsed: 0,
          hasUsedPocketCut: true,
          settleElapsed,
          ignoredPocketedIds: state.ignoredPocketedIds,
        },
        modeChanged: true,
        event: 'enter_overhead',
      };
    }

    return {
      state: {
        ...state,
        pocketApproachElapsed,
        pocketHoldElapsed,
        settleElapsed,
      },
      modeChanged: false,
      event: 'none',
    };
  }

  // state.mode === 'OVERHEAD'
  if (!state.hasUsedPocketCut) {
    const candidate = detectPocketApproach(balls, spec, BALL_RADIUS, state.ignoredPocketedIds);
    if (candidate) {
      return {
        state: {
          mode: 'POCKET',
          targetPocketId: candidate.pocketId,
          targetBallId: candidate.ballId,
          pocketApproachElapsed: 0,
          pocketHoldElapsed: 0,
          hasUsedPocketCut: true,
          settleElapsed: 0,
          ignoredPocketedIds: state.ignoredPocketedIds,
        },
        modeChanged: true,
```

# ระดับ 3 (บริบทเสริม)

## 3.1 โครงสร้างโปรเจกต์ (ไม่รวม node_modules)
```text
Snooker-God/
├── .env.example
├── .gitignore
├── .npmrc
├── README.md
├── index.html
├── metadata.json
├── package.json
├── supabase_schema.sql
├── tsconfig.json
├── vite.config.ts
├── public/
│   ├── manifest.webmanifest
│   ├── sw.js
│   ├── icon.svg, apple-touch-icon.png, pwa-*.png
│   └── assets/aistudio/...
└── src/
    ├── App.tsx
    ├── main.tsx
    ├── index.css
    ├── multiplayerRoom.ts
    ├── multiplayerRoom.test.ts
    ├── snookerMath.ts
    ├── snookerMath.test.ts
    ├── playerSystem.ts
    ├── playerSystem.test.ts
    ├── snookerAudio.ts
    ├── careerStats.ts / .test.ts
    ├── orientationGuard.ts / .test.ts
    └── tableAppearance.ts
```

## 3.2 package.json
- ไฟล์: `package.json`
- บรรทัด: 1-38

```json
{
  "name": "react-example",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite --port=3000 --host=0.0.0.0",
    "build": "vite build",
    "preview": "vite preview",
    "clean": "rm -rf dist server.js",
    "lint": "tsc --noEmit"
  },
  "dependencies": {
    "@google/genai": "^2.4.0",
    "@supabase/supabase-js": "^2.120.0",
    "@tailwindcss/vite": "^4.3.3",
    "@vitejs/plugin-react": "^6.1.1",
    "dotenv": "^17.2.3",
    "express": "^4.21.2",
    "lucide-react": "^0.546.0",
    "motion": "^12.23.24",
    "react": "^19.0.1",
    "react-dom": "^19.0.1",
    "vite": "^8.3.0"
  },
  "devDependencies": {
    "@types/express": "^4.17.21",
    "@types/node": "^22.14.0",
    "@types/react": "^19.3.0",
    "@types/react-dom": "^19.3.0",
    "autoprefixer": "^10.4.21",
    "esbuild": "^0.25.0",
    "tailwindcss": "^4.3.3",
    "tsx": "^4.21.0",
    "typescript": "^7.0.2"
  }
}

```

## 3.3 รายการที่ค้นหาแล้วไม่พบ (NOT FOUND) และหมายเหตุ
- **Ping / Clock Sync**: `NOT FOUND` (ค้นด้วย `ping|rtt|clockSync|ntp` — มีเพียง `baseLocalMs` anchor จาก tick แรกใน `createSpectatorShotBuffer` / `pushBallTickToBuffer` ของ `src/multiplayerRoom.ts`)
- **ตัวสุ่ม / Seed ในฟิสิกส์**: `NOT FOUND` ใน `stepTablePhysics` (ฟิสิกส์ไม่มี `Math.random`; มีเพียง AI inaccuracy ใน `computeBotShotPlan` ของ `src/playerSystem.ts` และ room code generator ใน `createOnlineRoom`)
- **โหมดอื่น (พูล/ซ้อม/AI)**: เกมนี้เป็นสนุ้กเกอร์อย่างเดียว (ไม่มีโหมดพูล 8-ball/9-ball); โหมด AI และ Pot Demo ใช้ `stepTablePhysics()` ตัวเดียวกันใน `index.html`
- **ไฟล์เทสต์ฟิสิกส์และ Multiplayer**: มี [src/snookerMath.test.ts](src/snookerMath.test.ts), [src/playerSystem.test.ts](src/playerSystem.test.ts), [src/multiplayerRoom.test.ts](src/multiplayerRoom.test.ts)
- **ตรรกะที่คล้ายกัน/ต่อเนื่อง**: `usePocketSlowMo` (`0.76`) ถูกย้ายจาก `physDt` ไปคูณที่ `physicsAccumulator += dt * simTimeScale` แล้วใน `index.html`, และฝั่ง Spectator (`isSpectatorRollingMode()`) ข้าม `stepTablePhysics()` แล้วใช้ `sampleInterpolatedBalls()` แทน
