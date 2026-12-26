# Adventure table

A 3D tabletop for Dungeons & Dragons evenings that runs in the browser. No installation and no server of our own.

**Status:** step 1 of the plan. One person can build a map and move figures. Joining with a code comes next.

## Try it on your computer

The page has to be opened through a small local web server, because browsers block parts of it when you double-click `index.html`. With Node.js installed, run `npx http-server` in this folder and open the address it shows.

## Where things are

- `js/state.js`: what is on the table, plus undo and rules such as distance
- `js/table.js`: the 3D view and dragging
- `js/figures.js`: the miniatures
- `js/main.js`: buttons and panels
- `js/storage.js`: saves the map in the browser
- `tests/`: checks, run with `node --test tests/state.test.js`
- `vendor/` and `fonts/`: other people's work, with their licences beside it

There is no build step. The files here are the page.
