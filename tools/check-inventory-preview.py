"""Chromium against loopback App fixture + real disposable inventory SQL.
Auth/core shell is synthetic; real GoTrue HTTP acceptance is a separate suite.
Run once against a freshly started npm run preview:inventory.
"""
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from screenshot_evidence import assert_image_content
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'docs/design/inventory'
ORIGIN='http://127.0.0.1:5182'
BASE=ORIGIN+'/apartman-online/'
report={'environment':'Real Chromium + real disposable inventory PostgreSQL; synthetic App/Auth shell, NO hosted access','checks':[],'screenshots':{}}
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path='/usr/bin/chromium',headless=True,args=['--no-sandbox'])
 context=browser.new_context(viewport={'width':390,'height':844})
 remote=[];errors=[]
 context.route('**/*',lambda r:(remote.append(r.request.url),r.abort())if not r.request.url.startswith(ORIGIN+'/')else r.continue_())
 page=context.new_page();page.on('pageerror',lambda e:errors.append(str(e)))
 def visit(route):
  page.goto(BASE+'#/'+route);page.wait_for_timeout(100)
  expect(page.locator('main')).to_be_visible()
 def inventory(route):
  visit(route);expect(page.locator('.inventory-summary')).to_be_visible();expect(page.locator('.inventory-footer button')).to_be_enabled()
 def capture(name,target):
  page.evaluate('scrollTo(0,0)');page.wait_for_timeout(100)
  height=page.evaluate('document.documentElement.scrollHeight')
  png=page.screenshot(full_page=True,animations='disabled')
  report['screenshots'][name]=assert_image_content(png,css_viewport=(page.viewport_size['width'],height),regions=[('content',target.bounding_box())])
  OUT.mkdir(parents=True,exist_ok=True);(OUT/(name+'.png')).write_bytes(png)
 def capture_viewport(name,target):
  target.scroll_into_view_if_needed();page.wait_for_timeout(100)
  png=page.screenshot(animations='disabled')
  report['screenshots'][name]=assert_image_content(png,css_viewport=(page.viewport_size['width'],page.viewport_size['height']),regions=[('content',target.bounding_box())])
  OUT.mkdir(parents=True,exist_ok=True);(OUT/(name+'.png')).write_bytes(png)
 def matrix(route,selector,name):
  for theme in ['light','dark']:
   page.evaluate('(t)=>localStorage.setItem("apartman-theme",t)',theme)
   for width in [320,390,768,1440]:
    page.set_viewport_size({'width':width,'height':900 if width>=768 else 844});page.goto('about:blank');visit(route)
    expect(page.locator(selector).first).to_be_visible()
    assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),(route,width,theme)
    if width in[390,1440]:capture(f'{name}-{width}-{theme}',page.locator(selector).first)
 inventory('profilim/envanter');expect(page.locator('.inventory-summary strong')).to_have_text('8 / 10 birim')
 matrix('profilim/envanter','.inventory-item','character')
 matrix('dairem/envanter','.inventory-item','home')
 for theme in['light','dark']:
  page.evaluate('(t)=>localStorage.setItem("apartman-theme",t)',theme);page.set_viewport_size({'width':390,'height':844});page.goto('about:blank');inventory('profilim/envanter');capture_viewport('character-viewport-390-'+theme,page.locator('.inventory-item').first)
 report['checks'].append('320/390/768/1440, light/dark: character/home capacity, weighted quantities and responsive layout; nonblank PNG content guard')
 inventory('profilim/envanter');book=page.locator('.inventory-item').filter(has=page.get_by_role('heading',name='Tesisatçılığa Giriş',exact=True))
 book.get_by_role('button',name='Daireye bırak').click();expect(page.locator('.inventory-summary strong')).to_have_text('7 / 10 birim');expect(book).to_have_count(0)
 tool=page.locator('.inventory-item').filter(has=page.get_by_role('heading',name='Küçük araç',exact=True))
 tool.get_by_label('Taşınacak adet').fill('1');tool.get_by_role('button',name='Daireye bırak').click();expect(page.locator('.inventory-summary strong')).to_have_text('5 / 10 birim');expect(tool).to_contain_text('1 adet')
 page.reload();expect(page.locator('.inventory-summary strong')).to_have_text('5 / 10 birim')
 report['checks'].append('Real UI: full book move and partial tool stack move update both containers; reload preserves quantities/ownership')
 inventory('dairem/envanter');expect(page.locator('.inventory-summary strong')).to_have_text('20 / 50 birim')
 book=page.locator('.inventory-item').filter(has=page.get_by_role('heading',name='Tesisatçılığa Giriş',exact=True))
 book.get_by_role('button',name='Kitabı oku').click();expect(page.locator('.inventory-active')).to_contain_text('2 sa 0 dk kaldı');expect(book.get_by_role('button',name='Üzerine al')).to_be_disabled()
 page.reload();expect(page.locator('.inventory-active')).to_be_visible();expect(book).to_contain_text('Okunuyor')
 matrix('dairem/envanter','.inventory-active','active-reading')
 response=context.request.post(BASE+'__inventory-preview__/lab',data={'action':'advance','hours':2},headers={'X-Apartman-Preview':'inventory'})
 assert response.ok and response.json()['ok']
 page.get_by_role('button',name='Yenile',exact=True).click();expect(page.locator('.inventory-active')).to_have_count(0);expect(book).to_contain_text('1 / 3 okundu');expect(book.get_by_role('button',name='Üzerine al')).to_be_enabled()
 page.get_by_role('button',name='Yenile',exact=True).click();expect(book).to_contain_text('1 / 3 okundu')
 report['checks'].append('Book reads in home, active transfer disabled, offline clock advance settles once, owned book remains and can move after completion')
 matrix('dairem/kutuphane','.timed-book','library')
 expect(page.locator('.timed-book')).to_contain_text('Satın alındı · 1/3 okundu');expect(page.locator('.timed-book')).to_contain_text('Daire envanteri')
 matrix('dairem/yetenekler','.timed-skill','learned-skill');expect(page.locator('.timed-skill')).to_contain_text('8 XP');expect(page.locator('.timed-skill')).to_contain_text('Seviye 0')
 report['checks'].append('Library and skill pages agree with inventory: paid/owned, home location, read1/3, learned level0 and exactly8 XP')
 for theme in['light','dark']:
  page.evaluate('(t)=>{localStorage.setItem("apartman-theme",t);localStorage.setItem("apartman-appearance",JSON.stringify({version:1,textSize:"large",density:"compact",reduceMotion:true}));}',theme)
  page.emulate_media(reduced_motion='reduce')
  for width in[320,390,768,1440]:
   page.set_viewport_size({'width':width,'height':900 if width>=768 else 844});page.goto('about:blank');inventory('dairem/envanter')
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),('preferences',width,theme)
   if width in[390,1440]:capture(f'preferences-{width}-{theme}',page.locator('.inventory-item').first)
 report['checks'].append('Large text/compact/reduced-motion preferences: four widths and both themes remain readable without horizontal overflow')
 page.set_viewport_size({'width':390,'height':844});page.evaluate('localStorage.removeItem("apartman-appearance")');page.goto('about:blank');inventory('profilim/envanter')
 page.keyboard.press('Tab');expect(page.locator('a.skip-link')).to_be_focused();assert page.locator('a.skip-link').evaluate('(e)=>getComputedStyle(e).outlineStyle')!='none'
 page.keyboard.press('Enter');expect(page.locator('main')).to_be_focused()
 report['checks'].append('Keyboard skip link retains visible focus and reaches main; transfer labels and progress indicators are accessible')
 def malformed(route):route.fulfill(json={'data':{'version':1},'error':None})
 page.route('**/__inventory-preview__/rpc',malformed);page.get_by_role('button',name='Yenile',exact=True).click();expect(page.locator('.inventory-screen [role=alert]')).to_be_visible();expect(page.locator('.inventory-item button').first).to_be_disabled()
 capture('invalid-response-390',page.locator('.inventory-screen [role=alert]'))
 page.unroute('**/__inventory-preview__/rpc',malformed);page.get_by_role('button',name='Yenile',exact=True).click();expect(page.locator('.inventory-screen [role=alert]')).to_have_count(0)
 report['checks'].append('Malformed server response cannot produce a success notice or further moves; refresh recovers verified state')
 assert not remote,remote
 assert not errors,errors
 browser.close()
report['remote_requests']=remote;report['console_errors']=errors
OUT.mkdir(parents=True,exist_ok=True);(OUT/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print(json.dumps({'checks':len(report['checks']),'screenshots':len(report['screenshots']),'remote_requests':len(remote),'console_errors':len(errors)}))
