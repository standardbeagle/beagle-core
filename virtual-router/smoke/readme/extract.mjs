// Writes the README's code samples to files: node extract.mjs <README.md> <directory> <package name>
// Every code block must be known here, so that no sample can be added without being compiled and run.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const [readme, directory, packageName] = process.argv.slice(2);
const text = readFileSync(readme, 'utf8');
const blocks = [...text.matchAll(/^(?:<!-- sample: (.+) -->\n)?```(\w*)\n([\s\S]*?)^```$/gm)];
assert.equal(blocks.length * 2, text.match(/^```/gm).length, 'code blocks read');
for (const [, sample, language, code] of blocks) {
    if (language === 'bash') {
        assert.match(code, new RegExp(`^npm install ${packageName}\\n$`), 'the install command');
        continue;
    }
    assert(sample, `a ${language} block without a "<!-- sample: file -->" line:\n${code}`);
    const file = join(directory, sample);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, code);
    console.log(`sample ${sample}`);
}
