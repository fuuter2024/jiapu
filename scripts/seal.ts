// 把明文家谱 JSON 加密成 public/family.enc.json。
// 用法：JIAPU_PASSCODE=口令 npm run seal -- 明文.json
import { readFileSync, writeFileSync } from 'node:fs';
import { seal } from '../src/crypto.ts';
import { validate, type Family } from '../src/model.ts';

const file = process.argv[2];
const pass = process.env.JIAPU_PASSCODE;
if (!file || !pass) throw new Error('用法：JIAPU_PASSCODE=口令 npm run seal -- 明文.json');
const family = JSON.parse(readFileSync(file, 'utf8')) as Family;
const errs = validate(family);
if (errs.length) throw new Error(errs.join('\n'));
writeFileSync('public/family.enc.json', JSON.stringify(await seal(family, pass)) + '\n');
console.log(`已加密 ${family.people.length} 人 → public/family.enc.json`);
