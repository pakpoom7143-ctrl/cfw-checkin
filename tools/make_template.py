# สร้างไฟล์ Template ตารางกะ (รูปแบบเดียวกับที่เว็บอ่านได้)  ใช้: python3 make_template.py 2027 1 out.xlsx
import calendar, sys
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import FormulaRule
from openpyxl.utils import get_column_letter as L
y,m=int(sys.argv[1]),int(sys.argv[2]);out=sys.argv[3]
TH=['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม']
EN=['MON','TUE','WED','THU','FRI','SAT','SUN']
nd=calendar.monthrange(y,m)[1]
RED,NAVY,BLUE,YEL='D50D2A','001840','0068B3','FFE000'
FONT='Tahoma'
def F(**k):k.setdefault('name',FONT);k.setdefault('size',10);return Font(**k)
def fill(c):return PatternFill('solid',fgColor=c)
th=Side(style='thin',color='000000');md=Side(style='medium',color='000000');hair=Side(style='thin',color='000000')
BOX=Border(left=th,right=th,top=th,bottom=th)
C=Alignment(horizontal='center',vertical='center');CW=Alignment(horizontal='center',vertical='center',wrap_text=True);LV=Alignment(horizontal='left',vertical='center',indent=1)
N=60;R0=4;R1=R0+N-1               # แถวพนักงาน 4..63
D0=8;D1=D0+30                     # คอลัมน์วันที่ H..AL (31 ช่องเสมอ)
S0=D1+1                           # สรุปรายคน AM..
SUMH=[('ทำงาน','W*'),('F','F'),('W','W*'),('C','C'),('SF','SF'),('V','V'),('S','S'),('ลา','ลา')]
S1=S0+len(SUMH)-1
wb=Workbook();ws=wb.active;ws.title=f"{['ม.ค.','ก.พ.','มี.ค.','เม.ย.','พ.ค.','มิ.ย.','ก.ค.','ส.ค.','ก.ย.','ต.ค.','พ.ย.','ธ.ค.'][m-1]} {y+543}"
ws.sheet_view.showGridLines=False;ws.sheet_view.zoomScale=90
# ---------- หัวเอกสาร ----------
ws.row_dimensions[1].height=34
ws['A1']=f'ตารางกะ O2O ประจำเดือน {TH[m-1]} {y+543}';ws['A1'].font=F(bold=True,size=18,color=RED);ws['A1'].alignment=Alignment(vertical='center',indent=1)
ws.merge_cells(start_row=1,start_column=1,end_row=1,end_column=6)
ws.cell(1,7,'สาขา').font=F(bold=True,color=NAVY);ws.cell(1,7).alignment=Alignment(horizontal='right',vertical='center')
ws.merge_cells(start_row=1,start_column=8,end_row=1,end_column=20)
for c in range(8,21):ws.cell(1,c).border=Border(bottom=Side(style='thin',color=NAVY))
ws.cell(1,8).font=F(bold=True,size=12,color=NAVY);ws.cell(1,8).alignment=Alignment(vertical='center',indent=1)
ws.cell(1,22,'Revise ครั้งที่').font=F(bold=True,color='FFFFFF');ws.cell(1,22).fill=fill(BLUE);ws.cell(1,22).alignment=C
ws.merge_cells(start_row=1,start_column=22,end_row=1,end_column=26)
ws.merge_cells(start_row=1,start_column=27,end_row=1,end_column=28);ws.cell(1,27).border=BOX;ws.cell(1,28).border=BOX;ws.cell(1,27).alignment=C
ws.cell(1,30,'วันที่ทำ').font=F(bold=True,color=NAVY);ws.cell(1,30).alignment=Alignment(horizontal='right',vertical='center')
ws.merge_cells(start_row=1,start_column=30,end_row=1,end_column=32)
ws.merge_cells(start_row=1,start_column=33,end_row=1,end_column=38)
for c in range(33,39):ws.cell(1,c).border=Border(bottom=Side(style='thin',color=NAVY))
# ---------- หัวตาราง ----------
heads=['ลำดับ','รหัส','ชื่อ-สกุล','ชื่อเล่น','ตำแหน่ง','เบอร์โทร','วันหยุด']
ws.row_dimensions[2].height=20;ws.row_dimensions[3].height=20
for i,h in enumerate(heads,1):
  ws.cell(2,i,h);ws.merge_cells(start_row=2,start_column=i,end_row=3,end_column=i)
  for r in (2,3):x=ws.cell(r,i);x.font=F(bold=True,color='FFFFFF');x.fill=fill(RED);x.alignment=CW;x.border=Border(left=th,right=th,top=md if r==2 else th,bottom=md if r==3 else th)
