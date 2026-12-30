"""Read schedule matrices locally. Preserve source rows separately from proposed mappings."""
import base64
import csv
import io
import re
import zipfile
import xml.etree.ElementTree as ET

from . import request

EXAMPLE = """FICTIONAL / CALDER-3 · Protocol amendment 2
Inclusion Criteria:
1. Age 18 or older
2. HbA1c >= 7% and <= 10%

Schedule of Activities
Procedure | Screening | Baseline | Week 2 | Week 4 | Week 8
Window (days) | ±2 | 0 | ±2 | -2/+3 | ±4
Informed consent | X | | | |
Clinical review | X | X | X | X | X
Blood draw | X | X | | X | X
ECG | | X | | | X
"""
RULES = [
    ('Consent',60,r'consent'),
    ('Phlebotomy',30,r'blood draw|blood (?:sample|collection)|phlebotomy|haematology|hematology|complete blood count|\bcbc\b|blood tests?'),
    ('ECG',30,r'\becg\b|electrocardiogram'),
    ('Spirometry',30,r'spirometr|pulmonary function'),
    ('Chemo infusion',120,r'chemo(?:therapy)? infusion'),
    ('Routine',30,r'physical exam|clinical review|vital signs|questionnaire|medical history|weight|assessment of adverse events')
]

def document(body):
    if body.get('amendment'):
        return EXAMPLE.replace('amendment 2','amendment 3').replace('Age 18','Age 21').replace('<= 10%', '<= 9%').replace('±2 | -2/+3','±1 | -2/+3').replace('ECG | | X | | | X','ECG | | X | X | | X')+'Spirometry | | X | | X | X\n'
    if body.get('example'):
        return EXAMPLE
    if not body.get('file'):
        return str(body.get('text',''))
    data=base64.b64decode(body['file'],validate=True)
    if len(data)>8_000_000:
        raise ValueError('Use a file under 8 MB.')
    name=body.get('name','').lower()
    if name.endswith('.docx'):
        with zipfile.ZipFile(io.BytesIO(data)) as archive:
            if archive.getinfo('word/document.xml').file_size>16_000_000:
                raise ValueError('Word document too large.')
            root=ET.fromstring(archive.read('word/document.xml'))
        ns='{http://schemas.openxmlformats.org/wordprocessingml/2006/main}'
        def words(node):
            return ''.join(t.text or '' for t in node.iter(ns+'t')).strip()
        lines=[]
        for node in root.find(ns+'body'):
            if node.tag==ns+'p':
                lines.append(words(node))
            if node.tag==ns+'tbl':
                lines.append('')
                for row in node.findall(ns+'tr'):
                    lines.append('\t'.join(words(cell) for cell in row.findall(ns+'tc')))
                lines.append('')
        return '\n'.join(lines)
    if name.endswith('.pdf'):
        from pypdf import PdfReader
        pdf=PdfReader(io.BytesIO(data))
        if pdf.is_encrypted or len(pdf.pages)>150:
            raise ValueError('Provide an unprotected excerpt of at most 150 pages.')
        return '\n\n'.join(page.extract_text(extraction_mode='layout') or '' for page in pdf.pages)
    return data.decode('utf-8-sig')

def visit_day(s):
    s=s.strip().lower().replace('−','-')
    if s in ('screen','screening','screening visit'):
        return -7
    if s in ('baseline','enrollment','randomization','randomisation'):
        return 0
    m=re.fullmatch(r'(week|wk|w|day|d)\s*([+-]?\d+)(?:\s*\(?\s*±\s*\d+\s*\)?)?',s)
    if m:
        return int(m[2])*(7 if m[1].startswith('w') else 1)
    return None

def window(text):
    s=re.sub(r'\s+','',text.replace('−','-').replace('+/-','±').lower())
    s=re.sub(r'days?$','',s)
    if re.fullmatch(r'±?\d+',s):
        n=int(s.lstrip('±'))
        return n,n
    m=re.fullmatch(r'-(\d+)/\+(\d+)',s)
    return (int(m[1]),int(m[2])) if m else (None,None)

def cells(line,sep):
    if sep=='|':
        return [x.strip() for x in line.strip().split('|')]
    return [x.strip() for x in next(csv.reader([line],delimiter=sep))]

