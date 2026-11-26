import sys, openpyxl, os, re
p, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
wf = openpyxl.load_workbook(p); wv = openpyxl.load_workbook(p, data_only=True)
with open(os.path.join(out,'_names.txt'),'w',encoding='utf8') as f:
    for k,v in wf.defined_names.items(): f.write(f"{k} = {v.attr_text}\n")
    for ws in wf.worksheets:
        for dv in ws.data_validations.dataValidation:
            f.write(f"DV {ws.title} {dv.sqref}: {dv.formula1}\n")
for ws in wf.worksheets:
    v = wv[ws.title]
    with open(os.path.join(out, re.sub(r'\W+','_',ws.title)+'.txt'),'w',encoding='utf8') as f:
        for row in ws.iter_rows():
            for c in row:
                if c.value is None: continue
                cv = v[c.coordinate].value
                if isinstance(c.value,str) and c.value.startswith('='):
                    f.write(f"{c.coordinate}\t{c.value}\t=> {cv!r}\n")
                else:
                    f.write(f"{c.coordinate}\t{c.value!r}\n")
