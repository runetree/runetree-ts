// Run only synthetic core replay tests through Vitest's existing TypeScript loader.
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import path from "node:path";
const args=process.argv.slice(2),options={};
for(let i=0;i<args.length;i++){
  const name=args[i];if(!["--file","--minimize","--failure-dir"].includes(name) || Object.hasOwn(options,name))throw new Error("Use --file <trace.json> [--minimize] [--failure-dir <directory>]");
  options[name]=name==="--minimize"?true:args[++i];
  if(!options[name])throw new Error("Missing value for "+name);
}
if(!options["--file"])throw new Error("--file is required");
const root=fileURLToPath(new URL("../",import.meta.url));
const result=spawnSync(process.execPath,[path.join(root,"node_modules/vitest/vitest.mjs"),"run","test/sequences/replay.test.mjs","-t","requested sequence log"],{
  cwd:root,stdio:"inherit",windowsHide:true,env:{...process.env,
    RUNETREE_SEQUENCE_REPLAY:path.resolve(options["--file"]),RUNETREE_SEQUENCE_MINIMIZE:options["--minimize"]?"1":"0",
    ...(options["--failure-dir"]?{RUNETREE_SEQUENCE_FAILURE_DIR:path.resolve(options["--failure-dir"])}:{})}});
if(result.error)throw result.error;process.exitCode=result.status??1;
