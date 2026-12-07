import { describe, it, expect } from 'vitest';
import { advanceJapaBead, BEADS_PER_ROUND } from '../src/japa/sumeruState.js';
import {
  loadSadhanaState,
  recordMantraInState,
  recordRoundCompleteInState,
  saveSadhanaState,
} from '../src/core/storage.js';
import { createLotusReticle } from '../src/darshan/lotusReticle.js';
import { createConsecratedAltar } from '../src/darshan/altarBuilder.js';
import { createPushpanjaliEngine } from '../src/darshan/pushpanjali.js';
import { createAartiDiya } from '../src/darshan/aartiDiya.js';
import { createJapaMala } from '../src/japa/malaEngine.js';

function createMemoryStorage() {
  const store = new Map();
  return {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
}

describe('Sacred Sumeru Inversion Law', () => {
  it('traverses 108 beads forward (0 -> 107), inverts at Sumeru, and reverses (107 -> 0)', () => {
    let state = { currentBead: 0, mantrasInRound: 0, direction: 1 };

    // Forward round: 108 taps visit physical indices 0..107
    const forwardIndices = [];
    for (let i = 1; i <= BEADS_PER_ROUND; i += 1) {
      const res = advanceJapaBead(state);
      forwardIndices.push(res.currentBead);
      state = {
        currentBead: res.currentBead,
        mantrasInRound: res.mantrasInRound,
        direction: res.direction,
      };
      if (i < BEADS_PER_ROUND) {
        expect(res.roundCompleted).toBe(false);
        expect(res.direction).toBe(1);
      } else {
        expect(res.roundCompleted).toBe(true);
        expect(res.direction).toBe(-1);
        expect(res.currentBead).toBe(107);
        expect(res.mantrasInRound).toBe(108);
      }
    }
    expect(forwardIndices[0]).toBe(0);
    expect(forwardIndices[107]).toBe(107);
    expect(forwardIndices.length).toBe(108);

    // Reverse round: next tap stays on 107 (never crosses Sumeru to 0) and steps 107 -> 106 -> ... -> 0
    const reverseIndices = [];
    for (let i = 1; i <= BEADS_PER_ROUND; i += 1) {
      const res = advanceJapaBead(state);
      reverseIndices.push(res.currentBead);
      state = {
        currentBead: res.currentBead,
        mantrasInRound: res.mantrasInRound,
        direction: res.direction,
      };
      if (i < BEADS_PER_ROUND) {
        expect(res.roundCompleted).toBe(false);
        expect(res.direction).toBe(-1);
      } else {
        expect(res.roundCompleted).toBe(true);
        expect(res.direction).toBe(1);
        expect(res.currentBead).toBe(0);
      }
    }
    expect(reverseIndices[0]).toBe(107);
    expect(reverseIndices[1]).toBe(106);
    expect(reverseIndices[107]).toBe(0);
  });
});

describe('Sadhana Storage & Streak Persistence', () => {
  it('tracks daily rounds, lifetime mantras, consecutive streaks, and resets on skipped days', () => {
    const storage = createMemoryStorage();
    const day1 = new Date('2026-12-01T07:00:00');
    const day2 = new Date('2026-12-02T07:30:00');
    const day4 = new Date('2026-12-04T08:00:00');

    let state = loadSadhanaState(storage, day1);
    recordMantraInState(state, day1);
    recordRoundCompleteInState(state, day1);
    saveSadhanaState(state, storage);

    expect(state.todayRounds).toBe(1);
    expect(state.lifetimeMantras).toBe(1);
    expect(state.streakDays).toBe(1);

    // Day 2: consecutive day keeps streak & resets todayRounds
    state = loadSadhanaState(storage, day2);
    expect(state.todayRounds).toBe(0);
    expect(state.streakDays).toBe(1);
    recordRoundCompleteInState(state, day2);
    saveSadhanaState(state, storage);
    expect(state.todayRounds).toBe(1);
    expect(state.streakDays).toBe(2);

    // Day 4: skipped day 3 resets streak to 0 on load and 1 on activity
    state = loadSadhanaState(storage, day4);
    expect(state.streakDays).toBe(0);
    recordMantraInState(state, day4);
    expect(state.streakDays).toBe(1);
  });
});

describe('Three.js Subsystems & InstancedMesh Optimization', () => {
  it('initializes Darshan & Japa 3D subsystems cleanly with expected InstancedMesh budgets', () => {
    const reticle = createLotusReticle();
    reticle.setTrackingState({ visible: true, locked: true });
    reticle.update(1.0, 0.016);
    expect(reticle.object.visible).toBe(true);

    const altar = createConsecratedAltar();
    altar.object.visible = true;
    altar.update(1.2);
    expect(altar.getAssetMode()).toBe('procedural');

    const pushpanjali = createPushpanjaliEngine();
    pushpanjali.triggerShower();
    pushpanjali.update(0.5, 0.016);
    expect(pushpanjali.getActiveCount()).toBe(180);

    const diya = createAartiDiya();
    expect(diya.toggle()).toBe(true);
    diya.update(1.0, 0.016);
    expect(diya.object.visible).toBe(true);

    const mala = createJapaMala();
    mala.object.visible = true;
    mala.setActiveBead(42);
    mala.triggerGoldenRipple();
    mala.update(1.5, 0.016);

    const instancedMeshes = [];
    mala.object.traverse((obj) => {
      if (obj.isInstancedMesh) instancedMeshes.push(obj);
    });
    expect(instancedMeshes.length).toBe(2); // 108 Tulsi beads + 14 tassel strands
    expect(instancedMeshes.some((m) => m.count === 108)).toBe(true);
  });
});