for k in range(31):
  c=D0+k;d=k+1;ok=d<=nd;wd=calendar.weekday(y,m,d) if ok else None;we=ok and wd>=5
  a=ws.cell(2,c,EN[wd] if ok else '');b=ws.cell(3,c,d if ok else '-')
  a.font=F(bold=True,size=8,color=NAVY if we else 'FFFFFF');b.font=F(bold=True,size=10,color=NAVY if we else 'FFFFFF')
  for x in (a,b):x.fill=fill(YEL if we else (NAVY if ok else '8A929C'));x.alignment=C
  a.border=Border(left=th,right=th,top=md,bottom=th);b.border=Border(left=th,right=th,top=th,bottom=md)
ws.cell(2,S0,'สรุปรายคน (นับให้อัตโนมัติ)');ws.merge_cells(start_row=2,start_column=S0,end_row=2,end_column=S1)
for j,(h,_) in enumerate(SUMH):
  c=S0+j;x=ws.cell(3,c,h);x.font=F(bold=True,size=9,color='FFFFFF');x.fill=fill(BLUE);x.alignment=C;x.border=Border(left=th,right=th,top=th,bottom=md)
  t=ws.cell(2,c);t.font=F(bold=True,size=9,color='FFFFFF');t.fill=fill(BLUE);t.alignment=C;t.border=Border(left=th,right=th,top=md,bottom=th)
# ---------- แถวพนักงาน ----------
WEF=fill('FFFBE0');NA=fill('D9DDE2');ZEB=fill('F6F8FA')
for r in range(R0,R1+1):
  ws.row_dimensions[r].height=19;z=(r-R0)%2==1
  for c in range(1,S1+1):
    x=ws.cell(r,c);x.border=Border(left=md if c==1 else (md if c==D0 or c==S0 else hair),right=md if c==S1 else hair,top=hair,bottom=md if r==R1 else hair)
    x.font=F(size=10);x.alignment=C if c not in (3,5) else LV
    if c<D0 and z:x.fill=ZEB
    if D0<=c<=D1:
      d=c-D0+1
      if d>nd:x.fill=NA
      elif calendar.weekday(y,m,d)>=5:x.fill=WEF
      x.font=F(size=11,bold=True,color=NAVY)
  ws.cell(r,1,f'=IF(C{r}="","",ROW()-{R0-1})').font=F(size=9,color='6B7280')
  ws.cell(r,2).number_format='@';ws.cell(r,6).number_format='@'
  rg=f'{L(D0)}{r}:{L(D0+nd-1)}{r}'
  for j,(h,crit) in enumerate(SUMH):
    f=f'=IF(C{r}="","",COUNT({rg})+COUNTIF({rg},"W*"))' if h=='ทำงาน' else f'=IF(C{r}="","",COUNTIF({rg},"{crit}"))'
    x=ws.cell(r,S0+j,f);x.font=F(size=10,bold=h=='ทำงาน',color=NAVY if h=='ทำงาน' else '374151')
    if h=='ทำงาน':x.fill=fill('EAF2FB')
# ---------- สีรหัสกะ (เหมือนไฟล์สาขา) ----------
DR=f'{L(D0)}{R0}:{L(D0+nd-1)}{R1}';a=f'{L(D0)}{R0}'
def cf(formula,bg,fg,b=True):ws.conditional_formatting.add(DR,FormulaRule(formula=[formula],fill=fill(bg),font=Font(color=fg,bold=b)))
cf(f'{a}="F"','FAD4D8','C00018')
cf(f'LEFT({a},1)="W"',YEL,'5C4A00')
cf(f'{a}="C"','D5F0DC','14713F')
cf(f'{a}="SF"','FFD9B8','9A3F00')
cf(f'{a}="V"','D6E8F8',BLUE)
cf(f'OR({a}="S",{a}="ลา")','E9DDF7','5B2A86')
cf(f'AND(ISNUMBER({a}),OR({a}>=17,{a}<=3))','FFFFFF','0B5CD5')
PR=f'E{R0}:E{R1}'
for fm,bg,fg in [(f'ISNUMBER(SEARCH("lead",E{R0}))','FFD9A8','8A3B00'),(f'OR(ISNUMBER(SEARCH("supervisor",E{R0})),ISNUMBER(SEARCH("ffm",E{R0})),ISNUMBER(SEARCH("manager",E{R0})),LEFT(E{R0},3)="SM_")','DCE3EC',NAVY),(f'ISNUMBER(SEARCH("temporary",E{R0}))','FFFFFF','C00018'),(f'ISNUMBER(SEARCH("loader",E{R0}))','D6E8F8',BLUE),(f'ISNUMBER(SEARCH("picker",E{R0}))','DDF1D0','2F6B12'),(f'OR(ISNUMBER(SEARCH("admin",E{R0})),ISNUMBER(SEARCH("planner",E{R0})))','EFE3FA','5B2A86')]:
  ws.conditional_formatting.add(PR,FormulaRule(formula=[fm],fill=fill(bg),font=Font(color=fg,bold=True),stopIfTrue=True))
