// Generate a JSON command log only; no RuneTree implementation or corpus is imported.
import {writeFileSync,mkdirSync} from "node:fs";
import path from "node:path";
import {generateTrace} from "../test/sequences/generate.mjs";
const args=process.argv.slice(2),options={};
for(let i=0;i<args.length;i+=2){
  if(!["--seed","--steps","--out"].includes(args[i]) || !args[i+1] || Object.hasOwn(options,args[i]))throw new Error("Use --seed <uint32> --steps <count> --out <new-file.json>");
  options[args[i]]=args[i+1];
}
if(!options["--seed"] || !options["--out"])throw new Error("--seed and --out are required");
const trace=generateTrace(Number(options["--seed"]),Number(options["--steps"]??100)),file=path.resolve(options["--out"]);
mkdirSync(path.dirname(file),{recursive:true});writeFileSync(file,JSON.stringify(trace,null,2)+"\n",{flag:"wx"});
console.log(JSON.stringify({generated:true,seed:trace.seed,operations:trace.operations.length,file,casesExecuted:false}));
