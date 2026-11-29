import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SHIFT_DURATION_SECONDS,
  DOOR_COOLDOWN_SECONDS,
  MAX_OFFICE_YAW_RAD,
  MIN_OFFICE_YAW_RAD,
  MUSIC_BOX_COOLDOWN_SECONDS,
  MUSIC_BOX_DURATION_SECONDS,
  NIGHT_INTRO_DURATION_SECONDS,
  QUALITY_PRESETS,
  VENT_TOGGLE_COOLDOWN_SECONDS,
  activateMusicBox,
  applySwipeDeltaToYaw,
  beginShiftFromIntro,
  canActivateMusicBox,
  canToggleDoor,
  canToggleVentSeal,
  clampOfficeYaw,
  createInitialGameState,
  formatHourLabel,
  resetForNewShift,
  resolveMusicBoxTarget,
  selectCameraFeed,
  stepNightIntro,
  stepShiftSimulation,
  toggleDoor,
  toggleHallLight,
  toggleMonitor,
  toggleVentSeal,
  triggerJumpscareDefeat,
} from './gameState';
import {
  AdaptiveResolutionController,
  computeEffectivePixelRatio,
} from './performance';
import {
  TOTAL_NIGHTS,
  advanceProgressOnNightWin,
  createDefaultProgress,
  getNightAggressivenessProfile,
  hasSavedProgress,
  loadSavedProgress,
  loadSavedQuality,
  resetCampaignProgress,
  saveCampaignProgress,
  saveGraphicsQuality,
} from './progression';
import {
  BUILDING_MAP_CONFIG,
  CAMERA_ROOM_IDS,
  areRoomsConnected,
  getConnectedRooms,
  getNextRoomToward,
  getUniqueMapEdges,
} from './mapConfig';
import { NodeAnimatronicAgent } from './animatronicAI';
import { AIDirector } from './ai';
import type { CameraFeedId } from './types';

test('clampOfficeYaw enforces left and right rotation limits', () => {
  assert.equal(clampOfficeYaw(5), MAX_OFFICE_YAW_RAD);
  assert.equal(clampOfficeYaw(-5), MIN_OFFICE_YAW_RAD);
  assert.equal(clampOfficeYaw(0.4), 0.4);
  assert.equal(clampOfficeYaw(Number.NaN), 0);
});

test('applySwipeDeltaToYaw converts horizontal touch swipe into bounded yaw', () => {
  const rightSwipe = applySwipeDeltaToYaw(0, 120, 800);
  assert.ok(rightSwipe > 0 && rightSwipe <= MAX_OFFICE_YAW_RAD);

  const extremeLeft = applySwipeDeltaToYaw(0, -5000, 800);
  assert.equal(extremeLeft, MIN_OFFICE_YAW_RAD);
});

test('door, light, and monitor toggles work with infinite power and all 8 cameras', () => {
  let state = createInitialGameState({ autostart: true });
  assert.equal(state.infinitePower, true);

  state = toggleDoor(state, 'left');
  state = toggleDoor(state, 'right');
  assert.equal(state.systems.leftDoorClosed, true);
  assert.equal(state.systems.rightDoorClosed, true);
  assert.equal(state.doorToggles, 2);

  state = toggleHallLight(state, 'left');
  assert.equal(state.systems.leftLightOn, true);
  state = toggleHallLight(state, 'right');
  assert.equal(state.systems.leftLightOn, false);
  assert.equal(state.systems.rightLightOn, true);

  state = toggleMonitor(state, true);
  assert.equal(state.systems.monitorOpen, true);
  assert.equal(state.systems.rightLightOn, false);

  state = selectCameraFeed(state, 'CAM_4B');
  assert.equal(state.systems.activeCamera, 'CAM_4B');
  assert.equal(state.cameraSwitches, 1);
});

test('formatHourLabel advances cleanly from 12:00 AM through 6:00 AM', () => {
  assert.equal(formatHourLabel(0, 180), '12:00 AM');
  assert.equal(formatHourLabel(30, 180), '1:00 AM');
  assert.equal(formatHourLabel(90, 180), '3:00 AM');
  assert.equal(formatHourLabel(180, 180), '6:00 AM');
});

test('infinite power sustains doors and cameras through full shift until 6:00 AM victory', () => {
  let state = createInitialGameState({ autostart: true });
  state = toggleDoor(state, 'left');
  state = toggleDoor(state, 'right');
  state = toggleMonitor(state, true);

  // Run up to 350 seconds (5.5m shift = 330s) with doors closed & monitor open
  for (let i = 0; i < 7000; i += 1) {
    state = stepShiftSimulation(state, 0.05);
    if (state.phase === 'gameover') break;
  }

  assert.equal(state.phase, 'gameover');
  assert.equal(state.outcome, 'victory');
  assert.equal(state.lastSnapshot?.hourReached, '6:00 AM');
});

