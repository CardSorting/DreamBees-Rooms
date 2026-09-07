from pathlib import Path
import json,html
R=Path(__file__).parent
S=json.loads((R/'screens.json').read_text());M=json.loads((R/'motion.json').read_text());J=json.loads((R/'journey.json').read_text())
def esc(t):return html.escape(t)
def paper(c,cl=''):return '<section class="paper '+cl+'">'+c+'</section>'
head='''<!doctype html><html><meta charset="utf-8"><title>Dream Hive — design review</title><style>@font-face{font-family:Inter;src:url('assets/inter.woff2')}@font-face{font-family:Editorial;src:url('assets/editorial.ttf')}*{box-sizing:border-box}body{margin:0;color:#20353e;background:#e5eae1;font-family:Inter}h1,h2,h3,p{margin:0}h1{font:90px/.95 Editorial}h2{font:35px Editorial}h3{font:28px Editorial}p{font-size:16px;line-height:1.6}.paper{width:1440px;height:1050px;page-break-after:always;position:relative;padding:34px 48px;overflow:hidden;background:#e5eae1}.paper:last-child{page-break-after:auto}.topline{font-size:12px;margin-bottom:12px;color:#536d73}.screenimg{display:block;width:1299px;height:860px;object-fit:contain;margin:13px auto 0}.caption{font-size:13px;line-height:1.5;margin-top:12px;max-width:1250px}.mobilepair{display:flex;gap:100px;justify-content:center;margin-top:20px}.mobileitem{width:515px}.mobileitem>img{display:block;height:797px;width:369px;object-fit:contain;margin:auto}.mobileitem h3{font-size:22px;margin-top:12px}.mobileitem p{font-size:12px;line-height:1.5;margin-top:8px}.cover h1{margin-top:10px}.cover>p{max-width:1000px;margin-top:26px}.cover img{width:1344px;height:557px;object-fit:contain;margin-top:26px}.flow{display:grid;grid-template-columns:repeat(4,1fr);gap:17px;margin-top:24px}.flow img{width:100%;height:auto;aspect-ratio:1360/900}.flow b{font-size:12px;display:block;margin-top:8px}.motion{margin-top:30px}.motion+.motion{margin-top:45px}.motionframes{display:flex;gap:17px;margin:17px 0}.motionframes img{width:418px;height:277px;object-fit:contain}.motion p{font-size:15px}.motion small{font-size:13px;display:block;margin-top:10px}.recommend p{font-size:22px;margin-top:30px;max-width:1120px}.recommend h1{margin-top:45px}.recommend img{width:780px;height:450px;object-fit:contain;display:block;margin:30px auto}.folio{position:absolute;bottom:13px;right:30px;font-size:11px;color:#536d73}.recommend h1{font-size:74px;margin-top:12px}.recommend p{font-size:18px;margin-top:20px}.recommend img{height:350px;margin:22px auto}@page{size:1440px 1050px;margin:0}</style><body>'''
pages=[]
pages.append(paper('<div class="topline">DREAMBEES / DESIGN PHASE ONLY / MOCK CONTENT</div><h1>Dream Hive.<br>Four visions made it home.</h1><p>Three directions. Eight artworks. Four instinctive choices. One HoneyComb.<br>Desktop and mobile journeys, explicit recovery states, and16 motion storyboards.</p><img src="three-directions.jpg"><p>Design approval is pending. This review does not authorize application or backend implementation.</p>','cover'))
for start in [0,16]:
 ids=J[start:start+16]
 pages.append(paper('<h2>The complete visit / '+str(1+start//16)+'</h2><div class="flow">'+''.join('<div><img src="screens/'+id+'.jpg"><b>'+str(J.index(id)+1).zfill(2)+' → '+esc(next(s['title'] for s in S if s['id']==id))+'</b></div>' for id in ids)+'</div>'))
for group in dict.fromkeys(s['group'] for s in S):
 ss=[s for s in S if s['group']==group]
 if ss[0]['mobile']:
  for k in range(0,len(ss),2):
   pages.append(paper('<div class="topline">DREAM HIVE / '+esc(group.upper())+'</div><h2>'+esc(group)+'</h2><div class="mobilepair">'+''.join('<div class="mobileitem"><img src="screens/'+s['id']+'.jpg"><h3>'+s['id']+' · '+esc(s['title'])+'</h3><p>'+esc(s['note'])+'</p></div>' for s in ss[k:k+2])+'</div>'))
 else:
  for s in ss:pages.append(paper('<div class="topline">DREAM HIVE / '+esc(group.upper())+'</div><h2>'+s['id']+' · '+esc(s['title'])+'</h2><img class="screenimg" src="screens/'+s['id']+'.jpg"><p class="caption">'+esc(s['note'])+'</p>'))
for k in range(0,len(M),2):
 bits=''
 for title,a,b,c,dur,desc,red in M[k:k+2]:bits+='<article class="motion"><h3>'+esc(title)+' · '+esc(dur)+'</h3><div class="motionframes">'+''.join('<img src="screens/'+id+'.jpg">' for id in [a,b,c])+'</div><p>'+esc(desc)+'</p><small>Reduced motion: '+esc(red)+'</small></article>'
 pages.append(paper('<div class="topline">DREAM HIVE / MOTION STORYBOARD</div>'+bits))
pages.append(paper('<h1>Recommended:<br>Luminous Hive.</h1><p>The host welcomes and celebrates. The artwork owns the choices. Four luminous cells make one visit feel collectible.</p><img src="screens/A2.jpg"><p>Proposed economics:40 Credits to enter;25 Honey after completion. These values are mock—not backend logic. No Dream Hive or Honey contract was found in the repository.</p><p>Keep the collection while recovering. Reconcile uncertain payment, generation and choice outcomes. Never show Honey as earned before settlement.</p><p><strong>Stop here for explicit design approval. Application and backend unchanged.</strong></p>','recommend'))
out=head+''.join(p.replace('</section>','<div class="folio">'+str(i+1)+' / '+str(len(pages))+'</div></section>') for i,p in enumerate(pages))+'</body></html>'
(R/'print.html').write_text(out);(R/'pdf-pages.json').write_text(json.dumps({'pages':len(pages)}))
required=[('Landing','D01'),('Enter transition','D02'),('Dreamer Bee greeting','D03'),('Entry gate / pending','D04 / D04P'),('Entry accepted','D05'),('Style vs CHAOS','D06'),('Style catalog','D07 / D07B'),('Style selected','D08'),('CHAOS selected','D09'),('Hive dreams','D10'),('Partial generation','D11 / D12'),('All8 ready','D13'),('First pair','D14'),('First selection','D15'),('Cell filled','D16'),('Second pair','D17 / D18'),('Third pair','D19 / D20'),('Final pair','D21'),('Final selection','D22'),('Assembly','D23'),('Celebration','D24'),('Honey earned','D25'),('Host ending','D26'),('Final actions','D27'),('Collection','D29 / D30 / D30B'),('Insufficient Credits','X01'),('Generation recovery','X04 / X10'),('Resume','X07 / MX01 / D35')]
(R/'review-index.md').write_text('# Dream Hive review index\n\n| Requested state | Screens |\n|---|---|\n'+''.join('| '+a+' | '+b+' |\n' for a,b in required)+'\nThree directions: A1–A3, B1–B3, C1–C3.\n\nMobile core: M01–M20, with P suffixes for pre-choice pair states. Mobile inspect: MI1–MI8. Collection inspect: K1–K4 / MK1–MK4. Repeat entry: D31–D32 / M03A–M04A. Returning home: D34 / M01R. Pending collection: XP01 / MX03.\n\nFull screen list:\n\n'+''.join('- '+s['id']+' — '+s['title']+'\n' for s in S))
# A held-frame animatic: waits condensed, no implied backend work.
lines=[]
for id in J:
 dur=2.2 if id in ['D14','D17','D19','D21','D27'] else 1.5
 lines += ["file '"+str((R/'screens'/f'{id}.jpg').resolve())+"'",'duration '+str(dur)]
lines += ["file '"+str((R/'screens'/f'{J[-1]}.jpg').resolve())+"'"]
(R/'animatic.ffconcat').write_text('\n'.join(lines)+'\n')
print(len(pages),'PDF pages')