# ---------- สรุปจำนวนคนต่อวัน ----------
SH=[4,5,6,7,8,10,12,14,21]
B0=R1+2;rows=[(f'กะ {h:02d} ({h:02d}.00–{(h+9)%24:02d}.00)',h) for h in SH]+[('กะเวลาอื่น',None),('รวมคนทำงาน','T'),('วันหยุด (F)','F'),('ทำงานวันหยุด (W)','W*'),('หยุดประเพณี (C)','C'),('วันหยุดพิเศษ (SF)','SF'),('พักร้อน (V)','V'),('ลาป่วย (S)','S'),('ลากิจ (ลา)','ลา')]
t=ws.cell(B0-1+0,4);ws.row_dimensions[B0-1].height=8
hdr=ws.cell(B0,4,'สรุปจำนวนคนต่อวัน');ws.merge_cells(start_row=B0,start_column=4,end_row=B0,end_column=7)
for c in range(4,8):x=ws.cell(B0,c);x.fill=fill(NAVY);x.font=F(bold=True,color='FFFFFF');x.alignment=C;x.border=BOX
for k in range(31):
  c=D0+k;x=ws.cell(B0,c,k+1 if k<nd else '-');x.fill=fill(NAVY if k<nd else '8A929C');x.font=F(bold=True,size=9,color='FFFFFF');x.alignment=C;x.border=BOX
for i,(lab,v) in enumerate(rows,1):
  r=B0+i;ws.row_dimensions[r].height=17
  ws.cell(r,4,lab);ws.merge_cells(start_row=r,start_column=4,end_row=r,end_column=7)
  tot=v=='T';shade='EAF2FB' if tot else ('F6F8FA' if i%2==0 else 'FFFFFF')
  for c in range(4,8):x=ws.cell(r,c);x.border=BOX;x.fill=fill('DCE8F5' if tot else shade);x.font=F(bold=tot,size=9,color=NAVY);x.alignment=Alignment(horizontal='right',vertical='center',indent=1)
  for k in range(31):
    c=D0+k;col=L(c);rg=f'{col}${R0}:{col}${R1}';x=ws.cell(r,c);x.border=BOX;x.alignment=C;x.font=F(size=9,bold=tot,color=NAVY)
    if k>=nd:x.fill=NA;continue
    x.fill=fill('DCE8F5' if tot else shade)
    if v is None:x.value=f'=COUNT({rg})+COUNTIF({rg},"W*")-SUM({",".join(f"{L(c)}{B0+1+j}" for j in range(len(SH)))})'
    elif v=='T':x.value=f'=COUNT({rg})+COUNTIF({rg},"W*")'
    elif isinstance(v,int):x.value=f'=COUNTIF({rg},{v})+COUNTIF({rg},"W{v}")'
    else:x.value=f'=COUNTIF({rg},"{v}")'
ws.conditional_formatting.add(f'{L(D0)}{B0+1}:{L(D1)}{B0+len(rows)}',FormulaRule(formula=[f'{L(D0)}{B0+1}=0'],font=Font(color='C3C9D0')))
# ---------- หมายเหตุ / ตัวย่อ / เวลากะ / ลงชื่อ ----------
# ห้ามใส่ข้อความในคอลัมน์ B (รหัส) หรือ C (ชื่อ-สกุล) ใต้ตาราง เพราะเว็บจะอ่านเป็นพนักงาน
def box(r,c,text,bg,fg='FFFFFF',w=1,b=True,al=C):
  x=ws.cell(r,c,text);x.alignment=al
  for cc in range(c,c+w):ws.cell(r,cc).fill=fill(bg);ws.cell(r,cc).border=BOX
  x.font=F(bold=b,size=9,color=fg)
  if w>1:ws.merge_cells(start_row=r,start_column=c,end_row=r,end_column=c+w-1)
