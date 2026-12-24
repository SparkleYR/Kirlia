"""Optional real Chromium smoke for the local, standalone, network-disabled drill HTML."""
import argparse,json,shutil
from pathlib import Path
def main():
    from playwright.sync_api import sync_playwright
    p=argparse.ArgumentParser();p.add_argument('deck',type=Path);args=p.parse_args();uri=args.deck.resolve().as_uri()
    with sync_playwright() as w:
        browser=w.chromium.launch(executable_path=shutil.which('chromium') or None)
        try:
            tab=browser.new_page(); requests=[];errors=[]
            tab.on('request',lambda r:requests.append(r.url));tab.on('pageerror',lambda e:errors.append(str(e)))
            tab.goto(uri);data=json.loads(tab.locator('#corpus').text_content());assert data['cards'] or 'No board' in tab.locator('#meta').inner_text()
            checked=0
            for i,c in enumerate(data['cards']):
                tab.locator('#pick').select_option(str(i));assert tab.locator('#result').is_hidden()
                assert c['source'].startswith(('synthetic diagnostic','TRAINING DEMONSTRATION:'))
                opts=tab.locator('.choice');assert opts.count()==len(c['options']) and opts.count()>1
                for k,o in enumerate(c['options']):
                    opts.nth(k).click();assert not tab.locator('#result').is_hidden();msg=tab.locator('#result').inner_text()
                    assert ('You found' if o['id']==c['confirmed'] else 'You picked' if o['id']==c['incumbent'] else 'not independently compared') in msg
                    assert 'Scenario 1:' in msg and 'Scenario 2:' in msg
                    checked+=1
            assert not [u for u in requests if u!=uri] and not errors
            print(json.dumps({'browser':'real local headless Chromium','deck':data['deck'],'cards':len(data['cards']),'tested_choice_clicks':checked,'resource_requests_beyond_local_html':0,'page_errors':0}))
        finally:browser.close()
if __name__=='__main__':main()
