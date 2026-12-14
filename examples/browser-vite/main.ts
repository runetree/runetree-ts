import {RuneTree, tryParsePortableRuneTree, type IRuneTree} from "runetree";
import {defineRuneSet} from "runetree-utils/builder";

const rules = defineRuneSet("taskRunes", [
    {taskList: {childKeys: "indexed", branches: ["task"], fields: {name: "str"}}},
    {task: {parents: ["taskList"], fields: {title: "str", done: "bool"}}},
  ]),
  seed = new RuneTree(rules);
seed.addBranch("/", {rune: "taskList", stave: "weekend", name: "Weekend chores"}).unwrap();
seed.addBranch("/weekend", {rune: "task", stave: "rtIdxN", title: "Buy groceries", done: false}).unwrap();
const fixture = seed.toRTJ(),
  fixedInfo = {uniqId: "11111111-1111-4111-8111-111111111111", created: 1796644800000, modified: 1796644800000},
  sample = JSON.stringify({...fixture,
    rtInfo: {...fixture.rtInfo, ...fixedInfo},
    runeSet: {...fixture.runeSet, rtInfo: {...fixture.runeSet.rtInfo, ...fixedInfo}}});
let tree: IRuneTree | undefined;
let unsubscribe: (() => void) | undefined;
function requireElement<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) {
    throw new Error("Missing element: " + selector);
  }
  return element;
}
const status = requireElement<HTMLParagraphElement>("#status"),
  display = requireElement<HTMLPreElement>("#document"),
  buttons = ["complete", "reject", "save"].map((id) => requireElement<HTMLButtonElement>("#" + id));
function show(message: string) {
  status.textContent = message;
  display.textContent = tree ? JSON.stringify(tree.toRTJ(), null, 2) : "";
  buttons.forEach((button) => {
    button.disabled = !tree; 
  });
}
function load(input: string | Uint8Array) {
  const result = tryParsePortableRuneTree(input, {expect: rules.toRTJ(), maxBytes: 1024 * 1024, limits: {maxRecords: 1000}});
  if (!result.ok) {
    show("Load rejected: " + result.error.context?.rule); return; 
  }
  unsubscribe?.();
  tree = result.value;
  unsubscribe = tree.subscribe(() => show("Document changed."));
  show("Loaded task file.");
}
requireElement("#sample").addEventListener("click", () => load(sample));
requireElement<HTMLInputElement>("#file").addEventListener("change", async (event) => {
  const file = (<HTMLInputElement>event.target).files?.[0];
  if (!file) {
    return; 
  }
  if (file.size > 1024 * 1024) {
    show("Load rejected: file exceeds 1 MiB."); return; 
  }
  try {
    load(new Uint8Array(await file.arrayBuffer())); 
  } catch {
    show("Could not read file."); 
  }
});
buttons[0].addEventListener("click", () => {
  if (!tree) {
    return;
  }
  const task = tree.getBranch("/weekend/0");
  if (!task.ok || Array.isArray(task.value)) {
    show("No sample task at /weekend/0."); return; 
  }
  const result = task.value.setKey("done", true);
  show(result.ok ? "Task completed." : "Edit rejected: " + result.error.context?.rule);
});
buttons[1].addEventListener("click", () => {
  if (!tree) {
    return;
  }
  const task = tree.getBranch("/weekend/0");
  if (!task.ok || Array.isArray(task.value)) {
    show("No sample task at /weekend/0."); return; 
  }
  const before = JSON.stringify(tree.toRTJ()),
    result = task.value.setKey("done", "yes");
  show(!result.ok && before === JSON.stringify(tree.toRTJ())
    ? "Invalid edit rejected; document unchanged: " + result.error.context?.rule : "Unexpected edit outcome.");
});
buttons[2].addEventListener("click", () => {
  if (!tree) {
    return;
  }
  const text = JSON.stringify(tree.toRTJ(), null, 2),
    url = URL.createObjectURL(new Blob([text], {type: "application/json"})),
    link = document.createElement("a"); link.href = url; link.download = "browser-tasks.rtj"; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  show("Saved task file.");
});

// Benchmark entry: setup and resets are excluded from individual operation timings.
Object.assign(window, {runRuneTreeBenchmark: () => {
  const samples: Record<string, number[]> = {load: [], edit: [], rejected: [], export: []};
  for (let i = 0; i < 12; i += 1) {
    let start = performance.now();
    const doc = tryParsePortableRuneTree(sample, {expect: rules.toRTJ()}).unwrap(),
      loaded = performance.now() - start,
      task = doc.getBranch("/weekend/0").unwrap();
    if (Array.isArray(task)) {
      throw new Error("Expected a single task"); 
    }
    start = performance.now(); task.setKey("done", true).unwrap(); const edited = performance.now() - start,
      before = JSON.stringify(doc.toRTJ());
    start = performance.now(); const rejected = task.setKey("done", "yes"), refusal = performance.now() - start;
    if (rejected.ok || before !== JSON.stringify(doc.toRTJ())) {
      throw new Error("Rejection changed data"); 
    }
    start = performance.now(); const text = JSON.stringify(doc.toRTJ()), exported = performance.now() - start;
    if (!tryParsePortableRuneTree(text, {expect: rules.toRTJ()}).ok) {
      throw new Error("Reopen failed"); 
    }
    if (i >= 3) {
      samples.load.push(loaded); samples.edit.push(edited); samples.rejected.push(refusal); samples.export.push(exported); 
    }
  }
  return {samples, fixture: sample, records: 2, warmup: 3, iterations: 9};
}});