test('8-room map configuration has symmetric connections and fixed cameras', () => {
  assert.equal(CAMERA_ROOM_IDS.length, 8);
  for (const camId of CAMERA_ROOM_IDS) {
    const node = BUILDING_MAP_CONFIG[camId];
    assert.ok(node.camera, `${camId} must define fixed camera coordinates`);
    assert.ok(node.connections.length >= 1, `${camId} must connect to at least 1 room`);
  }

  // Every connection in the graph should be bidirectional
  for (const [a, b] of getUniqueMapEdges()) {
    assert.equal(areRoomsConnected(a, b), true);
    assert.equal(areRoomsConnected(b, a), true, `${b} should connect back to ${a}`);
  }

  // Office connects directly to left hall, right hall, and vent
  const officeConns = getConnectedRooms('OFFICE');
  assert.ok(officeConns.includes('CAM_2B'));
  assert.ok(officeConns.includes('CAM_3A'));
  assert.ok(officeConns.includes('CAM_4A'));
});

test('animatronic moves only along connected nodes and respects aggressiveness 0 vs 20', () => {
  const passive = new NodeAnimatronicAgent({ aggressiveness: 0, startRoom: 'CAM_1A' });
  const state = createInitialGameState({ autostart: true });
  for (let i = 0; i < 600; i += 1) {
    passive.update(0.05, state);
  }
  assert.equal(passive.currentRoom, 'CAM_1A');
  assert.equal(passive.mode, 'idle');

  const active = new NodeAnimatronicAgent({ aggressiveness: 20, startRoom: 'CAM_1A', seed: 101 });
  let prevRoom = active.currentRoom;
  let sawWalk = false;
  for (let i = 0; i < 1200; i += 1) {
    active.update(0.05, state);
    if (active.mode === 'walking' && active.targetRoom) {
      sawWalk = true;
      assert.equal(areRoomsConnected(active.currentRoom, active.targetRoom), true);
    }
    if (active.currentRoom !== prevRoom) {
      assert.equal(areRoomsConnected(prevRoom, active.currentRoom), true);
      prevRoom = active.currentRoom;
    }
    if (active.mode === 'at_door' || active.mode === 'attacking') break;
  }
  assert.equal(sawWalk, true);
});

test('animatronic freezes when watched on active camera and guards invalid target state', () => {
  const agent = new NodeAnimatronicAgent({ aggressiveness: 18, startRoom: 'CAM_1A', seed: 7 });
  let state = createInitialGameState({ autostart: true });
  state = toggleMonitor(state, true); // Watching CAM_1A

  agent.update(0.05, state);
  assert.equal(agent.mode, 'frozen');
  assert.ok(agent.freezeTimer > 2.0);

  // Stop watching and verify it stays frozen briefly before resuming
  state = selectCameraFeed(state, 'CAM_4B');
  agent.update(0.5, state);
  assert.equal(agent.mode, 'frozen');

  // Corrupt targetRoom to disconnected node (CAM_4B is not connected to CAM_1A) and ensure invariant heals it
  agent.targetRoom = 'CAM_4B';
  agent.mode = 'walking';
  agent.update(0.05, state);
  assert.equal(agent.targetRoom, null);
  assert.equal(agent.mode, 'idle');
});

test('animatronic triggers attack when door is open and retreats when door is closed', () => {
  // 1. Open door -> attacking -> jumpscare_complete
  const attacker = new NodeAnimatronicAgent({ aggressiveness: 20, startRoom: 'CAM_2B' });
  attacker.currentRoom = 'CAM_2B';
  attacker.mode = 'at_door';
  attacker.doorSide = 'left';
  attacker.waitTimer = 0.04;

  const openDoorState = createInitialGameState({ autostart: true });
  attacker.update(0.05, openDoorState);
  assert.equal(attacker.mode, 'attacking');
  assert.equal(attacker.consumeCue()?.kind, 'attack_started');

  let completed = false;
  for (let i = 0; i < 40; i += 1) {
    attacker.update(0.05, openDoorState);
    if (attacker.consumeCue()?.kind === 'jumpscare_complete') {
      completed = true;
      break;
    }
  }
  assert.equal(completed, true);

  // 2. Closed door -> blocks and walks back to connected room after blockedTimer
  const blocked = new NodeAnimatronicAgent({ aggressiveness: 20, startRoom: 'CAM_2B' });
  blocked.currentRoom = 'CAM_2B';
  blocked.mode = 'at_door';
  blocked.doorSide = 'left';
  blocked.waitTimer = 0.04;
  blocked.blockedTimer = 0.04;

  const closedDoorState = toggleDoor(createInitialGameState({ autostart: true }), 'left');
  blocked.update(0.05, closedDoorState);
  assert.equal(blocked.consumeCue()?.kind, 'door_blocked');
  assert.equal(blocked.mode, 'walking');
  assert.ok(blocked.targetRoom && areRoomsConnected('CAM_2B', blocked.targetRoom));
});

