# Adventure table

A 3D tabletop for Dungeons & Dragons evenings that runs in the browser. No installation and no server of our own.

**Status:** step 4 of the plan. You can build a map, host a session, let friends join with a code, and bring characters from PDF sheets. The DM plays music, ambience and effects for everyone, has a codex of monsters, runs fights, throws dice openly or in secret, and covers the map with fog.

## Characters

"Import a sheet" reads PDF sheets with form fields. It is tested with the PDF export of D&D Beyond. The PDF is read on your own computer and characters are saved in your browser; a backup file moves them to another one. In a session your DM gets the sheet you bring, the other players do not.

## Monsters, fights, dice and fog

The codex holds the monsters of the System Reference Document 5.2. "Add a monster from a statblock" reads pasted text in the wording of 2014 or 2024. Own monsters are saved in the browser and can be saved to a file. Everything underlined in a statblock or character sheet can be thrown. In a session all open dice fall on the DM's computer, secret throws never leave it. Players see of a monster's hit points only "bloodied" and "down".

With fog on, players get only the walls and figures in uncovered areas. One exception: an own map picture is sent whole and only covered on the screen, so someone with technical skill could look at it.

## How playing together works

The DM's browser holds the game. Players connect to it directly; the free [PeerJS](https://peerjs.com) service only introduces the computers when someone types the join code. The DM lets every player in by hand, gives them a figure, and can hide figures. Hidden figures are never sent to the players.

## Try it on your computer

The page has to be opened through a small local web server, because browsers block parts of it when you double-click `index.html`. With Node.js installed, run `npx http-server` in this folder and open the address it shows.

## Where things are

- `js/state.js`: what is on the table, plus undo and rules such as distance
- `js/table.js`: the 3D view and dragging
- `js/figures.js`: the miniatures
- `js/main.js`: buttons and panels
- `js/character.js`: what a character is, and how a PDF's fields become one
- `js/characters.js`: the "My characters" panel and the sheet at the side
- `js/pdf.js`: gets the form fields out of a PDF
- `js/sounds.js`, `js/audio.js`, `js/soundboard.js`: the list of sounds, the player, and the sound panel
- `sounds/`: music, ambience and effects, sources in `sounds/CREDITS.txt`; `tools/compose.py` writes the music
- `js/session.js`: the rules of playing together, who may see and move what
- `js/net.js`: the connection between the computers
- `js/together.js`: the "Play together" panel
- `js/monster.js`, `js/codex.js`: what a monster is and how statblock text becomes one, and the monster panel
- `js/fight.js`: hit points, conditions and turns; `js/dice.js`, `js/rolls.js`, `js/dice3d.js`: throwing, the tray, the dice on the table
- `js/beasts.js`: more miniatures, for the monsters
- `data/monsters.js`: the monsters, made by `tools/monsters.py`
- `js/storage.js`: saves the map and characters in the browser
- `tests/`: checks, run with `node --test tests/*.test.js`
- `vendor/` and `fonts/`: other people's work, with their licences beside it

## Credits for the monsters

This work includes material from the System Reference Document 5.2.1 ("SRD 5.2.1") by Wizards of the Coast LLC, available at https://www.dndbeyond.com/srd. The SRD 5.2.1 is licensed under the Creative Commons Attribution 4.0 International License, available at https://creativecommons.org/licenses/by/4.0/legalcode. The layout is changed. Prepared from the data of [5e-bits](https://github.com/5e-bits/5e-srd-api) (MIT) and [Open5e](https://github.com/open5e/open5e-api).

There is no build step. The files here are the page.
