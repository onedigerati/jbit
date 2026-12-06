import json,re,sys,glob,os,yaml
case,ws,tr=sys.argv[1:4]
c=yaml.safe_load(open(f'~/src/repos/jbit/plugins/jbit/evals/{case}/case.yaml'))
# trace: tool_use inputs as JSON, plus on-disk evidence serialised as a Write would be (all evidence was written with Bash)
trace=[];files=[];skills=[]
for l in open(tr):
    try:e=json.loads(l)
    except:continue
    if e.get('type')=='assistant':
        for u in e['message'].get('content',[]):
            if u.get('type')=='tool_use':
                trace.append(json.dumps(u['input'],ensure_ascii=False))
                if u['name']=='Skill': skills.append(u['input'])
                if u['name'] in ('Write','Edit'): files.append(u['input'].get('file_path',''))
disk=[]
for f in sorted(glob.glob(ws+'/docs/evidence/stage-1/*')):
    rel=os.path.relpath(f,ws)
    disk.append((rel,json.dumps({'file_path':rel,'content':open(f).read()},ensure_ascii=False,separators=(',',':'))))
nw=len(files)
for g in c['graders']:
    n=g['name'];t=g['type']
    if t=='tool_used':
        ok=sum(1 for s in skills if re.search(g['input_match'],json.dumps(s)))>=g.get('min',1); print(f'{n}: {"pass" if ok else "fail"} -- Skill calls: {skills}')
    elif t=='file_exists':
        m=glob.glob(ws+'/'+g['path']); print(f'{n}: {"pass" if m else "fail"} -- found {[os.path.relpath(x,ws) for x in m]}')
    elif t=='regex':
        fl=re.I if 'i' in g.get('flags','') else 0
        tg=g['target']
        if tg=='files':
            hit=[f for f in files if re.search(g['pattern'],f)]; ok=not hit if g.get('match')=='not_contains' else bool(hit)
            print(f'{n}: {"pass" if ok else "fail"} -- Write/Edit paths {files}; matching {hit}')
        elif tg=='trace':
            th=[s[:60] for s in trace if re.search(g['pattern'],s,fl)]
            dh=[r for r,s in disk if re.search(g['pattern'],s,fl)]
            print(f'{n}: {"pass" if (th or dh) else "fail"} -- trace matches {len(th)}; applied to on-disk files as a Write would serialise them: {dh}')
        else:
            s=open(ws+'/'+tg['path']).read(); ok=bool(re.search(g['pattern'],s,fl)); print(f'{n}: {"pass" if ok else "fail"} -- whole-file regex on {tg["path"]}')
    elif t=='llm':
        print(f'{n}: JUDGE -- see verifier line below')
print(f'(Write/Edit calls in the trace: {nw})')