test('door cooldown prevents rapid toggle abuse until cooldown expires', () => {
  let state = createInitialGameState({ autostart: true });
  assert.equal(canToggleDoor(state, 'left'), true);

  state = toggleDoor(state, 'left');
  assert.equal(state.systems.leftDoorClosed, true);
  assert.equal(state.systems.leftDoorCooldown, DOOR_COOLDOWN_SECONDS);
  assert.equal(canToggleDoor(state, 'left'), false);

  // Attempting to reopen immediately must be ignored
  const blockedToggle = toggleDoor(state, 'left');
  assert.equal(blockedToggle.systems.leftDoorClosed, true);

  // Right door still operates independently
  assert.equal(canToggleDoor(state, 'right'), true);

  // Advance time past DOOR_COOLDOWN_SECONDS
  for (let i = 0; i < 55; i += 1) {
    state = stepShiftSimulation(state, 0.05);
  }
  assert.equal(canToggleDoor(state, 'left'), true);
  state = toggleDoor(state, 'left');
  assert.equal(state.systems.leftDoorClosed, false);
});

test('leaving both doors closed triggers thermal overload lockout and exposes the office', () => {
  let state = createInitialGameState({ autostart: true });
  state = toggleDoor(state, 'left');
  state = toggleDoor(state, 'right');

  const agent = new NodeAnimatronicAgent({ aggressiveness: 15, startRoom: 'CAM_2B' });
  agent.currentRoom = 'CAM_2B';
  agent.mode = 'at_door';
  agent.doorSide = 'left';
  agent.blockedTimer = 3.0;
  agent.waitTimer = 2.0;

  let trippedLockout = false;
  let attackedAfterLockout = false;

  // Simulate 14 seconds of trying to camp with both doors closed
  for (let i = 0; i < 280; i += 1) {
    state = stepShiftSimulation(state, 0.05);
    if (state.systems.overheatLockout) {
      trippedLockout = true;
      // Both doors are forced open and cannot be closed while locked out
      assert.equal(state.systems.leftDoorClosed, false);
      assert.equal(state.systems.rightDoorClosed, false);
      assert.equal(canToggleDoor(state, 'left'), false);
      assert.equal(canToggleDoor(state, 'right'), false);
    }
    agent.update(0.05, state);
    const snapMode = agent.getSnapshot().mode;
    if (snapMode === 'attacking') {
      attackedAfterLockout = true;
      break;
    }
    // Keep animatronic stationed at door if it retreated prior to overload
    if (snapMode !== 'at_door' && !trippedLockout) {
      agent.currentRoom = 'CAM_2B';
      agent.mode = 'at_door';
      agent.doorSide = 'left';
      agent.blockedTimer = 3.0;
      agent.waitTimer = 1.5;
    }
  }

  assert.equal(trippedLockout, true);
  assert.equal(attackedAfterLockout, true);
});

test('hallway light reveals animatronic at door and attracts nearby animatronic', () => {
  // 1. Shining light at doorway reveals animatronic with spotted_at_door audio cue
  const atDoor = new NodeAnimatronicAgent({ aggressiveness: 12, startRoom: 'CAM_3A' });
  atDoor.currentRoom = 'CAM_3A';
  atDoor.mode = 'at_door';
  atDoor.doorSide = 'right';
  atDoor.waitTimer = 3.0;

  let state = createInitialGameState({ autostart: true });
  state = toggleHallLight(state, 'right', true);
  atDoor.update(0.05, state);
  assert.deepEqual(atDoor.consumeCue(), { kind: 'spotted_at_door', side: 'right' });

  // 2. Active left hall light attracts animatronic in CAM_2B toward the door faster
  const inHall = new NodeAnimatronicAgent({ aggressiveness: 10, startRoom: 'CAM_2B', seed: 12 });
  inHall.currentRoom = 'CAM_2B';
  inHall.mode = 'idle';
  inHall.waitTimer = 1.5;

  const leftLightState = toggleHallLight(createInitialGameState({ autostart: true }), 'left', true);
  for (let i = 0; i < 30; i += 1) {
    inHall.update(0.05, leftLightState);
    if (inHall.getSnapshot().mode === 'at_door') break;
  }
  assert.equal(inHall.getSnapshot().mode, 'at_door');
  assert.equal(inHall.doorSide, 'left');
});

