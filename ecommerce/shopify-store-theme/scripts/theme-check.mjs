// Runs Shopify Theme Check on ./theme and fails on any error or warning.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { themeCheckRun } from '@shopify/theme-check-node';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', 'theme');
const labels = ['error', 'warning', 'info'];
const log = (message) => process.env.THEME_CHECK_DEBUG && console.error(message);

const { theme, offenses } = await themeCheckRun(root, path.join(root, '.theme-check.yml'), log);
const blocking = offenses.filter((o) => o.severity <= 1);

for (const o of offenses) {
  const file = o.uri.replace(/^file:\/\//, '').replace(root + path.sep, '');
  const line = o.start ? o.start.line + 1 : 0;
  console.log(`${labels[o.severity] ?? o.severity}  ${o.check}  ${file}:${line}  ${o.message}`);
}
console.log(`\nTheme Check: ${theme.length} files, ${offenses.length} offenses (${blocking.length} errors/warnings).`);
process.exit(blocking.length ? 1 : 0);
