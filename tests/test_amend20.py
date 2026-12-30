from throughline.readers import impact, schedule

def test_example():
    data = [schedule.read({flag:True}) for flag in ('example','amendment')]
    assert len(data[1]['tables'][0]['rows']) == 5
    old, new = [x['eligibility'] for x in data]
    result = impact.compare(dict(before=old,after=new))
    assert [c['limits'][0]['effect'] for c in result['changes']] == ['tightened']*2
    assert not impact.compare(dict(before=old,after=old))['changes']
    assert not impact.compare(dict(before=old))['available']

def test_section_move():
    rule = '\n- Age 18 or older'
    result = impact.compare(dict(before='Inclusion Criteria:'+rule,after='Exclusion Criteria:'+rule))
    assert result['changes'][0]['kind']=='moved'
