// Runs the JavaScript of one Code node from a workflow export with stubbed n8n helpers,
// so the business logic inside the workflows can be unit-tested without an n8n instance.
//
//   node tests/code_node.mjs <workflow.json> "<node name>" < input.json
//
// input.json: { "input": [items], "nodes": { "<node name>": [items] }, "staticData": {} }
// An item is { "json": {...} }. Prints { "items": [...], "staticData": {...} }.
import { readFileSync } from 'node:fs';

const [, , workflowPath, nodeName] = process.argv;
const wf = JSON.parse(readFileSync(workflowPath, 'utf8'));
const node = wf.nodes.find((n) => n.name === nodeName);
if (!node || node.type !== 'n8n-nodes-base.code') {
  console.error(`No Code node named "${nodeName}" in ${workflowPath}`);
  process.exit(2);
}
const ctx = JSON.parse(readFileSync(0, 'utf8') || '{}');
const input = ctx.input ?? [];
const nodes = ctx.nodes ?? {};
const staticData = ctx.staticData ?? {};

const accessor = (name, index) => {
  if (!(name in nodes)) throw new Error(`Referenced node "${name}" has no test data`);
  const items = nodes[name];
  return {
    all: () => items,
    first: () => items[0],
    last: () => items[items.length - 1],
    get item() {
      if (index === undefined) throw new Error('.item is only available in "Run once for each item" mode');
      return items[index] ?? items[0];
    },
  };
};

const AsyncFunction = Object.getPrototypeOf(async () => {}).constructor;
const mode = node.parameters.mode ?? 'runOnceForAllItems';
const fn = new AsyncFunction('$input', '$', '$json', '$getWorkflowStaticData', node.parameters.jsCode);
const getStatic = () => staticData;

let items = [];
if (mode === 'runOnceForAllItems') {
  const $input = { all: () => input, first: () => input[0], last: () => input[input.length - 1] };
  const result = await fn($input, (name) => accessor(name), input[0]?.json, getStatic);
  items = (Array.isArray(result) ? result : [result]).map((r) => (r && 'json' in r ? r : { json: r }));
} else {
  for (let i = 0; i < input.length; i++) {
    const $input = { item: input[i], all: () => input, first: () => input[0] };
    const result = await fn($input, (name) => accessor(name, i), input[i].json, getStatic);
    if (result != null) items.push(result && 'json' in result ? result : { json: result });
  }
}
process.stdout.write(JSON.stringify({ items, staticData }));