test('music box sound lure activates, shows recharge cooldown, and lures animatronic along connected nodes', () => {
  // Target resolution picks active distant CCTV room when monitor is open, otherwise CAM_1A
  assert.equal(resolveMusicBoxTarget('CAM_2B', true), 'CAM_1A');
  assert.equal(resolveMusicBoxTarget('CAM_4B', true), 'CAM_4B');
  assert.equal(resolveMusicBoxTarget('CAM_4B', false), 'CAM_1A');

  let state = createInitialGameState({ autostart: true });
  assert.equal(canActivateMusicBox(state), true);

  state = activateMusicBox(state, 'CAM_1A');
  assert.equal(state.systems.musicBoxRoom, 'CAM_1A');
  assert.equal(state.systems.musicBoxActiveTimer, MUSIC_BOX_DURATION_SECONDS);
  assert.equal(state.systems.musicBoxCooldown, MUSIC_BOX_COOLDOWN_SECONDS);
  assert.equal(canActivateMusicBox(state), false);

  // Corvus-07 waiting at left door is pulled back along connected nodes toward CAM_1A
  const agent = new NodeAnimatronicAgent({ aggressiveness: 12, startRoom: 'CAM_2B' });
  agent.currentRoom = 'CAM_2B';
  agent.mode = 'at_door';
  agent.doorSide = 'left';
  agent.waitTimer = 2.5;

  agent.update(0.05, state);
  const snapAfterPull = agent.getSnapshot();
  assert.equal(snapAfterPull.mode, 'walking');
  const expectedFirstHop = getNextRoomToward('CAM_2B', 'CAM_1A');
  assert.equal(snapAfterPull.targetRoom, expectedFirstHop);
  assert.equal(areRoomsConnected('CAM_2B', snapAfterPull.targetRoom!), true);

  // Advance simulation past active playback -> enters visible recharge countdown -> eventually ready again
  for (let i = 0; i < 130; i += 1) {
    state = stepShiftSimulation(state, 0.05);
  }
  assert.equal(state.systems.musicBoxActiveTimer, 0);
  assert.equal(state.systems.musicBoxRoom, null);
  assert.ok(state.systems.musicBoxCooldown > 0);
  assert.equal(canActivateMusicBox(state), false);

  for (let i = 0; i < 300; i += 1) {
    state = stepShiftSimulation(state, 0.05);
  }
  assert.equal(state.systems.musicBoxCooldown, 0);
  assert.equal(canActivateMusicBox(state), true);
});

test('ventilation system seals one duct at a time and blocks or admits Vesper-04 accordingly', () => {
  let state = createInitialGameState({ autostart: true });
  assert.equal(canToggleVentSeal(state), true);

  // Sealing left duct activates left seal; after brief cooldown, switching to right transfers seal
  state = toggleVentSeal(state, 'left');
  assert.equal(state.systems.sealedVent, 'left');
  assert.equal(state.systems.ventCooldown, VENT_TOGGLE_COOLDOWN_SECONDS);
  assert.equal(canToggleVentSeal(state), false);

  for (let i = 0; i < 12; i += 1) {
    state = stepShiftSimulation(state, 0.05);
  }
  assert.equal(canToggleVentSeal(state), true);
  state = toggleVentSeal(state, 'right');
  assert.equal(state.systems.sealedVent, 'right');

  // 1. Vesper-04 crawling in right vent while right vent is sealed -> vent_blocked & retreats to connected room
  const blockedVentAgent = new NodeAnimatronicAgent({
    id: 'vesper_04',
    name: 'Vesper-04',
    role: 'vent',
    aggressiveness: 16,
    startRoom: 'CAM_4A',
  });
  blockedVentAgent.currentRoom = 'CAM_4A';
  blockedVentAgent.mode = 'in_vent';
  blockedVentAgent.ventBranch = 'right';
  blockedVentAgent.ventProgress = 0.995;

  blockedVentAgent.update(0.05, state);
  assert.deepEqual(blockedVentAgent.consumeCue(), { kind: 'vent_blocked', side: 'right' });
  const blockedSnap = blockedVentAgent.getSnapshot();
  assert.equal(blockedSnap.mode, 'walking');
  assert.ok(blockedSnap.targetRoom && areRoomsConnected('CAM_4A', blockedSnap.targetRoom));

  // 2. Vesper-04 crawling in LEFT vent while RIGHT vent (wrong duct) is sealed -> attack_started
  const attackingVentAgent = new NodeAnimatronicAgent({
    id: 'vesper_04',
    name: 'Vesper-04',
    role: 'vent',
    aggressiveness: 16,
    startRoom: 'CAM_4A',
  });
  attackingVentAgent.currentRoom = 'CAM_4A';
  attackingVentAgent.mode = 'in_vent';
  attackingVentAgent.ventBranch = 'left';
  attackingVentAgent.ventProgress = 0.995;

  attackingVentAgent.update(0.05, state);
  assert.deepEqual(attackingVentAgent.consumeCue(), {
    kind: 'attack_started',
    side: 'left',
    variant: 'vesper',
    attackerId: 'vesper_04',
    attackerName: 'Vesper-04',
  });
  assert.equal(attackingVentAgent.getSnapshot().mode, 'attacking');
});

