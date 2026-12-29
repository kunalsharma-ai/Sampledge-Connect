from fontTools.ttLib import TTFont
import sys
d='apps/web/public/learning/covers/fonts/'  # run from the repository's root
print("export const WIDTHS: Record<LearnFace, readonly number[]> = {")
for f in ['classic','elegant','roman','bold','modern','playful']:
    t=TTFont(d+f+'.woff2'); c=t.getBestCmap(); u=t['head'].unitsPerEm; h=t['hmtx']; hh=t['hhea']
    print(f"  {f}: [{', '.join(str(round(1000*h[c[i]][0]/u)) if i in c else '600' for i in range(32,127))}],")
    print(f, 'asc',hh.ascent/u,'desc',hh.descent/u,'cap',getattr(t['OS/2'],'sCapHeight',0)/u,file=sys.stderr)
print('};')
