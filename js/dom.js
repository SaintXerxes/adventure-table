// Two helpers for the panels.
export const $ = id => document.getElementById(id);
export const el = (tag, props = {}, ...children) => { const e = Object.assign(document.createElement(tag), props); e.append(...children.flat().filter(c => c != null && c !== '' && c !== false)); return e; };