test('Umbra-11 (unseen_stalker) moves only when NOT watched on CCTV camera', () => {
  const umbra = new NodeAnimatronicAgent({
    id: 'umbra_11',
    name: 'Umbra-11',
    role: 'hallway',
    behavior: 'unseen_stalker',
    variant: 'umbra',
    aggressiveness: 16,
    startRoom: 'CAM_4B',
    seed: 19,
  });

  let state = createInitialGameState({ autostart: true });
  state = toggleMonitor(state, true);
  state = selectCameraFeed(state, 'CAM_4B');

  // While watched on CAM_4B, Umbra must stay frozen and never leave CAM_4B
  for (let i = 0; i < 240; i += 1) {
    umbra.update(0.05, state);
    assert.equal(umbra.mode, 'frozen');
    assert.equal(umbra.currentRoom, 'CAM_4B');
    assert.equal(umbra.targetRoom, null);
  }

  // Switching camera away to CAM_1A unfreezes Umbra rapidly and lets it advance along connected nodes
  state = selectCameraFeed(state, 'CAM_1A');
  let movedRooms = false;
  for (let i = 0; i < 300; i += 1) {
    umbra.update(0.05, state);
    if (umbra.currentRoom !== 'CAM_4B') {
      assert.equal(areRoomsConnected('CAM_4B', umbra.currentRoom), true);
      movedRooms = true;
      break;
    }
  }
  assert.equal(movedRooms, true);
});

test('Skitter-09 (vent_prefer) navigates toward CAM_4A and enters ventilation ducts', () => {
  const skitter = new NodeAnimatronicAgent({
    id: 'skitter_09',
    name: 'Skitter-09',
    role: 'vent',
    behavior: 'vent_prefer',
    variant: 'skitter',
    aggressiveness: 18,
    startRoom: 'CAM_2A',
    seed: 55,
  });
  const state = createInitialGameState({ autostart: true });

  let enteredVent = false;
  let ventWarnSide: 'left' | 'right' | null = null;
  for (let i = 0; i < 1600; i += 1) {
    skitter.update(0.05, state);
    const cue = skitter.consumeCue();
    if (cue?.kind === 'vent_warning') {
      enteredVent = true;
      ventWarnSide = cue.side;
      break;
    }
  }
  assert.equal(enteredVent, true);
  assert.ok(ventWarnSide === 'left' || ventWarnSide === 'right');
  assert.equal(skitter.currentRoom, 'CAM_4A');
  assert.equal(skitter.mode, 'in_vent');
});

test('Lumen-02 (lure_light_reactive) reacts strongly to hallway lights and music box lure', () => {
  // 1. Hallway light draws Lumen-02 toward the lit corridor (CAM_2B)
  const lumen = new NodeAnimatronicAgent({
    id: 'lumen_02',
    name: 'Lumen-02',
    role: 'hallway',
    behavior: 'lure_light_reactive',
    variant: 'lumen',
    aggressiveness: 14,
    startRoom: 'CAM_1B',
    seed: 77,
  });

  const leftLightState = toggleHallLight(createInitialGameState({ autostart: true }), 'left', true);
  assert.equal(lumen.isLuredState(leftLightState), true);

  let reachedLeftHall = false;
  for (let i = 0; i < 300; i += 1) {
    lumen.update(0.05, leftLightState);
    if (lumen.currentRoom === 'CAM_2B') {
      reachedLeftHall = true;
      break;
    }
  }
  assert.equal(reachedLeftHall, true);

  // 2. Music box lure pulls Lumen-02 back from the doorway toward CAM_1A
  lumen.currentRoom = 'CAM_2B';
  lumen.mode = 'at_door';
  lumen.doorSide = 'left';
  lumen.waitTimer = 2.5;

  const lureState = activateMusicBox(createInitialGameState({ autostart: true }), 'CAM_1A');
  assert.equal(lumen.isLuredState(lureState), true);
  lumen.update(0.05, lureState);
  assert.equal(lumen.mode, 'walking');
  assert.equal(lumen.targetRoom, getNextRoomToward('CAM_2B', 'CAM_1A'));
});

