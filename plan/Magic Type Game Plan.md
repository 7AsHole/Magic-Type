# Magic Type: Game Plan

Draft, 30 December 2026

## The game

A wave-based typing game where up to 4 players fight monsters together. Typing words deals damage, monsters have HP, and players grow stronger between waves. It is pure co-op, in English only, with pixel art. After the normal run is cleared, the game continues endlessly.

## Core loop

1. A wave of monsters walks toward the players.
2. Type a monster’s first letter to lock on, then finish the word to hit it. Each player sees their own word on every monster, and only the attacker gets a new word if the monster survives (proposed).
3. Clear the wave and spend points on HP, DEF, STR or crit.
4. Waves 3, 6, 9 and 12 end with a miniboss. Wave 15 ends with a distinct final boss. After each boss, choose a passive or upgrade one you own.

## Shared team, personal words

- **Same monsters:** everyone fights the same wave.
- **Own words:** no two players get the same word on a monster, and you only see yours.
- **Shared HP:** the team has one HP bar, at 100 per player. If it empties, the run ends.

## Targeting and typing

- Multiple words may start with the same letter. Your priority picks among matching monsters. Options include closest to the team, highest current HP and highest attack.
- Outline your target. Show teammates’ targets with small player markers that can stack on one monster. Keep their words private.
- Use any arrow key to switch targets. Proposed controls select the nearest enemy in that direction and override automatic targeting.
- If a teammate kills your target, lose the unfinished word with no compensation. Proposed rule for both target death and manual switching — clear the partial word and keep the combo.
- A typo breaks the combo. Press Backspace to clear the whole attempt and retype from the beginning. Proposed rule — Backspace also breaks the combo if used before a typo.
- Consecutive correct words increase damage.
- Monsters that reach the team keep attacking at regular intervals until defeated.

## Difficulty and modes

- **Game difficulty**, set for the team: tougher monsters (more HP and DEF), bigger waves (more monsters), or both.
- **Typing difficulty**, chosen by each player: Easy, Medium or Hard, based on how common the words are, not how short. Damage bonus: Easy 1x, Medium 1.075x, Hard 1.15x.
- **Typing lock:** the host can force one typing difficulty on everyone.
- **Normal run:** 15 waves, with 4 minibosses and a final boss.
- **Endless:** unlocks after the normal run, and monsters keep scaling.

Cap active enemies so words stay readable. Increase spawn frequency with player count. Queue extra monsters at the cap.

## Starting rules

These are first guesses to tune during playtests.

| Item | Starting value |
| --- | --- |
| Player | Adds 100 HP to the team; 0 DEF, 10 STR, 5% crit |
| Basic monster | 30 HP, 5 attack |
| Damage per word | STR, plus 1 per letter beyond 4 |
| Crit | Double damage |
| Damage taken | Apply diminishing returns to average team DEF, minimum 1 damage |
| Points per wave | 3 |
| One point buys | +10 team HP, +1 DEF, +2 STR or +2% crit |

## Bosses and power-ups

Start with one miniboss: it shields itself until the team finishes a sentence, split between the players, and it summons small minions while they type.

Proposed progression — each passive has three levels. Picking it again raises its level by one. Remove maxed passives from the choices. Each player picks their own, and it only affects their typing:

- **Incantation:** type a full sentence to damage every monster.
- **Chain burst:** monsters you kill explode and damage those nearby.
- **Frost words:** words with no typos slow the target.

- **Echo words:** a few of your monsters share the same word, so typing it once hits all of them. Other players’ words don’t change.

## Playtest questions

- Can players identify their target instantly when several words share an initial? Test arrow navigation in a crowded wave.
- Compare damage per second across typing difficulties and speeds. Tune bonuses, combo scaling and cap, attack interval and spawn cap.
- Compare HP for surviving bursts, DEF for repeated hits, STR for consistent damage and crit for burst damage. Check whether any one upgrade always wins.
- Measure run duration before setting a target. Design the final boss encounter and test the fifth passive pick going into endless.

## Tech

- **Front end:** React, with the battlefield drawn on a canvas.
- **Game logic:** plain TypeScript or Rust, separate from the screen.
- **Multiplayer:** an Axum server using WebSockets. The server owns HP, damage and spawns; clients send what was typed and draw the result.

If the logic is written in Rust from the start, the server can reuse it, and single player can run it through WebAssembly.

## Milestones

1. **Typing combat.** One monster type, lock-on, HP and damage. Done when hitting words feels satisfying.
2. **Full single-player run.** Waves, attacks, game over and stat upgrades.
3. **Miniboss and power-ups.** One miniboss, the final boss and four upgradeable passives.
4. **Two-player co-op.** Room codes and a server-run game.
5. **Four players.** Both difficulty settings, the typing lock and reconnecting.
6. **Polish.** Sound, effects, more monsters and bosses.
