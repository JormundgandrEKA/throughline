from base64 import b64encode
from io import BytesIO
from zipfile import ZipFile

from throughline.readers.schedule import read

def test_paired_threshold_and_schedule():
    r=read({'example':True})
    t=r['tables'][0]
    assert len(r['criteria'])==2 and len(r['criteria'][1]['checks'])==2
    assert not t['issues']
    assert [x['day'] for x in t['visits']]==[-7,0,14,28,56]
    assert t['visits'][3]['late']==3 and t['visits'][3]['early']==2
    assert t['rows'][0]['marks']==[True,False,False,False,False]

def test_unknowns_and_alignment():
    data=read({'text':'Procedure,Baseline,Week 2\nBlood draw,X*,X\nPuzzling,X,\nShort,X'})
    table=data['tables'][0]
    assert table['issues'] and table['rows'][0]['marks'][0] is None
    assert table['rows'][1]['procedure']==''
    assert table['rows'][1]['marks'][1] is False

def test_word_matrix():
    out=BytesIO()
    xml='<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:tbl>'
    for row in [['Activity','Day 1','Week 4'],['ECG','','X'],['Vitals','X','']]:
        xml+='<w:tr>'+''.join('<w:tc><w:p><w:r><w:t>'+v+'</w:t></w:r></w:p></w:tc>' for v in row)+'</w:tr>'
    with ZipFile(out,'w') as z:
        z.writestr('word/document.xml',xml+'</w:tbl></w:body></w:document>')
    t=read({'name':'example.docx','file':b64encode(out.getvalue()).decode()})['tables'][0]
    assert not t['issues']
    assert t['rows'][0]['marks']==[False,True] and t['rows'][1]['marks']==[True,False]

def test_markdown():
    t=read({'text':'|Activity|Baseline|Week 4|\n|---|---|---|\n|ECG|X||\n|Blood draw||✓|'})['tables'][0]
    assert t['rows'][1]['marks']==[False,True] and not t['issues']

