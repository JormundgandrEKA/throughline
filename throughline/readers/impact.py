"""Translate the amendment comparison (readers/amend.py) to review cards."""
from . import amend


def compare(body):
    before, after = (body.get(k, '').strip() for k in ('before','after'))
    if not before or not after:
        return {'available':False, 'changes':[]}
    if max(len(before),len(after)) > 32000 or max(len(before.splitlines()),len(after.splitlines())) > 150:
        raise ValueError('Compare eligibility sections of up to 150 lines and 32,000 characters each.')
    result = amend.compare(before,after)
    changes=[]
    for pair in result['changes']:
        old = result['old'][pair['old']] if pair.get('old') is not None else {}
        new = result['new'][pair['new']] if pair.get('new') is not None else {}
        if pair['kind']=='same' and old.get('text')==new.get('text'):
            continue
        changes.append(dict(kind=pair.get('type',pair['kind']) if pair['kind']=='matched' else pair['kind'],
                            before=old.get('text',''),after=new.get('text',''),
                            oldSection=old.get('section',''),newSection=new.get('section',''),
                            details=pair.get('differences',[]),limits=pair.get('limits',[])))
    return {'available':True,'changes':changes,'counts':result['counts']}