NT=[('หมายเหตุ',RED,True),('พนักงาน Staff 1, 2 ที่มีวันหยุด (F) ตรงกับวันหยุดประเพณี (C) จะได้วันหยุดชดเชย 1 วัน',RED,False),('ตำแหน่งที่เว้นว่าง ระบบจะนับเป็น "อื่น ๆ" · แถวที่ไม่มีชื่อ ระบบจะไม่นำเข้า','6B7280',False),('ตัวเลขสรุปทั้งหมดคำนวณให้อัตโนมัติ ห้ามพิมพ์ทับ','6B7280',False)]
for i,(t_,col,b) in enumerate(NT):
  r=B0+i*2;x=ws.cell(r,1,t_);x.font=F(size=9,bold=b,italic=not b,color=col);x.alignment=Alignment(vertical='top',wrap_text=True)
  ws.merge_cells(start_row=r,start_column=1,end_row=r+1,end_column=3)
T0=B0+len(rows)+2
box(T0,1,'ตัวย่อรหัสกะ',RED,w=7)
LEG=[('5, 14, 21 …','เลขชั่วโมงเริ่มงาน (กะละ 9 ชม.)','FFFFFF',NAVY),('W / W5','Working Day ทำงานวันหยุด / นักขัตฯ','FFE000','5C4A00'),('F','Day Off วันหยุดประจำสัปดาห์','FAD4D8','C00018'),('C','วันหยุดประเพณีตามประกาศบริษัท','D5F0DC','14713F'),('SF','วันหยุดพิเศษ','FFD9B8','9A3F00'),('V','พักร้อน','D6E8F8',BLUE),('S','ลาป่วย','E9DDF7','5B2A86'),('ลา','ลากิจ / ลาอื่น ๆ','E9DDF7','5B2A86')]
for i,(cd,tx,bg,fg) in enumerate(LEG,1):
  r=T0+i;box(r,1,cd,bg,fg,w=3);box(r,4,tx,'FFFFFF',NAVY,w=4,b=False,al=LV)
box(T0,D0,'เวลาเข้า-ออกงานแต่ละกะ (กะละ 9 ชม.)',NAVY,w=29)
PAY={4:'FFC870',21:'FFC870',5:'B9E3A0',14:'B9E3A0',15:'B9E3A0'}
for h in range(1,25):
  k=(h-1)//8;r=T0+1+(h-1)%8;c=D0+k*10;e=(h+9)%24
  box(r,c,f'กะ {h:02d}  :  {h%24:02d}.00 – {e:02d}.00',PAY.get(h,'FFFFFF'),NAVY,w=9,b=h in PAY)
box(T0,S0,'ค่ากะ',NAVY,w=4);box(T0+1,S0,'100 บาท','FFC870',NAVY,w=4);box(T0+2,S0,'50 บาท','B9E3A0',NAVY,w=4)
Z0=T0+11
for role,c,w in [('ผู้จัดทำ (FFM Manager)',4,4),('ผู้ตรวจสอบ (HR Store)',D0+8,10),('ผู้อนุมัติ (SGM Store)',D0+22,10)]:
  for k,(t_,sz) in enumerate([('ลงชื่อ ...............................................',10),('( ............................................... )',10),(role,10),('วันที่ ........ / ........ / ........',9)]):
    x=ws.cell(Z0+k,c,t_);x.alignment=C;x.font=F(size=sz,bold=k==2,color=NAVY if k==2 else '374151');ws.merge_cells(start_row=Z0+k,start_column=c,end_row=Z0+k,end_column=c+w-1)
    if k==2:
      for cc in range(c,c+w):ws.cell(Z0+k,cc).fill=fill(YEL)
