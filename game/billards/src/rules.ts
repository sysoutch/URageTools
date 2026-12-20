// Eight-ball for two sides. The page tells it what a shot did; it says what that means.

import { kindOf, type Shot, type World } from './physics';

export type Group = 'solid' | 'stripe';
export interface Verdict { text: string; foul: boolean; respotEight: boolean }

export const groupName = (group: Group) => group === 'solid' ? 'solids' : 'stripes';

export class Rules {
  turn = 0;
  groups: [Group | null, Group | null] = [null, null];
  winner: number | null = null;
  breaking = true;

  /** Balls the side must hit first: its group, then the eight. */
  targets(world: World, player = this.turn): number[] {
    const onTable = world.balls.filter(b => b.id && !b.potted).map(b => b.id);
    const group = this.groups[player];
    if (!group) return this.breaking ? onTable : onTable.filter(id => id !== 8);
    const own = onTable.filter(id => kindOf(id) === group);
    return own.length ? own : [8];
  }

  left(world: World, player: number): number[] {
    const group = this.groups[player];
    return group ? world.balls.filter(b => b.kind === group && !b.potted).map(b => b.id) : [];
  }

  /** targetsBefore is what targets() gave before the shot. */
  judge(shot: Shot, targetsBefore: number[], names: string[]): Verdict {
    const me = this.turn, other = 1 - me;
    const potted = shot.potted.filter(id => id);
    const broke = this.breaking;
    this.breaking = false;

    let foul = '';
    if (shot.potted.includes(0)) foul = 'the cue ball fell into a pocket';
    else if (shot.first === null) foul = 'no ball was hit';
    else if (!targetsBefore.includes(shot.first)) foul = this.groups[me] ? `${targetsBefore[0] === 8 ? 'the eight' : `one of the ${groupName(this.groups[me]!)}`} had to be hit first` : 'the eight must not be hit first';

    if (potted.includes(8) && !broke) {
      const won = targetsBefore.length === 1 && targetsBefore[0] === 8 && !foul;
      this.winner = won ? me : other;
      return { text: won ? `${names[me]} pots the eight.` : `${names[me]} potted the eight ${foul ? 'with a foul' : 'too early'}.`, foul: !!foul, respotEight: false };
    }

    const respotEight = potted.includes(8);
    if (foul) {
      this.turn = other;
      return { text: `Foul: ${foul}. Ball in hand for ${names[other]}.`, foul: true, respotEight };
    }

    const scored = potted.filter(id => id !== 8);
    if (!broke && !this.groups[me] && scored.length) {
      const group = kindOf(scored[0]) as Group;
      this.groups[me] = group;
      this.groups[other] = group === 'solid' ? 'stripe' : 'solid';
      return { text: `${names[me]} plays ${groupName(group)} and goes on.`, foul: false, respotEight };
    }
    const keeps = this.groups[me] ? scored.some(id => kindOf(id) === this.groups[me]) : scored.length > 0;
    if (!keeps) this.turn = other;
    return { text: keeps ? `${names[me]} goes on.` : `${names[other]} to play.`, foul: false, respotEight };
  }
}
