import {Avatar} from '../Avatar';
import type {PublicJournal} from '../../timed/model';
export function CharacterJournal({data}:{data:PublicJournal}){
 if(data.unavailable)return <article className="card"><h2>Günlük görüntülenemiyor</h2><p>Bu karakterin günlüğüne erişilemiyor.</p></article>;
 return <section aria-labelledby="journal-heading"><header className="timed-profile"><Avatar userId={data.profileId} name={data.username||'Karakter'} size={64}/><div><span className="eyebrow">Karakter günlüğü</span><h2 id="journal-heading">{data.username}</h2><p>Apartmandaki komşularına açık faaliyet günlüğü.</p></div></header>
 {!data.journal.length?<article className="card timed-empty"><img src={import.meta.env.BASE_URL+'art/v2/empty-mail.svg'} alt="" width="120" height="100"/><h3>Hikâyen yeni başlıyor</h3><p>Tamamlanan öğrenme ve uygulama faaliyetleri burada yer alacak.</p></article>:<ol className="timed-journal">{data.journal.map(e=><li className="card" key={e.id}><time dateTime={e.occurredAt}>{new Intl.DateTimeFormat('tr-TR',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Istanbul'}).format(new Date(e.occurredAt))}</time><p>{e.text}</p></li>)}</ol>}{data.journal.length===50&&<p className="timed-note">En son 50 faaliyet gösteriliyor; eski kayıtlar korunur.</p>}
 </section>;
}