# ---------- กว้างคอลัมน์ / ตรึงแถว / พิมพ์ ----------
for i,w in enumerate([6,11,26,10,24,12,8],1):ws.column_dimensions[L(i)].width=w
for k in range(31):ws.column_dimensions[L(D0+k)].width=4.6
for j in range(len(SUMH)):ws.column_dimensions[L(S0+j)].width=6
ws.freeze_panes=f'{L(D0)}{R0}'
ws.print_title_rows='2:3';ws.page_setup.orientation='landscape';ws.page_setup.paperSize=ws.PAPERSIZE_A3
ws.page_setup.fitToWidth=1;ws.page_setup.fitToHeight=0;ws.sheet_properties.pageSetUpPr.fitToPage=True
ws.print_options.horizontalCentered=True;ws.page_margins.left=ws.page_margins.right=0.3;ws.page_margins.top=ws.page_margins.bottom=0.4
ws.oddFooter.center.text='หน้า &P / &N';ws.oddFooter.right.text='&A'
# ---------- รายการให้เลือก ----------
ls=wb.create_sheet('_lists')
codes=['4','5','6','7','8','9','10','11','12','14','15','21','W','W4','W5','W6','W7','W8','W10','W14','W21','F','C','SF','V','S','ลา']
pos=['Staff 1 - Picker','Staff 2 - Lead Picker','Temporary-Picker','Staff 1 - Loader','Staff 2 - Lead Loader','Temporary-Picker (Loader)','Staff 1 - Admin Support','Admin Opt','Admin Deliver','Planner','Supervisor - Operation','Supervisor - Delivery','Supervisor - Support','Section Manager','FFM']
for i,v in enumerate(codes,1):ls.cell(i,1,v)
for i,v in enumerate(pos,1):ls.cell(i,2,v)
for i,v in enumerate(['จ','อ','พ','พฤ','ศ','ส','อา'],1):ls.cell(i,3,v)
ls.sheet_state='hidden'
dv=DataValidation(type='list',formula1=f'=_lists!$A$1:$A${len(codes)}',allow_blank=True,showErrorMessage=False,showInputMessage=True,promptTitle='รหัสกะ',prompt='เลือกจากรายการ หรือพิมพ์เลขชั่วโมงเริ่มงาน')
dv.add(f'{L(D0)}{R0}:{L(D0+nd-1)}{R1}');ws.add_data_validation(dv)
dp=DataValidation(type='list',formula1=f'=_lists!$B$1:$B${len(pos)}',allow_blank=True,showErrorMessage=False);dp.add(PR);ws.add_data_validation(dp)
do=DataValidation(type='list',formula1='=_lists!$C$1:$C$7',allow_blank=True,showErrorMessage=False);do.add(f'G{R0}:G{R1}');ws.add_data_validation(do)
# ---------- วิธีกรอก ----------
hw=wb.create_sheet('วิธีกรอก')
hw.sheet_view.showGridLines=False
steps=[('วิธีกรอกตารางกะ',''),('1','พิมพ์ชื่อสาขา และเลข Revise ที่หัวกระดาษ'),('2','กรอก 1 แถว ต่อ 1 คน เริ่มแถวที่ 4 (ลำดับขึ้นให้อัตโนมัติเมื่อใส่ชื่อ)'),('3','รหัส = รหัสพนักงาน 8 หลัก (พนักงานรายวันที่ยังไม่มีรหัส เว้นว่างได้)'),('4','ตำแหน่ง และ วันหยุด เลือกจากรายการในช่อง (คลิกช่องแล้วกดลูกศร)'),('5','ช่องวันที่ใส่รหัสกะ: เลขชั่วโมงเริ่มงาน เช่น 5, 14, 21 / W / F / C / SF / V / S / ลา'),('6','สีของช่องและตัวเลขสรุปด้านขวา/ด้านล่าง ขึ้นให้อัตโนมัติ ห้ามพิมพ์ทับ'),('7','ห้ามแทรกหรือลบคอลัมน์ และห้ามแก้หัวตาราง แถวที่ 2–3'),('8','เพิ่มคนเกิน 60 คน: คลิกขวาที่เลขแถวในตาราง (ก่อนแถวสุดท้าย) แล้วเลือก Insert'),('9','บันทึกไฟล์ แล้วอัปโหลดในเว็บ หน้า Back-office > ตารางกะของสาขา หรือสร้างตรงในเมนู ตารางกะ')]
for i,(a,b) in enumerate(steps,1):
  x=hw.cell(i+1,2,a);y_=hw.cell(i+1,3,b)
  if i==1:
    x.font=F(bold=True,size=14,color=RED);hw.merge_cells(start_row=2,start_column=2,end_row=2,end_column=3)
  else:
    x.font=F(bold=True,color='FFFFFF');x.fill=fill(RED);x.alignment=C;y_.font=F(size=11);y_.alignment=Alignment(vertical='center',wrap_text=True,indent=1)
    for c in (2,3):hw.cell(i+1,c).border=BOX
    hw.row_dimensions[i+1].height=24
hw.column_dimensions['A'].width=2;hw.column_dimensions['B'].width=6;hw.column_dimensions['C'].width=90
wb.active=0
wb.save(out);print('ok',out)
