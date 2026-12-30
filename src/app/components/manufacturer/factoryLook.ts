import colours from './factory-colours.css?inline';
import shell from './factory-shell.css?inline';
import skin from './factory-skin.css?inline';
import controls from './factory-controls.css?inline';
import visuals from './floor/visuals.css?inline';
import people from './floor/people.css?inline';
import windows from './factory-windows.css?inline';

/**
 * The look every factory page shares. Pages load their own styles later, in an order that depends on the network, and
 * the later style wins a tie. The shell writes this one inside the page, after all of those, so it always has the last word.
 */
export const factoryLook = [colours, shell, skin, controls, visuals, people, windows].join('\n');
