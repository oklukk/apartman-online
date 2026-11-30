// Fail-closed Pages release gate. Operator markers are non-secret attestations;
// they do not query Supabase or replace actual migration/restore verification.
import{readFileSync}from'node:fs';import{createHash}from'node:crypto';import{pathToFileURL}from'node:url';
export const requiredProject='rmoytuncahutqurttknt';
export const requiredMigration='20261129214827';
export const migrationFile=new URL('../supabase/migrations/20261129214827_inventory_capacity_integrity.sql',import.meta.url);
export const migrationDigest=()=>createHash('sha256').update(readFileSync(migrationFile)).digest('hex');
export function releaseProblems(env,expectedDigest){
 const problems=[];
 if(env.RELEASE_EVENT!=='workflow_dispatch')problems.push('Yayın yalnız elle başlatılabilir.');
 if(env.RELEASE_REF!=='refs/heads/main')problems.push('Yayın yalnız main dalından yapılabilir.');
 if(env.RELEASE_REQUESTED!=='true')problems.push('Ayrı yayın seçimi gerekli.');
 if(!/^[a-f0-9]{40}$/.test(env.RELEASE_HEAD_SHA||'')||env.RELEASE_EXPECTED_SHA!==env.RELEASE_HEAD_SHA)problems.push('Onaylanan commit çalışan main commit’iyle eşleşmeli.');
 if(env.DB_PROJECT_REF!==requiredProject)problems.push('Doğrulanmış hedef proje işareti eksik/yanlış.');
 if(env.DB_MIGRATION_VERSION!==requiredMigration)problems.push('Doğrulanmış migration sürümü işareti eksik/yanlış.');
 if(!/^[a-f0-9]{64}$/.test(expectedDigest)||env.DB_MIGRATION_SHA256!==expectedDigest)problems.push('Doğrulanmış migration SHA-256 işareti dosyayla eşleşmeli.');
 return problems;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const problems=releaseProblems(process.env,migrationDigest());
 if(problems.length){console.error('Pages yayını kapalı:\n'+problems.join('\n'));process.exitCode=1;}
 else console.log('Elle yayın ve commit doğrulandı; migration sürümü/projesi/dosyası operatör işaretleriyle eşleşiyor. Bu kontrol canlı DB sorgusu değildir.');
}
