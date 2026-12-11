// A small supported import surface; portable representation checks, not a live editor.
import {tryValidatePortableRuneTree} from "runetree";
Object.assign(globalThis, {validateRTJ: tryValidatePortableRuneTree});
