"""Real Chromium checks of the isolated d/1 preview, never production Auth/XP.

Start tools/serve-learning-preview.mjs first. The answer oracle is read by this
Python process only; it is never loaded by the browser or the production bundle.
"""
import argparse
import json
from pathlib import Path
from urllib.parse import quote
from playwright.sync_api import sync_playwright, expect
from screenshot_evidence import assert_image_content

ROOT = Path(__file__).resolve().parents[1]
ORIGIN = 'http://127.0.0.1:5179'
BASE = ORIGIN + '/apartman-online/'
OUT = ROOT / 'docs/design/learning-preview'
parser = argparse.ArgumentParser()
parser.add_argument('--verify-only', action='store_true', help='Do not replace evidence files')
args = parser.parse_args()
public_source = (ROOT / 'src/learning/content.ts').read_text()
modules = json.loads(public_source.split('export const learningModules = ', 1)[1].split(' satisfies LearningModule[];')[0])
keys = json.loads((ROOT / 'tests/fixtures/learning-preview/evaluation-private.json').read_text())['keys']
report = {'environment': 'isolated synthetic preview; NOT real Auth/MFA/Realtime or XP acceptance',
          'viewports': [320, 390, 768, 1440], 'themes': ['light', 'dark'], 'screenshots': {}, 'checks': []}

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/chromium', headless=True, args=['--no-sandbox'])
    context = browser.new_context(viewport={'width': 390, 'height': 844}, has_touch=True)
    remote, errors, requests = [], [], []
    context.route('**/*', lambda r: (remote.append(r.request.url), r.abort())
                  if not r.request.url.startswith(ORIGIN + '/') else r.continue_())
    page = context.new_page()
    page.on('pageerror', lambda e: errors.append(str(e)))
    page.on('request', lambda r: requests.append(r.post_data_json) if r.method == 'POST' and '__learning-preview__' in r.url else None)

    def visit(scenario='initial', skill='plumbing', code=None):
        fragment = '#/dairem/yetenekler/' + skill + ('/' + quote(code, safe='') if code else '')
        # Force a fresh fixture mount; a fragment-only goto preserves in-memory trials.
        page.goto('about:blank')
        page.goto(BASE + '?preview=' + scenario + fragment)
        expect(page.locator('main h1')).to_be_visible()

    def overflow():
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth'), page.url

    def solve(lesson, answer=None):
        answer = keys[lesson['id']]['expected'] if answer is None else answer
        task = page.locator('.learning-exercise')
        if lesson['kind'] == 'selection':
            task.locator('input[value="' + answer['choice'] + '"]').check()
        elif lesson['kind'] == 'ordering':
            # These are real keyboard-operable buttons, not a synthetic React state write.
            for token in answer['steps']:
                label = next(o['label'] for o in lesson['options'] if o['id'] == token)
                task.locator('.learning-step-pool').get_by_role('button', name=label, exact=True).click()
        else:
            for token, value in answer['pairs'].items():
                label = next(i['label'] for i in lesson['items'] if i['id'] == token)
                task.get_by_label(label, exact=True).select_option(value)

    def submit(pass_expected=True):
        page.get_by_role('button', name='Yanıtımı değerlendir', exact=True).click()
        expect(page.locator('.learning-feedback strong')).to_have_text('Deneme başarılı' if pass_expected else 'Bir kez daha düşün')

    def capture(name, target):
        if name.startswith('overview-'):
            page.evaluate('window.scrollTo(0, 0)')
        else:
            target.evaluate("el=>el.scrollIntoView({block:'center',behavior:'instant'})")
        # Check pixels in both the viewport AND the text-bearing region.
        data = page.screenshot(animations='disabled')
        report['screenshots'][name] = assert_image_content(data, css_viewport=(page.viewport_size['width'], page.viewport_size['height']),
                                                          regions=[('visible-content', target.bounding_box())])
        if not args.verify_only:
            OUT.mkdir(parents=True, exist_ok=True)
            (OUT / (name + '.png')).write_bytes(data)

    print('CHECK module paths, controls and preview boundary', flush=True)
    visit()
    expect(page.locator('.primary-nav a')).to_have_text(['Bugün', 'Dairem', 'Apartman', 'Komşular'])
    expect(page.locator('.section-nav a')).to_have_text(['Daire', 'İşler', 'Cüzdan', 'Yetenekler'])
    expect(page.locator('.learning-path button:disabled')).to_have_count(2)
    # A direct link is not a prerequisite bypass (a preview affordance, not DB authorization).
    visit(code=modules[1]['code'])
    expect(page.get_by_role('heading', name='Önceki modülden başla')).to_be_visible()
    visit(code='unavailable.module')
    expect(page.get_by_role('heading', name='Öğrenme içeriği bulunamadı')).to_be_visible()
    visit()
    page.get_by_role('button', name='Bir senaryoyla başla').click()
    expect(page.locator('.learning-exercise h2')).to_be_focused()
    first = modules[0]['variants'][0]
    wrong = next(o['id'] for o in first['options'] if o['id'] != keys[first['id']]['expected']['choice'])
    solve(first, {'choice': wrong})
    submit(False)
    assert len(page.locator('.learning-feedback p').first.inner_text()) > 40
    solve(first)
    submit()
    page.locator('.learning-back').click()
    expect(page.locator('.learning-path h2')).to_be_focused()
    expect(page.locator('.learning-path button:disabled')).to_have_count(1)
    expect(page.locator('.learning-summary')).to_contain_text('Örnek başlangıç başarısı: 0/3')
    page.go_back()
    expect(page.locator('.learning-exercise h2')).to_be_visible()
    page.go_forward()
    expect(page.locator('.learning-path h2')).to_be_visible()
    report['checks'].append('wrong answer feedback, hash history, focus, sequential unlock; trial pass never changes XP snapshots')

    # All four paths / all 24 public variants. A variant reuses one logical module code.
    for skill in ['plumbing', 'business', 'basic_teaching', 'advanced_teaching']:
        visit(skill=skill)
        for module in [m for m in modules if m['skill'] == skill]:
            print('CHECK', module['code'], flush=True)
            page.locator('.learning-path li').nth(module['ordinal'] - 1).get_by_role('button').click()
            for index, lesson in enumerate(module['variants']):
                if index:
                    page.get_by_role('button', name='Başka örneği dene').click()
                expect(page.locator('.learning-exercise h2')).to_have_text(lesson['title'])
                expect(page.get_by_role('button', name='Yanıtımı değerlendir', exact=True)).to_be_disabled()
                solve(lesson)
                submit()
            page.locator('.learning-back').click()
            expect(page.locator('.learning-path .learning-done')).to_have_count(module['ordinal'])
        page.reload()
        expect(page.locator('.learning-path .learning-done')).to_have_count(0)
    report['checks'].append('all 12 logical modules / 24 variants solved using native controls; variants do not duplicate local pass; refresh resets trial state')

    # The HTTP preview does not expose the answer fixtures through Vite/raw/FS paths.
    for private_path in ['tests/fixtures/learning-preview/evaluation-private.json', 'tests/fixtures/learning/starter-modules.json',
                         '@fs/workspace/apartman-online/tests/fixtures/learning-preview/evaluation-private.json',
                         'tests/fixtures/learning-preview/%65valuation-private.json?raw', 'package.json', '.env']:
        response = context.request.get(BASE + private_path)
        assert response.status == 403, (private_path, response.status)
    content_response = context.request.get(BASE + 'src/learning/content.ts')
    assert content_response.status == 200
    for spec in keys.values():
        assert spec['passFeedback'] not in content_response.text() and spec['retryFeedback'] not in content_response.text()
    assert context.request.post(BASE + '__learning-preview__/review', data={'completed': True, 'xp': 999}).status == 400
    report['checks'].append('private answer GET/raw/FS denied; public question transport excludes answer feedback; fake completion/XP body rejected (not an authenticated proof test)')

    # Bad / lost response must never look successful, and must retain the entered answer.
    endpoint = '**/__learning-preview__/review'
    for mode in ['malformed', 'network']:
        visit(code=modules[0]['code'])
        solve(first)
        if mode == 'malformed':
            page.route(endpoint, lambda r: r.fulfill(status=200, json={'kind': 'preview-pass', 'feedback': 'ok', 'xp': 32}))
        else:
            page.route(endpoint, lambda r: r.abort('failed'))
        page.get_by_role('button', name='Yanıtımı değerlendir', exact=True).click()
        expect(page.get_by_role('alert')).to_contain_text('Yanıtların korundu')
        expect(page.locator('.learning-feedback strong')).to_have_count(0)
        expect(page.locator('input[value="' + keys[first['id']]['expected']['choice'] + '"]')).to_be_checked()
        page.unroute(endpoint)
        submit()
    # Hold the response to assert in-flight disabling and safe unmount/late resolution.
    visit(code=modules[0]['code'])
    solve(first)
    held = []
    page.route(endpoint, lambda r: held.append(r))
    before = len(requests)
    page.get_by_role('button', name='Yanıtımı değerlendir', exact=True).click()
    expect(page.get_by_role('button', name='Deneme değerlendiriliyor…')).to_be_disabled()
    page.evaluate("document.querySelector('form').requestSubmit(); document.querySelector('form').requestSubmit()")
    assert len(requests) == before + 1
    page.locator('.learning-back').click()
    expect(page.locator('.learning-path h2')).to_be_visible()
    for route in held:
        route.fulfill(status=200, json={'kind': 'preview-pass', 'feedback': 'Gecikmiş önizleme sonucu'})
    page.unroute(endpoint)
    expect(page.locator('.learning-path .learning-done')).to_have_count(0)
    report['checks'].append('network/malformed responses preserve inputs without success; parallel form submits coalesced; leaving aborts late result')

    # Ordering supports correction without dragging, and inputs remain labelled.
    visit(scenario='pending', code=modules[1]['code'])
    lesson = modules[1]['variants'][0]
    reverse = list(reversed(keys[lesson['id']]['expected']['steps']))
    solve(lesson, {'steps': reverse})
    page.get_by_role('button', name='2. adımı yukarı taşı', exact=True).click()
    expect(page.locator('.learning-ordered li')).to_have_count(4)
    page.get_by_role('button', name='1. adımı çıkar', exact=True).click()
    expect(page.locator('.learning-ordered li')).to_have_count(3)
    expect(page.get_by_role('button', name='Yanıtımı değerlendir', exact=True)).to_be_disabled()
    report['checks'].append('keyboard-operable ordering add/move/remove; incomplete answers cannot submit')

    # Viewport matrix and screenshot evidence, never touches old A–F captures.
    for width in [320, 390, 768, 1440]:
        page.set_viewport_size({'width': width, 'height': 944 if width == 1440 else 844})
        for theme in ['light', 'dark']:
            print(f'CHECK learning {width}px {theme}', flush=True)
            visit()
            page.locator('.learning-review-tools summary').click()
            page.get_by_label('Tema', exact=True).select_option(theme)
            page.locator('.learning-review-tools summary').click()
            overflow()
            if width in [390, 1440]:
                capture(f'overview-{width}-{theme}', page.get_by_role('heading', name='Yetenekler', exact=True))
            for kind in ['selection', 'ordering', 'matching']:
                module = next(m for m in modules if m['variants'][0]['kind'] == kind and m['ordinal'] == 1)
                visit(skill=module['skill'], code=module['code'])
                overflow()
                solve(module['variants'][0])
                if width in [390, 1440]:
                    capture(f'{kind}-{width}-{theme}', page.locator('.learning-exercise h2'))
                submit()
                overflow()
                if width in [390, 1440] and kind == 'selection':
                    capture(f'selection-feedback-{width}-{theme}', page.locator('.learning-feedback strong'))
            for scenario in ['pending', 'paid', 'level3', 'error', 'loading']:
                visit(scenario=scenario)
                overflow()
                if scenario in ['error', 'loading']:
                    if width in [390, 1440]:
                        capture(f'{scenario}-{width}-{theme}', page.locator('main h1'))
                    page.get_by_role('button', name='Yeniden dene' if scenario == 'error' else 'İnceleme verisini göster', exact=True).click()
                    expect(page.locator('.learning-path')).to_be_visible()
                else:
                    expect(page.locator('.learning-summary')).to_be_visible()
                    if width in [390, 1440]:
                        target = page.locator('.learning-rewards h2') if scenario != 'level3' else page.locator('.learning-summary h2').first
                        capture(f'{scenario}-{width}-{theme}', target)
            # Native keyboard focus, reduced motion, large text/compact presentation.
            page.emulate_media(reduced_motion='reduce')
            page.evaluate("document.documentElement.dataset.textSize='large'; document.documentElement.dataset.density='compact'")
            overflow()
            page.get_by_role('button', name='Bir senaryoyla başla').focus()
            page.keyboard.press('Enter')
            expect(page.locator('.learning-exercise h2')).to_be_focused()
            page.keyboard.press('Tab')
            assert page.evaluate('document.activeElement.matches(":focus-visible")')
            overflow()
    report['checks'].append('320/390/768/1440 light+dark: no horizontal overflow; real screenshots with pixel guards; keyboard focus, reduced-motion emulation')

    # Existing sections remain real App renders backed by the old synthetic API.
    visit()
    for label, fragment in [('İşler', '#/dairem/isler'), ('Cüzdan', '#/dairem/cuzdan'), ('Daire', '#/dairem/daire')]:
        if not page.url.endswith('#/dairem/yetenekler/plumbing'):
            visit()
        page.locator('.section-nav').get_by_role('link', name=label, exact=True).click()
        assert page.url.endswith(fragment)
        expect(page.locator('main h1')).to_be_visible()
    visit()
    page.locator('.account-menu summary').click()
    page.get_by_role('button', name='Çıkış yap', exact=True).click()
    expect(page.get_by_role('button', name='Apartmana giriş yap', exact=True)).to_be_visible()
    page.evaluate("location.hash='#/dairem/yetenekler/plumbing'")
    expect(page.locator('.learning-center')).to_have_count(0)
    report['checks'].append('existing Daire/İşler/Cüzdan links and fixture-only sign-out gate preserved; not real Auth acceptance')

    assert requests and all(set(body) == {'moduleCode', 'variantId', 'version', 'response'} for body in requests)
    assert not remote, remote
    assert not errors, errors
    report['checks'].append('zero remote requests / zero browser page errors; no Supabase or production transport')
    browser.close()

if not args.verify_only:
    (OUT / 'browser-report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
print(json.dumps({'result': 'PASS', 'checks': report['checks'], 'screenshots_checked': len(report['screenshots'])}, ensure_ascii=False, indent=2))
