import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const read = path=>readFileSync(path,'utf8');
test('timed completion definitions are registered only when the runtime is active',()=>{
 const sql=read('supabase/migrations/20261129204000_register_timed_completion_definitions.sql');
 assert.match(sql,/private\.timed_runtime where singleton and enabled/i);
 assert.match(sql,/insert into private\.xp_completion_definitions/i);
 assert.match(sql,/from private\.timed_activity_catalog c where c\.skill_code='plumbing'/i);
 assert.match(sql,/verification_adapter/i);
 assert.match(sql,/on conflict\(code\) do nothing/i);
 assert.match(sql,/expected_count<>4/);
 assert.doesNotMatch(sql,/truncate|delete from|update private\.actor_skills/i);
});
test('undiscovered skill is not displayed as known on skills screen',()=>{
 const skills=read('src/components/timed/TimedSkills.tsx');
 const screen=read('src/components/timed/LiveTimed.tsx');
 assert.match(skills,/data\.skill\.learned\?<>\n <article className="card timed-skill"/);
 assert.match(skills,/Henüz öğrenilmiş bir yeteneğin bulunmuyor\./);
 assert.match(skills,/Kitapçıya git/);
 assert.doesNotMatch(screen,/<p>İlk öğrenme alanı: Tesisatçılık<\/p>/);
});
