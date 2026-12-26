# Adventure table

A 3D tabletop for Dungeons & Dragons evenings that runs in the browser. No installation and no server of our own.

**Status:** step 2 of the plan. You can build a map, host a session and let friends join with a code. Character sheets come next.

## How playing together works

The DM's browser holds the game. Players connect to it directly; the free [PeerJS](https://peerjs.com) service only introduces the computers when someone types the join code. The DM lets every player in by hand, gives them a figure, and can hide figures. Hidden figures are never sent to the players.

## Try it on your computer

The page has to be opened through a small local web server, because browsers block parts of it when you double-click `index.html`. With Node.js installed, run `npx http-server` in this folder and open the address it shows.

## Where things are

- `js/state.js`: what is on the table, plus undo and rules such as distance
- `js/table.js`: the 3D view and dragging
- `js/figures.js`: the miniatures
- `js/main.js`: buttons and panels
- `js/session.js`: the rules of playing together, who may see and move what
- `js/net.js`: the connection between the computers
- `js/together.js`: the "Play together" panel
- `js/storage.js`: saves the map in the browser
- `tests/`: checks, run with `node --test tests/*.test.js`
- `vendor/` and `fonts/`: other people's work, with their licences beside it

There is no build step. The files here are the page.