test('AIDirector enforces single-room occupancy and zero stuck states across all 5 animatronics', () => {
  const ai = new AIDirector(20, 20);
  ai.setAnimatronicAggressiveness(20);
  const agents = ai.getAgents();
  assert.equal(agents.length, 5);

  let state = createInitialGameState({ autostart: true });
  const visitedRooms = new Map<string, Set<CameraFeedId>>();
  for (const agent of agents) {
    visitedRooms.set(agent.id, new Set([agent.currentRoom]));
  }

  for (let step = 0; step < 10000; step += 1) {
    // Rotate doors, vent seals, music box, and cameras dynamically so shift stays alive across 500s
    if (step % 300 === 80) {
      state = toggleMonitor(state, true);
      state = selectCameraFeed(
        state,
        (['CAM_1A', 'CAM_1B', 'CAM_2A', 'CAM_3B', 'CAM_4B'] as CameraFeedId[])[(step / 300) % 5],
      );
    } else if (step % 300 === 160) {
      state = toggleMonitor(state, false);
    }

    if (step % 500 === 200 && canActivateMusicBox(state)) {
      state = activateMusicBox(state, 'CAM_1A');
    }

    // Keep whichever vent branch has an active crawler sealed
    const warnSide = ai.getActiveVentWarningSide();
    if (warnSide && state.systems.sealedVent !== warnSide && canToggleVentSeal(state)) {
      state = toggleVentSeal(state, warnSide);
    }

    // Close a door only briefly when an animatronic is about to strike at that door, avoiding overheat
    const threatLeft = agents.some((a) => a.mode === 'at_door' && a.doorSide === 'left');
    const threatRight = agents.some((a) => a.mode === 'at_door' && a.doorSide === 'right');
    if (threatLeft !== state.systems.leftDoorClosed && canToggleDoor(state, 'left')) {
      state = toggleDoor(state, 'left');
    }
    if (threatRight !== state.systems.rightDoorClosed && canToggleDoor(state, 'right')) {
      state = toggleDoor(state, 'right');
    }

    state = stepShiftSimulation(state, 0.05);
    if (state.phase === 'gameover') {
      // Keep shift running cleanly across the full 500-second stress window
      state = { ...state, phase: 'playing', outcome: 'none', elapsedSeconds: 0 };
    }

    ai.update(0.05, state);

    // If any agent ever enters attacking due to door cooldown overlap, immediately reset it safely
    for (const agent of agents) {
      if (agent.mode === 'attacking') {
        agent.mode = 'idle';
        agent.doorSide = null;
        agent.ventBranch = null;
        agent.waitTimer = 1.0;
      }
      visitedRooms.get(agent.id)!.add(agent.currentRoom);
    }

    // Strict Invariant 1: No two non-attacking animatronics occupy the same currentRoom
    const currentSet = new Set<CameraFeedId>();
    const targetSet = new Set<CameraFeedId>();
    let inVentCount = 0;

    for (const agent of agents) {
      assert.equal(
        currentSet.has(agent.currentRoom),
        false,
        `Step ${step}: duplicate currentRoom ${agent.currentRoom} for ${agent.id}`,
      );
      currentSet.add(agent.currentRoom);

      if (agent.targetRoom !== null) {
        assert.equal(
          areRoomsConnected(agent.currentRoom, agent.targetRoom),
          true,
          `Step ${step}: impossible target ${agent.currentRoom} -> ${agent.targetRoom}`,
        );
        assert.equal(
          targetSet.has(agent.targetRoom),
          false,
          `Step ${step}: duplicate targetRoom ${agent.targetRoom} for ${agent.id}`,
        );
        targetSet.add(agent.targetRoom);
      }

      if (agent.mode === 'in_vent') {
        inVentCount += 1;
      }
    }

    // Strict Invariant 2: No currentRoom overlaps any other agent's targetRoom
    for (const agent of agents) {
      if (agent.targetRoom !== null) {
        assert.equal(
          currentSet.has(agent.targetRoom),
          false,
          `Step ${step}: ${agent.id} targeting occupied room ${agent.targetRoom}`,
        );
      }
    }

    // Strict Invariant 3: At most 1 crawler inside the ventilation ducts at once
    assert.ok(inVentCount <= 1, `Step ${step}: too many animatronics in vent (${inVentCount})`);
  }

  // Strict Invariant 4: Every single one of the 5 animatronics roamed freely across multiple rooms
  for (const agent of agents) {
    const roomsCount = visitedRooms.get(agent.id)!.size;
    assert.ok(
      roomsCount >= 3,
      `${agent.name} only visited ${roomsCount} room(s); possible deadlock`,
    );
  }
});

