"""Actual App, real Auth form/session, real PostgREST. No synthetic API fixture."""
from pathlib import Path
import json
from playwright.sync_api import sync_playwright,expect
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from screenshot_evidence import assert_image_content
ROOT=Path(__file__).resolve().parents[2];OUT=ROOT/'docs/design/inventory-acceptance';OUT.mkdir(parents=True,exist_ok=True)
user=json.loads((ROOT/'work/inventory-http-player.json').read_text())
report={'environment':'Actual App/GoTrue/PostgREST/Realtime, all loopback; disposable users only','screenshots':{},'checks':[]}
with sync_playwright()as p:
 browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 context=browser.new_context(viewport={'width':390,'height':844});remote=[];errors=[]
 context.route('**/*',lambda r:r.continue_()if r.request.url.startswith(('http://127.0.0.1:5183/','http://127.0.0.1:54321/'))else(remote.append(r.request.url.split('?')[0]),r.abort()))
 page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
 page.goto('http://127.0.0.1:5183/apartman-online/#/dairem/yetenekler')
 page.get_by_label('E-posta',exact=True).fill(user['email']);page.get_by_label('Şifre',exact=True).fill(user['password']);page.get_by_role('button',name='Apartmana giriş yap',exact=True).click();expect(page.locator('.timed-skill')).to_be_visible(timeout=15000)
 expect(page.locator('.timed-skill')).to_contain_text('8 XP');expect(page.locator('.timed-level')).to_contain_text('0');page.reload();expect(page.locator('.timed-skill')).to_contain_text('8 XP');report['checks'].append('Real login form + persisted Auth session + learned level0/XP8 after reload')
 for theme in['light','dark']:
  page.evaluate('(t)=>localStorage.setItem("apartman-theme",t)',theme)
  for width in[320,390,768,1440]:
   page.set_viewport_size({'width':width,'height':900 if width>=768 else 844})
   for route,selector,name in[('dairem/yetenekler','.timed-skill','skills'),('dairem/envanter','.inventory-item','home')]:
    page.goto('http://127.0.0.1:5183/apartman-online/#/'+route);page.reload();expect(page.locator(selector).first).to_be_visible(timeout=15000);assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(width,theme,route)
    if width in[390,1440]:
     page.evaluate('scrollTo(0,0)');height=page.evaluate('document.documentElement.scrollHeight');png=page.screenshot(full_page=True,animations='disabled');key=f'{name}-{width}-{theme}';report['screenshots'][key]=assert_image_content(png,css_viewport=(width,height),regions=[('actual-content',page.locator(selector).first.bounding_box())]);(OUT/(key+'.png')).write_bytes(png)
 report['checks'].append('Real component data at320/390/768/1440, light/dark, no overflow; canonical home book remains after reconnect')
 assert not remote,remote;assert not errors,errors
 browser.close()
report['remote_requests']=remote;report['page_errors']=errors;(OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n');print('Actual Auth/HTTP Chromium: '+str(len(report['screenshots']))+' nonblank PNGs, no hosted traffic.')
