import test from'node:test';import assert from'node:assert/strict';import{readFileSync}from'node:fs';
import{releaseProblems,migrationDigest,requiredProject,requiredMigration}from'../tools/check-pages-release.mjs';
const sha='a'.repeat(40),digest=migrationDigest();
const approved={RELEASE_EVENT:'workflow_dispatch',RELEASE_REF:'refs/heads/main',RELEASE_REQUESTED:'true',RELEASE_HEAD_SHA:sha,RELEASE_EXPECTED_SHA:sha,DB_PROJECT_REF:requiredProject,DB_MIGRATION_VERSION:requiredMigration,DB_MIGRATION_SHA256:digest};
test('even approved DB markers cannot publish on push or pull_request',()=>{
 for(const event of['push','pull_request','pull_request_target','workflow_run'])assert.ok(releaseProblems({...approved,RELEASE_EVENT:event},digest).length,event);
});
test('manual CI alone, absent markers, wrong project/version/hash and wrong SHA cannot publish',()=>{
 for(const[key,value]of Object.entries(approved)){
  assert.ok(releaseProblems({...approved,[key]:''},digest).length,key+' missing');
  assert.ok(releaseProblems({...approved,[key]:'wrong'},digest).length,key+' wrong');
 }
 assert.ok(releaseProblems({...approved,RELEASE_REQUESTED:'false'},digest).length);
 assert.ok(releaseProblems({...approved,RELEASE_REF:'refs/heads/feat/inventory'},digest).length);
 assert.ok(releaseProblems({...approved,RELEASE_EXPECTED_SHA:'b'.repeat(40)},digest).length);
});
test('only an explicit main release with matching project, migration bytes and SHA passes',()=>{
 assert.deepEqual(releaseProblems(approved,digest),[]);
 assert.match(digest,/^[a-f0-9]{64}$/);
 assert.ok(releaseProblems(approved,'b'.repeat(64)).length,'edited migration bytes close gate');
});
test('the only Pages upload/deploy is guarded; test jobs have no Pages write permission',()=>{
 const yml=readFileSync('.github/workflows/pages.yml','utf8'),split=yml.split('\n  deploy:\n');assert.equal(split.length,2);
 assert.ok(!/upload-pages-artifact|deploy-pages|pages: write/.test(split[0]));
 assert.match(split[1],/github.event_name == 'workflow_dispatch'/);assert.match(split[1],/inputs.publish_pages/);assert.match(split[1],/needs: \[build, database, release_guard\]/);
 assert.match(yml,/node tools\/check-pages-release.mjs/);assert.match(yml,/default: false/);
});
