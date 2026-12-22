"""Validate cached tournament sheets and evaluate an event-held-out set model."""
import json
from pathlib import Path
import sys
ROOT=Path(__file__).resolve().parents[1]
sys.path.insert(0,str(ROOT/'src/python'))
from kirlia.advisor import LiveAdvisor
from kirlia.tournaments import build_corpus,train

def main():
    advisor=LiveAdvisor(ROOT/'out/champions.db')
    rules=json.loads((ROOT/'src/python/kirlia/resources/rules-history.json').read_text())
    events,excluded,invalid=build_corpus(ROOT/'out/tournaments',advisor.data,rules)
    model=train(events,advisor.data,advisor.meta)
    report={key:value for key,value in model.items() if key!='profiles'}
    report.update(excluded_events=excluded,rejected_sheets=invalid,
        source_events=[{key:value for key,value in event.items() if key!='teams'} for event in events])
    directory=ROOT/'out/tournaments'
    (directory/'corpus.json').write_text(json.dumps(events,separators=(',',':')),encoding='utf-8')
    (directory/'set-model.json').write_text(json.dumps(model,separators=(',',':')),encoding='utf-8')
    (directory/'evaluation.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    resources=ROOT/'src/python/kirlia/resources'
    (resources/'tournament-evaluation.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
    if model['deployed']:
        staging=resources/'tournament-model.tmp';staging.write_text(json.dumps(model,separators=(',',':')),encoding='utf-8')
        staging.replace(resources/'tournament-model.json')
    print(json.dumps({key:value for key,value in report.items() if key not in ('source_events','train_event_ids','test_event_ids')},indent=2))

if __name__=='__main__':main()
