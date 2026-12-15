import { describe, expect, it } from 'vitest';
import { AIRPLAY_NAME_MAX, PLAYS_ON_TIMES, PLAYS_ON_WINDOW_MS, airPlayLabel, playsOn } from '../../src/core/output';

const now = 100_000;

describe('playsOn', () => {
  it('goes on to an AirPlay speaker picked from the iPhone or from headphones', () => {
    expect(playsOn({ from: 'speaker', to: 'airplay' }, [], now)).toBe(true);
    expect(playsOn({ from: 'wired', to: 'airplay' }, [], now)).toBe(true);
    expect(playsOn({ from: 'bluetooth', to: 'airplay' }, [], now)).toBe(true);
    expect(playsOn({ from: 'airplay', to: 'airplay' }, [], now)).toBe(true);
  });

  it('goes on to headphones or a Bluetooth speaker that came along', () => {
    expect(playsOn({ from: 'speaker', to: 'wired' }, [], now)).toBe(true);
    expect(playsOn({ from: 'speaker', to: 'bluetooth' }, [], now)).toBe(true);
    expect(playsOn({ from: 'airplay', to: 'bluetooth' }, [], now)).toBe(true);
  });

  it('goes on when the iPhone speaker stays the output (a change of format only)', () => {
    expect(playsOn({ from: 'speaker', to: 'speaker' }, [], now)).toBe(true);
  });

  it('stays paused when the output went away and the sound fell back to the iPhone speaker', () => {
    expect(playsOn({ from: 'wired', to: 'speaker' }, [], now)).toBe(false);
    expect(playsOn({ from: 'bluetooth', to: 'speaker' }, [], now)).toBe(false);
    expect(playsOn({ from: 'airplay', to: 'speaker' }, [], now)).toBe(false);
    expect(playsOn({ from: 'other', to: 'speaker' }, [], now)).toBe(false);
  });

  it('stays paused when the engine could not tell what the output was', () => {
    expect(playsOn({ to: 'airplay' }, [], now)).toBe(false);
    expect(playsOn({ from: 'speaker' }, [], now)).toBe(false);
    expect(playsOn({}, [], now)).toBe(false);
  });

  it('goes on a few times while a speaker connects, then stays paused if the output keeps changing', () => {
    const lately = Array.from({ length: PLAYS_ON_TIMES - 1 }, (_, i) => now - 1000 * (i + 1));
    expect(playsOn({ from: 'speaker', to: 'airplay' }, lately, now)).toBe(true);
    expect(playsOn({ from: 'speaker', to: 'airplay' }, [...lately, now - 500], now)).toBe(false);
  });

  it('counts only the times within the window', () => {
    const old = Array.from({ length: PLAYS_ON_TIMES }, () => now - PLAYS_ON_WINDOW_MS);
    expect(playsOn({ from: 'speaker', to: 'airplay' }, old, now)).toBe(true);
  });
});

describe('airPlayLabel', () => {
  it('says AirPlay when the sound is not on an AirPlay speaker', () => {
    expect(airPlayLabel({ airplay: false, name: '' })).toBe('AirPlay');
    expect(airPlayLabel({ airplay: false, name: 'Kitchen' })).toBe('AirPlay');
  });

  it('says AirPlay when iOS gives no name', () => {
    expect(airPlayLabel({ airplay: true, name: '  ' })).toBe('AirPlay');
  });

  it('names the speaker', () => {
    expect(airPlayLabel({ airplay: true, name: ' Kitchen HomePod ' })).toBe('Kitchen HomePod');
  });

  it('cuts a long name to fit', () => {
    const label = airPlayLabel({ airplay: true, name: "Frankie's Bedroom HomePod mini" });
    expect(label.length).toBe(AIRPLAY_NAME_MAX);
    expect(label.endsWith('…')).toBe(true);
  });
});