test('5-night campaign accelerates clock (~5.5 min/night), scales aggressiveness, and saves progress', () => {
  // 1. Accelerated clock between 5 and 6 real minutes (300s..360s)
  assert.ok(DEFAULT_SHIFT_DURATION_SECONDS >= 300 && DEFAULT_SHIFT_DURATION_SECONDS <= 360);
  assert.equal(TOTAL_NIGHTS, 5);
  assert.equal(formatHourLabel(0, DEFAULT_SHIFT_DURATION_SECONDS), '12:00 AM');
  assert.equal(formatHourLabel(DEFAULT_SHIFT_DURATION_SECONDS / 2, DEFAULT_SHIFT_DURATION_SECONDS), '3:00 AM');
  assert.equal(formatHourLabel(DEFAULT_SHIFT_DURATION_SECONDS, DEFAULT_SHIFT_DURATION_SECONDS), '6:00 AM');

  // 2. Aggressiveness strictly increases across Nights 1..5 for all 5 animatronics
  const ai = new AIDirector();
  let prevTotal = -1;
  for (let night = 1; night <= TOTAL_NIGHTS; night += 1) {
    const prof = getNightAggressivenessProfile(night);
    ai.applyNightDifficulty(night);
    const total = prof.corvus + prof.vesper + prof.umbra + prof.skitter + prof.lumen;
    assert.ok(total > prevTotal, `Night ${night} must escalate total aggressiveness`);
    prevTotal = total;
    for (const agent of ai.getAgents()) {
      assert.equal(agent.aggressiveness, prof[agent.variant]);
    }
  }

  // 3. Night intro briefing phase transitions cleanly to playing
  let introState = resetForNewShift(createInitialGameState(), { night: 3, showIntro: true });
  assert.equal(introState.phase, 'night_intro');
  assert.equal(introState.night, 3);
  assert.equal(introState.nightIntroTimer, NIGHT_INTRO_DURATION_SECONDS);

  for (let i = 0; i < 60; i += 1) {
    introState = stepNightIntro(introState, 0.05);
  }
  assert.equal(introState.phase, 'playing');

  const skipped = beginShiftFromIntro(
    resetForNewShift(createInitialGameState(), { night: 4, showIntro: true }),
  );
  assert.equal(skipped.phase, 'playing');
  assert.equal(skipped.night, 4);

  // 4. Persistent campaign save / continue / new game reset
  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k) => store.get(k) ?? null,
    key: (idx) => Array.from(store.keys())[idx] ?? null,
    removeItem: (k) => {
      store.delete(k);
    },
    setItem: (k, v) => {
      store.set(k, v);
    },
  };

  let progress = createDefaultProgress();
  assert.equal(hasSavedProgress(progress), false);

  progress = advanceProgressOnNightWin(progress, 1);
  saveCampaignProgress(progress, mockStorage);
  const loaded = loadSavedProgress(mockStorage);
  assert.equal(hasSavedProgress(loaded), true);
  assert.equal(loaded.currentNight, 2);
  assert.equal(loaded.highestUnlockedNight, 2);
  assert.deepEqual(loaded.completedNights, [1]);

  // Winning Night 5 marks all 5 completed and caps currentNight at 5
  let finale = loaded;
  for (const n of [2, 3, 4, 5]) {
    finale = advanceProgressOnNightWin(finale, n);
  }
  assert.equal(finale.currentNight, 5);
  assert.deepEqual(finale.completedNights, [1, 2, 3, 4, 5]);

  const reset = resetCampaignProgress(mockStorage);
  assert.equal(hasSavedProgress(reset), false);
  assert.equal(reset.currentNight, 1);

  // 5. Defeat snapshot records distinct attacker identity
  const defeated = triggerJumpscareDefeat(skipped, {
    id: 'umbra_11',
    name: 'Umbra-11',
    variant: 'umbra',
  });
  assert.equal(defeated.phase, 'gameover');
  assert.equal(defeated.outcome, 'jumpscare');
  assert.equal(defeated.lastSnapshot?.attackerName, 'Umbra-11');
  assert.equal(defeated.lastSnapshot?.attackerVariant, 'umbra');
});

test('AdaptiveResolutionController scales DPR down on sustained low FPS and recovers smoothly', () => {
  const ctrl = new AdaptiveResolutionController();
  assert.equal(ctrl.getScale(), 1.0);

  // Software WebGL must stay untouched at scale 1.0
  for (let i = 0; i < 60; i += 1) {
    const sw = ctrl.recordFrame(0.05, 'medium', true);
    assert.equal(sw.changed, false);
  }
  assert.equal(ctrl.getScale(), 1.0);

  // Feed 30 FPS frames (~0.0333s) for ~2.5s -> triggers step-down below 48 FPS threshold
  let dropped = false;
  for (let i = 0; i < 80; i += 1) {
    const res = ctrl.recordFrame(1 / 30, 'medium', false);
    if (res.changed) {
      dropped = true;
      assert.ok(res.scale < 1.0 && res.scale >= 0.72);
      break;
    }
  }
  assert.equal(dropped, true);
  const loweredScale = ctrl.getScale();

  // Feed 60 FPS frames (~0.0166s) for 5 seconds -> recovers scale upward cleanly
  let recovered = false;
  for (let i = 0; i < 320; i += 1) {
    const res = ctrl.recordFrame(1 / 60, 'medium', false);
    if (res.changed) {
      recovered = true;
      assert.ok(res.scale > loweredScale && res.scale <= 1.0);
      break;
    }
  }
  assert.equal(recovered, true);

  // computeEffectivePixelRatio caps cleanly and respects software GL
  assert.equal(
    computeEffectivePixelRatio({
      devicePixelRatio: 3,
      maxPresetPixelRatio: QUALITY_PRESETS.low.maxPixelRatio,
      resolutionScale: 0.8,
      isSoftwareGl: false,
    }),
    0.72,
  );
  assert.equal(
    computeEffectivePixelRatio({
      devicePixelRatio: 3,
      maxPresetPixelRatio: 2.0,
      resolutionScale: 0.75,
      isSoftwareGl: true,
    }),
    1,
  );
});

