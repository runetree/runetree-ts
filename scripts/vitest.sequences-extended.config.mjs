// Explicit opt-in core sequence profile; does not include any corpus/conformance tests.
import base from "../vitest.config.js";
import {defineConfig} from "vitest/config";
export default defineConfig({...base,test:{...base.test,
  include:["test/sequences/extended.test.mjs"],
  exclude:base.test.exclude.filter(pattern=>pattern!=="test/sequences/extended.test.mjs")}});
