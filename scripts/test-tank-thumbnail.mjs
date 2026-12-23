import assert from 'node:assert/strict';
import fs from 'node:fs';
import {renderTankThumbnail,TANK_THUMBNAIL_FILE} from './build-tank-thumbnail.mjs';
// The catalogue shows a saved copy of tankThumbnail() so the product list does not load the tank's neckline artwork.
const saved=fs.readFileSync(TANK_THUMBNAIL_FILE,'utf8').replace(/\r\n/g,'\n'); // Windows checkouts may use CRLF
assert.equal(saved,await renderTankThumbnail(),'Tank top thumbnail is out of date: run node scripts/build-tank-thumbnail.mjs');
const products=fs.readFileSync('src/app/data/products.ts','utf8');
assert.doesNotMatch(products,/from '\.\/tankTop'/,'products.ts must not import tankTop (it pulls ~9 MB of artwork into every page)');
console.log('tank thumbnail ok');
