from throughline.readers.request import read

def test_two_limits():
    data = read("Inclusion Criteria:\n1. HbA1c >= 7% and <= 10%\nExclusion Criteria:\n1. BMI < 18 or > 35")
    a,b = data['criteria']
    assert [(x['op'],x['value']) for x in a['checks']]==[('>=',7),('<=',10)]
    assert [(x['op'],x['value']) for x in b['checks']]==[('<',18),('>',35)]
    assert all(x['applies']=='excludes' for x in b['checks'])

def test_excerpt():
    r=read('Planned number of patients per site: 14')
    assert r['fields']['ask']['value']==14
    assert '14' in r['fields']['ask']['from']
