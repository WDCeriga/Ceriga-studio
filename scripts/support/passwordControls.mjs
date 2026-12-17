import {readFile} from 'node:fs/promises';
import {transformWithEsbuild} from 'vite';
import * as React from 'react';
// Exercise the real validation rule; isolate the eye-toggle UI in form-handler tests.
const module={exports:{}};
const path='src/app/lib/passwordRule.ts';
new Function('module','exports',(await transformWithEsbuild(await readFile(path,'utf8'),path,{format:'cjs'})).code)(module,module.exports);
export const passwordRule=module.exports;
export const passwordInput={PasswordInput:props=>React.createElement('input',{...props,type:'password'})};
