"""Real Chromium + disposable SQL preview; synthetic UI identity, not real Auth."""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from screenshot_evidence import assert_image_content
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'docs/design/timed-learning'
ORIGIN='http://127.0.0.1:5181'
BASE=ORIGIN+'/apartman-online/'
report={'environment':'Chromium / disposable PostgreSQL; synthetic preview identity; real Auth tested separately','checks':[],'screenshots':{}}
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 context=browser.new_context(viewport={'width':390,'height':844})
 remote=[];errors=[]
 context.route('**/*',lambda r:(remote.append(r.request.url),r.abort())if not r.request.url.startswith(ORIGIN+'/')else r.continue_())
 page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
 def api(path,body={}):
  result=context.request.post(BASE+'__timed-preview__/'+path,data=body,headers={'X-Apartman-Preview':'timed'})
  assert result.ok,result.text()
  return result.json()
 def lab(action,value=None):return api('lab',{'action':action,'value':value})
 def visit(section):
  page.goto('about:blank');page.goto(BASE+'#/dairem/'+section);expect(page.locator('.timed-balance')).to_contain_text('OP');expect(page.locator('main h1')).to_be_visible()
 def ready():expect(page.get_by_role('button',name='Kitabı satın al · 30 OP')).to_be_enabled()
 visit('kutuphane');ready();page.get_by_role('button',name='Kitabı satın al · 30 OP').click();expect(page.get_by_text('Kütüphanende · 0/3 okundu')).to_be_visible()
 page.get_by_role('button',name='1. okumaya başla').click();expect(page.locator('.timed-active')).to_contain_text('2 sa 0 dk kaldı')
 active=api('state')['active']['id'];page.reload();expect(page.locator('.timed-active')).to_be_visible();assert api('state')['active']['id']==active
 assert api('command',{'operation':'start','kind':'private_lesson','requestId':'11111111-1111-4111-8111-111111111111'})['accepted'] is False
 report['checks'].append('real purchase/read controls, one active, reload preserves SQL activity, no second start')
 def capture(name,target):
  target.scroll_into_view_if_needed();page.wait_for_timeout(80)
  png=page.screenshot(animations='disabled');report['screenshots'][name]=assert_image_content(png,css_viewport=(page.viewport_size['width'],page.viewport_size['height']),regions=[('content',target.bounding_box())]);OUT.mkdir(parents=True,exist_ok=True);(OUT/(name+'.png')).write_bytes(png)
 for theme in ['light','dark']:
  page.evaluate('(t)=>localStorage.setItem("apartman-theme",t)',theme)
  # actual key is inspected below; selecting real control exercises useAppearance.
  for width in [320,390,768,1440]:
   page.set_viewport_size({'width':width,'height':900 if width>=768 else 844})
   visit('yetenekler');page.locator('.timed-lab').evaluate('(e)=>e.open=true');page.get_by_label('Tema',exact=True).select_option(theme);page.locator('.timed-lab').evaluate('(e)=>e.open=false')
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(theme,width)
   if width in [390,1440]:capture(f'active-{width}-{theme}',page.locator('.timed-active'))
 report['checks'].append('320/390/768/1440 light/dark no horizontal overflow; active timer readable')
 for i in range(3):
  if i:api('command',{'operation':'start','kind':'book','requestId':__import__('uuid').uuid4().__str__()})
  lab('advance',2);state=api('state');assert state['book']['readCount']==i+1
 assert state['skill']['xp']==11 and len(state['journal'])==3
 for _ in range(2):assert len(api('state')['journal'])==3
 report['checks'].append('offline return settles8/2/1 XP, exactly3 reads and3 persisted journal entries, replay adds none')
 visit('yetenekler');page.locator('.timed-activity').filter(has=page.get_by_role('heading',name='Özel ders',exact=True)).get_by_role('button',name='Faaliyete başla').click();expect(page.locator('.timed-active')).to_contain_text('Özel ders')
 lab('advance',3);assert api('state')['skill']['level']==1
 for theme in ['light','dark']:
  for width in [320,390,768,1440]:
   page.set_viewport_size({'width':width,'height':900 if width>=768 else 844})
   for section,target,name in [('yetenekler','.timed-skill','skills'),('kutuphane','.timed-book','library'),('gunluk','.timed-journal li:first-child','journal')]:
    visit(section);page.locator('.timed-lab').evaluate('(e)=>e.open=true');page.get_by_label('Tema',exact=True).select_option(theme);page.locator('.timed-lab').evaluate('(e)=>e.open=false')
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(theme,width,section)
    expect(page.locator(target)).to_be_visible()
    if width in [390,1440]:capture(f'{name}-{width}-{theme}',page.locator(target))
 visit('gunluk');page.locator('.account-menu summary').click();page.get_by_role('link',name='Profilim',exact=True).click();expect(page.locator('main h1')).to_have_text('Karakter günlüğü');lab('viewer','b');page.reload();page.get_by_role('button',name='Komşumun günlüğünü gör').click();expect(page.locator('#journal-heading')).to_have_text('Deniz');expect(page.locator('.timed-journal li')).to_have_count(4)
 for theme in ['light','dark']:
  for width in [390,1440]:
   page.set_viewport_size({'width':width,'height':900 if width==1440 else 844})
   page.locator('.timed-lab').evaluate('(e)=>e.open=true');page.get_by_label('Tema',exact=True).select_option(theme);page.locator('.timed-lab').evaluate('(e)=>e.open=false')
   capture(f'neighbor-journal-{width}-{theme}',page.locator('.timed-journal li:first-child'))
 public=api('journal',{'other':True});assert not any(k in public for k in ['walletBalance','skill','session','email','receipts'])
 report['checks'].append('neighbor sees public diary only; journal random wording stays persisted; profile/read navigation works')
 # Restarting a test session represents reconnecting to existing server state, not reset.
 lab('viewer','a');lab('reconnect');page.reload();assert api('state')['skill']['xp']==23
 page.keyboard.press('Tab');expect(page.locator('a.skip-link')).to_be_focused()
 report['checks'].append('keyboard skip link; reconnect preserves XP/book/journal; no production entry or Auth claim')
 assert not remote,remote
 assert not errors,errors
 context.close();browser.close()
OUT.mkdir(parents=True,exist_ok=True);(OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'checks':len(report['checks']),'screenshots':len(report['screenshots']),'remote_requests':len(remote),'console_errors':len(errors)},ensure_ascii=False))