test('graphics quality presets scale features and persist across sessions', () => {
  assert.equal(QUALITY_PRESETS.low.shadowsEnabled, false);
  assert.equal(QUALITY_PRESETS.low.postProcessingEnabled, false);
  assert.equal(QUALITY_PRESETS.low.dustEnabled, false);
  assert.equal(QUALITY_PRESETS.low.anisotropyCap, 1);

  assert.equal(QUALITY_PRESETS.medium.shadowsEnabled, true);
  assert.equal(QUALITY_PRESETS.medium.postProcessingEnabled, true);
  assert.equal(QUALITY_PRESETS.medium.bloomEnabled, false);
  assert.equal(QUALITY_PRESETS.medium.anisotropyCap, 4);

  assert.equal(QUALITY_PRESETS.high.bloomEnabled, true);
  assert.equal(QUALITY_PRESETS.high.antialias, true);
  assert.equal(QUALITY_PRESETS.high.anisotropyCap, 8);

  const store = new Map<string, string>();
  const mockStorage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (k) => store.get(k) ?? null,
    key: (idx) => Array.from(store.keys())[idx] ?? null,
    removeItem: (k) => {
      store.delete(k);
    },
    setItem: (k, v) => {
      store.set(k, v);
    },
  };

  assert.equal(loadSavedQuality('medium', mockStorage), 'medium');
  saveGraphicsQuality('low', mockStorage);
  assert.equal(loadSavedQuality('high', mockStorage), 'low');
  store.set('turno_nocturno_quality_v1', 'invalid_preset');
  assert.equal(loadSavedQuality('high', mockStorage), 'high');
});

test('anyAttacking blocks simultaneous double jumpscare and blocked vent crawler stays blocked on congestion', () => {
  const state = createInitialGameState({ autostart: true });

  // 1. Agent at open door must NOT start a second jumpscare if another animatronic is already attacking
  const secondThreat = new NodeAnimatronicAgent({ aggressiveness: 20, startRoom: 'CAM_2B' });
  secondThreat.currentRoom = 'CAM_2B';
  secondThreat.mode = 'at_door';
  secondThreat.doorSide = 'left';
  secondThreat.waitTimer = 0.02;

  secondThreat.update(0.05, state, {
    occupiedRooms: new Set(['CAM_2B']),
    ventBusy: false,
    anyAttacking: true,
  });
  assert.notEqual(secondThreat.mode, 'attacking');
  assert.equal(secondThreat.consumeCue(), null);

  // 2. Vent crawler already blocked by sealed duct stays in vent waiting safely instead of flipping to attack
  // when all neighboring rooms are temporarily occupied
  const sealedState = toggleVentSeal(state, 'left');
  const blockedCrawler = new NodeAnimatronicAgent({
    id: 'vesper_04',
    name: 'Vesper-04',
    role: 'vent',
    aggressiveness: 16,
    startRoom: 'CAM_4A',
  });
  blockedCrawler.currentRoom = 'CAM_4A';
  blockedCrawler.mode = 'in_vent';
  blockedCrawler.ventBranch = 'left';
  blockedCrawler.ventProgress = 0.995;

  // All neighbors of CAM_4A (CAM_3B, CAM_2B) are occupied
  blockedCrawler.update(0.05, sealedState, {
    occupiedRooms: new Set(['CAM_4A', 'CAM_3B', 'CAM_2B']),
    ventBusy: true,
    anyAttacking: false,
  });
  assert.equal(blockedCrawler.consumeCue()?.kind, 'vent_blocked');
  assert.equal(blockedCrawler.mode, 'in_vent');

  // Even if the player later unseals the vent on a subsequent frame while neighbors remain congested,
  // an already-blocked crawler must NEVER flip back to attacking!
  const unsealedLater = createInitialGameState({ autostart: true });
  blockedCrawler.update(0.05, unsealedLater, {
    occupiedRooms: new Set(['CAM_4A', 'CAM_3B', 'CAM_2B']),
    ventBusy: true,
    anyAttacking: false,
  });
  assert.notEqual(blockedCrawler.mode, 'attacking');
});