def read(body):
    try:
        text=document(body)
    except Exception as exc:
        raise ValueError('Could not read that file. Paste a table copied from the document instead.') from exc
    if not text.strip() or len(text)>900000:
        raise ValueError('Provide selectable text or a smaller table excerpt. Scanned pages need transcription.')
    lines=text.splitlines()
    candidates=[]
    for i,line in enumerate(lines):
        for sep in ('\t','|',','):
            if sep not in line:
                continue
            header=cells(line,sep)
            if sep=='|':
                if not header[0]:header=header[1:]
                if not header[-1]:header=header[:-1]
            if len(header)>=2 and (re.search(r'^(activity|procedure|assessment|visit|test|time point)',header[0],re.I) or sum(visit_day(x)!=None for x in header[1:])>=2):
                candidates.append((i,sep,header))
                break
        else:
            # Text PDFs can lose empty cells. Only accept explicit marks at every position.
            parts=re.split(r' {2,}',line.strip())
            if len(parts)>1 and re.match(r'procedure|assessment|activity',parts[0],re.I) and any(visit_day(c)!=None for c in parts):
                candidates.append((i,None,parts))
    if not candidates:
        raise ValueError('No visit header found. Paste a rectangular table headed Procedure, Baseline, Week 2, etc. Use tabs, commas or pipes.')
    tables=[]
    for i,sep,header in candidates[:20]:
        if len(header)>61:
            continue
        visits=[]
        for v in header[1:]:
            m=re.search(r'±\s*(\d+)',v)
            default=int(m[1]) if m else 0
            visits.append(dict(label=v,day=visit_day(v),early=default,late=default))
        rows=[]
        issues=[]
        for j in range(i+1,min(len(lines),i+151)):
            line=lines[j]
            if not line.strip():
                if rows:break
                continue
            if sep and sep not in line:
                break
            row=cells(line,sep) if sep else re.split(r' {2,}',line.strip())
            if sep=='|':
                if lines[i].strip().startswith('|') and not row[0]:row=row[1:]
                if lines[i].strip().endswith('|') and not row[-1]:row=row[:-1]
            if all(re.fullmatch(r':?-{2,}:?',v) for v in row):
                continue
            if len(row)!=len(header):
                issues.append('Row '+str(j+1)+' has missing or extra columns. Correct the source table.')
                continue
            name=row[0]
            if re.fullmatch(r'(?:(?:visit|study) )?(?:window|tolerance)(?:s)?(?:\s*\(?days?\)?)?',name,re.I):
                for v,x in zip(visits,row[1:]):
                    v['early'],v['late']=window(x)
                continue
            if re.fullmatch(r'(?:study )?day(?:s)?',name,re.I):
                for v,x in zip(visits,row[1:]):
                    v['day']=int(x) if re.fullmatch(r'-?\d+',x) else visit_day(x)
                continue
            marks=[]
            for value in row[1:]:
                x=value.casefold()
                marks.append(True if x in ('x','✓','✔','yes','1','●') else False if x in ('','-','–','—','no','0','n/a') else None)
            proc,minutes=next(((p,t) for p,t,rx in RULES if re.search(rx,name,re.I)),('',30))
            rows.append(dict(name=name,procedure=proc,minutes=minutes,marks=marks,raw=row[1:],line=j+1))
        if j==i+150 and j<len(lines)-1:
            issues.append('Table may be truncated. Supply at most 149 rows.')
        if rows:
            tables.append(dict(visits=visits,rows=rows,issues=issues,source='\n'.join(lines[i:j+1]),line=i+1))
    if not tables:
        raise ValueError('No aligned procedure rows. Copy the table into a spreadsheet and paste the cells with their blank columns intact.')
    head=text.splitlines()[:candidates[0][0]]
    first=next((i for i,s in enumerate(head) if re.search(r'^(?:key )?(?:inclusion|exclusion|eligibility) criteria',s.strip(),re.I)),len(head))
    head=[s for s in head[first:] if not re.search('schedule of (activities|assessments)',s,re.I)]
    return dict(tables=tables,eligibility='\n'.join(head)[:32000],criteria=request.read('\n'.join(head)[:50000])['criteria'][:50],text=text)

